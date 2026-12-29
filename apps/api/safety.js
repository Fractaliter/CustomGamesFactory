// What the app stores ask of every game with texts and maps of players: masking of obscene words and reports to the admin.
// Blocking a player is a matter of the client, which hides that player's texts and rooms.
const { PutCommand, QueryCommand, UpdateCommand } = require("@aws-sdk/lib-dynamodb");

const PK = "REPORTS";
const KEEP_SEC = 365 * 24 * 3600;
const A_DAY = 20;
const CLOSED = 100;
const CHAT_GAP_MS = 700;
const KINDS = ["chat", "player", "room", "map"];
const REASONS = ["insult", "sex", "hate", "cheat", "spam", "other"];

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

// Only whole words, so that a harmless word with the same letters inside stays as it is.
const FRONT = "(?:za|wy|po|od|na|roz|prze|przy|pod|do|nie|u|s|z|w|o)?";
const STEMS = "(?:kurw|kurew|skurw|chuj|huj|pierdol|pierdal|pierdziel|jeba|jebi|jebn|jebc|jebu|pizd|cwel|spierd)";
const ENGLISH = "(?:mother|bull)?(?:fuck|shit|cunt|nigg|fagg|bitch|whore)";
const EXACT = "(?:cipa|cipy|cipe|cipo|dziwka|dziwko|dziwki|suka|suko|slut|sluts|retard|retards|kike|faggot)";
const BAD = new RegExp("^(?:" + FRONT + STEMS + ".*|" + ENGLISH + ".*|" + EXACT + ")$");
const LETTERS = { ł: "l", 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", "@": "a", $: "s" };

function isBad(word) {
  // Without its Polish letter this one is a part of a bicycle.
  if (/^pedał(y|em|a|ów|owi)?$/i.test(word)) return true;
  const plain = [...word.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")].map((letter) => LETTERS[letter] || letter).join("");
  // kurwaaa, k.u.r.w.a
  return BAD.test(plain) || BAD.test(plain.replace(/(.)\1+/g, "$1")) || BAD.test(plain.replace(/[^a-z]/g, ""));
}

const WORD = /[\p{L}\p{N}@$]+(?:[.*_-][\p{L}\p{N}@$]+)*/gu;

function clean(text) {
  return String(text || "").replace(WORD, (word) => {
    if (isBad(word)) return word[0] + "***";
    return word.split(/([.*_-])/).map((part) => (part.length > 2 && isBad(part) ? part[0] + "***" : part)).join("");
  });
}

const isClean = (text) => clean(text) === String(text || "");

// One line of chat at a time. A program that writes without a break would push out what people said.
async function notTooFast(ddb, table, sub, now = Date.now()) {
  try {
    await ddb.send(new PutCommand({
      TableName: table,
      Item: { pk: "USER#" + sub, sk: "SAID", said: now, expiresAt: Math.floor(now / 1000) + 3600 },
      ConditionExpression: "attribute_not_exists(said) OR said < :before",
      ExpressionAttributeValues: { ":before": now - CHAT_GAP_MS },
    }));
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") fail(400, "Za szybko. Poczekaj chwilę.");
    throw error;
  }
}

async function sendReport(ddb, table, claims, name, body) {
  const kind = String(body.kind || "");
  const reason = String(body.reason || "");
  if (!KINDS.includes(kind) || !REASONS.includes(reason)) fail(400, "Nieznany rodzaj zgłoszenia.");
  const cut = (value, most) => String(value || "").trim().slice(0, most);
  const what = { who: cut(body.who, 40), text: cut(body.text, 200), place: cut(body.place, 80), mapId: cut(body.mapId, 80), note: cut(body.note, 300) };
  if (!what.who && !what.mapId && !what.place) fail(400, "Nie wiadomo, czego dotyczy zgłoszenie.");
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  try {
    await ddb.send(new UpdateCommand({
      TableName: table,
      Key: { pk: "USER#" + claims.sub, sk: "REPORTED#" + day },
      UpdateExpression: "ADD made :one SET expiresAt = :end",
      ConditionExpression: "attribute_not_exists(made) OR made < :most",
      ExpressionAttributeValues: { ":one": 1, ":most": A_DAY, ":end": Math.floor(now / 1000) + 2 * 24 * 3600 },
    }));
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") fail(400, "To już dziś " + A_DAY + " zgłoszeń. Napisz do nas e-mail.");
    throw error;
  }
  const id = String(now).padStart(16, "0") + "-" + Math.random().toString(36).slice(2, 8);
  await ddb.send(new PutCommand({
    TableName: table,
    Item: { pk: PK, sk: id, id, kind, reason, ...what, by: name, bySub: claims.sub, at: now, open: true, expiresAt: Math.floor(now / 1000) + KEEP_SEC },
  }));
  return { sent: true };
}

// Every open report, and the newest of the closed ones.
async function listReports(ddb, table) {
  const items = [];
  let from;
  do {
    const page = await ddb.send(new QueryCommand({
      TableName: table,
      KeyConditionExpression: "pk = :pk",
      ExpressionAttributeValues: { ":pk": PK },
      ScanIndexForward: false,
      ...(from ? { ExclusiveStartKey: from } : {}),
    }));
    items.push(...(page.Items || []));
    from = page.LastEvaluatedKey;
  } while (from);
  let closed = 0;
  return items.filter((item) => item.open !== false || (closed += 1) <= CLOSED).map(({ id, kind, reason, who, text, place, mapId, note, by, at, open }) => ({ id, kind, reason, who, text, place, mapId, note, by, at, open: open !== false }));
}

async function closeReport(ddb, table, id) {
  try {
    await ddb.send(new UpdateCommand({
      TableName: table,
      Key: { pk: PK, sk: id },
      UpdateExpression: "SET #open = :no",
      ConditionExpression: "attribute_exists(pk)",
      ExpressionAttributeNames: { "#open": "open" },
      ExpressionAttributeValues: { ":no": false },
    }));
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") fail(400, "Nie ma takiego zgłoszenia.");
    throw error;
  }
}

module.exports = { clean, closeReport, isClean, listReports, notTooFast, sendReport };
