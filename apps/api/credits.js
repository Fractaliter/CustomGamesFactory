// Prepaid credits: a balance and a history that is only ever added to. Design: docs/modele-3d.md
const crypto = require("crypto");
const { GetCommand, PutCommand, DeleteCommand, QueryCommand, TransactWriteCommand, UpdateCommand } = require("@aws-sdk/lib-dynamodb");

const MAX_CHANGE = 100000;
const HISTORY = 50;
const ACCESS = ["off", "admin", "all"];
// `daily`: how many credits of Tripo the models of all players may cost in one day. The factory pays Tripo, so it needs an end.
const DEFAULTS = { access: "off", price: 50, daily: 1000 };
const SETTINGS = { pk: "SETTINGS", sk: "MODELS" };
const owner = (sub) => "USER#" + sub;
const BALANCE_SK = "CREDITS";

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

// One transaction: the balance, the entry in the history, and whatever the credits are for (`also`).
// `ref` names the reason, for example one order of one model, and can be used only once.
// `debt` lets the balance go below zero, for money that has already been given back.
// Returns "" or what stopped it: "used", "poor", "also".
async function move(ddb, table, sub, change, also, tries = 4) {
  const { amount, ref, kind, note, actor, debt } = change;
  const at = Date.now();
  const id = String(at).padStart(16, "0") + "#" + crypto.randomBytes(4).toString("hex");
  const pk = owner(sub);
  const spend = amount < 0 && !debt;
  try {
    await ddb.send(new TransactWriteCommand({
      TransactItems: [
        { Put: { TableName: table, Item: { pk, sk: "CREDITREF#" + ref, at }, ConditionExpression: "attribute_not_exists(pk)" } },
        {
          Update: {
            TableName: table, Key: { pk, sk: BALANCE_SK }, UpdateExpression: "ADD balance :amount",
            ...(spend ? { ConditionExpression: "balance >= :least" } : {}),
            ExpressionAttributeValues: { ":amount": amount, ...(spend ? { ":least": -amount } : {}) },
          },
        },
        { Put: { TableName: table, Item: { pk, sk: "CREDIT#" + id, at, amount, kind, ref, note: note || "", actor: actor || "" } } },
        ...(also ? [{ Put: { TableName: table, ...also } }] : []),
      ],
    }));
    return "";
  } catch (error) {
    if (error.name !== "TransactionCanceledException") throw error;
    const codes = (error.CancellationReasons || []).map((reason) => reason.Code);
    if (codes[0] === "ConditionalCheckFailed") return "used";
    if (codes[1] === "ConditionalCheckFailed") return "poor";
    if (codes[3] === "ConditionalCheckFailed") return "also";
    // Another change of the same balance at the same moment.
    if (codes.includes("TransactionConflict") && tries > 1) {
      await new Promise((resolve) => setTimeout(resolve, 50 + Math.random() * 150));
      return move(ddb, table, sub, change, also, tries - 1);
    }
    throw error;
  }
}

async function readBalance(ddb, table, sub) {
  const item = (await ddb.send(new GetCommand({ TableName: table, Key: { pk: owner(sub), sk: BALANCE_SK }, ConsistentRead: true }))).Item;
  return item ? item.balance : 0;
}

async function readCredits(ddb, table, sub) {
  const [balance, page] = await Promise.all([
    readBalance(ddb, table, sub),
    ddb.send(new QueryCommand({
      TableName: table,
      KeyConditionExpression: "pk = :pk AND begins_with(sk, :sk)",
      ExpressionAttributeValues: { ":pk": owner(sub), ":sk": "CREDIT#" },
      ScanIndexForward: false,
      Limit: HISTORY,
      ConsistentRead: true,
    })),
  ]);
  return { balance, entries: (page.Items || []).map((item) => ({ at: item.at, amount: item.amount, kind: item.kind, note: item.note })) };
}

async function readSettings(ddb, table) {
  const item = (await ddb.send(new GetCommand({ TableName: table, Key: SETTINGS, ConsistentRead: true }))).Item || {};
  return { access: ACCESS.includes(item.access) ? item.access : DEFAULTS.access, price: item.price || DEFAULTS.price, daily: item.daily || DEFAULTS.daily };
}

const today = () => new Date().toISOString().slice(0, 10);
// With the factory, because the models worker may only write to USER#.
const dayKey = (day = today()) => ({ pk: owner("factory"), sk: "MODELDAY#" + day });
const dayEnd = () => Math.floor(Date.now() / 1000) + 7 * 86400;
const DAY_OVER = "Dzisiejsza pula nowych modeli dla graczy się skończyła. Spróbuj jutro.";

async function checkDaily(ddb, table, cost, daily) {
  const item = (await ddb.send(new GetCommand({ TableName: table, Key: dayKey(), ConsistentRead: true }))).Item;
  if ((item ? item.used : 0) + cost > daily) fail(409, DAY_OVER);
}

// Takes a part of the day and returns which day it was, for giveDaily.
async function takeDaily(ddb, table, cost) {
  const { daily } = await readSettings(ddb, table);
  if (cost > daily) fail(409, DAY_OVER);
  const day = today();
  try {
    await ddb.send(new UpdateCommand({
      TableName: table, Key: dayKey(day), UpdateExpression: "ADD used :cost SET expiresAt = :end",
      ConditionExpression: "attribute_not_exists(used) OR used < :most",
      ExpressionAttributeValues: { ":cost": cost, ":most": daily - cost + 1, ":end": dayEnd() },
    }));
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") fail(409, DAY_OVER);
    throw error;
  }
  return day;
}

// For an order that did not go out or made nothing. A trouble here only leaves the limit of that day tighter.
async function giveDaily(ddb, table, cost, day) {
  try {
    await ddb.send(new UpdateCommand({ TableName: table, Key: dayKey(day), UpdateExpression: "ADD used :cost SET expiresAt = :end", ExpressionAttributeValues: { ":cost": -cost, ":end": dayEnd() } }));
  } catch (error) {
    console.error("daily limit not given back: " + error.name);
  }
}

async function saveSettings(ddb, table, body) {
  const access = String(body.access || "");
  const price = Number(body.price);
  const daily = body.daily === undefined ? (await readSettings(ddb, table)).daily : Number(body.daily);
  if (!ACCESS.includes(access)) fail(400, "Nieznany dostęp.");
  if (!Number.isInteger(price) || price < 1 || price > MAX_CHANGE) fail(400, "Cena to liczba całkowita od 1 do " + MAX_CHANGE + ".");
  if (!Number.isInteger(daily) || daily < 1 || daily > MAX_CHANGE) fail(400, "Dzienny limit to liczba całkowita od 1 do " + MAX_CHANGE + ".");
  await ddb.send(new PutCommand({ TableName: table, Item: { ...SETTINGS, access, price, daily } }));
  return { access, price, daily };
}

// `key` comes with the form, so a click sent twice adds once.
async function grant(ddb, table, sub, body, actor) {
  const amount = Number(body.amount);
  const key = String(body.key || "");
  if (!Number.isInteger(amount) || !amount || Math.abs(amount) > MAX_CHANGE) fail(400, "Podaj liczbę całkowitą od 1 do " + MAX_CHANGE + ", z minusem, żeby odjąć.");
  if (!/^[\w-]{8,64}$/.test(key)) fail(400, "Odśwież stronę i spróbuj ponownie.");
  const stopped = await move(ddb, table, sub, { amount, ref: "admin#" + key, kind: "admin", note: String(body.note || "").trim().slice(0, 100), actor });
  if (stopped === "poor") fail(400, "Saldo nie może spaść poniżej zera.");
  return readCredits(ddb, table, sub);
}

// The end of an account. Records of payments (PAYMENT#, payments.js) stay for the books.
async function releaseCredits(ddb, table, sub) {
  let from;
  do {
    const page = await ddb.send(new QueryCommand({
      TableName: table,
      KeyConditionExpression: "pk = :pk AND begins_with(sk, :sk)",
      ExpressionAttributeValues: { ":pk": owner(sub), ":sk": "CREDIT" },
      ExclusiveStartKey: from,
    }));
    for (const item of page.Items || []) await ddb.send(new DeleteCommand({ TableName: table, Key: { pk: item.pk, sk: item.sk } }));
    from = page.LastEvaluatedKey;
  } while (from);
}

module.exports = { checkDaily, giveDaily, grant, move, readBalance, readCredits, readSettings, releaseCredits, saveSettings, takeDaily };
