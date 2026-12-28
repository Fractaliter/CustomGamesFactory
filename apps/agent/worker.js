// One job is one question to the model for one map. The map itself is made and judged by cgf-sim from the CGFClient repo.
// Runs locally from tools/local-agent and in AWS from index.js.
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const load = (name) => require(require.resolve(name, { paths: [__dirname, path.join(__dirname, "../api")] }));
const { GetObjectCommand, PutObjectCommand } = load("@aws-sdk/client-s3");
const { DecryptCommand } = load("@aws-sdk/client-kms");
const { GetCommand, PutCommand, DeleteCommand } = load("@aws-sdk/lib-dynamodb");
const { KEY_SK, LOCK_SK, PACKS_URL, STEP_MS, deletePrefix, draftPrefix, howSk, lock, mapSk, owner } = require("../api/my-maps");
const { modelSk, publicModel } = require("../api/models");

const DRESS_WAIT_SEC = 60;
const DRESS_TRIES = 60;
const RUN_MS = 14 * 60 * 1000;

// packs: the folder with the packs that maps are made from.
// command: how to start cgf-sim, for example ["dotnet", "cgf-sim.dll"]. The key goes only into the environment of that process.
function runSim(command, packs, folder, item, key, extraEnv) {
  // A game with its own rules has another agent, but the same talk and the same steps.
  const work = item.kind === "board" ? ["boardgame", folder] : item.kind === "script" ? ["game", folder, "--packs", packs] : ["talk", folder, "--template", path.join(packs, "tower-defense")];
  // The models the player has chosen for buildings and towers.
  const own = path.join(folder, "own");
  if ((item.kind === "script" || item.kind === "board") && fs.existsSync(own)) work.push("--own", own);
  // Only puts ready models into the finished map, without Claude.
  if (item.dressing) return runProgram(command, [...command.slice(1), ...work, "--dress"], key, extraEnv);
  const args = [...command.slice(1), ...work, "--step", "--difficulty", item.difficulty, "--model", item.model];
  if (item.pending) args.push("--say", item.pending);
  return runProgram(command, args, key, extraEnv);
}

// The instruction for players. The folder holds the pack, and how.json comes back in it.
function runHow(command, folder, item, key, extraEnv) {
  return runProgram(command, [...command.slice(1), "howto", folder, "--model", item.model, "--out", path.join(folder, "how.json")], key, extraEnv);
}

function runProgram(command, args, key, extraEnv) {
  // The simulation has no business with AWS, so it does not get the access of this function.
  // LD_LIBRARY_PATH of the Node runtime leads to a trimmed libssl, with which .NET does not start.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("AWS_") && name !== "LD_LIBRARY_PATH"));
  return new Promise((resolve) => {
    const child = spawn(command[0], args, {
      env: { ...env, ...extraEnv, ANTHROPIC_API_KEY: key },
      stdio: ["ignore", "ignore", "pipe"],
      timeout: RUN_MS,
      windowsHide: true,
    });
    let problem = "";
    child.stderr.on("data", (data) => { problem = (problem + data).slice(-2000); });
    child.on("error", (error) => resolve({ code: -1, problem: error.code || "spawn" }));
    child.on("close", (code) => resolve({ code, problem: key ? problem.split(key).join("***") : problem }));
  });
}

function listFiles(folder, base) {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const name = base ? base + "/" + entry.name : entry.name;
    return entry.isDirectory() ? listFiles(path.join(folder, entry.name), name) : [name];
  });
}

// Copies of the chosen models, made fit for the game once and kept with the map. A model deleted later stays in the maps that use it.
// A model the game cannot use does not stop the work: the agent reads the reason and tells the player.
async function bringLooks(deps, item, folder, prefix, record) {
  const { s3, bucket } = deps;
  const own = path.join(folder, "own");
  fs.mkdirSync(own);
  const read = async (key) => Buffer.from(await (await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }))).Body.transformToByteArray());
  const write = (name, body) => s3.send(new PutObjectCommand({ Bucket: bucket, Key: prefix + "own/" + name, Body: body }));
  const bring = async (id) => fs.writeFileSync(path.join(own, id + ".glb"), await read(prefix + "own/" + id + ".glb"));
  const show = (models) => fs.writeFileSync(path.join(own, "models.json"), JSON.stringify({ official: item.looks.official, new: item.looks.fresh || 0, models }));

  // Models ordered for this map. A failed one may still be made again, so only a prepared one is settled.
  async function ordered() {
    const models = [];
    for (const order of item.orders || []) {
      if (!order.ready) {
        const made = await record(modelSk(order.id));
        const { status, error } = made ? publicModel(made) : { status: "error", error: "Tego modelu już nie ma." };
        if (status === "working") {
          models.push({ id: order.ref, name: order.name, kind: order.kind, waiting: true });
          continue;
        }
        const model = status === "ready" ? await prepare({ ref: order.ref, name: order.name, kind: order.kind, file: made.file }) : { error };
        if (model.error) {
          models.push({ id: order.ref, name: order.name, kind: order.kind, error: model.error });
          continue;
        }
        order.ready = true;
        order.wide = model.wide;
      } else await bring(order.ref);
      models.push({ id: order.ref, name: order.name, kind: order.kind, wide: order.wide });
    }
    return models;
  }

  if (item.looksReady) {
    const { models } = JSON.parse((await read(prefix + "own/models.json")).toString("utf8"));
    await Promise.all(models.filter((model) => !model.error).map((model) => bring(model.id)));
    show([...models, ...(await ordered())]);
    return;
  }
  const models = [];
  for (const look of item.looks.own) models.push(await prepare(look));
  await write("models.json", JSON.stringify({ models }));
  item.looksReady = true;
  show([...models, ...(await ordered())]);

  async function prepare(look) {
    // Heavy, and most maps do without it.
    const { ModelProblem, prepareModel } = require("./model");
    const model = { id: look.ref, name: look.name, kind: look.kind };
    try {
      const source = await read(look.file).catch((error) => {
        if (error.name === "NoSuchKey") throw new ModelProblem("Tego modelu już nie ma.");
        throw error;
      });
      const made = await prepareModel(source);
      model.wide = Math.round(made.wide * 100) / 100;
      fs.writeFileSync(path.join(own, look.ref + ".glb"), made.bytes);
      await write(look.ref + ".glb", made.bytes);
    } catch (error) {
      if (!(error instanceof ModelProblem)) throw error;
      model.error = error.message;
      if (error.cause) deps.log("model for " + item.id + ": " + error.cause.message);
    }
    return model;
  }
}

// The same for pictures of a board game: PNG files that the client can read, made once.
async function bringPictures(deps, item, folder, prefix) {
  const { s3, bucket } = deps;
  const own = path.join(folder, "own");
  fs.mkdirSync(own);
  const read = async (key) => Buffer.from(await (await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }))).Body.transformToByteArray());
  const list = path.join(own, "pictures.json");
  if (item.picturesReady) {
    fs.writeFileSync(list, await read(prefix + "own/pictures.json"));
    for (const { id } of JSON.parse(fs.readFileSync(list, "utf8")).pictures) fs.writeFileSync(path.join(own, id + ".png"), await read(prefix + "own/" + id + ".png"));
    return;
  }
  const { preparePicture } = require("./model");
  const pictures = [];
  const write = (name, body) => s3.send(new PutObjectCommand({ Bucket: bucket, Key: prefix + "own/" + name, Body: body }));
  for (const { ref, name, file } of item.pictures) {
    // A file that is gone is left out like a bad one. Any other fault of the storage stops this step, and the player tries again.
    const source = await read(file).catch((error) => {
      if (error.name === "NoSuchKey") return Buffer.alloc(0);
      throw error;
    });
    let made;
    try {
      made = await preparePicture(source);
    } catch (error) {
      // One bad file does not stop the game. The agent does not see it, and the player sees which pictures were used.
      deps.log("picture for " + item.id + ": " + error.message);
      continue;
    }
    fs.writeFileSync(path.join(own, ref + ".png"), made.bytes);
    await write(ref + ".png", made.bytes);
    pictures.push({ id: ref, name, wide: made.wide, high: made.high });
  }
  const saved = JSON.stringify({ pictures });
  fs.writeFileSync(list, saved);
  await write("pictures.json", saved);
  item.picturesReady = true;
}

// A model ordered for a map has ended. When it was the last one, the map gets a version with the new models.
async function handleDress(job, deps) {
  const { ddb, table } = deps;
  const read = async (sk) => (await ddb.send(new GetCommand({ TableName: table, Key: { pk: owner(job.sub), sk }, ConsistentRead: true }))).Item;
  const later = async () => {
    if ((job.tries || 0) < DRESS_TRIES) await deps.queue({ ...job, tries: (job.tries || 0) + 1 }, DRESS_WAIT_SEC);
  };
  const item = await read(mapSk(job.id));
  if (!item || !item.orders) return;
  const states = await Promise.all(item.orders.map(async (order) => {
    const model = await read(modelSk(order.id));
    return model ? publicModel(model).status : "gone";
  }));
  if (states.includes("working")) return;
  // The agent is still making the map. Its next version may already have them.
  if (item.status === "working") return later();
  const dressed = item.dressed || [];
  if (item.status !== "ready" || !item.version || !item.orders.some((order, index) => states[index] === "ready" && !dressed.includes(order.ref))) return;
  try {
    await lock(ddb, table, job.sub, job.id);
  } catch (error) {
    if (error.status === 409) return later();
    throw error;
  }
  const before = item.step;
  Object.assign(item, { status: "working", error: "", dressing: true, step: before + 1, updatedAt: Date.now() });
  try {
    await ddb.send(new PutCommand({ TableName: table, Item: item, ConditionExpression: "step = :step", ExpressionAttributeValues: { ":step": before } }));
  } catch (error) {
    // The player has written something at the same moment, and that start has its own lock.
    if (error.name !== "ConditionalCheckFailedException") throw error;
    return later();
  }
  await deps.queue({ sub: job.sub, id: job.id, step: item.step });
}

const RULES = ["manifest.json", "map.json", "catalog.json", "logic.json"];

// Asks for the instruction of one pack. load(name) gives the bytes of its file. Returns { how, error, usd, seconds }.
async function writeHow(deps, item, key, load) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "cgf-how-"));
  try {
    for (const name of RULES) fs.writeFileSync(path.join(folder, name), await load(name));
    const script = JSON.parse(fs.readFileSync(path.join(folder, "logic.json"), "utf8")).script;
    if (script) fs.writeFileSync(path.join(folder, path.basename(script)), await load(path.basename(script)));
    const done = await deps.how(folder, item, key);
    const file = path.join(folder, "how.json");
    if (!fs.existsSync(file)) {
      deps.log("how to play " + item.id + ": cgf-sim " + done.code + " " + done.problem.trim());
      return { how: "", error: "Agent się zatrzymał.", usd: 0, seconds: 0 };
    }
    const saved = fs.readFileSync(file, "utf8");
    if (saved.includes(key)) throw new Error("The key is in the instruction.");
    return JSON.parse(saved);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

async function openKey(deps, sub, sealed) {
  const opened = await deps.kms.send(new DecryptCommand({ CiphertextBlob: Buffer.from(sealed.cipher, "base64"), EncryptionContext: { sub } }));
  return Buffer.from(opened.Plaintext).toString("utf8");
}

// The instruction of an official map. It waits in the admin's own record, because players may see it only after the admin has read it.
async function handleHow(job, deps) {
  const { ddb, table } = deps;
  const pk = owner(job.sub);
  const read = async (sk) => (await ddb.send(new GetCommand({ TableName: table, Key: { pk, sk }, ConsistentRead: true }))).Item;
  const put = async (item, condition) => {
    try {
      await ddb.send(new PutCommand({ TableName: table, Item: item, ConditionExpression: condition, ExpressionAttributeValues: { ":step": job.step } }));
      return true;
    } catch (error) {
      if (error.name === "ConditionalCheckFailedException") return false;
      throw error;
    }
  };
  const item = await read(howSk(job.how));
  if (!item || item.status !== "working" || item.step !== job.step) return;
  item.claimed = job.step;
  if (!(await put(item, "step = :step AND (attribute_not_exists(claimed) OR claimed < :step)"))) return;
  let made;
  try {
    const sealed = await read(KEY_SK);
    made = sealed ? await writeHow(deps, item, await openKey(deps, job.sub, sealed), (name) => deps.pack(item.hash, name))
      : { how: "", error: "Nie ma klucza API. Podaj go i ponów próbę." };
  } catch (error) {
    deps.log("how to play " + job.how + ": " + error.name);
    made = { how: "", error: "Agent się zatrzymał. Ponów próbę." };
  }
  await put({ ...item, status: made.how ? "ready" : "error", how: made.how, error: made.error || "", usd: made.usd || 0, updatedAt: Date.now() }, "claimed = :step AND step = :step");
}

// deps: ddb, table, bucket, s3, kms, queue(job, seconds), run(folder, item, key) and how(folder, item, key) -> { code, problem },
// pack(hash, name) -> bytes of a published pack, log(text)
async function handleJob(job, deps) {
  if (job.how) return handleHow(job, deps);
  if (job.dress) return handleDress(job, deps);
  const { ddb, table, bucket, s3 } = deps;
  const pk = owner(job.sub);
  const read = async (sk) => (await ddb.send(new GetCommand({ TableName: table, Key: { pk, sk }, ConsistentRead: true }))).Item;
  // False when the map is gone or another run has taken over.
  const put = async (item, condition, values) => {
    try {
      await ddb.send(new PutCommand({ TableName: table, Item: item, ConditionExpression: condition, ExpressionAttributeValues: values }));
      return true;
    } catch (error) {
      if (error.name === "ConditionalCheckFailedException") return false;
      throw error;
    }
  };

  const item = await read(mapSk(job.id));
  if (!item || item.status !== "working" || item.step !== job.step || item.claimed === job.step) return;
  // A queue may deliver a job twice, but the player must not pay twice.
  item.claimed = job.step;
  item.updatedAt = Date.now();
  if (!(await put(item, "step = :step AND (attribute_not_exists(claimed) OR claimed < :step)", { ":step": job.step }))) return;

  const prefix = draftPrefix(job.sub, job.id);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "cgf-agent-"));
  try {
    try {
      await step();
    } catch (error) {
      deps.log("agent " + job.id + ": " + error.name + (error.$metadata ? " from AWS" : ""));
      item.status = "error";
      item.error = "Agent się zatrzymał. Ponów próbę.";
    }
    const more = item.status === "working";
    if (more) item.step += 1;
    item.updatedAt = Date.now();
    if (!(await put(item, "claimed = :step AND step = :step", { ":step": job.step }))) {
      // The account was deleted during the work, so what was just saved has to go too.
      if (!(await read(mapSk(job.id)))) await deletePrefix(s3, prefix);
      return;
    }
    if (more) {
      await put({ pk, sk: LOCK_SK, mapId: job.id, until: Date.now() + STEP_MS }, "mapId = :id", { ":id": job.id });
      await deps.queue({ sub: job.sub, id: job.id, step: item.step });
    } else {
      const lock = await read(LOCK_SK);
      if (lock && lock.mapId === job.id) await ddb.send(new DeleteCommand({ TableName: table, Key: { pk, sk: LOCK_SK } }));
    }
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }

  async function step() {
    if (item.dressing) return work("");
    const sealed = await read(KEY_SK);
    if (!sealed) {
      item.status = "error";
      item.error = "Nie ma klucza API. Podaj go i ponów próbę.";
      return;
    }
    const key = await openKey(deps, job.sub, sealed);
    if (item.writing) return instruction(key);
    return work(key);
  }

  async function work(key) {
    const file = path.join(folder, "talk.json");
    if (item.saved) {
      const object = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: prefix + "talk.json" }));
      fs.writeFileSync(file, Buffer.from(await object.Body.transformToByteArray()));
    }
    if (item.looks) await bringLooks(deps, item, folder, prefix, read);
    if (item.pictures) await bringPictures(deps, item, folder, prefix);
    const done = await deps.run(folder, item, key);
    if ((done.code !== 0 && done.code !== 1) || !fs.existsSync(file)) {
      deps.log("agent " + job.id + ": cgf-sim " + done.code + " " + done.problem.trim());
      item.status = "error";
      item.error = "Agent się zatrzymał. Ponów próbę.";
      return;
    }
    const saved = fs.readFileSync(file);
    if (key && saved.includes(key)) throw new Error("The key is in the talk.");
    const versions = path.join(folder, "versions");
    if (fs.existsSync(versions)) {
      for (const name of listFiles(versions, "versions")) {
        await s3.send(new PutObjectCommand({ Bucket: bucket, Key: prefix + name, Body: fs.readFileSync(path.join(folder, name)) }));
      }
    }
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: prefix + "talk.json", Body: saved, ContentType: "application/json" }));
    const talk = JSON.parse(saved.toString("utf8"));
    item.saved = true;
    // The rules stay the same with new models, so the instruction does too.
    if (item.dressing && item.howVersion === item.version) item.howVersion = talk.version;
    if (item.orders && (item.dressing || talk.version !== item.version)) item.dressed = item.orders.filter((order) => order.ready).map((order) => order.ref);
    if (!item.dressing) delete item.pending;
    delete item.dressing;
    item.status = talk.status;
    item.error = talk.error;
    // The agent of board games writes the rules for players together with the game.
    const board = path.join(versions, String(talk.version), "board.json");
    if (item.kind === "board" && fs.existsSync(board)) {
      item.how = JSON.parse(fs.readFileSync(board, "utf8")).how;
      item.howVersion = talk.version;
    }
    item.version = talk.version;
    item.asking = Boolean(talk.waiting && talk.waiting.length);
    item.name = talk.name;
    item.attempt = talk.attempt;
    item.attempts = talk.attempts;
    item.usd = talk.usage.usd + (item.howUsd || 0);
    item.seconds = talk.usage.seconds + (item.howSeconds || 0);
    item.entries = talk.log.length;
    // A version is ready only with its instruction. That is one more question, so it is one more step.
    if (item.status === "ready" && item.version && !item.asking && item.howVersion !== item.version) {
      item.status = "working";
      item.writing = true;
    }
  }

  async function instruction(key) {
    const folderOf = prefix + "versions/" + item.version + "/";
    const made = await writeHow(deps, item, key, async (name) => {
      const object = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: folderOf + name }));
      return Buffer.from(await object.Body.transformToByteArray());
    });
    // The player also pays for a try that failed.
    item.howUsd = (item.howUsd || 0) + (made.usd || 0);
    item.howSeconds = (item.howSeconds || 0) + (made.seconds || 0);
    item.usd = (item.usd || 0) + (made.usd || 0);
    item.seconds = (item.seconds || 0) + (made.seconds || 0);
    if (!made.how) {
      item.status = "error";
      item.error = "Mapa jest gotowa, ale nie powstała instrukcja „Jak grać”. " + made.error + " Ponów próbę.";
      return;
    }
    item.how = made.how;
    item.howVersion = item.version;
    item.status = "ready";
    item.error = "";
    delete item.writing;
  }
}

module.exports = { PACKS_URL, handleJob, runHow, runSim };
