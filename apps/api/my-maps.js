// Player maps made by the agent on the player's own API key. Design: docs/mapy-graczy.md
const crypto = require("crypto");
const { S3Client, GetObjectCommand, ListObjectsV2Command, DeleteObjectCommand, CopyObjectCommand } = require("@aws-sdk/client-s3");
const { KMSClient, EncryptCommand } = require("@aws-sdk/client-kms");
const { SQSClient, SendMessageCommand } = require("@aws-sdk/client-sqs");
const { GetCommand, PutCommand, DeleteCommand, QueryCommand } = require("@aws-sdk/lib-dynamodb");

const { readSettings } = require("./credits");
const { isClean } = require("./safety");
const { MAX_WORKING, TRIPO_COST, checkOrder, modelSk, orderForMap, publicModel } = require("./models");

const MAX_MAPS = 20;
const MAX_TEXT = 2000;
const MAX_ENTRIES = 300;
// One step is one question to the model, at most 15 minutes. After this time the worker is gone.
const STEP_MS = 20 * 60 * 1000;
// td: Tower Defense from data. script: a game with its own rules. board: a board game. The last two are only for admins for now.
const KINDS = ["td", "script", "board"];
const DIFFICULTIES = ["easy", "medium", "hard"];
const MODELS = ["claude-opus-5-6", "claude-sonnet-5-6"];
// More than an account can hold. The player has no limit of models to choose from.
const MAX_IDS = 200;
// Pictures of the author that a board game may use.
const MAX_PICTURES = 30;
const MAX_PUBLISHED_A_DAY = 3;
const PACKS_URL = "https://dcebka9tigz8y.cloudfront.net";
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

function agentDeps() {
  if (sharedDeps === undefined) sharedDeps = defaultDeps();
  return sharedDeps;
}

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

const owner = (sub) => "USER#" + sub;
const mapSk = (id) => "MYMAP#" + id;
// Which version the author has played and which one is public. The worker rewrites the map record, so this stays apart.
const pubSk = (id) => "MYPUB#" + id;
// The instruction of an official map that waits for the approval of this admin.
const howSk = (id) => "HOW#" + id;
const testId = (id) => id + "-test";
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

async function ownItems(ddb, table, sub, prefix) {
  const items = [];
  let from;
  do {
    const page = await ddb.send(new QueryCommand({
      TableName: table,
      KeyConditionExpression: "pk = :pk AND begins_with(sk, :sk)",
      ExpressionAttributeValues: { ":pk": owner(sub), ":sk": prefix },
      ExclusiveStartKey: from,
    }));
    items.push(...(page.Items || []));
    from = page.LastEvaluatedKey;
  } while (from);
  return items;
}

async function ownMaps(ddb, table, sub) {
  return (await ownItems(ddb, table, sub, "MYMAP#")).sort((a, b) => b.createdAt - a.createdAt);
}

async function listMaps(ddb, table, sub) {
  const [maps, states] = await Promise.all([ownMaps(ddb, table, sub), ownItems(ddb, table, sub, "MYPUB#")]);
  const byId = new Map(states.map((state) => [state.sk.slice("MYPUB#".length), state]));
  return maps.map((item) => publicMap(item, byId.get(item.id)));
}

async function readOwned(ddb, table, sub, id) {
  const item = await getItem(ddb, table, sub, mapSk(id));
  if (!item) fail(404, "Nie ma tej mapy.");
  return item;
}

const hasHow = (item) => Boolean(item.how && item.howVersion === item.version);

function interrupted(item) {
  return item.status === "working" && item.updatedAt + STEP_MS < Date.now();
}

function publicMap(item, state) {
  const stopped = interrupted(item);
  return {
    id: item.id,
    name: item.name,
    description: item.description,
    kind: item.kind || "td",
    // The agent asked a question and waits for the answer of the player.
    asking: Boolean(item.asking),
    // The instruction for players of this version. A version without it cannot be published.
    how: hasHow(item) ? item.how : "",
    writing: Boolean(item.writing && item.status === "working"),
    difficulty: item.difficulty,
    model: item.model,
    // Names of the player's own models of buildings and towers, and whether the official ones may be used too.
    pictures: (item.pictures || []).map((picture) => picture.name),
    looks: item.looks ? { official: item.looks.official, own: item.looks.own.map((look) => look.name), fresh: item.looks.fresh || 0 } : null,
    status: stopped ? "error" : item.status,
    error: stopped ? "Agent przerwał pracę. Ponów próbę." : item.error || "",
    version: item.version,
    attempt: item.attempt || 0,
    attempts: item.attempts || 0,
    // Only the new models are being put in, without the agent.
    dressing: Boolean(item.dressing),
    // The whole talk: also failed attempts and answers without a new version.
    usd: item.usd || 0,
    seconds: item.seconds || 0,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    // Version numbers, 0 when there is none.
    played: state && state.test && state.test.played ? state.test.version : 0,
    published: state && state.live ? state.live.version : 0,
  };
}

// The gateway writes groups as "[admin players]".
function groupsOf(claims) {
  return String(claims["cognito:groups"] || "").replace(/[[\]"]/g, "").split(/[\s,]+/);
}

// Until the tests end only the groups from AGENT_GROUPS get in.
function allowed(claims) {
  const wanted = (process.env.AGENT_GROUPS || "").split(",").filter(Boolean);
  const own = groupsOf(claims);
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
async function start(ddb, table, sub, item, deps, locked) {
  if (!locked) {
    if (!(await getItem(ddb, table, sub, KEY_SK))) fail(400, "Najpierw podaj swój klucz API.");
    await lock(ddb, table, sub, item.id);
  }
  item.status = "working";
  item.error = "";
  item.asking = false;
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

// What the player has chosen for buildings and towers. The files stay where they are, the worker makes copies fit for the game.
async function readLooks(ddb, table, sub, raw, admin) {
  if (!raw || typeof raw !== "object") return null;
  const official = raw.official !== false;
  const ids = Array.isArray(raw.own) ? [...new Set(raw.own.map(String))] : [];
  // How many new models the agent may propose. Nothing is ordered before the player agrees to the plan.
  const fresh = raw.fresh === undefined ? 0 : Number(raw.fresh);
  if (!Number.isInteger(fresh) || fresh < 0) fail(400, "Podaj, ile nowych modeli zrobić.");
  if (!ids.length && !fresh) {
    if (!official) fail(400, "Wybierz choć jeden własny model albo zaznacz oficjalne.");
    return null;
  }
  if (fresh) await checkOrder(ddb, table, sub, fresh, admin);
  if (ids.length > MAX_IDS) fail(400, "Zła lista modeli.");
  const found = await Promise.all(ids.map(async (id) => {
    const made = await getItem(ddb, table, sub, "MODEL#" + id);
    return { made, sent: made ? null : await getItem(ddb, table, sub, "RES#" + id) };
  }));
  const own = [];
  for (const { made, sent } of found) {
    const model = made || sent;
    if (!model || model.status !== "ready" || (sent && sent.kind !== "3d")) fail(400, "Nie ma gotowego modelu, który został wybrany. Odśwież stronę.");
    if (model.kind === "unit") fail(400, "„" + model.name + "” to postać. Do map można na razie dodać budynki i wieże.");
    // The agent and the script know a model by a short name.
    own.push({ ref: "moj-" + (own.length + 1), name: String(model.name).replace(/\s+/g, " ").trim().slice(0, 48), kind: made ? model.kind || "" : "", file: made ? model.file : model.s3Key });
  }
  return { official, own, ...(fresh ? { fresh } : {}) };
}

// Pictures uploaded by the player, for pieces and boards of the new game. The worker makes copies fit for the game.
async function readPictures(ddb, table, sub, raw) {
  const ids = Array.isArray(raw) ? [...new Set(raw.map(String))] : [];
  if (ids.length > MAX_PICTURES) fail(400, "Gra może mieć najwyżej " + MAX_PICTURES + " obrazków.");
  const found = await Promise.all(ids.map((id) => getItem(ddb, table, sub, "RES#" + id)));
  if (found.some((item) => !item || item.status !== "ready" || item.kind !== "2d")) fail(400, "Nie ma obrazka, który został wybrany. Odśwież stronę.");
  return found.map((item, index) => ({ ref: "obraz-" + (index + 1), name: String(item.name).replace(/\s+/g, " ").trim().slice(0, 48), file: item.s3Key }));
}

async function createMap(ddb, table, sub, body, deps, admin) {
  const text = readText(body.text);
  const difficulty = String(body.difficulty || "medium");
  const model = String(body.model || MODELS[0]);
  const kind = String(body.kind || "td");
  if (!KINDS.includes(kind)) fail(400, "Nieznany rodzaj gry.");
  if (kind === "board" && !admin) fail(403, "Planszówki robi na razie tylko administrator.");
  if (kind === "script" && !admin) fail(403, "Gry z własnymi zasadami robi na razie tylko administrator.");
  if (!DIFFICULTIES.includes(difficulty)) fail(400, "Nieznana trudność.");
  if (!MODELS.includes(model)) fail(400, "Nieznany model.");
  const looks = kind === "script" ? await readLooks(ddb, table, sub, body.looks, admin) : null;
  const pictures = kind === "board" ? await readPictures(ddb, table, sub, body.pictures) : [];
  if ((await ownMaps(ddb, table, sub)).length >= MAX_MAPS) fail(400, "Możesz mieć najwyżej " + MAX_MAPS + " map. Usuń którąś.");
  const id = "m-" + Date.now().toString(36) + "-" + crypto.randomBytes(4).toString("hex");
  return start(ddb, table, sub, {
    pk: owner(sub), sk: mapSk(id), id, name: "", description: text.split("\n\n")[0].slice(0, 120), kind, difficulty, model,
    version: 0, pending: text, createdAt: Date.now(), ...(looks ? { looks } : {}), ...(pictures.length ? { pictures } : {}),
  }, deps);
}

// The player agrees to the plan together with its new models. All of them are paid now, so the work does not stop halfway.
async function orderModels(ddb, table, sub, item, body, deps, admin) {
  const wanted = [...new Set(body.order.map(String))];
  if (!wanted.length) return;
  if (!item.asking || !item.saved) fail(409, "Ten plan jest już nieaktualny. Odśwież stronę.");
  // Only what the agent has proposed. The browser names the models but does not describe them.
  const talk = await readJson(deps.s3, draftPrefix(sub, item.id) + "talk.json");
  const offered = ((talk.log.at(-1) || {}).orders || []).filter((order) => wanted.includes(order.id));
  const orders = item.orders || [];
  if (offered.length !== wanted.length || orders.length + offered.length > ((item.looks || {}).fresh || 0)) fail(409, "Ten plan jest już nieaktualny. Odśwież stronę.");
  const price = await checkOrder(ddb, table, sub, offered.length, admin);
  // The price seen on the screen. A change made in the meantime must not surprise anyone.
  if (price && Number(body.price) !== price * offered.length) fail(409, "Cena się zmieniła. Odśwież stronę.");
  item.orders = orders;
  for (const order of offered) {
    const before = orders.at(-MAX_WORKING);
    const model = await orderForMap(ddb, table, sub, order, item.id, before && before.id, price, deps.models);
    orders.push({ ref: order.id, id: model.id, name: order.name, kind: order.kind });
    // Kept at once, so nothing paid gets lost when the next one fails.
    await ddb.send(new PutCommand({ TableName: table, Item: item }));
  }
}

async function sayMap(ddb, table, sub, id, body, deps, admin) {
  if (Array.isArray(body.order) && body.order.length) return agree(ddb, table, sub, id, body, deps, admin);
  return say(ddb, table, sub, await readOwned(ddb, table, sub, id), body, deps);
}

// The lock comes first: two clicks must not order twice.
async function agree(ddb, table, sub, id, body, deps, admin) {
  readText(body.text);
  await readOwned(ddb, table, sub, id);
  if (!(await getItem(ddb, table, sub, KEY_SK))) fail(400, "Najpierw podaj swój klucz API.");
  await lock(ddb, table, sub, id);
  try {
    const item = await readOwned(ddb, table, sub, id);
    // Everything that could stop the message must stop it before anything is paid.
    if ((item.entries || 0) >= MAX_ENTRIES) fail(400, "Ta rozmowa jest już za długa. Zacznij nową mapę.");
    await orderModels(ddb, table, sub, item, body, deps, admin);
    return await say(ddb, table, sub, item, body, deps, true);
  } catch (error) {
    await deleteItem(ddb, table, sub, LOCK_SK);
    throw error;
  }
}

async function say(ddb, table, sub, item, body, deps, locked) {
  const status = publicMap(item).status;
  if (status === "working") fail(409, "Agent jeszcze pracuje. Poczekaj, aż skończy.");
  if (body.retry) {
    // A map made before there were instructions gets one this way.
    const missing = status === "ready" && item.version > 0 && !item.asking && !hasHow(item);
    if (status !== "error" && !missing) fail(400, "Nie ma czego ponawiać.");
    if (missing) item.writing = true;
  } else {
    const text = readText(body.text);
    if ((item.entries || 0) >= MAX_ENTRIES) fail(400, "Ta rozmowa jest już za długa. Zacznij nową mapę.");
    delete item.writing;
    delete item.dressing;
    // A message the agent has not read yet must not disappear.
    item.pending = item.pending ? (item.pending + "\n" + text).slice(0, MAX_TEXT) : text;
  }
  return start(ddb, table, sub, item, deps, locked);
}

async function openMap(ddb, table, sub, id, deps, admin) {
  const item = await readOwned(ddb, table, sub, id);
  const talk = item.saved ? await readJson(deps.s3, draftPrefix(sub, id) + "talk.json") : { log: [] };
  // The rest of the saved talk (messages to the model) stays on the server.
  const log = talk.log.map((entry) => ({ who: entry.who, text: entry.text, version: entry.version, usd: entry.usd, seconds: entry.seconds, looks: entry.looks, models: entry.models, orders: entry.orders }));
  if (item.pending) log.push({ who: "player", text: item.pending, version: item.version });
  const map = publicMap(item, await getItem(ddb, table, sub, pubSk(id)));
  if (map.looks && map.looks.fresh) {
    // For the button that agrees to the plan: what one model costs, and in whose credits.
    map.looks.price = admin ? TRIPO_COST : (await readSettings(ddb, table)).price;
    map.looks.tripo = admin;
    map.orders = await Promise.all((item.orders || []).map(async (order) => {
      const model = await getItem(ddb, table, sub, modelSk(order.id));
      const { status, progress, error } = model ? publicModel(model) : { status: "error", progress: 0, error: "Tego modelu już nie ma." };
      return { name: order.name, status, progress, error };
    }));
  }
  return { map, log };
}

// A game with its own rules: the ground with roads and places, and who takes part.
function previewGame(map, catalog, logic) {
  const at = (point) => ({ x: point.px / 1000, y: point.py / 1000 });
  const always = new Set(["hero", "summon", "nexus", "prop"]);
  return {
    kind: "script",
    name: catalog.displayName,
    field: {
      rows: map.tiles,
      roads: map.roads.map((road) => road.points.map(at)),
      points: map.points.map((point) => ({ id: point.id, ...at(point) })),
      buildings: map.structures.map(at),
      starts: map.starts.map((start) => ({ x: start.x + 0.5, y: start.y + 0.5 })),
    },
    players: map.starts.length,
    gold: logic.startGold,
    units: [...catalog.units, ...catalog.buildings].filter((unit) => !always.has(unit.role)).map((unit) => ({
      name: unit.name, role: unit.role, hp: unit.hp, damage: unit.damage, attackMs: unit.attackMs, range: unit.range / 1000,
    })),
  };
}

// The same for a new version of a map seen from above, whose pack counts in tiles and seconds.
function previewClassic(map, catalog, logic) {
  const at = (point) => ({ x: point.x + 0.5, y: point.y + 0.5 });
  const kinds = new Map([...catalog.units, ...catalog.buildings].map((unit) => [unit.id, unit]));
  return {
    kind: "script",
    name: catalog.displayName,
    field: {
      rows: map.tiles,
      roads: (map.paths || []).map((path) => path.tiles.map(at)),
      points: (map.mines || []).map((mine, index) => ({ id: "mine-" + (index + 1), ...at(mine) })),
      buildings: map.placements.filter((place) => place.start && !(kinds.get(place.unit) || {}).mobile).map(at),
      starts: map.starts.map(at),
    },
    players: map.starts.length,
    gold: logic.economy.startingGold,
    units: [...kinds.values()].filter((unit) => unit.role !== "resource").map((unit) => ({
      name: unit.label, role: unit.role, hp: unit.hp, damage: unit.damage, attackMs: Math.round(unit.attackPeriod * 1000), range: unit.range,
    })),
  };
}

async function previewMap(ddb, table, sub, id, deps) {
  const item = await readOwned(ddb, table, sub, id);
  if (!item.version) fail(404, "Ta mapa nie ma jeszcze wersji.");
  const folder = draftPrefix(sub, id) + "versions/" + item.version + "/";
  if (item.kind === "board") {
    const [info, script, picture] = await Promise.all([readJson(deps.s3, folder + "board.json"), readObject(deps.s3, folder + "script.luau"), readObject(deps.s3, folder + "preview.png")]);
    // The draft is private, so its picture comes with the answer.
    return { kind: "board", version: item.version, name: info.name, about: info.about, how: info.how, minPlayers: info.minPlayers, maxPlayers: info.maxPlayers, script: script.toString("utf8"), picture: "data:image/png;base64," + picture.toString("base64") };
  }
  const [map, catalog, logic] = await Promise.all(["map.json", "catalog.json", "logic.json"].map((name) => readJson(deps.s3, folder + name)));
  if (item.kind === "script") return { ...(map.roads ? previewGame : previewClassic)(map, catalog, logic), version: item.version, script: (await readObject(deps.s3, folder + logic.script)).toString("utf8") };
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
    towers: towerTree(catalog.buildings).map(({ kind, stage }) => ({
      stage, id: kind.id, label: kind.label, cost: kind.cost, damage: kind.damage, range: kind.range, attackPeriod: kind.attackPeriod, attackType: kind.attackType,
    })),
    monsters: catalog.units.filter((kind) => kind.role === "wave").map((kind) => ({
      id: kind.id, label: kind.label, hp: kind.hp, bounty: kind.bounty, armorType: kind.armorType,
    })),
    waves: logic.waves.list,
  };
}

// Each tower with its upgrades right after it.
function towerTree(buildings) {
  const towers = buildings.filter((kind) => kind.role === "tower");
  const upgrades = new Set(towers.flatMap((kind) => kind.upgrades || []));
  const from = (kind, stage) => [{ kind, stage }, ...(kind.upgrades || []).flatMap((id) => towers.filter((one) => one.id === id && stage < 3).flatMap((one) => from(one, stage + 1)))];
  return towers.filter((kind) => !upgrades.has(kind.id)).flatMap((kind) => from(kind, 0));
}

// Clients download a pack by its hash. A tested draft lies there too, but nobody else gets the address.
async function copyPack(s3, sub, item) {
  const folder = draftPrefix(sub, item.id) + "versions/" + item.version + "/";
  const manifest = await readJson(s3, folder + "manifest.json");
  if (!/^[0-9a-f]{64}$/.test(manifest.hash || "")) fail(500, "Paczka tej wersji jest uszkodzona.");
  const page = await s3.send(new ListObjectsV2Command({ Bucket: process.env.UPLOADS_BUCKET, Prefix: folder }));
  await Promise.all((page.Contents || []).map(({ Key }) => s3.send(new CopyObjectCommand({
    Bucket: process.env.PACKS_BUCKET,
    Key: manifest.hash + "/" + Key.slice(folder.length),
    CopySource: process.env.UPLOADS_BUCKET + "/" + Key.split("/").map(encodeURIComponent).join("/"),
    MetadataDirective: "REPLACE",
    TaggingDirective: "REPLACE",
    ContentType: Key.endsWith(".png") ? "image/png" : Key.endsWith(".json") ? "application/json" : Key.endsWith(".luau") ? "text/plain; charset=utf-8" : "application/octet-stream",
    CacheControl: "public, max-age=31536000, immutable",
  }))));
  return manifest;
}

function mapRecord(item, manifest, sub, author, id) {
  return {
    pk: "MAP#" + id, sk: "META", id, ownerSub: sub, author, official: false, listed: false,
    name: String(item.name || manifest.displayName).slice(0, 40),
    view: manifest.view, kind: manifest.kind, game: item.kind || "td", players: manifest.players, hash: manifest.hash, bytes: manifest.bytes,
    ...(manifest.kind === "board" ? { minPlayers: manifest.minPlayers } : {}),
    previewUrl: PACKS_URL + "/" + manifest.hash + "/preview.png", fileName: "manifest.json",
    how: hasHow(item) ? item.how : "", howHash: manifest.hash, version: item.version, usd: item.usd || 0, seconds: item.seconds || 0, createdAt: Date.now(),
  };
}

// The author gets a private map, on which only they can open a room.
async function testMap(ddb, table, sub, id, author, deps) {
  const item = await readOwned(ddb, table, sub, id);
  if (!item.version) fail(400, "Ta mapa nie ma jeszcze wersji.");
  const manifest = await copyPack(deps.s3, sub, item);
  const record = mapRecord(item, manifest, sub, author, testId(id));
  await ddb.send(new PutCommand({ TableName: table, Item: record }));
  const state = (await getItem(ddb, table, sub, pubSk(id))) || { pk: owner(sub), sk: pubSk(id) };
  const played = Boolean(state.test && state.test.hash === manifest.hash && state.test.played);
  state.test = { version: item.version, hash: manifest.hash, played };
  await ddb.send(new PutCommand({ TableName: table, Item: state }));
  return { id: record.id, name: record.name, view: record.view, players: record.players, minPlayers: record.minPlayers, hash: record.hash, how: record.how };
}

// A board game needs no room for a trial: the author plays it with the computer and the client says that it has started.
async function playedMap(ddb, table, sub, id, body) {
  const item = await readOwned(ddb, table, sub, id);
  if (item.kind !== "board") fail(400, "Tę mapę sprawdza się w pokoju.");
  await markPlayed(ddb, table, sub, testId(id), String(body.hash || ""));
  return publicMap(item, await getItem(ddb, table, sub, pubSk(id)));
}

// Called when the author starts a match on the private map.
async function markPlayed(ddb, table, sub, mapId, hash) {
  const state = await getItem(ddb, table, sub, pubSk(mapId.slice(0, -"-test".length)));
  if (!state || !state.test || state.test.hash !== hash || state.test.played) return;
  state.test.played = true;
  await ddb.send(new PutCommand({ TableName: table, Item: state }));
}

// The pack was checked by the validator and the bot when the agent made it, and nobody can change a draft since then.
async function publishMap(ddb, table, sub, id, author, deps) {
  const item = await readOwned(ddb, table, sub, id);
  const state = await getItem(ddb, table, sub, pubSk(id));
  if (!item.version || !state || !state.test || !state.test.played || state.test.version !== item.version) {
    fail(400, "Najpierw zagraj tę wersję w kliencie.");
  }
  if (!hasHow(item)) fail(400, "Ta wersja nie ma jeszcze instrukcji „Jak grać”. Najpierw niech agent ją napisze.");
  if (state.live && state.live.hash === state.test.hash) fail(400, "Ta wersja jest już opublikowana.");
  if (!isClean(item.name)) fail(400, "Nazwa mapy zawiera niedozwolone słowo.");
  const day = new Date().toISOString().slice(0, 10);
  const count = await getItem(ddb, table, sub, "PUBLISHED");
  const today = count && count.day === day ? count.count : 0;
  if (today >= MAX_PUBLISHED_A_DAY) fail(400, "Dziś opublikowałeś już " + MAX_PUBLISHED_A_DAY + " wersje. Spróbuj jutro.");
  const manifest = await copyPack(deps.s3, sub, item);
  const at = Date.now();
  await ddb.send(new PutCommand({
    TableName: table,
    Item: { ...mapRecord(item, manifest, sub, author, id), listed: true, gsi1pk: "PLAYERMAPS", gsi1sk: String(at).padStart(16, "0") + "#" + id },
  }));
  state.live = { version: item.version, hash: manifest.hash, at };
  await ddb.send(new PutCommand({ TableName: table, Item: state }));
  await ddb.send(new PutCommand({ TableName: table, Item: { pk: owner(sub), sk: "PUBLISHED", day, count: today + 1 } }));
  return publicMap(item, state);
}

async function removeRecord(ddb, table, id) {
  await ddb.send(new DeleteCommand({ TableName: table, Key: { pk: "MAP#" + id, sk: "META" } }));
}

async function unpublishMap(ddb, table, sub, id) {
  const item = await readOwned(ddb, table, sub, id);
  const state = await getItem(ddb, table, sub, pubSk(id));
  await removeRecord(ddb, table, id);
  if (state) {
    delete state.live;
    await ddb.send(new PutCommand({ TableName: table, Item: state }));
  }
  return publicMap(item, state);
}

async function forgetMap(ddb, table, sub, id) {
  await removeRecord(ddb, table, id);
  await removeRecord(ddb, table, testId(id));
  await deleteItem(ddb, table, sub, pubSk(id));
  await deleteItem(ddb, table, sub, mapSk(id));
}

async function deleteMap(ddb, table, sub, id, deps) {
  const item = await readOwned(ddb, table, sub, id);
  if (publicMap(item).status === "working") fail(409, "Agent jeszcze pracuje. Poczekaj, aż skończy.");
  await forgetMap(ddb, table, sub, id);
  await deletePrefix(deps.s3, draftPrefix(sub, id));
  return { deleted: true };
}

// The end of an account: the key first, then maps and talks.
async function releaseMyMaps(ddb, table, sub, s3) {
  await deleteItem(ddb, table, sub, KEY_SK);
  await deleteItem(ddb, table, sub, LOCK_SK);
  await deleteItem(ddb, table, sub, "PUBLISHED");
  for (const item of await ownItems(ddb, table, sub, howSk(""))) await deleteItem(ddb, table, sub, item.sk);
  const items = await ownMaps(ddb, table, sub);
  for (const item of items) {
    await forgetMap(ddb, table, sub, item.id);
    await deletePrefix(s3 || defaultS3, draftPrefix(sub, item.id));
  }
}

async function handleMyMaps(event, ddb, table, claims, body, reply, author, injected) {
  const method = event.requestContext?.http?.method || "GET";
  const path = (event.rawPath || "/").replace(/\/+$/, "") || "/";
  if (!claims || !claims.sub) return reply(401, { error: "Wymagane logowanie." });
  const deps = injected || agentDeps();
  if (!deps) return reply(503, { error: "Mapy graczy są jeszcze wyłączone." });
  if (!allowed(claims)) return reply(400, { error: "Mapy graczy są na razie w testach." });
  const sub = claims.sub;

  if (method === "GET" && path === "/api/agent/key") return reply(200, { key: publicKey(await getItem(ddb, table, sub, KEY_SK)) });
  if (method === "POST" && path === "/api/agent/key") return reply(200, { key: await saveKey(ddb, table, sub, body, deps) });
  if (method === "POST" && path === "/api/agent/key/delete") {
    await deleteItem(ddb, table, sub, KEY_SK);
    return reply(200, { key: publicKey(null) });
  }
  if (method === "GET" && path === "/api/my-maps") return reply(200, { maps: await listMaps(ddb, table, sub) });
  if (method === "POST" && path === "/api/my-maps") return reply(200, { map: await createMap(ddb, table, sub, body, deps, groupsOf(claims).includes("admin")) });

  const match = path.match(/^\/api\/my-maps\/([^/]+)(?:\/(messages|preview|delete|test|played|publish|unpublish))?$/);
  if (match) {
    const id = decodeURIComponent(match[1]);
    if (method === "GET" && !match[2]) return reply(200, await openMap(ddb, table, sub, id, deps, groupsOf(claims).includes("admin")));
    if (method === "GET" && match[2] === "preview") return reply(200, await previewMap(ddb, table, sub, id, deps));
    if (method === "POST" && match[2] === "messages") return reply(200, { map: await sayMap(ddb, table, sub, id, body, deps, groupsOf(claims).includes("admin")) });
    if (method === "POST" && match[2] === "test") return reply(200, { map: await testMap(ddb, table, sub, id, author, deps) });
    if (method === "POST" && match[2] === "played") return reply(200, { map: await playedMap(ddb, table, sub, id, body) });
    if (method === "POST" && match[2] === "publish") return reply(200, { map: await publishMap(ddb, table, sub, id, author, deps) });
    if (method === "POST" && match[2] === "unpublish") return reply(200, { map: await unpublishMap(ddb, table, sub, id) });
    if (method === "POST" && match[2] === "delete") return reply(200, await deleteMap(ddb, table, sub, id, deps));
  }
  return reply(400, { error: "Nieznana ścieżka." });
}

module.exports = {
  groupsOf, KEY_SK, LOCK_SK, MODELS, PACKS_URL, STEP_MS, agentDeps, deletePrefix, draftPrefix, getItem, handleMyMaps, lock, howSk, mapSk, markPlayed, ownItems, owner, releaseMyMaps };
