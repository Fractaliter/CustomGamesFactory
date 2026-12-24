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
const { KEY_SK, LOCK_SK, STEP_MS, deletePrefix, draftPrefix, mapSk, owner } = require("../api/my-maps");

const RUN_MS = 14 * 60 * 1000;

// packs: the folder with the packs that maps are made from.
// command: how to start cgf-sim, for example ["dotnet", "cgf-sim.dll"]. The key goes only into the environment of that process.
function runSim(command, packs, folder, item, key, extraEnv) {
  // A game with its own rules has another agent, but the same talk and the same steps.
  const work = item.kind === "script" ? ["game", folder, "--packs", packs] : ["talk", folder, "--template", path.join(packs, "tower-defense")];
  const args = [...command.slice(1), ...work, "--step", "--difficulty", item.difficulty, "--model", item.model];
  if (item.pending) args.push("--say", item.pending);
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
    child.on("close", (code) => resolve({ code, problem: problem.split(key).join("***") }));
  });
}

function listFiles(folder, base) {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const name = base ? base + "/" + entry.name : entry.name;
    return entry.isDirectory() ? listFiles(path.join(folder, entry.name), name) : [name];
  });
}

// deps: ddb, table, bucket, s3, kms, queue(job), run(folder, item, key) -> { code, problem }, log(text)
async function handleJob(job, deps) {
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
    const sealed = await read(KEY_SK);
    if (!sealed) {
      item.status = "error";
      item.error = "Nie ma klucza API. Podaj go i ponów próbę.";
      return;
    }
    const opened = await deps.kms.send(new DecryptCommand({
      CiphertextBlob: Buffer.from(sealed.cipher, "base64"),
      EncryptionContext: { sub: job.sub },
    }));
    const key = Buffer.from(opened.Plaintext).toString("utf8");
    const file = path.join(folder, "talk.json");
    if (item.saved) {
      const object = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: prefix + "talk.json" }));
      fs.writeFileSync(file, Buffer.from(await object.Body.transformToByteArray()));
    }
    const done = await deps.run(folder, item, key);
    if ((done.code !== 0 && done.code !== 1) || !fs.existsSync(file)) {
      deps.log("agent " + job.id + ": cgf-sim " + done.code + " " + done.problem.trim());
      item.status = "error";
      item.error = "Agent się zatrzymał. Ponów próbę.";
      return;
    }
    const saved = fs.readFileSync(file);
    if (saved.includes(key)) throw new Error("The key is in the talk.");
    const versions = path.join(folder, "versions");
    if (fs.existsSync(versions)) {
      for (const name of listFiles(versions, "versions")) {
        await s3.send(new PutObjectCommand({ Bucket: bucket, Key: prefix + name, Body: fs.readFileSync(path.join(folder, name)) }));
      }
    }
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: prefix + "talk.json", Body: saved, ContentType: "application/json" }));
    const talk = JSON.parse(saved.toString("utf8"));
    item.saved = true;
    delete item.pending;
    item.status = talk.status;
    item.error = talk.error;
    item.version = talk.version;
    item.asking = Boolean(talk.waiting && talk.waiting.length);
    item.name = talk.name;
    item.attempt = talk.attempt;
    item.attempts = talk.attempts;
    item.usd = talk.usage.usd;
    item.seconds = talk.usage.seconds;
    item.entries = talk.log.length;
  }
}

module.exports = { handleJob, runSim };
