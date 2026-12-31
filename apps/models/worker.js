// Makes a 3D model at Tripo and keeps the file with us. One job is one short step: order the model, or look whether it is done.
// Runs in AWS from index.js and locally from tools/local-agent.
const crypto = require("crypto");
const path = require("path");
const load = (name) => require(require.resolve(name, { paths: [__dirname, path.join(__dirname, "../api")] }));
const { PutObjectCommand } = load("@aws-sdk/client-s3");
const { GetCommand, PutCommand } = load("@aws-sdk/lib-dynamodb");
const { ATTACKS, CHECK_SK, LOW, fileKey, publicModel, modelSk, orderText, owner, refund, unwanted } = require("../api/models");

// The address with .com is the one for China and refuses keys made on the international site.
const TRIPO = "https://openapi.tripo3d.ai/v3";
const MODEL = "v3.5-20261108";
const RIG = "v3.0-20260909";
const WAIT_SEC = 10;
const LIMIT_MS = 20 * 60 * 1000;
const MAX_MODEL = 100 * 1024 * 1024;
const MAX_PREVIEW = 10 * 1024 * 1024;

// Its message is meant for the user. Anything else ends as a general one.
class Problem extends Error {}
// Tripo takes only some orders at once. It did not take this one, so it can be sent again.
class Busy extends Problem {}

async function ask(deps, key, method, where, body) {
  const response = await fetch((deps.url || TRIPO) + where, {
    method,
    headers: { authorization: "Bearer " + key, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  const answer = await response.json().catch(() => ({}));
  if (response.ok && answer.code === 0 && answer.data) return answer.data;
  deps.log("tripo " + method + " " + where.split("/")[1] + ": HTTP " + response.status + ", code " + Number(answer.code));
  if (response.status === 401 || response.status === 403) throw new Problem("Tripo odrzuciło klucz. Sprawdź go w zakładce Klucze.");
  if (answer.code === 2010) await deps.ddb.send(new PutCommand({ TableName: deps.table, Item: { ...LOW, at: Date.now() } }));
  if (answer.code === 2010) throw new Problem("Na koncie Tripo brakuje kredytów.");
  if (response.status === 429) throw new Busy("Tripo ma teraz za dużo zleceń. Ponów próbę za chwilę.");
  throw new Problem("Tripo zwróciło błąd " + (Number(answer.code) || response.status) + ".");
}

async function download(deps, link, limit) {
  const url = new URL(link);
  if (url.protocol !== "https:" && !deps.allowHttp) throw new Problem("Tripo podało zły adres pliku.");
  const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Problem("Nie udało się pobrać modelu z Tripo. Ponów próbę.");
  const parts = [];
  let size = 0;
  for await (const part of response.body) {
    size += part.length;
    if (size > limit) throw new Problem("Plik z Tripo jest za duży.");
    parts.push(part);
  }
  return Buffer.concat(parts);
}

function imageType(bytes) {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return "";
}

async function keep(item, output, deps) {
  const model = await download(deps, output.model_url, MAX_MODEL);
  if (model.toString("latin1", 0, 4) !== "glTF") throw new Problem("Tripo oddało plik, który nie jest modelem GLB.");
  const put = (name, body, type) => deps.s3.send(new PutObjectCommand({
    Bucket: deps.bucket, Key: fileKey(item.ownerSub, item.id, name), Body: body, ContentType: type,
  }));
  await put("model.glb", model, "model/gltf-binary");
  item.file = fileKey(item.ownerSub, item.id, "model.glb");
  item.bytes = model.length;
  item.hash = crypto.createHash("sha256").update(model).digest("hex");
  // A model without a picture is still a model.
  if (!output.rendered_image_url) return;
  try {
    const image = await download(deps, output.rendered_image_url, MAX_PREVIEW);
    const type = imageType(image);
    if (!type) return;
    await put("preview", image, type);
    item.preview = fileKey(item.ownerSub, item.id, "preview");
  } catch (error) {
    deps.log("model " + item.id + ": no preview, " + error.name);
  }
}

const movesOf = (figure) => ({ idle: "preset:idle", run: "preset:walk", attack: ATTACKS[figure.attack], death: "preset:fall" });

// The skeleton and the moves. One job orders one thing and writes its number down, so nothing is paid for twice.
async function figureStep(item, deps, key) {
  const figure = item.figure;
  const order = async (stage, where, body) => {
    if (figure.stage !== stage) Object.assign(figure, { stage, since: Date.now() });
    try {
      const made = await ask(deps, key, "POST", where, body);
      if (!made.task_id) throw new Problem("Tripo nie podało numeru zadania.");
      return made.task_id;
    } catch (error) {
      if (error instanceof Busy) return "";
      if (error instanceof Problem) throw error;
      deps.log("model " + item.id + ": " + stage + ", " + error.name);
      throw new Problem("Nie wiadomo, czy Tripo przyjęło zlecenie. Sprawdź tam historię, zanim ponowisz.");
    }
  };
  // The task when it is ready, null when it still runs. forget() drops the number of a task that gave nothing.
  const look = async (id, forget, file) => {
    const task = await ask(deps, key, "GET", "/tasks/" + encodeURIComponent(id));
    if (["failed", "cancelled", "banned", "expired"].includes(task.status) || (task.status === "success" && !(task.output && (!file || task.output.model_url)))) {
      forget();
      deps.log("model " + item.id + ": " + figure.stage + " " + task.status + " " + Number(task.error_code));
      throw new Problem(figure.stage === "moves" ? "Tripo nie zrobiło jednego z ruchów. Ponów próbę, zamówimy tylko ten ruch." : "Tripo nie zrobiło szkieletu. Ponów próbę.");
    }
    return task.status === "success" ? task : null;
  };
  const wait = () => {
    if (figure.since + LIMIT_MS < Date.now()) throw new Problem("Tripo pracuje za długo. Ponów próbę, żeby sprawdzić to samo zlecenie.");
    return true;
  };

  if (!figure.checked) {
    if (!figure.check) {
      figure.check = await order("check", "/animations/rig-check", { input: item.taskId });
      return wait();
    }
    const task = await look(figure.check, () => { delete figure.check; });
    if (!task) return wait();
    if (!task.output.riggable || task.output.rig_type !== "biped") {
      delete figure.check;
      throw new Problem("Tripo nie rozpoznaje w tym modelu postaci na dwóch nogach, więc nie doda ruchów. Za sprawdzenie nic nie pobrało. Zrób postać z innym opisem.");
    }
    figure.checked = true;
  }
  if (!figure.rigged) {
    if (!figure.rig) {
      figure.rig = await order("rig", "/animations/rig", { input: item.taskId, model: RIG, rig_type: "biped", spec: "tripo", out_format: "glb" });
      return wait();
    }
    const task = await look(figure.rig, () => { delete figure.rig; });
    if (!task) return wait();
    figure.rigged = true;
    figure.rigCredits = Number(task.credits_consumed) || 0;
    figure.credits = figure.rigCredits;
  }
  const moves = movesOf(figure);
  const names = Object.keys(moves);
  figure.moves = figure.moves || {};
  const next = names.find((name) => !figure.moves[name]);
  if (next) {
    // Each move apart. From one order for all of them it is not known which clip is which, and the price is the same.
    figure.moves[next] = await order("moves", "/animations/retarget", { input: figure.rig, animation: moves[next], out_format: "glb", export_with_geometry: true, animate_in_place: true });
    if (!figure.moves[next]) return wait();
    return names.every((name) => figure.moves[name]) ? wait() : 1;
  }
  const tasks = [];
  for (const name of names) tasks.push(await look(figure.moves[name], () => { delete figure.moves[name]; }, true));
  if (tasks.some((task) => !task)) return wait();
  figure.credits = (figure.rigCredits || 0) + tasks.reduce((sum, task) => sum + (Number(task.credits_consumed) || 0), 0);

  const files = await Promise.all(tasks.map((task) => download(deps, task.output.model_url, MAX_MODEL)));
  let made;
  try {
    made = await deps.figure(names.map((name, i) => ({ name, preset: moves[name], bytes: files[i] })));
  } catch (error) {
    deps.log("model " + item.id + ": file, " + error.name + (error.cause ? " " + error.cause.message : ""));
    throw new Problem(error.constructor.name === "ModelProblem" ? error.message : "Nie udało się przygotować postaci do gry.");
  }
  const file = fileKey(item.ownerSub, item.id, "figure.glb");
  await deps.s3.send(new PutObjectCommand({ Bucket: deps.bucket, Key: file, Body: made.bytes, ContentType: "model/gltf-binary" }));
  Object.assign(figure, { file, bytes: made.bytes.length, triangles: made.triangles, clips: made.clips.map((clip) => clip.name), hash: crypto.createHash("sha256").update(made.bytes).digest("hex"), stage: "ready" });
  item.status = "ready";
  return false;
}

// Changes the record. True when there is more to do, or the number of seconds to wait for the next step.
async function step(item, deps) {
  const key = await deps.key();
  if (!key) throw new Problem("Nie ma klucza Tripo. Dodaj go w zakładce Klucze.");
  if (item.figure && item.file) return figureStep(item, deps, key);
  if (!item.taskId) {
    // Tripo makes only a few models at once, so those of a map go one after another.
    if (item.after) {
      const before = (await deps.ddb.send(new GetCommand({ TableName: deps.table, Key: { pk: item.pk, sk: modelSk(item.after) }, ConsistentRead: true }))).Item;
      if (before && publicModel(before).status === "working") return true;
      delete item.after;
      item.startedAt = Date.now();
    }
    let made;
    try {
      made = await ask(deps, key, "POST", "/generation/text-to-model", {
        prompt: orderText(item), model: MODEL, face_limit: item.faces, texture: true, pbr: true, texture_quality: "standard",
        ...(unwanted(item) ? { negative_prompt: unwanted(item) } : {}),
      });
    } catch (error) {
      if (error instanceof Problem) throw error;
      deps.log("model " + item.id + ": order, " + error.name);
      throw new Problem("Nie wiadomo, czy Tripo przyjęło zlecenie. Sprawdź tam historię, zanim ponowisz.");
    }
    if (!made.task_id) throw new Problem("Tripo nie podało numeru zadania.");
    item.taskId = made.task_id;
    item.progress = 0;
    return true;
  }
  const task = await ask(deps, key, "GET", "/tasks/" + encodeURIComponent(item.taskId));
  if (task.status === "success") {
    if (!task.output || !task.output.model_url) throw new Problem("Tripo nie ma już pliku tego modelu.");
    await keep(item, task.output, deps);
    item.credits = Number(task.credits_consumed) || 0;
    item.progress = 100;
    if (item.figure) return 1;
    item.status = "ready";
    return false;
  }
  if (["failed", "cancelled", "banned", "expired"].includes(task.status)) {
    delete item.taskId;
    deps.log("model " + item.id + ": task " + task.status + " " + Number(task.error_code));
    throw new Problem("Tripo nie zrobiło tego modelu. Zmień opis albo ponów próbę.");
  }
  item.progress = Math.min(99, Math.max(0, Number(task.progress) || 0));
  if (item.startedAt + LIMIT_MS < Date.now()) throw new Problem("Tripo pracuje za długo. Ponów próbę, żeby sprawdzić ten sam model.");
  return true;
}

// dress(job): tells the map agent that a model of a map has ended.
// figure(moves): makes the file of a figure for the game, apps/agent/model/figure.js
// deps: ddb, table, bucket, s3, key() -> Tripo key or "", queue(job, seconds), log(text), url and allowHttp for the local trial
async function handleJob(job, deps) {
  const pk = owner(job.sub);
  const put = async (item, condition, values) => {
    try {
      await deps.ddb.send(new PutCommand({ TableName: deps.table, Item: item, ConditionExpression: condition, ExpressionAttributeValues: values }));
      return true;
    } catch (error) {
      if (error.name === "ConditionalCheckFailedException") return false;
      throw error;
    }
  };

  if (job.check) {
    const result = { pk, sk: CHECK_SK, at: Date.now() };
    try {
      const key = await deps.key();
      if (!key) throw new Problem("Nie ma klucza Tripo. Dodaj go w zakładce Klucze.");
      result.balance = Number((await ask(deps, key, "GET", "/account/balance")).balance) || 0;
      result.ok = true;
    } catch (error) {
      if (!(error instanceof Problem)) deps.log("check: " + error.name);
      result.error = error instanceof Problem ? error.message : "Nie udało się połączyć z Tripo.";
    }
    await deps.ddb.send(new PutCommand({ TableName: deps.table, Item: result }));
    return;
  }

  const item = (await deps.ddb.send(new GetCommand({ TableName: deps.table, Key: { pk, sk: modelSk(job.id) }, ConsistentRead: true }))).Item;
  if (!item || item.status !== "working" || item.step !== job.step || item.claimed === job.step) return;
  // A queue may deliver a job twice, but a model must not be ordered twice.
  item.claimed = job.step;
  item.updatedAt = Date.now();
  if (!(await put(item, "step = :step AND (attribute_not_exists(claimed) OR claimed < :step)", { ":step": job.step }))) return;

  let more = false;
  try {
    more = await step(item, deps);
  } catch (error) {
    if (!(error instanceof Problem)) deps.log("model " + item.id + ": " + error.name);
    const text = error instanceof Problem ? error.message : "Praca nad modelem stanęła. Ponów próbę.";
    // The model itself is ready, only its moves are not.
    if (item.figure && item.file) {
      item.status = "ready";
      item.figure.error = text;
    } else {
      item.status = "error";
      item.error = text;
    }
  }
  if (more) item.step += 1;
  item.updatedAt = Date.now();
  // Tripo does not take credits for a model it did not make, and neither do we. With a task still there a retry is free.
  if (item.status === "error" && item.paid && !item.taskId) {
    await refund(deps.ddb, deps.table, item, "claimed = :step AND step = :step", { ":step": job.step });
    await tellMap();
    return;
  }
  if (!(await put(item, "claimed = :step AND step = :step", { ":step": job.step }))) return;
  if (more) await deps.queue({ sub: job.sub, id: item.id, step: item.step }, more === true ? WAIT_SEC : more);
  else await tellMap();

  // The map this model was ordered for puts it in once all its models have ended.
  async function tellMap() {
    if (item.mapId && !item.figure && deps.dress) await deps.dress({ sub: job.sub, id: item.mapId, dress: true });
  }
}

module.exports = { handleJob };
