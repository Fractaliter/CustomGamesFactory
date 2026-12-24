const { describe, it, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { fakeDdb, fakeKms, fakeS3 } = require("../../tools/local-agent/fakes");
const { handleMyMaps, releaseMyMaps, STEP_MS } = require("./my-maps");
const { adminHow, askHow, readDrafts, saveHow } = require("./how");
const { handleJob } = require("../agent/worker");

const KEY = "sk-ant-api03-ThisIsOnlyATestKey-0123456789wxyz";

describe("how to play for official maps", () => {
  let world;
  const table = "test";
  const map = () => world.ddb.items.get("MAP#rts\tMETA");
  const state = async () => adminHow(map(), (await readDrafts(world.ddb, table, "szef")).get("rts"));
  const ask = (id) => askHow(world.ddb, table, "szef", id || "rts", world.deps);

  async function work() {
    while (world.jobs.length) await handleJob(world.jobs.shift(), world.deps);
  }

  beforeEach(async () => {
    world = { ddb: fakeDdb(), jobs: [], answers: [], packs: [], keys: [] };
    world.ddb.items.set("MAP#rts\tMETA", { pk: "MAP#rts", sk: "META", id: "rts", official: true, name: "RTS", hash: "a1" });
    world.ddb.items.set("MAP#m-1\tMETA", { pk: "MAP#m-1", sk: "META", id: "m-1", official: false, hash: "b1" });
    world.deps = {
      ddb: world.ddb, table, bucket: "b", s3: fakeS3(), kms: fakeKms(), kmsKey: "k", log() {},
      queue: async (job) => { world.jobs.push(job); },
      pack: async (hash, name) => { world.packs.push(hash + "/" + name); return Buffer.from("{}"); },
      how: async (folder, item, key) => {
        world.keys.push(key);
        const answer = world.answers.shift() || { how: "Cel: zburz ratusz.", error: "", usd: 0.03, seconds: 9 };
        fs.writeFileSync(path.join(folder, "how.json"), JSON.stringify(answer));
        return { code: answer.how ? 0 : 1, problem: "" };
      },
    };
    await handleMyMaps({ requestContext: { http: { method: "POST" } }, rawPath: "/api/agent/key" }, world.ddb, table, { sub: "szef" }, { key: KEY }, () => {}, "Szef", world.deps);
  });

  it("shows players nothing until the admin saves it", async () => {
    assert.deepEqual(await state(), { text: "", old: false, status: "", draft: "", error: "", usd: 0 });
    await ask();
    assert.equal((await state()).status, "working");
    await assert.rejects(ask(), { status: 409 }, "two clicks are one bill");
    const job = world.jobs[0];
    await work();
    await handleJob(job, world.deps);
    assert.deepEqual(world.keys, [KEY], "the queue may repeat a job, the bill may not");
    assert.deepEqual(world.packs, ["manifest", "map", "catalog", "logic"].map((name) => "a1/" + name + ".json"));
    const ready = await state();
    assert.deepEqual([ready.status, ready.draft, ready.text, ready.usd], ["ready", "Cel: zburz ratusz.", "", 0.03]);
    assert.equal(map().how, undefined);

    await saveHow(world.ddb, table, "szef", "rts", " Cel: zburz ratusz przeciwnika.\r\nRada: buduj. ");
    assert.equal(map().how, "Cel: zburz ratusz przeciwnika.\nRada: buduj.");
    assert.equal(map().name, "RTS", "the rest of the record stays");
    assert.deepEqual(await state(), { text: map().how, old: false, status: "", draft: "", error: "", usd: 0 });
    map().hash = "a2";
    assert.equal((await state()).old, true);
  });

  it("tells about errors, keeps the old text and lets the admin try again", async () => {
    await saveHow(world.ddb, table, "szef", "rts", "Stary tekst");
    world.answers = [{ how: "", error: "Limit konta API jest wyczerpany.", usd: 0.01 }];
    await ask();
    await work();
    let now = await state();
    assert.deepEqual([now.status, now.error, now.text, now.draft], ["error", "Limit konta API jest wyczerpany.", "Stary tekst", ""]);
    world.deps.pack = async () => { throw new Error("pack 500"); };
    await ask();
    await work();
    assert.equal((await state()).status, "error");
    // The worker disappeared.
    await ask();
    world.jobs = [];
    world.ddb.items.get("USER#szef\tHOW#rts").updatedAt -= STEP_MS + 1;
    assert.equal((await state()).status, "error");
    await ask();
    assert.equal((await state()).status, "working");
    world.jobs = [];
    world.ddb.items.get("USER#szef\tHOW#rts").updatedAt -= STEP_MS + 1;
    world.deps.queue = async () => { throw new Error("queue"); };
    await ask();
    now = await state();
    assert.match(now.error, /uruchomić agenta/);
  });

  it("does not offer a text about another version of the map", async () => {
    await ask();
    await work();
    map().hash = "a2";
    assert.equal((await state()).draft, "");
  });

  it("takes only official maps, a key and a sensible text", async () => {
    await assert.rejects(ask("m-1"), { status: 400 });
    await assert.rejects(ask("nie-ma"), { status: 400 });
    await assert.rejects(saveHow(world.ddb, table, "szef", "m-1", "Tekst"), { status: 400 });
    await assert.rejects(saveHow(world.ddb, table, "szef", "rts", "  "), { status: 400 });
    await assert.rejects(saveHow(world.ddb, table, "szef", "rts", "a".repeat(1001)), { status: 400 });
    await ask();
    await work();
    assert.equal(JSON.stringify([...world.ddb.items.values()]).includes(KEY), false);
    await releaseMyMaps(world.ddb, table, "szef", world.deps.s3);
    assert.equal([...world.ddb.items.keys()].some((key) => key.startsWith("USER#szef")), false);
    await assert.rejects(ask(), { status: 400 }, "no key");
  });
});
