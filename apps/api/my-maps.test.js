const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { fakeDdb, fakeKms, fakeS3 } = require("../../tools/local-agent/fakes");
const { handleMyMaps, markPlayed, releaseMyMaps, STEP_MS } = require("./my-maps");
const { mapIsPlayable, isTestMapId } = require("./maps");
const { handleJob, runSim } = require("../agent/worker");
const { handleJob: handleModelJob } = require("../models/worker");

const KEY = "sk-ant-api03-ThisIsOnlyATestKey-0123456789wxyz";
const PACK = {
  "manifest.json": { displayName: "Bagno", hash: "ab".repeat(32), view: "isometric", kind: "strategy", players: 2, bytes: 100 },
  "map.json": {
    tiles: ["wwwwwwwwww", "wabcffabcw", "wdefffdefw", "wwwwwwwwww"], buildZones: [{ x: 1, y: 1, width: 3, height: 2 }],
    starts: [{ x: 1, y: 1 }], waveSpawns: [{ x: 3, y: 2 }], paths: [{ tiles: [{ x: 3, y: 2 }, { x: 1, y: 1 }] }],
  },
  "catalog.json": {
    displayName: "Bagno", buildings: [{ id: "portal", role: "portal" }, { id: "jadowa-2a", role: "tower", label: "Mocny jad", cost: 9 }, { id: "zwykla", role: "tower", label: "Zwykła", cost: 4 },
      { id: "jadowa", role: "tower", label: "Jad", cost: 5, upgrades: ["jadowa-2a"] }],
    units: [{ id: "peasant", role: "worker" }, { id: "biegacz", role: "wave", label: "Pająk", hp: 9 }],
  },
  "logic.json": { lives: { start: 20 }, economy: { startingGold: 100 }, waves: { list: [{ hpScale: 1, units: [] }] } },
};

const GAME = {
  "manifest.json": { displayName: "Legion", hash: "cd".repeat(32), view: "action3d", kind: "strategy", players: 2, bytes: 100 },
  "map.json": {
    tiles: ["gggg", "wwww"], roads: [{ id: "a", points: [{ px: 500, py: 500 }, { px: 3500, py: 500 }] }], points: [{ id: "oboz", px: 1500, py: 500 }],
    structures: [{ id: "aniol-nexus", px: 2000, py: 500 }], starts: [{ x: 0, y: 0 }, { x: 1, y: 0 }],
  },
  "catalog.json": {
    displayName: "Legion", units: [{ id: "ignar", role: "hero" }, { id: "sluga", name: "Sługa", role: "melee", hp: 400, damage: 20, attackMs: 1200, range: 500 }],
    buildings: [{ id: "aniol-nexus", role: "nexus" }],
  },
  "logic.json": { startGold: 600, script: "script.luau" },
  "script.luau": "cgf.win()",
};

const HOW = "Każdy ma pięć kart i co rundę tajnie wybiera jedną.";
const BOARD = {
  "manifest.json": { displayName: "Pięć Lew", hash: "ef".repeat(32), view: "board", kind: "board", minPlayers: 1, players: 4, bytes: 100 },
  "board.json": { name: "Pięć Lew", about: "Bierz lewy.", how: HOW, minPlayers: 1, maxPlayers: 4 },
  "script.luau": "cgf.draw()",
  "preview.png": "obraz",
};

describe("player maps", () => {
  let world;

  // The work of cgf-sim: one entry of the plan is one step.
  function plan(...steps) {
    world.run = async (folder, item, key) => {
      world.runs.push({ pending: item.pending, key });
      const next = steps.shift();
      if (next.crash) return { code: 2, problem: "zły zapis" };
      const file = path.join(folder, "talk.json");
      const talk = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { version: 0, name: "", log: [], messages: ["secret prompt"], attempts: 5, usage: { usd: 0, seconds: 0 } };
      if (item.pending) talk.log.push({ who: "player", text: item.pending, version: talk.version });
      if (next.version) {
        const pack = path.join(folder, "versions", String(next.version));
        fs.mkdirSync(pack, { recursive: true });
        for (const [name, value] of Object.entries(next.pack || PACK)) fs.writeFileSync(path.join(pack, name), JSON.stringify(value));
        talk.name = (next.pack || PACK)["manifest.json"].displayName;
        talk.version = next.version;
        talk.log.push({ who: "map", text: "Wersja", version: next.version, usd: 0.1, seconds: 42 });
      }
      Object.assign(talk, { status: next.status, error: next.error || "", attempt: 1 });
      talk.waiting = next.asks ? [{}] : [];
      talk.usage.usd += 0.05;
      talk.usage.seconds += 21;
      fs.writeFileSync(file, JSON.stringify(talk));
      return { code: next.status === "error" ? 1 : 0, problem: "" };
    };
  }

  async function call(sub, method, route, body) {
    const reply = (status, payload) => ({ status, ...payload, raw: JSON.stringify(payload) });
    const event = { requestContext: { http: { method } }, rawPath: "/api" + route };
    const queue = async (job) => { world.jobs.push(job); };
    try {
      const answer = await handleMyMaps(event, world.ddb, "test", sub ? { sub } : null, body || {}, reply, "Ala", { ...world, queue, kmsKey: "k" });
      world.answers.push(answer.raw);
      return answer;
    } catch (error) {
      if (!error.status) throw error;
      world.answers.push(error.message);
      return { status: error.status, error: error.message };
    }
  }

  const deps = () => ({
    ...world, table: "test", bucket: "drafts", queue: async (job) => { world.jobs.push(job); }, log: (text) => world.logs.push(text),
    run: (...args) => world.run(...args),
    // One entry of world.hows is one answer; without it every instruction comes for free.
    how: async (folder, item, key) => {
      const rules = JSON.parse(fs.readFileSync(path.join(folder, "logic.json"), "utf8"));
      world.howRuns.push({ version: item.version, key, files: fs.readdirSync(folder).sort(), script: rules.script });
      const next = world.hows.shift() || {};
      if (next.crash) return { code: 2, problem: "zły zapis" };
      fs.writeFileSync(path.join(folder, "how.json"), JSON.stringify({ how: next.error ? "" : "Cel: wersja " + (item.version || item.id), error: next.error || "", usd: next.usd || 0, seconds: next.seconds || 0 }));
      return { code: next.error ? 1 : 0, problem: "" };
    },
  });

  async function work() {
    while (world.jobs.length) {
      const job = world.jobs.shift();
      world.done.push(job);
      await handleJob(job, deps());
    }
  }

  const item = (sub, sk) => world.ddb.items.get("USER#" + sub + "\t" + sk);

  beforeEach(() => {
    process.env.UPLOADS_BUCKET = "drafts";
    world = { ddb: fakeDdb(), s3: fakeS3(), kms: fakeKms(), jobs: [], done: [], runs: [], hows: [], howRuns: [], logs: [], answers: [] };
  });

  async function firstMap() {
    await call("alice", "POST", "/agent/key", { key: KEY });
    plan({ status: "working" }, { status: "ready", version: 1 });
    const made = await call("alice", "POST", "/my-maps", { text: "Bagno pełne pająków", difficulty: "easy" });
    return made.map;
  }

  it("asks for a login and stays off without a key service", async () => {
    assert.equal((await call(null, "GET", "/my-maps")).status, 401);
    const off = await handleMyMaps({ rawPath: "/api/my-maps" }, world.ddb, "test", { sub: "alice" }, {}, (status) => status, "Ala");
    assert.equal(off, 503);
  });

  it("lets only the chosen groups in during the tests", async () => {
    process.env.AGENT_GROUPS = "admin";
    try {
      const ask = (groups) => handleMyMaps({ rawPath: "/api/my-maps" }, world.ddb, "test", { sub: "alice", "cognito:groups": groups }, {}, (status) => status, "Ala", world);
      assert.deepEqual([await ask(undefined), await ask("[players administrators]"), await ask("[players admin]"), await ask("admin")], [400, 400, 200, 200]);
    } finally {
      delete process.env.AGENT_GROUPS;
    }
  });

  it("makes a map in steps and answers a remark", async () => {
    const map = await firstMap();
    assert.equal(map.status, "working");
    const waiting = await call("alice", "GET", "/my-maps/" + map.id);
    assert.deepEqual(waiting.log.map((entry) => entry.text), ["Bagno pełne pająków"]);
    assert.equal((await call("alice", "POST", "/my-maps/" + map.id + "/messages", { text: "Trudniej" })).status, 409);
    assert.equal((await call("alice", "POST", "/my-maps", { text: "Druga" })).status, 409, "one map at a time");
    await work();
    assert.deepEqual(world.runs.map((run) => run.pending), ["Bagno pełne pająków", undefined], "the text goes to the model once");
    assert.equal(world.runs[0].key, KEY);

    const ready = await call("alice", "GET", "/my-maps/" + map.id);
    assert.deepEqual([ready.map.status, ready.map.version, ready.map.name, ready.map.usd], ["ready", 1, "Bagno", 0.1]);
    assert.equal(ready.map.seconds, 42);
    assert.deepEqual([ready.log.at(-1).usd, ready.log.at(-1).seconds], [0.1, 42]);
    assert.equal(ready.raw.includes("secret prompt"), false);
    const preview = await call("alice", "GET", "/my-maps/" + map.id + "/preview");
    assert.deepEqual(preview.field, { rows: ["abc", "def"], portal: { x: 0, y: 0 }, spawn: { x: 2, y: 1 }, path: [{ x: 2, y: 1 }, { x: 0, y: 0 }] });
    assert.deepEqual(preview.towers.map((tower) => [tower.id, tower.stage]), [["zwykla", 0], ["jadowa", 0], ["jadowa-2a", 1]], "an upgrade stands right after its tower");
    assert.equal(preview.monsters.length, 1);

    plan({ status: "ready", version: 2 });
    assert.equal((await call("alice", "POST", "/my-maps/" + map.id + "/messages", { text: "Trudniej" })).status, 200);
    await work();
    assert.equal((await call("alice", "GET", "/my-maps")).maps[0].version, 2);
    assert.equal(item("alice", "AGENTLOCK"), undefined);
  });

  it("writes how to play for every version, and a version without it cannot be published", async () => {
    process.env.PACKS_BUCKET = "packs";
    const map = await firstMap();
    world.hows = [{ usd: 0.02, seconds: 5 }];
    await work();
    const open = async () => (await call("alice", "GET", "/my-maps/" + map.id)).map;
    let now = await open();
    assert.deepEqual([now.status, now.how, now.writing, now.usd.toFixed(2), now.seconds], ["ready", "Cel: wersja 1", false, "0.12", 47]);
    assert.deepEqual(world.howRuns[0], { version: 1, key: KEY, files: ["catalog.json", "logic.json", "manifest.json", "map.json"], script: undefined });

    // An answer in text keeps the version, so it needs no new instruction.
    plan({ status: "ready" });
    await call("alice", "POST", "/my-maps/" + map.id + "/messages", { text: "Dlaczego?" });
    await work();
    assert.equal(world.howRuns.length, 1);

    // The old text never stands for a new version. A failed try is paid for too.
    plan({ status: "ready", version: 2 });
    world.hows = [{ error: "Limit konta API jest wyczerpany.", usd: 0.01 }];
    await call("alice", "POST", "/my-maps/" + map.id + "/messages", { text: "Trudniej" });
    await work();
    now = await open();
    assert.deepEqual([now.status, now.version, now.how, now.usd.toFixed(2)], ["error", 2, "", "0.23"]);
    assert.match(now.error, /Limit konta/);
    const test = (await call("alice", "POST", `/my-maps/${map.id}/test`)).map;
    await markPlayed(world.ddb, "test", "alice", test.id, test.hash);
    assert.match((await call("alice", "POST", `/my-maps/${map.id}/publish`)).error, /Jak grać/);
    const runs = world.runs.length;
    assert.equal((await call("alice", "POST", "/my-maps/" + map.id + "/messages", { retry: true })).map.writing, true);
    await work();
    assert.equal(world.runs.length, runs, "the map is not made again");
    assert.equal((await open()).how, "Cel: wersja 2");
    assert.equal((await call("alice", "POST", `/my-maps/${map.id}/publish`)).map.published, 2);
    assert.equal(world.ddb.items.get("MAP#" + map.id + "\tMETA").how, "Cel: wersja 2");
  });

  it("gives an instruction to a map from before there were any, and reads the script of a game", async () => {
    await call("alice", "POST", "/agent/key", { key: KEY });
    plan({ status: "ready", version: 1, pack: GAME });
    const { map } = await call("alice", "POST", "/my-maps", { text: "Legion" });
    await work();
    const saved = item("alice", "MYMAP#" + map.id);
    delete saved.how;
    delete saved.howVersion;
    const retry = () => call("alice", "POST", "/my-maps/" + map.id + "/messages", { retry: true });
    world.hows = [{ crash: true }];
    await retry();
    await work();
    assert.equal((await call("alice", "GET", "/my-maps/" + map.id)).map.status, "error");
    // A message instead of a retry goes to the agent, and the instruction comes after it.
    plan({ status: "ready" });
    await call("alice", "POST", "/my-maps/" + map.id + "/messages", { text: "Dzięki" });
    await work();
    assert.deepEqual([world.runs.at(-1).pending, (await call("alice", "GET", "/my-maps/" + map.id)).map.how], ["Dzięki", "Cel: wersja 1"]);
    assert.ok(world.howRuns.at(-1).files.includes("script.luau"));
    assert.equal((await retry()).status, 400);
  });

  it("makes a game with its own rules only for an admin, and shows the question of the agent", async () => {
    const ask = (groups, body) => handleMyMaps({ requestContext: { http: { method: "POST" } }, rawPath: "/api/my-maps" }, world.ddb, "test", { sub: "alice", "cognito:groups": groups }, body,
      (status, value) => ({ status, ...value }), "Ala", { ...world, queue: async (job) => { world.jobs.push(job); }, kmsKey: "k" });
    await call("alice", "POST", "/agent/key", { key: KEY });
    await assert.rejects(ask("[players]", { text: "Legion", kind: "script" }), { status: 403 });
    await assert.rejects(ask("[admin]", { text: "Legion", kind: "inne" }), { status: 400 });
    plan({ status: "ready", asks: true }, { status: "ready", version: 1, pack: GAME });
    const made = await ask("[players admin]", { text: "Legion", kind: "script" });
    assert.deepEqual([made.status, made.map.kind, made.map.asking], [200, "script", false]);
    await work();
    const asked = (await call("alice", "GET", "/my-maps/" + made.map.id)).map;
    assert.deepEqual([asked.status, asked.asking, asked.version], ["ready", true, 0]);
    assert.equal((await call("alice", "POST", "/my-maps/" + made.map.id + "/messages", { text: "Wybierz sam" })).map.asking, false);
    await work();
    const preview = await call("alice", "GET", "/my-maps/" + made.map.id + "/preview");
    assert.deepEqual([preview.kind, preview.players, preview.script], ["script", 2, JSON.stringify("cgf.win()")]);
    assert.deepEqual(preview.units, [{ name: "Sługa", role: "melee", hp: 400, damage: 20, attackMs: 1200, range: 0.5 }]);
    assert.deepEqual([preview.field.roads[0][1], preview.field.points], [{ x: 3.5, y: 0.5 }, [{ id: "oboz", x: 1.5, y: 0.5 }]]);
  });

  it("shows a new version of a map seen from above", async () => {
    await call("alice", "POST", "/agent/key", { key: KEY });
    plan({ status: "ready", version: 1, pack: {
      ...GAME,
      "map.json": {
        tiles: ["gppg", "wwww"], mines: [{ x: 1, y: 1 }], paths: [{ id: "north", tiles: [{ x: 1, y: 0 }, { x: 2, y: 0 }] }], starts: [{ x: 0, y: 0 }, { x: 3, y: 0 }],
        placements: [{ unit: "hall", x: 0, y: 0, start: "start-1" }, { unit: "peasant", x: 1, y: 0, start: "start-1" }, { unit: "gold-mine", x: 1, y: 1 }],
      },
      "catalog.json": {
        displayName: "Obozy", units: [{ id: "peasant", label: "Budowniczy", role: "worker", mobile: true, hp: 40, damage: 8, attackPeriod: 1.2, range: 1 }],
        buildings: [{ id: "hall", label: "Ratusz", role: "start", mobile: false, hp: 250, damage: 12, attackPeriod: 3, range: 3 }, { id: "gold-mine", label: "Kopalnia", role: "resource" }],
      },
      "logic.json": { mode: "two-camps", economy: { startingGold: 160 }, script: "script.luau", scriptApi: 1 },
    } });
    const { map } = await handleMyMaps({ requestContext: { http: { method: "POST" } }, rawPath: "/api/my-maps" }, world.ddb, "test", { sub: "alice", "cognito:groups": "[admin]" }, { text: "Obozy", kind: "script" },
      (status, value) => ({ status, ...value }), "Ala", { ...world, queue: async (job) => { world.jobs.push(job); }, kmsKey: "k" });
    await work();
    const preview = await call("alice", "GET", "/my-maps/" + map.id + "/preview");
    assert.deepEqual([preview.kind, preview.players, preview.gold, preview.name], ["script", 2, 160, "Obozy"]);
    assert.deepEqual(preview.field, {
      rows: ["gppg", "wwww"], roads: [[{ x: 1.5, y: 0.5 }, { x: 2.5, y: 0.5 }]], points: [{ id: "mine-1", x: 1.5, y: 1.5 }], buildings: [{ x: 0.5, y: 0.5 }], starts: [{ x: 0.5, y: 0.5 }, { x: 3.5, y: 0.5 }],
    });
    assert.deepEqual(preview.units.map((unit) => [unit.name, unit.role, unit.attackMs]), [["Budowniczy", "worker", 1200], ["Ratusz", "start", 3000]]);
  });

  it("starts the right agent for each kind of map", async () => {
    const folder = fs.mkdtempSync(path.join(require("os").tmpdir(), "cgf-run-"));
    const command = [process.execPath, "-e", "require('fs').writeFileSync(process.argv[2] + '/args.json', JSON.stringify(process.argv.slice(1)))", "--"].filter((part) => part !== "--");
    const args = async (kind) => {
      assert.equal((await runSim(command, "packs", folder, { kind, difficulty: "easy", model: "m", pending: "Opis" }, KEY)).code, 0);
      return JSON.parse(fs.readFileSync(path.join(folder, "args.json"), "utf8"));
    };
    try {
      assert.deepEqual((await args("script")).slice(0, 5), ["game", folder, "--packs", "packs", "--step"]);
      assert.deepEqual((await args("board")).slice(0, 3), ["boardgame", folder, "--step"]);
      assert.deepEqual((await args(undefined)).slice(0, 5), ["talk", folder, "--template", path.join("packs", "tower-defense"), "--step"]);
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  });

  it("hides the key, the draft and the talk from another account", async () => {
    const map = await firstMap();
    await work();
    assert.equal((await call("bob", "GET", "/agent/key")).key.set, false);
    assert.deepEqual((await call("bob", "GET", "/my-maps")).maps, []);
    for (const [method, route] of [["GET", ""], ["GET", "/preview"], ["POST", "/messages"], ["POST", "/delete"]]) {
      assert.equal((await call("bob", method, "/my-maps/" + map.id + route, { text: "Oddaj" })).status, 404, route);
    }
    // A cipher moved to another account does not open.
    world.ddb.items.set("USER#bob\tAGENTKEY", { ...item("alice", "AGENTKEY"), pk: "USER#bob" });
    const own = await call("bob", "POST", "/my-maps", { text: "Moja" });
    const runs = world.runs.length;
    await work();
    assert.equal(world.runs.length, runs);
    assert.equal((await call("bob", "GET", "/my-maps/" + own.map.id)).map.status, "error");
  });

  it("leaves the key in no answer, queue, log, record or file", async () => {
    const map = await firstMap();
    await work();
    assert.deepEqual((await call("alice", "GET", "/agent/key")).key.last4, "wxyz");
    assert.equal((await call("alice", "POST", "/my-maps/" + map.id + "/messages", { text: "mój klucz to " + KEY })).status, 400);
    await call("alice", "POST", "/agent/key", { key: KEY + " " + KEY });
    world.kms = { send: async (command) => { throw new Error(String(command.input.Plaintext)); } };
    assert.equal((await call("alice", "POST", "/agent/key", { key: KEY })).status, 503);
    const everything = JSON.stringify([world.answers, world.done, world.logs, [...world.ddb.items.values()], [...world.s3.objects].map(([name, bytes]) => name + bytes)]);
    assert.equal(everything.includes(KEY), false);
    assert.equal(everything.includes(Buffer.from(KEY).toString("base64")), false);
  });

  it("does not run the same job twice", async () => {
    await firstMap();
    const job = world.jobs[0];
    await Promise.all([handleJob(job, deps()), handleJob(job, deps())]);
    await handleJob(job, deps());
    assert.equal(world.runs.length, 1);
  });

  it("keeps the message after a crash and tries again", async () => {
    const map = await firstMap();
    plan({ crash: true });
    await work();
    let now = await call("alice", "GET", "/my-maps/" + map.id);
    assert.deepEqual([now.map.status, now.log.length], ["error", 1]);
    plan({ status: "error", error: "Limit konta API jest wyczerpany." }, { status: "ready", version: 1 });
    await call("alice", "POST", "/my-maps/" + map.id + "/messages", { retry: true });
    await work();
    now = await call("alice", "GET", "/my-maps/" + map.id);
    assert.deepEqual([now.map.status, now.map.error, world.runs[1].pending], ["error", "Limit konta API jest wyczerpany.", "Bagno pełne pająków"]);
    await call("alice", "POST", "/my-maps/" + map.id + "/messages", { retry: true });
    await work();
    now = await call("alice", "GET", "/my-maps/" + map.id);
    assert.deepEqual([now.map.status, now.map.version, world.runs[2].pending], ["ready", 1, undefined]);
    assert.equal((await call("alice", "POST", "/my-maps/" + map.id + "/messages", { retry: true })).status, 400);
  });

  it("frees a map when the worker disappears", async () => {
    const map = await firstMap();
    world.jobs = [];
    item("alice", "MYMAP#" + map.id).updatedAt -= STEP_MS + 1;
    item("alice", "AGENTLOCK").until -= STEP_MS + 1;
    assert.equal((await call("alice", "GET", "/my-maps/" + map.id)).map.status, "error");
    assert.equal((await call("alice", "POST", "/my-maps/" + map.id + "/messages", { retry: true })).map.status, "working");
  });

  it("removes the key, maps and talks with the account, also during the work", async () => {
    await firstMap();
    const run = world.run;
    world.run = async (...args) => {
      const done = await run(...args);
      await releaseMyMaps(world.ddb, "test", "alice", world.s3);
      return done;
    };
    await work();
    assert.equal(world.ddb.items.size, 0);
    assert.equal(world.s3.objects.size, 0);
  });

  it("deletes a map with its files", async () => {
    const map = await firstMap();
    await work();
    assert.ok(world.s3.objects.size > 0);
    assert.equal((await call("alice", "POST", "/my-maps/" + map.id + "/delete")).status, 200);
    assert.equal(world.s3.objects.size, 0);
    assert.equal((await call("alice", "GET", "/my-maps/" + map.id)).status, 404);
  });

  it("gives the agent copies of the chosen models, made once", async () => {
    const admin = async (body) => {
      const event = { requestContext: { http: { method: "POST" } }, rawPath: "/api/my-maps" };
      const claims = { sub: "alice", "cognito:groups": "[admin]" };
      return handleMyMaps(event, world.ddb, "test", claims, body, (status, payload) => ({ status, ...payload }), "Ala", { ...world, queue: async (job) => { world.jobs.push(job); }, kmsKey: "k" })
        .catch((error) => ({ status: error.status, error: error.message }));
    };
    const put = (sub, sk, value) => world.ddb.items.set("USER#" + sub + "\t" + sk, { pk: "USER#" + sub, sk, ...value });
    const models = path.join(__dirname, "../web/models");
    put("alice", "MODEL#t-1", { name: "Moja\nbaszta", kind: "tower", status: "ready", file: "models/alice/t-1/model.glb" });
    put("alice", "MODEL#t-2", { name: "Rycerz", kind: "unit", status: "ready", file: "models/alice/t-2/model.glb" });
    put("alice", "MODEL#t-3", { name: "Zamek", kind: "building", status: "working" });
    put("alice", "RES#r-1", { name: "Postać z pliku", kind: "3d", status: "ready", s3Key: "resources/alice/r-1" });
    put("alice", "RES#r-2", { name: "Obraz", kind: "2d", status: "ready", s3Key: "resources/alice/r-2" });
    put("bob", "MODEL#t-9", { name: "Cudzy", kind: "tower", status: "ready", file: "models/bob/t-9/model.glb" });
    world.s3.objects.set("models/alice/t-1/model.glb", fs.readFileSync(path.join(models, "moba/aniol-wieza.glb")));
    world.s3.objects.set("resources/alice/r-1", fs.readFileSync(path.join(models, "noctis.glb")));
    await call("alice", "POST", "/agent/key", { key: KEY });
    const script = (looks) => ({ text: "Obrona", kind: "script", looks });
    for (const [looks, reason] of [[{ official: false }, /choć jeden/], [{ own: ["t-9"] }, /Nie ma gotowego/], [{ own: ["t-3"] }, /Nie ma gotowego/], [{ own: ["r-2"] }, /Nie ma gotowego/], [{ own: ["t-2"] }, /to postać/]]) {
      const answer = await admin(script(looks));
      assert.ok(answer.status === 400 && reason.test(answer.error), JSON.stringify(answer));
    }

    const seen = [];
    plan({ status: "ready", asks: true }, { status: "ready", version: 1, pack: GAME });
    const talk = world.run;
    world.run = async (folder, ...rest) => {
      const own = path.join(folder, "own");
      seen.push({ list: JSON.parse(fs.readFileSync(path.join(own, "models.json"), "utf8")), files: fs.readdirSync(own).sort() });
      return talk(folder, ...rest);
    };
    const { map } = await admin(script({ official: false, own: ["t-1", "r-1", "t-1"] }));
    assert.deepEqual(map.looks, { official: false, own: ["Moja baszta", "Postać z pliku"], fresh: 0 });
    await work();
    // The originals may go, the map keeps its copies.
    world.s3.objects.delete("models/alice/t-1/model.glb");
    await call("alice", "POST", "/my-maps/" + map.id + "/messages", { text: "Tak" });
    await work();
    assert.equal((await call("alice", "GET", "/my-maps/" + map.id)).map.version, 1, world.logs.join());
    assert.deepEqual(seen[0], seen[1]);
    assert.deepEqual(seen[0].files, ["models.json", "moj-1.glb"]);
    const [tower, figure] = seen[0].list.models;
    assert.deepEqual([seen[0].list.official, tower.id, tower.name, tower.kind, tower.error], [false, "moj-1", "Moja baszta", "tower", undefined]);
    assert.ok(tower.wide > 0.6 && tower.wide < 0.7 && /szkielet/.test(figure.error));
    await call("alice", "POST", "/my-maps/" + map.id + "/delete");
    assert.equal([...world.s3.objects.keys()].some((key) => key.startsWith("drafts/")), false);
    assert.equal((await admin({ text: "Zwykła", kind: "script" })).map.looks, null);
  });

  // New models: how many, whether the credits are enough, and what happens when they are ready.
  describe("new models", () => {
    const ORDERS = ["Twierdza", "Wieża", "Brama", "Mur"].map((name, index) => ({ id: "nowy-" + (index + 1), name, kind: index ? "tower" : "building", prompt: "A " + name + " of ice" }));
    const settings = (access, price) => world.ddb.items.set("SETTINGS\tMODELS", { pk: "SETTINGS", sk: "MODELS", access, price });
    const credits = (balance) => world.ddb.items.set("USER#alice\tCREDITS", { pk: "USER#alice", sk: "CREDITS", balance });
    const balance = () => item("alice", "CREDITS").balance;
    const models = () => [...world.ddb.items.values()].filter((one) => one.sk.startsWith("MODEL#"));
    let modelJobs;

    async function ask(route, body, groups) {
      const event = { requestContext: { http: { method: body ? "POST" : "GET" } }, rawPath: "/api/my-maps" + route };
      const deps = { ...world, queue: async (job) => { world.jobs.push(job); }, kmsKey: "k", models: { s3: world.s3, queue: async (job) => { modelJobs.push(job); } } };
      return handleMyMaps(event, world.ddb, "test", { sub: "alice", "cognito:groups": groups === undefined ? "[admin]" : groups }, body || {}, (status, payload) => ({ status, ...payload }), "Ala", deps)
        .catch((error) => { if (!error.status) throw error; return { status: error.status, error: error.message }; });
    }

    // Claude has asked, and the player sees `count` proposed models.
    async function asked(count) {
      world.ddb.items.set("USER#alice\tTRIPOCHECK", { pk: "USER#alice", sk: "TRIPOCHECK", at: Date.now(), ok: true, balance: 1000 });
      await call("alice", "POST", "/agent/key", { key: KEY });
      world.seen = [];
      const steps = [{ asks: true, orders: ORDERS.slice(0, count) }, { version: 1 }];
      world.run = async (folder, map) => {
        const file = path.join(folder, "talk.json");
        const talk = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { version: 0, name: "", log: [], attempts: 5, attempt: 1, usage: { usd: 0, seconds: 0 } };
        world.seen.push({ dressing: Boolean(map.dressing), models: JSON.parse(fs.readFileSync(path.join(folder, "own/models.json"), "utf8")), files: fs.readdirSync(path.join(folder, "own")).sort() });
        const next = map.dressing ? { version: talk.version + 1 } : steps.shift() || {};
        if (map.pending) talk.log.push({ who: "player", text: map.pending });
        talk.log.push({ who: "agent", text: "Tekst", orders: next.orders });
        if (next.version) {
          const pack = path.join(folder, "versions", String(next.version));
          fs.mkdirSync(pack, { recursive: true });
          for (const [name, value] of Object.entries(GAME)) fs.writeFileSync(path.join(pack, name), JSON.stringify(value));
          talk.version = next.version;
        }
        Object.assign(talk, { status: "ready", error: "", waiting: next.asks ? [{}] : [] });
        fs.writeFileSync(file, JSON.stringify(talk));
        return { code: 0, problem: "" };
      };
      const { map, ...rest } = await ask("", { text: "Lodowa kraina", kind: "script", looks: { fresh: count } });
      assert.equal(rest.status, 200, rest.error);
      await work();
      return map.id;
    }

    // One look of the worker at every waiting model.
    async function tripo() {
      const now = modelJobs.splice(0);
      for (const job of now) {
        await handleModelJob(job, {
          ddb: world.ddb, table: "test", bucket: "drafts", s3: world.s3, url: world.url, allowHttp: true, key: async () => "tsk", log: (text) => world.logs.push(text),
          queue: async (next) => { modelJobs.push(next); }, dress: async (next) => { world.jobs.push(next); },
        });
      }
    }

    beforeEach(() => {
      modelJobs = [];
      world.tasks = new Map();
      world.http = http.createServer(async (request, response) => {
        const parts = [];
        for await (const part of request) parts.push(part);
        const send = (data) => response.end(JSON.stringify({ code: 0, data }));
        if (request.url === "/model.glb") return response.end(fs.readFileSync(path.join(__dirname, "../web/models/moba/demon-wieza.glb")));
        if (request.method === "POST") {
          const name = JSON.parse(Buffer.concat(parts)).prompt.match(/A (\S+) of ice/)[1];
          world.tasks.set(name, "running");
          return send({ task_id: encodeURIComponent(name) });
        }
        const status = world.tasks.get(decodeURIComponent(decodeURIComponent(request.url.split("/").pop())));
        return send({ status, progress: 50, credits_consumed: 40, output: { model_url: world.url + "/model.glb" } });
      });
      return new Promise((resolve) => world.http.listen(0, "127.0.0.1", () => {
        world.url = "http://127.0.0.1:" + world.http.address().port;
        resolve();
      }));
    });
    afterEach(() => world.http.close());

    it("checks before the start whether the credits are enough", async () => {
      await call("alice", "POST", "/agent/key", { key: KEY });
      const start = (fresh, groups) => ask("", { text: "Mapa", kind: "script", looks: { fresh } }, groups);
      assert.equal((await start(1.5)).status, 400);
      assert.match((await start(2)).error, /Nie znam jeszcze stanu konta Tripo/);
      const check = (value) => world.ddb.items.set("USER#alice\tTRIPOCHECK", { pk: "USER#alice", sk: "TRIPOCHECK", at: Date.now(), ok: true, balance: 100, ...value });
      check({ at: Date.now() - 3600000 });
      assert.equal((await start(2)).status, 409, "an old balance says nothing");
      check({});
      const poor = await start(3);
      assert.ok(poor.status === 402 && /jest za mało kredytów: 100/.test(poor.error) && /Starczy na 2 z 3/.test(poor.error), poor.error);
      check({ balance: 100000 });
      assert.match((await start(101)).error, /jest miejsce na 100/);
      assert.equal(models().length, 0);
      const fine = await start(2);
      assert.deepEqual(fine.map.looks, { official: true, own: [], fresh: 2 });
    });

    it("takes all credits with the agreement, once, and only for proposed models", async () => {
      const { checkOrder } = require("./models");
      settings("off", 50);
      await assert.rejects(checkOrder(world.ddb, "test", "alice", 1, false), /wyłączone/);
      settings("all", 50);
      const id = await asked(4);
      const agree = (order, price, groups) => ask("/" + id + "/messages", { text: "Zgoda", order, price }, groups);
      const all = ORDERS.map((order) => order.id);
      credits(120);
      const poor = await agree(all, 200, "");
      assert.ok(poor.status === 402 && /Starczy na 2 z 4/.test(poor.error), poor.error);
      credits(230);
      assert.equal((await agree(all, 100, "")).status, 409, "another price than on the screen");
      assert.equal((await agree(["nowy-9"], 50, "")).status, 409);
      assert.deepEqual([balance(), models().length, modelJobs.length], [230, 0, 0]);
      const answers = await Promise.all([agree(all, 200, ""), agree(all, 200, "")]);
      assert.deepEqual(answers.map((answer) => answer.status).sort(), [200, 409], JSON.stringify(answers));
      assert.deepEqual([balance(), models().length], [30, 4]);
      assert.equal(item("alice", "MYMAP#" + id).orders.length, 4);
      assert.equal((await agree(all, 200, "")).status, 409);
      assert.equal(balance(), 30);
    });

    it("makes the map at once and puts the models in when the last one is ready", async () => {
      settings("all", 50);
      credits(200);
      const id = await asked(4);
      assert.equal((await ask("/" + id + "/messages", { text: "Zgoda", order: ORDERS.map((order) => order.id), price: 200 }, "")).status, 200);
      await work();
      let shown = await ask("/" + id, null, "");
      assert.deepEqual([shown.map.version, shown.map.looks.price, shown.map.orders.map((order) => order.status).join()], [1, 50, "working,working,working,working"]);
      assert.ok(world.seen[1].models.models.every((model) => model.waiting) && world.seen[1].models.new === 4);

      await tripo();
      assert.deepEqual([...world.tasks.keys()], ["Twierdza", "Wieża", "Brama"], "three at once");
      world.tasks.set("Twierdza", "success");
      world.tasks.set("Wieża", "failed");
      await tripo();
      await work();
      assert.equal(balance(), 50, "a failed model gives the credits back");
      assert.equal((await ask("/" + id, null, "")).map.version, 1, "the others are still being made");
      world.tasks.set("Brama", "success");
      await tripo();
      assert.ok(world.tasks.has("Mur"), "the fourth starts after the first");
      world.tasks.set("Mur", "success");
      while (modelJobs.length) await tripo();
      await work();

      shown = await ask("/" + id, null, "");
      assert.deepEqual([shown.map.version, shown.map.status, shown.map.how !== "", shown.map.orders.map((order) => order.status).join()], [2, "ready", true, "ready,error,ready,ready"], world.logs.join());
      assert.equal(world.howRuns.length, 1, "the same rules need no new instruction");
      const last = world.seen.at(-1);
      assert.deepEqual([last.dressing, last.files, world.seen.length], [true, ["models.json", "nowy-1.glb", "nowy-3.glb", "nowy-4.glb"], 3]);
      assert.match(last.models.models[1].error, /nie zrobiło tego modelu/);
      assert.equal(item("alice", "AGENTLOCK"), undefined);
    });
  });

  it("lets the player choose from any number of own models", async () => {
    await call("alice", "POST", "/agent/key", { key: KEY });
    const own = Array.from({ length: 40 }, (_, index) => "t-" + index);
    own.forEach((id) => world.ddb.items.set("USER#alice\tMODEL#" + id, { pk: "USER#alice", sk: "MODEL#" + id, name: id, kind: "tower", status: "ready", file: "models/alice/" + id + "/model.glb" }));
    const event = { requestContext: { http: { method: "POST" } }, rawPath: "/api/my-maps" };
    const { map } = await handleMyMaps(event, world.ddb, "test", { sub: "alice", "cognito:groups": "[admin]" }, { text: "Dużo wież", kind: "script", looks: { own } }, (status, payload) => payload, "Ala", { ...world, queue: async () => {}, kmsKey: "k" });
    assert.deepEqual(map.looks.own, own);
  });

  it("makes a board game of an admin with pictures, and the trial needs no room", async () => {
    process.env.PACKS_BUCKET = "packs";
    const admin = (method, route, body) => {
      const reply = (status, payload) => ({ status, ...payload });
      return handleMyMaps({ requestContext: { http: { method } }, rawPath: "/api" + route }, world.ddb, "test", { sub: "alice", "cognito:groups": "[admin]" }, body || {}, reply, "Ala", { ...world, queue: async (job) => { world.jobs.push(job); }, kmsKey: "k" });
    };
    const sharp = require("../agent/model/node_modules/sharp");
    const photo = await sharp({ create: { width: 2000, height: 1000, channels: 3, background: "#804020" } }).jpeg().toBuffer();
    const put = (id, kind, bytes) => {
      world.ddb.items.set("USER#alice\tRES#" + id, { pk: "USER#alice", sk: "RES#" + id, id, name: "Smok  czerwony", kind, status: "ready", s3Key: "resources/alice/" + id });
      world.s3.objects.set("drafts:resources/alice/" + id, bytes);
    };
    put("a", "2d", photo);
    put("b", "2d", Buffer.from("to nie obraz"));
    put("c", "3d", photo);
    await admin("POST", "/agent/key", { key: KEY });
    assert.equal((await call("alice", "POST", "/my-maps", { text: "Karty", kind: "board" })).status, 403);
    for (const pictures of [["c"], ["nic"], Array.from({ length: 31 }, (_, i) => "x" + i)]) await assert.rejects(admin("POST", "/my-maps", { text: "Karty", kind: "board", pictures }), { status: 400 });

    plan({ status: "ready", asks: true }, { version: 1, status: "ready", pack: BOARD });
    const seen = [];
    const run = world.run;
    world.run = async (folder, item, key) => {
      const list = JSON.parse(fs.readFileSync(path.join(folder, "own/pictures.json"), "utf8")).pictures;
      seen.push([list, await sharp(path.join(folder, "own/obraz-1.png")).metadata().then(({ format, width }) => [format, width])]);
      return run(folder, item, key);
    };
    const { map } = await admin("POST", "/my-maps", { text: "Karty", kind: "board", pictures: ["a", "b", "a"] });
    assert.deepEqual(map.pictures, ["Smok czerwony", "Smok czerwony"]);
    await work();
    assert.equal((await admin("GET", "/my-maps")).maps[0].asking, true);
    // The copies are made once, and a file deleted by the player stays in the game.
    world.s3.objects.delete("drafts:resources/alice/a");
    await admin("POST", "/my-maps/" + map.id + "/messages", { text: "Tak" });
    await work();
    const wanted = [[{ id: "obraz-1", name: "Smok czerwony", wide: 1024, high: 512 }], ["png", 1024]];
    assert.deepEqual(seen, [wanted, wanted]);
    assert.equal(world.howRuns.length, 0);
    const [made] = (await admin("GET", "/my-maps")).maps;
    assert.deepEqual([made.status, made.version, made.how, made.name], ["ready", 1, HOW, "Pięć Lew"]);
    const shown = await admin("GET", "/my-maps/" + map.id + "/preview");
    assert.equal(shown.kind, "board");
    assert.match(shown.picture, /^data:image\/png;base64,/);

    await assert.rejects(admin("POST", "/my-maps/" + map.id + "/publish"), { status: 400 });
    const test = (await admin("POST", "/my-maps/" + map.id + "/test")).map;
    assert.deepEqual([test.view, test.minPlayers, test.players], ["board", 1, 4]);
    assert.equal((await admin("POST", "/my-maps/" + map.id + "/played", { hash: "00" })).map.played, 0);
    assert.equal((await admin("POST", "/my-maps/" + map.id + "/played", { hash: test.hash })).map.played, 1);
    assert.equal((await admin("POST", "/my-maps/" + map.id + "/publish")).map.published, 1);
    const record = world.ddb.items.get("MAP#" + map.id + "\tMETA");
    assert.deepEqual([record.view, record.kind, record.game, record.minPlayers, record.listed], ["board", "board", "board", 1, true]);
  });

  it("a player tests a version, publishes it and takes it down", async () => {
    process.env.PACKS_BUCKET = "packs";
    await call("alice", "POST", "/agent/key", { key: KEY });
    plan({ version: 1, status: "ready" }, { version: 2, status: "ready" });
    const { map } = await call("alice", "POST", "/my-maps", { text: "Bagno" });
    await work();
    const record = (id) => world.ddb.items.get("MAP#" + id + "\tMETA");
    assert.equal((await call("alice", "POST", `/my-maps/${map.id}/publish`)).status, 400);
    assert.equal((await call("bob", "POST", `/my-maps/${map.id}/test`)).status, 404);

    const test = (await call("alice", "POST", `/my-maps/${map.id}/test`)).map;
    assert.ok(isTestMapId(test.id));
    assert.ok(world.s3.objects.has("packs:" + test.hash + "/map.json"));
    assert.equal(mapIsPlayable(record(test.id), "alice"), true);
    assert.equal(mapIsPlayable(record(test.id), "bob"), false);
    assert.equal((await call("alice", "POST", `/my-maps/${map.id}/publish`)).status, 400);
    await markPlayed(world.ddb, "test", "alice", test.id, test.hash);
    const live = (await call("alice", "POST", `/my-maps/${map.id}/publish`)).map;
    assert.equal(live.published, 1);
    assert.equal(mapIsPlayable(record(map.id), "bob"), true);
    assert.equal(record(map.id).author, "Ala");
    assert.equal(record(map.id).game, "td");
    assert.ok(record(map.id).usd > 0 && record(map.id).seconds > 0);
    assert.equal((await call("bob", "POST", `/my-maps/${map.id}/unpublish`)).status, 404);

    // A new version needs its own test, and the public one stays.
    await call("alice", "POST", `/my-maps/${map.id}/messages`, { text: "Trudniej" });
    await work();
    assert.equal((await call("alice", "POST", `/my-maps/${map.id}/publish`)).status, 400);
    assert.equal(record(map.id).version, 1);
    assert.equal((await call("alice", "GET", "/my-maps")).maps[0].published, 1);
    assert.equal((await call("alice", "POST", `/my-maps/${map.id}/unpublish`)).map.published, 0);
    assert.equal(record(map.id), undefined);
    await call("alice", "POST", `/my-maps/${map.id}/delete`);
    assert.equal([...world.ddb.items.keys()].some((key) => key.includes(map.id)), false);
  });
});
