// Player maps made by the agent on the player's own API key. Design: docs/mapy-graczy.md
const crypto = require("crypto");
const { S3Client, GetObjectCommand, ListObjectsV2Command, DeleteObjectCommand } = require("@aws-sdk/client-s3");
const { KMSClient, EncryptCommand } = require("@aws-sdk/client-kms");
const { SQSClient, SendMessageCommand } = require("@aws-sdk/client-sqs");
const { GetCommand, PutCommand, DeleteCommand, QueryCommand } = require("@aws-sdk/lib-dynamodb");

const MAX_MAPS = 20;
const MAX_TEXT = 2000;
const MAX_ENTRIES = 300;
// One step is one question to the model, at most 15 minutes. After this time the worker is gone.
const STEP_MS = 20 * 60 * 1000;
const DIFFICULTIES = ["easy", "medium", "hard"];
const MODELS = ["claude-opus-5-6", "claude-sonnet-5-6"];
const KEY_FORMAT = /^sk-ant-[A-Za-z0-9_-]{20,200}$/;

const defaultS3 = new S3Client({});

function defaultDeps() {
  if (!process.env.AGENT_KMS_KEY || !process.env.AGENT_QUEUE_URL) return null;
  const kms = new KMSClient({});
  const sqs = new SQSClient({});
  return {
    s3: defaultS3,
    kms,
    kmsKey: process.env.AGENT_KMS_KEY,
    queue: (job) => sqs.send(new SendMessageCommand({ QueueUrl: process.env.AGENT_QUEUE_URL, MessageBody: JSON.stringify(job) })),
  };
}

let sharedDeps;

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

const owner = (sub) => "USER#" + sub;
const mapSk = (id) => "MYMAP#" + id;
const KEY_SK = "AGENTKEY";
const LOCK_SK = "AGENTLOCK";
const draftPrefix = (sub, id) => "drafts/" + sub + "/" + id + "/";

async function getItem(ddb, table, sub, sk) {
  const result = await ddb.send(new GetCommand({ TableName: table, Key: { pk: owner(sub), sk }, ConsistentRead: true }));
  return result.Item || null;
}

async function readObject(s3, key) {
  const object = await s3.send(new GetObjectCommand({ Bucket: process.env.UPLOADS_BUCKET, Key: key }));
  return Buffer.from(await object.Body.transformToByteArray());
}

async function readJson(s3, key) {
  return JSON.parse((await readObject(s3, key)).toString("utf8"));
}

async function deletePrefix(s3, prefix) {
  for (;;) {
    const page = await s3.send(new ListObjectsV2Command({ Bucket: process.env.UPLOADS_BUCKET, Prefix: prefix }));
    const keys = (page.Contents || []).map((item) => item.Key);
    if (!keys.length) return;
    for (const key of keys) await s3.send(new DeleteObjectCommand({ Bucket: process.env.UPLOADS_BUCKET, Key: key }));
  }
}

async function ownMaps(ddb, table, sub) {
  const items = [];
  let from;
  do {
    const page = await ddb.send(new QueryCommand({
      TableName: table,
      KeyConditionExpression: "pk = :pk AND begins_with(sk, :sk)",
      ExpressionAttributeValues: { ":pk": owner(sub), ":sk": "MYMAP#" },
      ExclusiveStartKey: from,
    }));
    items.push(...(page.Items || []));
    from = page.LastEvaluatedKey;
  } while (from);
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

async function readOwned(ddb, table, sub, id) {
  const item = await getItem(ddb, table, sub, mapSk(id));
  if (!item) fail(404, "Nie ma tej mapy.");
  return item;
}

function interrupted(item) {
  return item.status === "working" && item.updatedAt + STEP_MS < Date.now();
}

function publicMap(item) {
  const stopped = interrupted(item);
  return {
    id: item.id,
    name: item.name,
    description: item.description,
    difficulty: item.difficulty,
    model: item.model,
    status: stopped ? "error" : item.status,
    error: stopped ? "Agent przerwał pracę. Ponów próbę." : item.error || "",
    version: item.version,
    attempt: item.attempt || 0,
    attempts: item.attempts || 0,
    // The whole talk: also failed attempts and answers without a new version.
    usd: item.usd || 0,
    seconds: item.seconds || 0,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

// Until the tests end only the groups from AGENT_GROUPS get in. The gateway writes groups as "[admin players]".
function allowed(claims) {
  const wanted = (process.env.AGENT_GROUPS || "").split(",").filter(Boolean);
  const own = String(claims["cognito:groups"] || "").replace(/[[\]"]/g, "").split(/[\s,]+/);
  return !wanted.length || wanted.some((group) => own.includes(group));
}

function publicKey(item) {
  return item ? { set: true, last4: item.last4, createdAt: item.createdAt } : { set: false };
}

function readText(raw) {
  const text = String(raw || "").trim();
  if (!text) fail(400, "Napisz coś do agenta.");
  if (text.length > MAX_TEXT) fail(400, "Wiadomość może mieć najwyżej " + MAX_TEXT + " znaków.");
  if (/sk-ant-/i.test(text)) fail(400, "To wygląda na klucz API. Klucz wpisuj tylko w polu na klucz.");
  return text;
}

async function saveKey(ddb, table, sub, body, deps) {
  const key = String(body.key || "").trim();
  if (!KEY_FORMAT.test(key)) fail(400, "To nie wygląda na klucz API Claude. Taki klucz zaczyna się od sk-ant-.");
  let cipher;
  try {
    const sealed = await deps.kms.send(new EncryptCommand({
      KeyId: deps.kmsKey,
      Plaintext: Buffer.from(key, "utf8"),
      EncryptionContext: { sub },
    }));
    cipher = Buffer.from(sealed.CiphertextBlob).toString("base64");
  } catch {
    // The reason stays out, because it could quote the request.
    fail(503, "Nie udało się zaszyfrować klucza. Spróbuj za chwilę.");
  }
  const item = { pk: owner(sub), sk: KEY_SK, cipher, last4: key.slice(-4), createdAt: Date.now() };
  await ddb.send(new PutCommand({ TableName: table, Item: item }));
  return publicKey(item);
}

async function deleteItem(ddb, table, sub, sk) {
  await ddb.send(new DeleteCommand({ TableName: table, Key: { pk: owner(sub), sk } }));
}

// One map at a time for a player. The lock expires by itself when the worker disappears.
async function lock(ddb, table, sub, id) {
  try {
    await ddb.send(new PutCommand({
      TableName: table,
      Item: { pk: owner(sub), sk: LOCK_SK, mapId: id, until: Date.now() + STEP_MS },
      ConditionExpression: "attribute_not_exists(pk) OR #until < :now",
      ExpressionAttributeNames: { "#until": "until" },
      ExpressionAttributeValues: { ":now": Date.now() },
    }));
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") fail(409, "Agent robi już jedną z twoich map. Poczekaj, aż skończy.");
    throw error;
  }
}

// The queue gets only the ids. The text waits in the record and the key stays where it is.
async function start(ddb, table, sub, item, deps) {
  if (!(await getItem(ddb, table, sub, KEY_SK))) fail(400, "Najpierw podaj swój klucz API.");
  await lock(ddb, table, sub, item.id);
  item.status = "working";
  item.error = "";
  item.step = (item.step || 0) + 1;
  item.updatedAt = Date.now();
  try {
    await ddb.send(new PutCommand({ TableName: table, Item: item }));
    await deps.queue({ sub, id: item.id, step: item.step });
  } catch (error) {
    item.status = "error";
    item.error = "Nie udało się uruchomić agenta. Ponów próbę.";
    await ddb.send(new PutCommand({ TableName: table, Item: item })).catch(() => {});
    await deleteItem(ddb, table, sub, LOCK_SK).catch(() => {});
  }
  return publicMap(item);
}

async function createMap(ddb, table, sub, body, deps) {
  const text = readText(body.text);
  const difficulty = String(body.difficulty || "medium");
  const model = String(body.model || MODELS[0]);
  if (!DIFFICULTIES.includes(difficulty)) fail(400, "Nieznana trudność.");
  if (!MODELS.includes(model)) fail(400, "Nieznany model.");
  if ((await ownMaps(ddb, table, sub)).length >= MAX_MAPS) fail(400, "Możesz mieć najwyżej " + MAX_MAPS + " map. Usuń którąś.");
  const id = "m-" + Date.now().toString(36) + "-" + crypto.randomBytes(4).toString("hex");
  return start(ddb, table, sub, {
    pk: owner(sub), sk: mapSk(id), id, name: "", description: text.slice(0, 120), difficulty, model,
    version: 0, pending: text, createdAt: Date.now(),
  }, deps);
}

async function sayMap(ddb, table, sub, id, body, deps) {
  const item = await readOwned(ddb, table, sub, id);
  const status = publicMap(item).status;
  if (status === "working") fail(409, "Agent jeszcze pracuje. Poczekaj, aż skończy.");
  if (body.retry) {
    if (status !== "error") fail(400, "Nie ma czego ponawiać.");
  } else {
    const text = readText(body.text);
    if ((item.entries || 0) >= MAX_ENTRIES) fail(400, "Ta rozmowa jest już za długa. Zacznij nową mapę.");
    // A message the agent has not read yet must not disappear.
    item.pending = item.pending ? (item.pending + "\n" + text).slice(0, MAX_TEXT) : text;
  }
  return start(ddb, table, sub, item, deps);
}

async function openMap(ddb, table, sub, id, deps) {
  const item = await readOwned(ddb, table, sub, id);
  const talk = item.saved ? await readJson(deps.s3, draftPrefix(sub, id) + "talk.json") : { log: [] };
  // The rest of the saved talk (messages to the model) stays on the server.
  const log = talk.log.map((entry) => ({ who: entry.who, text: entry.text, version: entry.version, usd: entry.usd, seconds: entry.seconds }));
  if (item.pending) log.push({ who: "player", text: item.pending, version: item.version });
  return { map: publicMap(item), log };
}

async function previewMap(ddb, table, sub, id, deps) {
  const item = await readOwned(ddb, table, sub, id);
  if (!item.version) fail(404, "Ta mapa nie ma jeszcze wersji.");
  const folder = draftPrefix(sub, id) + "versions/" + item.version + "/";
  const [map, catalog, logic] = await Promise.all(["map.json", "catalog.json", "logic.json"].map((name) => readJson(deps.s3, folder + name)));
  const zone = map.buildZones[0];
  const at = (point) => ({ x: point.x - zone.x, y: point.y - zone.y });
  return {
    version: item.version,
    name: catalog.displayName,
    // Both players have the same field, so one is enough.
    field: {
      rows: map.tiles.slice(zone.y, zone.y + zone.height).map((row) => row.slice(zone.x, zone.x + zone.width)),
      portal: at(map.starts[0]),
      spawn: at(map.waveSpawns[0]),
      path: map.paths[0].tiles.map(at),
    },
    lives: logic.lives.start,
    gold: logic.economy.startingGold,
    towers: catalog.buildings.filter((kind) => kind.role === "tower").map((kind) => ({
      id: kind.id, label: kind.label, cost: kind.cost, damage: kind.damage, range: kind.range, attackPeriod: kind.attackPeriod, attackType: kind.attackType,
    })),
    monsters: catalog.units.filter((kind) => kind.role === "wave").map((kind) => ({
      id: kind.id, label: kind.label, hp: kind.hp, bounty: kind.bounty, armorType: kind.armorType,
    })),
    waves: logic.waves.list,
  };
}

async function deleteMap(ddb, table, sub, id, deps) {
  const item = await readOwned(ddb, table, sub, id);
  if (publicMap(item).status === "working") fail(409, "Agent jeszcze pracuje. Poczekaj, aż skończy.");
  await deleteItem(ddb, table, sub, item.sk);
  await deletePrefix(deps.s3, draftPrefix(sub, id));
  return { deleted: true };
}

// The end of an account: the key first, then maps and talks.
async function releaseMyMaps(ddb, table, sub, s3) {
  await deleteItem(ddb, table, sub, KEY_SK);
  await deleteItem(ddb, table, sub, LOCK_SK);
  const items = await ownMaps(ddb, table, sub);
  for (const item of items) {
    await deleteItem(ddb, table, sub, item.sk);
    await deletePrefix(s3 || defaultS3, draftPrefix(sub, item.id));
  }
}

async function handleMyMaps(event, ddb, table, claims, body, reply, injected) {
  const method = event.requestContext?.http?.method || "GET";
  const path = (event.rawPath || "/").replace(/\/+$/, "") || "/";
  if (!claims || !claims.sub) return reply(401, { error: "Wymagane logowanie." });
  if (!injected && sharedDeps === undefined) sharedDeps = defaultDeps();
  const deps = injected || sharedDeps;
  if (!deps) return reply(503, { error: "Mapy graczy są jeszcze wyłączone." });
  if (!allowed(claims)) return reply(403, { error: "Mapy graczy są na razie w testach." });
  const sub = claims.sub;

  if (method === "GET" && path === "/api/agent/key") return reply(200, { key: publicKey(await getItem(ddb, table, sub, KEY_SK)) });
  if (method === "POST" && path === "/api/agent/key") return reply(200, { key: await saveKey(ddb, table, sub, body, deps) });
  if (method === "POST" && path === "/api/agent/key/delete") {
    await deleteItem(ddb, table, sub, KEY_SK);
    return reply(200, { key: publicKey(null) });
  }
  if (method === "GET" && path === "/api/my-maps") return reply(200, { maps: (await ownMaps(ddb, table, sub)).map(publicMap) });
  if (method === "POST" && path === "/api/my-maps") return reply(200, { map: await createMap(ddb, table, sub, body, deps) });

  const match = path.match(/^\/api\/my-maps\/([^/]+)(?:\/(messages|preview|delete))?$/);
  if (match) {
    const id = decodeURIComponent(match[1]);
    if (method === "GET" && !match[2]) return reply(200, await openMap(ddb, table, sub, id, deps));
    if (method === "GET" && match[2] === "preview") return reply(200, await previewMap(ddb, table, sub, id, deps));
    if (method === "POST" && match[2] === "messages") return reply(200, { map: await sayMap(ddb, table, sub, id, body, deps) });
    if (method === "POST" && match[2] === "delete") return reply(200, await deleteMap(ddb, table, sub, id, deps));
  }
  return reply(400, { error: "Nieznana ścieżka." });
}

module.exports = { KEY_SK, LOCK_SK, MODELS, STEP_MS, deletePrefix, draftPrefix, handleMyMaps, mapSk, owner, releaseMyMaps };
