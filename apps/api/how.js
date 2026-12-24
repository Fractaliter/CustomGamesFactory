// "Jak grać" for official maps: the agent writes it on the admin's own key, the admin reads it, and only then players see it.
// Maps of players get theirs from the agent with every version, see apps/agent/worker.js.
const { DeleteCommand, GetCommand, PutCommand, UpdateCommand } = require("@aws-sdk/lib-dynamodb");
const { KEY_SK, MODELS, STEP_MS, agentDeps, getItem, howSk, owner, ownItems } = require("./my-maps");

const MAX_HOW = 1000;

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

const stopped = (item) => item.status === "working" && item.updatedAt + STEP_MS < Date.now();

// The state of the instruction of one map, for the panel.
function adminHow(map, draft) {
  return {
    text: map.how || "",
    // The pack has changed since the text was written.
    old: Boolean(map.how && map.howHash !== map.hash),
    status: !draft ? "" : stopped(draft) ? "error" : draft.status,
    draft: draft && draft.status === "ready" && draft.hash === map.hash ? draft.how : "",
    error: !draft ? "" : stopped(draft) ? "Agent przerwał pracę. Ponów próbę." : draft.error || "",
    usd: (draft && draft.usd) || 0,
  };
}

async function readDrafts(ddb, table, sub) {
  return new Map((await ownItems(ddb, table, sub, howSk(""))).map((item) => [item.sk.slice(howSk("").length), item]));
}

async function officialMap(ddb, table, id) {
  const map = (await ddb.send(new GetCommand({ TableName: table, Key: { pk: "MAP#" + id, sk: "META" }, ConsistentRead: true }))).Item;
  if (!map || !map.official || !map.hash) fail(400, "Nie ma takiej mapy.");
  return map;
}

async function askHow(ddb, table, sub, id, injected) {
  const deps = injected || agentDeps();
  if (!deps) fail(503, "Agent jest jeszcze wyłączony.");
  const map = await officialMap(ddb, table, id);
  if (!(await getItem(ddb, table, sub, KEY_SK))) fail(400, "Najpierw podaj swój klucz API na stronie Moje mapy.");
  const now = Date.now();
  const before = await getItem(ddb, table, sub, howSk(id));
  const item = { pk: owner(sub), sk: howSk(id), id, hash: map.hash, model: MODELS[0], status: "working", step: ((before && before.step) || 0) + 1, updatedAt: now };
  try {
    // Two clicks must not pay twice.
    await ddb.send(new PutCommand({
      TableName: table, Item: item,
      ConditionExpression: "attribute_not_exists(pk) OR updatedAt < :old OR #status = :ready OR #status = :error",
      ExpressionAttributeNames: { "#status": "status" },
      ExpressionAttributeValues: { ":old": now - STEP_MS, ":ready": "ready", ":error": "error" },
    }));
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") fail(409, "Agent pisze już tę instrukcję.");
    throw error;
  }
  try {
    await deps.queue({ sub, how: id, step: item.step });
  } catch {
    await ddb.send(new PutCommand({ TableName: table, Item: { ...item, status: "error", error: "Nie udało się uruchomić agenta. Ponów próbę." } }));
  }
}

async function saveHow(ddb, table, sub, id, raw) {
  const text = String(raw || "").replace(/\r\n/g, "\n").trim();
  if (!text) fail(400, "Instrukcja jest pusta.");
  if (text.length > MAX_HOW) fail(400, "Instrukcja może mieć najwyżej " + MAX_HOW + " znaków.");
  const map = await officialMap(ddb, table, id);
  await ddb.send(new UpdateCommand({
    TableName: table, Key: { pk: "MAP#" + id, sk: "META" },
    UpdateExpression: "SET how = :how, howHash = :hash",
    ConditionExpression: "attribute_exists(pk)",
    ExpressionAttributeValues: { ":how": text, ":hash": map.hash },
  }));
  await ddb.send(new DeleteCommand({ TableName: table, Key: { pk: owner(sub), sk: howSk(id) } }));
}

module.exports = { MAX_HOW, adminHow, askHow, readDrafts, saveHow };
