// 3D models made by Tripo from a description, and the official shelf they go to. Design: docs/modele-3d.md
// This side never sees the Tripo key: it writes jobs, apps/models/worker.js does the work.
const crypto = require("crypto");
const { S3Client, GetObjectCommand, DeleteObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { SQSClient, SendMessageCommand } = require("@aws-sdk/client-sqs");
const { GetCommand, PutCommand, DeleteCommand, QueryCommand } = require("@aws-sdk/lib-dynamodb");

const MAX_PROMPT = 1024;
const MAX_NAME = 48;
const MAX_WORKING = 3;
const FACES = [5000, 10000, 20000];
// A job looks at the task every few seconds, so a record silent for this long has lost its worker.
const SILENT_MS = 5 * 60 * 1000;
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

function publicModel(item) {
  const stopped = silent(item);
  return {
    id: item.id,
    name: item.name,
    prompt: item.prompt,
    faces: item.faces,
    status: stopped ? "error" : item.status,
    error: stopped ? "Praca nad modelem stanęła. Ponów próbę." : item.error || "",
    progress: item.progress || 0,
    // What Tripo took for it. The price in our credits will be counted from this.
    credits: item.credits || 0,
    bytes: item.bytes || 0,
    listed: Boolean(item.listed),
    // With a task at Tripo a retry only asks for its result and costs nothing.
    paidRetry: !item.taskId,
    createdAt: item.createdAt,
  };
}

async function withPreview(item, deps) {
  const model = publicModel(item);
  if (model.status === "ready" && item.preview) model.previewUrl = await deps.link(item.preview);
  return model;
}

async function readOwned(ddb, table, sub, id) {
  const item = await getItem(ddb, table, owner(sub), modelSk(id));
  if (!item) fail(404, "Nie ma tego modelu.");
  return item;
}

async function start(ddb, table, item, deps) {
  if (!deps.queue) fail(503, "Generator modeli nie jest jeszcze uruchomiony.");
  item.status = "working";
  item.error = "";
  item.step = (item.step || 0) + 1;
  item.startedAt = Date.now();
  item.updatedAt = Date.now();
  await ddb.send(new PutCommand({ TableName: table, Item: item }));
  try {
    await deps.queue({ sub: item.ownerSub, id: item.id, step: item.step });
  } catch {
    item.status = "error";
    item.error = "Nie udało się zlecić modelu. Ponów próbę.";
    await ddb.send(new PutCommand({ TableName: table, Item: item }));
  }
  return publicModel(item);
}

async function checkRoom(ddb, table, sub) {
  const working = (await listItems(ddb, table, owner(sub))).filter((item) => publicModel(item).status === "working");
  if (working.length >= MAX_WORKING) fail(409, "Naraz mogą powstawać najwyżej " + MAX_WORKING + " modele. Poczekaj na poprzednie.");
}

async function createModel(ddb, table, sub, body, deps) {
  const prompt = String(body.prompt || "").trim();
  if (!prompt) fail(400, "Opisz model.");
  if (prompt.length > MAX_PROMPT) fail(400, "Opis może mieć najwyżej " + MAX_PROMPT + " znaków.");
  const faces = Number(body.faces || FACES[2]);
  if (!FACES.includes(faces)) fail(400, "Nieznana szczegółowość.");
  await checkRoom(ddb, table, sub);
  const id = "t-" + Date.now().toString(36) + "-" + crypto.randomBytes(4).toString("hex");
  return start(ddb, table, {
    pk: owner(sub), sk: modelSk(id), id, ownerSub: sub, prompt, faces,
    name: String(body.name || "").trim().slice(0, MAX_NAME) || prompt.slice(0, MAX_NAME),
    createdAt: Date.now(),
  }, deps);
}

async function retryModel(ddb, table, sub, id, deps) {
  const item = await readOwned(ddb, table, sub, id);
  if (publicModel(item).status !== "error") fail(400, "Nie ma czego ponawiać.");
  await checkRoom(ddb, table, sub);
  return start(ddb, table, item, deps);
}

async function openModel(ddb, table, sub, id, deps) {
  const item = await readOwned(ddb, table, sub, id);
  const model = await withPreview(item, deps);
  if (model.status === "ready") model.fileUrl = await deps.link(item.file);
  return model;
}

async function setListed(ddb, table, sub, id, listed) {
  const item = await readOwned(ddb, table, sub, id);
  if (item.status !== "ready") fail(400, "Ten model nie jest jeszcze gotowy.");
  if (listed) {
    await ddb.send(new PutCommand({
      TableName: table,
      Item: { pk: SHELF, sk: modelSk(id), id, name: item.name, file: item.file, preview: item.preview, bytes: item.bytes, hash: item.hash, ownerSub: sub, createdAt: Date.now() },
    }));
  } else {
    await ddb.send(new DeleteCommand({ TableName: table, Key: { pk: SHELF, sk: modelSk(id) } }));
  }
  item.listed = listed;
  await ddb.send(new PutCommand({ TableName: table, Item: item }));
  return publicModel(item);
}

async function forget(ddb, table, item, s3) {
  await ddb.send(new DeleteCommand({ TableName: table, Key: { pk: SHELF, sk: item.sk } }));
  for (const key of [item.file, item.preview].filter(Boolean)) {
    await s3.send(new DeleteObjectCommand({ Bucket: process.env.UPLOADS_BUCKET, Key: key }));
  }
  await ddb.send(new DeleteCommand({ TableName: table, Key: { pk: item.pk, sk: item.sk } }));
}

async function deleteModel(ddb, table, sub, id, deps) {
  const item = await readOwned(ddb, table, sub, id);
  if (publicModel(item).status === "working") fail(409, "Model jeszcze powstaje. Poczekaj, aż skończy.");
  if (item.listed) fail(400, "Najpierw zdejmij model z półki.");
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
    const items = await listItems(ddb, table, owner(sub));
    return {
      models: await Promise.all(items.map((item) => withPreview(item, deps))),
      check: publicCheck(await getItem(ddb, table, owner(sub), CHECK_SK)),
    };
  }
  if (path === "/api/admin/models" && method === "POST") {
    const model = await createModel(ddb, table, sub, body, deps);
    await audit("model.create", model.id);
    return { model };
  }
  if (path === "/api/admin/models/check" && method === "POST") return { check: await startCheck(ddb, table, sub, deps) };
  const match = path.match(/^\/api\/admin\/models\/([^/]+)(?:\/(retry|delete|publish|unpublish))?$/);
  if (!match) fail(400, "Nieznana ścieżka.");
  const id = decodeURIComponent(match[1]);
  const action = match[2];
  if (method === "GET" && !action) return { model: await openModel(ddb, table, sub, id, deps) };
  if (method !== "POST" || !action) fail(400, "Nieznana ścieżka.");
  let result;
  if (action === "retry") result = { model: await retryModel(ddb, table, sub, id, deps) };
  else if (action === "delete") {
    await deleteModel(ddb, table, sub, id, deps);
    result = { deleted: true };
  } else result = { model: await setListed(ddb, table, sub, id, action === "publish") };
  await audit("model." + action, id);
  return result;
}

// The official shelf, for everyone who is logged in.
async function handleShelf(method, path, ddb, table, claims, injected) {
  if (!claims || !claims.sub) fail(401, "Wymagane logowanie.");
  if (method !== "GET" || path !== "/api/models") fail(400, "Nieznana ścieżka.");
  const deps = depsOf(injected);
  const items = await listItems(ddb, table, SHELF);
  return {
    models: await Promise.all(items.map(async (item) => ({
      id: item.id, name: item.name, bytes: item.bytes, hash: item.hash,
      fileUrl: await deps.link(item.file),
      previewUrl: item.preview ? await deps.link(item.preview) : "",
    }))),
  };
}

module.exports = { CHECK_SK, fileKey, handleAdminModels, handleShelf, modelSk, owner, releaseModels };
