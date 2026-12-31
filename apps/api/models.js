// 3D models made by Tripo from a description, and the official shelf they go to. Design: docs/modele-3d.md
// This side never sees the Tripo key: it writes jobs, apps/models/worker.js does the work.
const crypto = require("crypto");
const { S3Client, GetObjectCommand, DeleteObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { SQSClient, SendMessageCommand } = require("@aws-sdk/client-sqs");
const { GetCommand, PutCommand, DeleteCommand, QueryCommand } = require("@aws-sdk/lib-dynamodb");
const { checkDaily, giveDaily, move, readBalance, readCredits, readSettings, takeDaily } = require("./credits");

const MAX_PROMPT = 1024;
const MAX_NAME = 48;
const MAX_WORKING = 3;
const MAX_MODELS = 100;
// What Tripo takes for one model with a texture. Only to say in advance whether its account is enough.
const TRIPO_COST = 40;
const CHECK_FRESH_MS = 10 * 60 * 1000;
// Models of one map should look as if one person made them.
const MAP_STYLE = "Stylized fantasy game asset, hand-painted colors, clean readable shape.";
// What a model is. Tripo hears it too, so a tower does not come out as a figure in front of a castle.
const KINDS = {
  unit: "Single full-body game character or creature, standing upright, arms slightly away from the body, no base.",
  building: "Single standalone game building, whole building visible from outside, no characters.",
  tower: "Single standalone defensive game tower, taller than wide, no characters.",
  other: "Single standalone game prop, no characters.",
};
// Tripo gives a skeleton only to a figure whose arms and legs it can tell apart, and a weapon in the hand spoils it.
const FIGURE = "Single full-body two-legged game character, whole figure visible, standing upright in a symmetrical A-pose, arms clearly away from the body, legs apart, empty hands, no weapon, no base.";
// "Single" alone is not enough: Tripo once made two figures next to each other, and they got one skeleton.
const NOT_IN_FIGURE = "two characters, multiple characters, group, twins, duplicate, second person, front and back views, turnaround, character sheet";
// How a figure fights. The moves are the ready ones of Tripo.
const ATTACKS = { melee: "preset:slash", ranged: "preset:shoot" };
const FACES = [5000, 10000, 20000];
// A job looks at the task every few seconds, so a record silent for this long has lost its worker.
const SILENT_MS = 5 * 60 * 1000;
// A step nobody has begun for this long was lost on the way from the queue. It is sent again, but not for ever.
const LOST_MS = 60 * 1000;
const MAX_WAKES = 3;
const LINK_SEC = 900;
const SHELF = "FACTORYMODELS";
const CHECK_SK = "TRIPOCHECK";

const owner = (sub) => "USER#" + sub;
const modelSk = (id) => "MODEL#" + id;
const fileKey = (sub, id, name) => "models/" + sub + "/" + id + "/" + name;

let sharedDeps;

function defaultDeps() {
  const s3 = new S3Client({});
  const sqs = new SQSClient({});
  return {
    s3,
    link: (key) => getSignedUrl(s3, new GetObjectCommand({ Bucket: process.env.UPLOADS_BUCKET, Key: key }), { expiresIn: LINK_SEC }),
    queue: process.env.MODELS_QUEUE_URL
      ? (job) => sqs.send(new SendMessageCommand({ QueueUrl: process.env.MODELS_QUEUE_URL, MessageBody: JSON.stringify(job) }))
      : null,
  };
}

function depsOf(injected) {
  if (injected) return injected;
  if (!sharedDeps) sharedDeps = defaultDeps();
  return sharedDeps;
}

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

async function getItem(ddb, table, pk, sk) {
  return (await ddb.send(new GetCommand({ TableName: table, Key: { pk, sk }, ConsistentRead: true }))).Item || null;
}

async function listItems(ddb, table, pk) {
  const items = [];
  let from;
  do {
    const page = await ddb.send(new QueryCommand({
      TableName: table,
      KeyConditionExpression: "pk = :pk AND begins_with(sk, :sk)",
      ExpressionAttributeValues: { ":pk": pk, ":sk": "MODEL#" },
      ExclusiveStartKey: from,
    }));
    items.push(...(page.Items || []));
    from = page.LastEvaluatedKey;
  } while (from);
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

function silent(item) {
  return item.status === "working" && item.updatedAt + SILENT_MS < Date.now();
}

// The skeleton and the moves are made after the model, so a trouble with them leaves the model as it was.
function publicFigure(figure, working, stopped) {
  return {
    attack: figure.attack,
    status: working ? "working" : figure.file ? "ready" : "error",
    stage: figure.stage || "model",
    error: working || figure.file ? "" : stopped ? "Praca nad postacią stanęła. Ponów próbę." : figure.error || "",
    credits: figure.credits || 0,
    bytes: figure.bytes || 0,
    triangles: figure.triangles || 0,
    clips: figure.clips || [],
  };
}

function publicModel(item) {
  const quiet = silent(item);
  const stopped = quiet && !(item.figure && item.file);
  return {
    id: item.id,
    name: item.name,
    prompt: item.prompt,
    faces: item.faces,
    kind: item.kind || "",
    status: stopped ? "error" : quiet ? "ready" : item.status,
    error: stopped ? "Praca nad modelem stanęła. Ponów próbę." : item.error || "",
    progress: item.progress || 0,
    // What Tripo took for it. The price in our credits will be counted from this.
    credits: item.credits || 0,
    bytes: item.bytes || 0,
    listed: Boolean(item.listed),
    // With a task at Tripo a retry only asks for its result and costs nothing.
    paidRetry: !item.taskId,
    // In our credits. Models of the factory have none.
    price: item.price || 0,
    refunded: Boolean(item.price) && !item.paid,
    // From the order to the end of the last try. While it works, until now.
    seconds: Math.max(0, Math.round(((item.status === "working" && !quiet ? Date.now() : item.updatedAt) - item.startedAt) / 1000)),
    createdAt: item.createdAt,
    ...(item.figure ? { figure: publicFigure(item.figure, item.status === "working" && !quiet, quiet) } : {}),
  };
}

async function withPreview(item, deps) {
  const model = publicModel(item);
  // The picture is there as soon as the model is, also while its moves are being made.
  if (item.file && item.preview && model.status !== "error") model.previewUrl = await deps.link(item.preview);
  return model;
}

// The words for Tripo. The player's own come first and never get cut.
function orderText(item) {
  const text = item.kind ? item.prompt + "\n" + (item.figure ? FIGURE : KINDS[item.kind]) : item.prompt;
  return text.length > MAX_PROMPT ? item.prompt : text;
}

const unwanted = (item) => (item.kind === "unit" ? NOT_IN_FIGURE : "");

// The page asks about its models all the time, and this is the moment to see that a step was lost. The worker begins
// a step only once, so a job that comes twice orders nothing twice. A step that has begun is left alone.
async function wakeModel(ddb, table, item, injected) {
  const deps = depsOf(injected);
  if (!deps.queue || item.status !== "working" || item.claimed === item.step || item.updatedAt + LOST_MS > Date.now()) return item;
  const times = item.woken && item.woken.step === item.step ? item.woken.times : 0;
  if (times >= MAX_WAKES) return item;
  // The lost time does not count to the time Tripo has for its work.
  const lost = Date.now() - item.updatedAt;
  const next = { ...item, updatedAt: Date.now(), startedAt: item.startedAt + lost, woken: { step: item.step, times: times + 1 } };
  if (item.figure && item.figure.since) next.figure = { ...item.figure, since: item.figure.since + lost };
  try {
    await ddb.send(new PutCommand({ TableName: table, Item: next, ConditionExpression: "step = :step AND updatedAt = :at", ExpressionAttributeValues: { ":step": item.step, ":at": item.updatedAt } }));
    await deps.queue({ sub: item.ownerSub, id: item.id, step: item.step });
    console.log("model " + item.id + ": step " + item.step + " sent again");
    return next;
  } catch (error) {
    // Somebody else was faster, or the queue does not answer. The page asks again in a moment.
    if (error.name !== "ConditionalCheckFailedException") console.error("model wake: " + error.name);
    return item;
  }
}

const listAwake = async (ddb, table, sub, deps) => Promise.all((await listItems(ddb, table, owner(sub))).map((item) => wakeModel(ddb, table, item, deps)));

async function readOwned(ddb, table, sub, id) {
  const item = await getItem(ddb, table, owner(sub), modelSk(id));
  if (!item) fail(404, "Nie ma tego modelu.");
  return item;
}

// Credits go back together with the record that says so. One order can be paid back once.
async function refund(ddb, table, item, condition, values) {
  item.paid = false;
  const stopped = await move(ddb, table, item.ownerSub, { amount: item.price, ref: "refund#" + item.id + "#" + item.order, kind: "refund", note: item.name },
    { Item: item, ConditionExpression: condition, ExpressionAttributeValues: values });
  if (!stopped && item.day) await giveDaily(ddb, table, TRIPO_COST, item.day);
  return stopped;
}

async function start(ddb, table, item, deps) {
  if (!deps.queue) fail(503, "Generator modeli nie jest jeszcze uruchomiony.");
  const before = item.step || 0;
  item.status = "working";
  item.error = "";
  item.step = (item.step || 0) + 1;
  item.startedAt = Date.now();
  item.updatedAt = Date.now();
  if (item.price && !item.paid) {
    item.day = await takeDaily(ddb, table, TRIPO_COST);
    item.paid = true;
    item.order = (item.order || 0) + 1;
    const stopped = await move(ddb, table, item.ownerSub, { amount: -item.price, ref: "model#" + item.id + "#" + item.order, kind: "model", note: item.name },
      before ? { Item: item, ConditionExpression: "step = :before", ExpressionAttributeValues: { ":before": before } } : { Item: item, ConditionExpression: "attribute_not_exists(pk)" });
    if (stopped) await giveDaily(ddb, table, TRIPO_COST, item.day);
    if (stopped === "poor") fail(402, "Masz za mało kredytów. Model kosztuje " + item.price + ".");
    if (stopped) fail(409, "Ten model już powstaje.");
  } else {
    await ddb.send(new PutCommand({ TableName: table, Item: item }));
  }
  try {
    await deps.queue({ sub: item.ownerSub, id: item.id, step: item.step });
  } catch {
    const text = "Nie udało się zlecić modelu. Ponów próbę.";
    if (item.figure && item.file) {
      item.status = "ready";
      item.figure.error = text;
    } else {
      item.status = "error";
      item.error = text;
    }
    if (item.paid && !item.taskId) await refund(ddb, table, item, "step = :step", { ":step": item.step });
    else await ddb.send(new PutCommand({ TableName: table, Item: item }));
  }
  return publicModel(item);
}

async function checkRoom(ddb, table, sub) {
  const items = await listItems(ddb, table, owner(sub));
  if (items.length > MAX_MODELS) fail(400, "Możesz mieć najwyżej " + MAX_MODELS + " modeli. Usuń któryś.");
  const working = items.filter((item) => publicModel(item).status === "working");
  if (working.length >= MAX_WORKING) fail(409, "Naraz mogą powstawać najwyżej " + MAX_WORKING + " modele. Poczekaj na poprzednie.");
}

function readKind(kind) {
  if (!Object.hasOwn(KINDS, kind)) fail(400, "Nieznany rodzaj modelu.");
  return kind;
}

function readAttack(attack) {
  if (!Object.hasOwn(ATTACKS, attack)) fail(400, "Nieznany sposób walki.");
  return attack;
}

// Without a price the factory pays.
async function createModel(ddb, table, sub, body, deps, price, forMap, attack) {
  const prompt = String(body.prompt || "").trim();
  if (!prompt) fail(400, "Opisz model.");
  if (prompt.length > MAX_PROMPT) fail(400, "Opis może mieć najwyżej " + MAX_PROMPT + " znaków.");
  const faces = Number(body.faces || FACES[2]);
  if (!FACES.includes(faces)) fail(400, "Nieznana szczegółowość.");
  const kind = readKind(body.kind || "unit");
  if (attack && kind !== "unit") fail(400, "Szkielet i ruchy może mieć tylko postać.");
  // Models of a map wait for each other in the worker, and checkOrder has counted them.
  if (!forMap) await checkRoom(ddb, table, sub);
  const id = "t-" + Date.now().toString(36) + "-" + crypto.randomBytes(4).toString("hex");
  return start(ddb, table, {
    pk: owner(sub), sk: modelSk(id), id, ownerSub: sub, prompt, faces, kind,
    name: String(body.name || "").trim().slice(0, MAX_NAME) || prompt.slice(0, MAX_NAME),
    createdAt: Date.now(),
    ...(price ? { price } : {}),
    ...(attack ? { figure: { attack: readAttack(attack) } } : {}),
    ...forMap,
  }, deps);
}

// Whether `count` new models can be made and paid for. The factory pays Tripo for the admin, a player pays in credits.
async function checkOrder(ddb, table, sub, count, admin) {
  const settings = await readSettings(ddb, table);
  if (!admin && settings.access !== "all") fail(403, "Nowe modele do map są jeszcze wyłączone.");
  const room = MAX_MODELS - (await listItems(ddb, table, owner(sub))).length;
  if (count > room) fail(400, "Na twoim koncie jest miejsce na " + Math.max(0, room) + " modeli. Usuń któreś w zasobach.");
  const enough = (balance, price) => "Starczy na " + Math.max(0, Math.floor(balance / price)) + " z " + count + ".";
  if (!admin) {
    const balance = await readBalance(ddb, table, sub);
    if (balance < settings.price * count) fail(402, "Masz za mało kredytów: " + balance + ", a nowe modele kosztują " + settings.price * count + ". " + enough(balance, settings.price));
    await checkDaily(ddb, table, TRIPO_COST * count, settings.daily);
    return settings.price;
  }
  const check = await getItem(ddb, table, owner(sub), CHECK_SK);
  if (!check || check.waiting || check.at + CHECK_FRESH_MS < Date.now()) fail(409, "Nie znam jeszcze stanu konta Tripo. Spróbuj za chwilę.");
  if (!check.ok) fail(409, check.error || "Nie udało się sprawdzić konta Tripo.");
  if (check.balance < TRIPO_COST * count) fail(402, "Na koncie Tripo jest za mało kredytów: " + check.balance + ", a nowe modele kosztują około " + TRIPO_COST * count + ". " + enough(check.balance, TRIPO_COST));
  return 0;
}

// One model for a map. `after` is the model whose end it waits for.
async function orderForMap(ddb, table, sub, order, mapId, after, price, injected) {
  const deps = depsOf(injected);
  const prompt = order.prompt + "\n" + MAP_STYLE;
  return createModel(ddb, table, sub, { prompt, name: order.name, kind: order.kind, faces: 20000 }, deps, price, { mapId, ...(after ? { after } : {}) });
}

async function retryModel(ddb, table, sub, id, deps) {
  const item = await readOwned(ddb, table, sub, id);
  if (publicModel(item).status !== "error") fail(400, "Nie ma czego ponawiać.");
  await checkRoom(ddb, table, sub);
  return start(ddb, table, item, deps);
}

// A skeleton and moves for a ready model, or the rest of them after a trouble. What Tripo has already made is not ordered again.
async function animateModel(ddb, table, sub, id, body, deps) {
  const item = await readOwned(ddb, table, sub, id);
  if (publicModel(item).status !== "ready") fail(400, "Ten model nie jest jeszcze gotowy.");
  if (item.kind !== "unit") fail(400, "Szkielet i ruchy może mieć tylko postać.");
  if (item.figure && item.figure.file) fail(400, "Ta postać ma już ruchy.");
  if (!item.taskId) fail(400, "Tripo nie zna już tego modelu. Zrób nowy.");
  await checkRoom(ddb, table, sub);
  if (!item.figure) item.figure = { attack: readAttack(body.attack) };
  delete item.figure.error;
  item.figure.since = Date.now();
  return start(ddb, table, item, deps);
}

async function openModel(ddb, table, sub, id, deps) {
  const item = await readOwned(ddb, table, sub, id);
  const model = await withPreview(item, deps);
  if (model.status === "ready") model.fileUrl = await deps.link(item.file);
  if (model.figure && model.figure.status === "ready") model.figure.fileUrl = await deps.link(item.figure.file);
  return model;
}

// Only a ready model changes. When the work on its moves went silent, the record says so from now on.
function settle(item) {
  const model = publicModel(item);
  if (model.status !== "ready") fail(400, "Ten model nie jest jeszcze gotowy.");
  if (item.status === "ready") return;
  item.status = "ready";
  item.figure.error = model.figure.error;
}

async function setListed(ddb, table, sub, id, listed) {
  const item = await readOwned(ddb, table, sub, id);
  settle(item);
  if (listed) {
    await ddb.send(new PutCommand({
      TableName: table,
      Item: { pk: SHELF, sk: modelSk(id), id, name: item.name, kind: item.kind, file: item.file, preview: item.preview, bytes: item.bytes, hash: item.hash, ownerSub: sub, createdAt: Date.now() },
    }));
  } else {
    await ddb.send(new DeleteCommand({ TableName: table, Key: { pk: SHELF, sk: modelSk(id) } }));
  }
  item.listed = listed;
  await ddb.send(new PutCommand({ TableName: table, Item: item }));
  return publicModel(item);
}

// Only where the model stands on the shelf. The model itself stays the same.
async function setKind(ddb, table, sub, id, kind) {
  readKind(kind);
  const item = await readOwned(ddb, table, sub, id);
  settle(item);
  item.kind = kind;
  await ddb.send(new PutCommand({ TableName: table, Item: item }));
  const shown = item.listed && await getItem(ddb, table, SHELF, modelSk(id));
  if (shown) await ddb.send(new PutCommand({ TableName: table, Item: { ...shown, kind } }));
  return publicModel(item);
}

async function forget(ddb, table, item, s3) {
  await ddb.send(new DeleteCommand({ TableName: table, Key: { pk: SHELF, sk: item.sk } }));
  for (const key of [item.file, item.preview, item.figure && item.figure.file].filter(Boolean)) {
    await s3.send(new DeleteObjectCommand({ Bucket: process.env.UPLOADS_BUCKET, Key: key }));
  }
  await ddb.send(new DeleteCommand({ TableName: table, Key: { pk: item.pk, sk: item.sk } }));
}

async function deleteModel(ddb, table, sub, id, deps) {
  const item = await readOwned(ddb, table, sub, id);
  if (publicModel(item).status === "working") fail(409, "Model jeszcze powstaje. Poczekaj, aż skończy.");
  if (item.listed) fail(400, "Najpierw zdejmij model z półki.");
  // A paid order that never reached Tripo: its worker disappeared.
  if (item.paid && !item.taskId && item.status === "working") {
    const stopped = await refund(ddb, table, { ...item, status: "error" }, "step = :step", { ":step": item.step });
    if (stopped === "also") fail(409, "Model jeszcze powstaje. Poczekaj, aż skończy.");
  }
  await forget(ddb, table, item, deps.s3);
}

// The end of an account.
async function releaseModels(ddb, table, sub, injected) {
  for (const item of await listItems(ddb, table, owner(sub))) await forget(ddb, table, item, depsOf(injected).s3);
  await ddb.send(new DeleteCommand({ TableName: table, Key: { pk: owner(sub), sk: CHECK_SK } }));
}

function publicCheck(item) {
  if (!item) return null;
  return { at: item.at, waiting: Boolean(item.waiting) && item.at + 60000 > Date.now(), ok: Boolean(item.ok), balance: item.balance || 0, error: item.error || "" };
}

async function startCheck(ddb, table, sub, deps) {
  if (!deps.queue) fail(503, "Generator modeli nie jest jeszcze uruchomiony.");
  const item = { pk: owner(sub), sk: CHECK_SK, at: Date.now(), waiting: true };
  await ddb.send(new PutCommand({ TableName: table, Item: item }));
  await deps.queue({ sub, check: true });
  return publicCheck(item);
}

// Behind requireAdmin. audit(action, target) writes to the admin journal.
async function handleAdminModels(method, path, ddb, table, sub, body, audit, injected) {
  const deps = depsOf(injected);
  if (path === "/api/admin/models" && method === "GET") {
    const items = await listAwake(ddb, table, sub, deps);
    return {
      models: await Promise.all(items.map((item) => withPreview(item, deps))),
      check: publicCheck(await getItem(ddb, table, owner(sub), CHECK_SK)),
    };
  }
  if (path === "/api/admin/models" && method === "POST") {
    const model = await createModel(ddb, table, sub, body, deps, 0, null, body.attack);
    await audit("model.create", model.id);
    return { model };
  }
  if (path === "/api/admin/models/check" && method === "POST") return { check: await startCheck(ddb, table, sub, deps) };
  const match = path.match(/^\/api\/admin\/models\/([^/]+)(?:\/(retry|delete|publish|unpublish|kind|animate))?$/);
  if (!match) fail(400, "Nieznana ścieżka.");
  const id = decodeURIComponent(match[1]);
  const action = match[2];
  if (method === "GET" && !action) return { model: await openModel(ddb, table, sub, id, deps) };
  if (method !== "POST" || !action) fail(400, "Nieznana ścieżka.");
  let result;
  if (action === "kind") result = { model: await setKind(ddb, table, sub, id, body.kind) };
  else if (action === "animate") result = { model: await animateModel(ddb, table, sub, id, body, deps) };
  else if (action === "retry") result = { model: await retryModel(ddb, table, sub, id, deps) };
  else if (action === "delete") {
    await deleteModel(ddb, table, sub, id, deps);
    result = { deleted: true };
  } else result = { model: await setListed(ddb, table, sub, id, action === "publish") };
  await audit("model." + action, id);
  return result;
}

// Groups in the token look like "[admin players]".
function mayMake(access, claims) {
  if (access === "all") return true;
  return access === "admin" && String(claims["cognito:groups"] || "").replace(/[[\]"]/g, "").split(/[\s,]+/).includes("admin");
}

// Models of a player, for credits. Until the admin turns it on, the answer says only that it is off.
async function handleMyModels(method, path, ddb, table, claims, body, injected) {
  if (!claims || !claims.sub) fail(401, "Wymagane logowanie.");
  const sub = claims.sub;
  const settings = await readSettings(ddb, table);
  if (!mayMake(settings.access, claims)) {
    if (method === "GET" && path === "/api/my-models") return { enabled: false };
    fail(404, "Nieznana ścieżka.");
  }
  const deps = depsOf(injected);
  if (path === "/api/my-models" && method === "GET") {
    const [items, credits] = await Promise.all([listAwake(ddb, table, sub, deps), readCredits(ddb, table, sub)]);
    return { enabled: true, price: settings.price, ...credits, models: await Promise.all(items.map((item) => withPreview(item, deps))) };
  }
  if (path === "/api/my-models" && method === "POST") {
    // Loaded here, because the functions that make models and maps have no such file and take only what was let in.
    if (!require("./safety").isClean(body.prompt) || !require("./safety").isClean(body.name)) fail(400, "Opis albo nazwa zawiera niedozwolone słowo.");
    // The price seen on the screen. A change made in the meantime must not surprise anyone.
    if (Number(body.price) !== settings.price) fail(409, "Cena się zmieniła. Odśwież stronę.");
    if (await readBalance(ddb, table, sub) < settings.price) fail(402, "Masz za mało kredytów. Model kosztuje " + settings.price + ".");
    return { model: await createModel(ddb, table, sub, body, deps, settings.price) };
  }
  const match = path.match(/^\/api\/my-models\/([^/]+)(?:\/(retry|delete|kind))?$/);
  if (!match) fail(400, "Nieznana ścieżka.");
  const id = decodeURIComponent(match[1]);
  if (method === "GET" && !match[2]) return { model: await openModel(ddb, table, sub, id, deps) };
  if (method === "POST" && match[2] === "retry") return { model: await retryModel(ddb, table, sub, id, deps) };
  if (method === "POST" && match[2] === "kind") return { model: await setKind(ddb, table, sub, id, body.kind) };
  if (method === "POST" && match[2] === "delete") {
    await deleteModel(ddb, table, sub, id, deps);
    return { deleted: true };
  }
  fail(400, "Nieznana ścieżka.");
}

// The official shelf, for everyone who is logged in.
async function handleShelf(method, path, ddb, table, claims, injected) {
  if (!claims || !claims.sub) fail(401, "Wymagane logowanie.");
  if (method !== "GET" || path !== "/api/models") fail(400, "Nieznana ścieżka.");
  const deps = depsOf(injected);
  const items = await listItems(ddb, table, SHELF);
  return {
    models: await Promise.all(items.map(async (item) => ({
      id: item.id, name: item.name, kind: item.kind || "", bytes: item.bytes, hash: item.hash,
      fileUrl: await deps.link(item.file),
      previewUrl: item.preview ? await deps.link(item.preview) : "",
    }))),
  };
}

// The worker leaves this note when Tripo refuses an order for the lack of credits.
const LOW = { pk: owner("factory"), sk: "TRIPOLOW" };
async function readLow(ddb, table) {
  const item = await getItem(ddb, table, LOW.pk, LOW.sk);
  return item && item.at > Date.now() - 24 * 3600 * 1000 ? item.at : 0;
}

module.exports = { ATTACKS, CHECK_SK, LOW, readLow, MAX_WORKING, TRIPO_COST, checkOrder, orderForMap, publicModel, fileKey, handleAdminModels, handleMyModels, handleShelf, modelSk, orderText, owner, refund, releaseModels, unwanted, wakeModel };
