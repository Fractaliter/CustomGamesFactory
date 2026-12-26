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
      ddb: fakeDdb(), s3: fakeS3(), key: KEY, glb: GLB, orders: [], jobs: [], logs: [], audit: [],
      tasks: [
        { status: "running", progress: 40 },
        { status: "success", credits_consumed: 40, output: { model_url: url + "/model.glb", rendered_image_url: url + "/preview.png" } },
      ],
    };
  });

  const apiDeps = () => ({ s3: world.s3, link: async (key) => "signed:" + key, queue: async (job) => { world.jobs.push(job); } });
  const workDeps = () => ({
    ddb: world.ddb, s3: world.s3, table: "t", bucket: "uploads", url, allowHttp: true,
    key: async () => world.key, queue: async (job) => { world.jobs.push(job); }, log: (text) => world.logs.push(text),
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
