const { describe, it, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { fakeDdb, fakeS3 } = require("../../tools/local-agent/fakes");
const { handleAdminCredits } = require("./admin");
const { handleMyModels, readLow } = require("./models");
const { releaseCredits } = require("./credits");
const { handleJob } = require("../models/worker");

describe("credits", () => {
  let ddb;
  let jobs;
  let queueDown;
  let answers;
  const realFetch = globalThis.fetch;

  beforeEach(() => {
    process.env.UPLOADS_BUCKET = "uploads";
    ddb = fakeDdb();
    jobs = [];
    queueDown = false;
    answers = {};
  });

  const s3 = fakeS3();
  const deps = () => ({ s3, link: async (key) => key, queue: async (job) => { if (queueDown) throw new Error("down"); jobs.push(job); } });
  const panel = (method, route, body) => handleAdminCredits(method, "/api/admin/credits" + route, ddb, "t", body || {}, "szef", async (name) => name, async () => {});
  const grant = (amount, key) => panel("POST", "/ala", { amount, key: key || "key-" + Math.random().toString(36).slice(2) + "0000" });
  const open = (access) => panel("POST", "", { access, price: 50 });
  const mine = (method, route, body, claims) => handleMyModels(method, "/api/my-models" + route, ddb, "t", claims || { sub: "ala" }, body || {}, deps());
  const order = () => mine("POST", "", { prompt: "Golem", price: 50 });
  const state = () => mine("GET", "");
  // The history must always add up to the balance.
  async function balance() {
    const { credits } = await panel("GET", "/ala");
    assert.equal(credits.entries.reduce((sum, entry) => sum + entry.amount, 0), credits.balance);
    return credits.balance;
  }
  async function work() {
    globalThis.fetch = async (url, options) => {
      const post = options && options.method === "POST";
      const answer = post ? answers.post || { code: 0, data: { task_id: "x" } } : answers.get;
      if (answer === "drop") throw new TypeError("fetch failed");
      return { ok: answer.code === 0, status: answer.code === 0 ? 200 : 400, json: async () => answer };
    };
    try {
      while (jobs.length) {
        await handleJob(jobs.shift(), { ddb, s3, table: "t", bucket: "uploads", key: async () => "k", log() {}, queue: async (job) => { jobs.push(job); } });
      }
    } finally {
      globalThis.fetch = realFetch;
    }
  }

  it("is off until the admin turns it on", async () => {
    await grant(100);
    assert.deepEqual(await state(), { enabled: false });
    await assert.rejects(order(), (error) => error.status === 404);
    await open("admin");
    assert.deepEqual(await state(), { enabled: false });
    assert.equal((await mine("GET", "", {}, { sub: "szef", "cognito:groups": "[admin]" })).enabled, true);
    await open("all");
    assert.equal((await state()).enabled, true);
  });

  it("adds once for one click and never goes below zero", async () => {
    await grant(100, "same-key-1");
    await grant(100, "same-key-1");
    assert.equal(await balance(), 100);
    await assert.rejects(grant(-101), /poniżej zera/);
    await grant(-40);
    assert.equal(await balance(), 60);
    for (const bad of [0, 1.5, "x", 1e9]) await assert.rejects(grant(bad), /liczbę całkowitą/);
  });

  it("takes the price once and not from an empty purse", async () => {
    await open("all");
    await assert.rejects(order(), (error) => error.status === 402);
    await grant(70);
    const results = await Promise.allSettled([order(), order()]);
    assert.deepEqual(results.map((result) => result.status).sort(), ["fulfilled", "rejected"]);
    assert.equal(await balance(), 20);
    assert.equal((await state()).models.length, 1);
    await assert.rejects(mine("POST", "", { prompt: "x", price: 10 }), /Cena się zmieniła/);
  });

  it("stops at the daily limit of all players and does not charge for it", async () => {
    await handleAdminCredits("POST", "/api/admin/credits", ddb, "t", { access: "all", price: 50, daily: 80 }, "szef", async (name) => name, async () => {});
    await grant(500);
    await order();
    await order();
    await assert.rejects(order(), /jutro/);
    assert.equal(await balance(), 400);
    await assert.rejects(handleAdminCredits("POST", "/api/admin/credits", ddb, "t", { access: "all", price: 50, daily: 0 }, "szef", async (name) => name, async () => {}), /limit/);
    // An order that does not go out gives its part of the day back.
    ddb.items.clear();
    await handleAdminCredits("POST", "/api/admin/credits", ddb, "t", { access: "all", price: 50, daily: 80 }, "szef", async (name) => name, async () => {});
    await grant(50);
    const two = await Promise.allSettled([order(), order()]);
    assert.equal(two.filter((one) => one.status === "fulfilled").length, 1);
    assert.equal([...ddb.items.values()].find((item) => item.sk.startsWith("MODELDAY#")).used, 40);
  });

  it("refuses rude words and tells the admin when Tripo has no credits", async () => {
    await open("all");
    await grant(50);
    await assert.rejects(mine("POST", "", { prompt: "kurwa golem", price: 50 }), /niedozwolone/);
    assert.equal(await readLow(ddb, "t"), 0);
    answers = { post: { code: 2010 } };
    await order();
    await work();
    assert.equal(await balance(), 50);
    assert.ok(await readLow(ddb, "t"));
    // Tripo took nothing, so the day gets its part back, once.
    const used = () => [...ddb.items.values()].find((item) => item.sk.startsWith("MODELDAY#")).used;
    assert.equal(used(), 0);
    await work();
    assert.equal(used(), 0);
  });

  it("gives credits back once when Tripo makes nothing", async () => {
    await open("all");
    await grant(50);
    for (const failure of [{ post: { code: 1004 } }, { post: "drop" }, { get: { code: 0, data: { status: "failed" } } }]) {
      answers = failure;
      await order();
      assert.equal(await balance(), 0);
      const copy = { ...jobs[0] };
      await work();
      jobs.push(copy);
      await work();
      assert.equal(await balance(), 50);
      assert.equal((await state()).models[0].refunded, true);
    }
  });

  it("charges again for a retry only after a refund", async () => {
    await open("all");
    await grant(50);
    answers = { get: { code: 0, data: { status: "success", output: { model_url: "http://zly" } } } };
    const { model } = await order();
    await work();
    // Tripo made it, only our copy failed: the credits stay and the retry is free.
    assert.equal(await balance(), 0);
    await mine("POST", "/" + model.id + "/retry");
    assert.equal(await balance(), 0);
    answers = { get: { code: 0, data: { status: "failed" } } };
    await work();
    assert.equal(await balance(), 50);
    const tries = await Promise.allSettled([mine("POST", "/" + model.id + "/retry"), mine("POST", "/" + model.id + "/retry")]);
    assert.equal(tries.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(await balance(), 0);
  });

  it("gives credits back when the queue or the worker is gone", async () => {
    await open("all");
    await grant(50);
    queueDown = true;
    await order();
    assert.equal(await balance(), 50);
    queueDown = false;
    const { model } = await order();
    assert.equal(await balance(), 0);
    ddb.items.get("USER#ala\tMODEL#" + model.id).updatedAt -= 6 * 60 * 1000;
    await mine("POST", "/" + model.id + "/delete");
    assert.equal(await balance(), 50);
    await work();
    assert.equal(await balance(), 50);
  });

  it("leaves nothing after the account", async () => {
    await grant(50);
    await releaseCredits(ddb, "t", "ala");
    assert.equal([...ddb.items.keys()].some((key) => key.startsWith("USER#ala")), false);
  });
});
