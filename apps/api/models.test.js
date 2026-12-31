const { describe, it, beforeEach, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("http");
const { fakeDdb, fakeS3 } = require("../../tools/local-agent/fakes");
const { handleAdminModels, handleShelf, releaseModels } = require("./models");
const { handleJob } = require("../models/worker");

const KEY = "tripo-test-key-0123456789";
const GLB = Buffer.concat([Buffer.from("glTF"), Buffer.alloc(40, 7)]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

describe("3D models", () => {
  let world;
  let tripo;
  let url;

  before(async () => {
    tripo = http.createServer(async (request, response) => {
      const parts = [];
      for await (const part of request) parts.push(part);
      const send = (status, value) => { response.writeHead(status); response.end(JSON.stringify(value)); };
      if (request.url === "/model.glb") return response.end(world.glb);
      if (request.url === "/preview.png") return response.end(PNG);
      if (request.headers.authorization !== "Bearer " + KEY) return send(401, { code: 1002 });
      if (request.url === "/account/balance") return send(200, { code: 0, data: { balance: 120.5 } });
      if (world.lab && !request.url.startsWith("/generation")) return world.lab(request, send, Buffer.concat(parts).toString());
      if (request.method === "POST") {
        world.orders.push(JSON.parse(Buffer.concat(parts)));
        if (world.drop) return request.socket.destroy();
        return world.refuse ? send(400, world.refuse) : send(200, { code: 0, data: { task_id: "task-1" } });
      }
      return send(200, { code: 0, data: world.tasks.length > 1 ? world.tasks.shift() : world.tasks[0] });
    });
    await new Promise((resolve) => tripo.listen(0, "127.0.0.1", resolve));
    url = "http://127.0.0.1:" + tripo.address().port;
  });
  after(() => tripo.close());

  beforeEach(() => {
    process.env.UPLOADS_BUCKET = "uploads";
    world = {
      ddb: fakeDdb(), s3: fakeS3(), key: KEY, glb: GLB, orders: [], jobs: [], waits: [], logs: [], audit: [],
      tasks: [
        { status: "running", progress: 40 },
        { status: "success", credits_consumed: 40, output: { model_url: url + "/model.glb", rendered_image_url: url + "/preview.png" } },
      ],
    };
  });

  const apiDeps = () => ({ s3: world.s3, link: async (key) => "signed:" + key, queue: async (job) => { world.jobs.push(job); } });
  const workDeps = () => ({
    ddb: world.ddb, s3: world.s3, table: "t", bucket: "uploads", url, allowHttp: true,
    figure: async (moves) => world.figure(moves),
    key: async () => world.key, queue: async (job, seconds) => { world.jobs.push(job); world.waits.push(seconds); }, log: (text) => world.logs.push(text),
  });
  const admin = (method, route, body, sub) => handleAdminModels(method, "/api/admin/models" + route, world.ddb, "t", sub || "ala", body || {},
    async (action) => { world.audit.push(action); }, apiDeps());
  const shelf = () => handleShelf("GET", "/api/models", world.ddb, "t", { sub: "player" }, apiDeps());
  async function work() {
    while (world.jobs.length) await handleJob(world.jobs.shift(), workDeps());
  }
  async function make() {
    const { model } = await admin("POST", "", { prompt: "Kamienny golem", name: "Golem" });
    await work();
    return model.id;
  }

  it("makes a model, keeps its file and puts it on the shelf only when asked", async () => {
    const id = await make();
    const { model } = await admin("GET", "/" + id);
    assert.equal(model.status, "ready");
    assert.equal(model.credits, 40);
    assert.equal(model.seconds, 0);
    world.ddb.items.get("USER#ala\tMODEL#" + id).startedAt -= 90000;
    assert.equal((await admin("GET", "/" + id)).model.seconds, 90);
    assert.equal(model.fileUrl, "signed:models/ala/" + id + "/model.glb");
    assert.deepEqual(world.s3.objects.get("models/ala/" + id + "/model.glb"), GLB);
    assert.deepEqual(world.orders.map((order) => [order.prompt, order.face_limit]), [["Kamienny golem\nSingle full-body game character or creature, standing upright, arms slightly away from the body, no base.", 20000]]);
    assert.deepEqual((await shelf()).models, []);
    await admin("POST", "/" + id + "/publish");
    const [public_] = (await shelf()).models;
    assert.equal(public_.name, "Golem");
    assert.equal(JSON.stringify(public_).includes("Kamienny golem"), false);
    await assert.rejects(admin("POST", "/" + id + "/delete"), /zdejmij/);
    await admin("POST", "/" + id + "/unpublish");
    assert.deepEqual((await shelf()).models, []);
    await admin("POST", "/" + id + "/delete");
    assert.equal(world.s3.objects.size, 0);
    assert.deepEqual(world.audit, ["model.create", "model.publish", "model.unpublish", "model.delete"]);
  });

  it("makes a character, a building or a tower, and the shelf knows which", async () => {
    const { model } = await admin("POST", "", { prompt: "Lodowa", kind: "tower" });
    await assert.rejects(admin("POST", "/" + model.id + "/kind", { kind: "building" }), /gotowy/);
    await work();
    assert.match(world.orders[0].prompt, /^Lodowa\n.*tower/);
    await admin("POST", "/" + model.id + "/publish");
    assert.equal((await shelf()).models[0].kind, "tower");
    await admin("POST", "/" + model.id + "/kind", { kind: "building" });
    assert.equal((await shelf()).models[0].kind, "building");
    assert.equal((await admin("GET", "/" + model.id)).model.kind, "building");
    await assert.rejects(admin("POST", "/" + model.id + "/kind", { kind: "constructor" }), /rodzaj/);
    await assert.rejects(admin("POST", "", { prompt: "x", kind: "smok" }), /rodzaj/);
    // Long words of the player go to Tripo whole.
    await admin("POST", "", { prompt: "y".repeat(1020), kind: "unit" });
    await work();
    assert.equal(world.orders[1].prompt, "y".repeat(1020));
  });

  it("does not order twice when the queue repeats a job", async () => {
    await admin("POST", "", { prompt: "Golem" });
    const job = world.jobs.shift();
    await handleJob(job, workDeps());
    await handleJob(job, workDeps());
    assert.equal(world.orders.length, 1);
    assert.equal(world.jobs.length, 1);
  });

  // Tripo that checks a figure, gives it a skeleton and makes its moves. change(kind, order) may answer in its own way.
  function figures(change = () => null) {
    const made = [];
    world.figure = async (moves) => { world.made = moves; return { bytes: Buffer.from("figure"), triangles: 9, clips: moves.map(({ name }) => ({ name })) }; };
    world.lab = (request, send, body) => {
      if (request.method === "POST") {
        const kind = request.url.split("/").pop();
        const order = { kind, ...JSON.parse(body) };
        const own = change(kind, order, made);
        if (own && own.refuse) return send(own.refuse, { code: 2000 });
        made.push({ ...order, own });
        return send(200, { code: 0, data: { task_id: "lab-" + made.length } });
      }
      const id = request.url.split("/").pop();
      if (id === "task-1") return send(200, { code: 0, data: { status: "success", credits_consumed: 40, output: { model_url: url + "/model.glb", rendered_image_url: url + "/preview.png" } } });
      const { kind, own } = made[Number(id.slice(4)) - 1];
      const output = kind === "rig-check" ? { riggable: true, rig_type: "biped" } : { model_url: url + "/model.glb" };
      return send(200, { code: 0, data: own || { status: "success", credits_consumed: { "rig-check": 0, rig: 25, retarget: 10 }[kind], output } });
    };
    return made;
  }

  it("gives a figure a skeleton and four moves, each ordered once", async () => {
    const made = figures();
    const { model } = await admin("POST", "", { prompt: "Rycerz", attack: "ranged" });
    await work();
    assert.match(world.orders[0].prompt, /two-legged.*no weapon/);
    assert.deepEqual(made.map((one) => [one.kind, one.input, one.animation]), [
      ["rig-check", "task-1", undefined], ["rig", "task-1", undefined], ...["idle", "walk", "shoot", "fall"].map((name) => ["retarget", "lab-2", "preset:" + name])]);
    assert.deepEqual(world.made.map((one) => [one.name, one.preset]), [["idle", "preset:idle"], ["run", "preset:walk"], ["attack", "preset:shoot"], ["death", "preset:fall"]]);
    const ready = (await admin("GET", "/" + model.id)).model;
    assert.deepEqual([ready.status, ready.credits, ready.figure.status, ready.figure.credits], ["ready", 40, "ready", 65]);
    assert.equal(ready.figure.fileUrl, "signed:models/ala/" + model.id + "/figure.glb");
    assert.ok(world.waits.includes(1) && world.waits.includes(10));
    await assert.rejects(admin("POST", "/" + model.id + "/animate", { attack: "melee" }), /ma już ruchy/);
    await admin("POST", "/" + model.id + "/delete");
    assert.equal(world.s3.objects.size, 0);
  });

  it("orders again only the move that failed, and the model stays ready", async () => {
    let bad = true;
    const made = figures((kind, order) => (bad && order.animation === "preset:slash" ? { status: "failed", error_code: 3 } : null));
    const id = await make();
    await assert.rejects(admin("POST", "/" + id + "/animate", { attack: "constructor" }), /walki/);
    await admin("POST", "/" + id + "/animate", { attack: "melee" });
    await work();
    let { model } = await admin("GET", "/" + id);
    assert.deepEqual([model.status, model.figure.status], ["ready", "error"]);
    assert.match(model.figure.error, /tylko ten ruch/);
    assert.ok(model.fileUrl);
    bad = false;
    const before = made.length;
    await admin("POST", "/" + id + "/animate", {});
    await work();
    ({ model } = await admin("GET", "/" + id));
    assert.equal(model.figure.status, "ready");
    assert.deepEqual(made.slice(before).map((one) => one.animation), ["preset:slash"]);
    assert.equal(world.orders.length, 1);
  });

  it("does not pay for a skeleton of something without two legs", async () => {
    const made = figures((kind) => (kind === "rig-check" ? { status: "success", output: { riggable: true, rig_type: "quadruped" } } : null));
    const id = await make();
    await admin("POST", "/" + id + "/animate", { attack: "melee" });
    await work();
    assert.match((await admin("GET", "/" + id)).model.figure.error, /dwóch nogach/);
    assert.deepEqual(made.map((one) => one.kind), ["rig-check"]);
    const { model } = await admin("POST", "", { prompt: "Wieża", kind: "tower" });
    await work();
    await assert.rejects(admin("POST", "/" + model.id + "/animate", { attack: "melee" }), /tylko postać/);
    await assert.rejects(admin("POST", "", { prompt: "Wieża", kind: "tower", attack: "melee" }), /tylko postać/);
  });

  it("waits when Tripo is busy and takes a free second try when the file could not be made", async () => {
    let busy = 2;
    const made = figures((kind) => (kind === "retarget" && busy-- > 0 ? { refuse: 429 } : null));
    const good = world.figure;
    world.figure = async () => { throw new Error("sharp"); };
    const id = await make();
    await admin("POST", "/" + id + "/animate", { attack: "melee" });
    await work();
    assert.match((await admin("GET", "/" + id)).model.figure.error, /przygotować postaci/);
    assert.equal(made.length, 6);
    world.figure = good;
    await admin("POST", "/" + id + "/animate", {});
    await work();
    assert.equal((await admin("GET", "/" + id)).model.figure.status, "ready");
    assert.equal(made.length, 6);
  });

  it("does not lose the model when the work on its moves goes silent", async () => {
    figures();
    const id = await make();
    await admin("POST", "/" + id + "/animate", { attack: "melee" });
    world.jobs = [];
    world.ddb.items.get("USER#ala\tMODEL#" + id).updatedAt -= 6 * 60 * 1000;
    const { model } = await admin("GET", "/" + id);
    assert.deepEqual([model.status, model.figure.status], ["ready", "error"]);
    await admin("POST", "/" + id + "/publish");
    assert.equal((await shelf()).models.length, 1);
    assert.match((await admin("GET", "/" + id)).model.figure.error, /stanęła/);
    await admin("POST", "/" + id + "/animate", {});
    const going = (await admin("GET", "")).models[0];
    assert.deepEqual([going.status, going.previewUrl], ["working", "signed:models/ala/" + id + "/preview"]);
    await assert.rejects(admin("POST", "/" + id + "/kind", { kind: "other" }), /gotowy/);
    await work();
    assert.equal((await admin("GET", "/" + id)).model.figure.status, "ready");
  });

  it("asks for one figure only", async () => {
    await admin("POST", "", { prompt: "Ninja", kind: "unit", attack: "melee" });
    await admin("POST", "", { prompt: "Skrzynia", kind: "other" });
    await handleJob(world.jobs[0], workDeps());
    await handleJob(world.jobs[1], workDeps());
    assert.match(world.orders[0].negative_prompt, /two characters/);
    assert.ok(world.orders[0].negative_prompt.length <= 255);
    assert.equal("negative_prompt" in world.orders[1], false);
  });

  it("sends a lost step again, and nothing is ordered twice", async () => {
    const { model } = await admin("POST", "", { prompt: "Golem" });
    const record = () => world.ddb.items.get("USER#ala\tMODEL#" + model.id);
    const [lost] = world.jobs.splice(0);
    await admin("GET", "");
    assert.equal(world.jobs.length, 0);
    record().updatedAt -= 61 * 1000;
    // Two pages open at the same time.
    const [seen] = await Promise.all([admin("GET", ""), admin("GET", "")]);
    assert.equal(seen.models[0].status, "working");
    assert.deepEqual(world.jobs, [lost]);
    await handleJob(world.jobs.shift(), workDeps());
    await handleJob(lost, workDeps());
    assert.equal(world.orders.length, 1);
    await work();
    assert.equal((await admin("GET", "")).models[0].status, "ready");
  });

  it("leaves a step that has begun alone, and gives up after three tries", async () => {
    const { model } = await admin("POST", "", { prompt: "Golem" });
    const record = () => world.ddb.items.get("USER#ala\tMODEL#" + model.id);
    world.jobs = [];
    for (let i = 0; i < 5; i++) {
      record().updatedAt -= 61 * 1000;
      await admin("GET", "");
    }
    assert.equal(world.jobs.length, 3);
    record().updatedAt -= 6 * 60 * 1000;
    assert.match((await admin("GET", "")).models[0].error, /stanęła/);
    await admin("POST", "/" + model.id + "/retry");
    world.jobs = [];
    record().claimed = record().step;
    record().updatedAt -= 61 * 1000;
    await admin("GET", "");
    assert.equal(world.jobs.length, 0);
  });

  it("asks again for a paid model instead of ordering a new one", async () => {
    world.glb = Buffer.from("<html>");
    const id = await make();
    let { model } = await admin("GET", "/" + id);
    assert.equal(model.status, "error");
    assert.equal(model.paidRetry, false);
    world.glb = GLB;
    await admin("POST", "/" + id + "/retry");
    await work();
    ({ model } = await admin("GET", "/" + id));
    assert.equal(model.status, "ready");
    assert.equal(world.orders.length, 1);
  });

  it("orders anew only after Tripo gave up", async () => {
    world.tasks = [{ status: "failed", error_code: 5 }];
    const id = await make();
    assert.equal((await admin("GET", "/" + id)).model.paidRetry, true);
    await admin("POST", "/" + id + "/retry");
    await work();
    assert.equal(world.orders.length, 2);
  });

  it("warns when it is not known whether the order arrived", async () => {
    world.drop = true;
    const id = await make();
    assert.match((await admin("GET", "/" + id)).model.error, /Nie wiadomo/);
    assert.equal(world.orders.length, 1);
  });

  it("explains a missing key, a wrong key and no credits", async () => {
    world.key = "";
    assert.match((await admin("GET", "/" + await make())).model.error, /Nie ma klucza/);
    world.key = "zly";
    assert.match((await admin("GET", "/" + await make())).model.error, /odrzuciło klucz/);
    world.key = KEY;
    world.refuse = { code: 2010, status: "error", message: "Insufficient balance" };
    assert.match((await admin("GET", "/" + await make())).model.error, /brakuje kredytów/);
  });

  it("checks the connection without an order", async () => {
    assert.equal((await admin("POST", "/check")).check.waiting, true);
    await work();
    const { check } = await admin("GET", "");
    assert.equal(check.ok, true);
    assert.equal(check.balance, 120.5);
    assert.equal(world.orders.length, 0);
  });

  it("keeps models apart and refuses bad requests", async () => {
    const id = await make();
    await assert.rejects(admin("GET", "/" + id, {}, "bartek"), (error) => error.status === 404);
    await assert.rejects(admin("POST", "", { prompt: " " }), /Opisz/);
    await assert.rejects(admin("POST", "", { prompt: "x", faces: 9e9 }), /szczegółowość/);
    await assert.rejects(handleShelf("GET", "/api/models", world.ddb, "t", null, apiDeps()), (error) => error.status === 401);
    for (let i = 0; i < 3; i++) await admin("POST", "", { prompt: "x" });
    await assert.rejects(admin("POST", "", { prompt: "x" }), (error) => error.status === 409);
  });

  it("removes everything with the account", async () => {
    const id = await make();
    await admin("POST", "/" + id + "/publish");
    await releaseModels(world.ddb, "t", "ala", apiDeps());
    assert.equal(world.s3.objects.size, 0);
    assert.equal(world.ddb.items.size, 0);
  });

  it("never writes the key down", async () => {
    await make();
    const all = JSON.stringify([[...world.ddb.items], world.logs, world.jobs, [...world.s3.objects].map(([k, v]) => k + v)]);
    assert.equal(all.includes(KEY), false);
  });
});
