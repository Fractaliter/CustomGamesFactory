const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const validator = require("./validate-pack");

const twoCamps = path.join(__dirname, "..", "official-maps", "two-camps");
const towerDefense = path.join(__dirname, "..", "official-maps", "tower-defense");
const rts = path.join(__dirname, "..", "official-maps", "rts");
const moba = path.join(__dirname, "..", "official-maps", "moba");
const ashValley = path.join(__dirname, "..", "official-maps", "ash-valley");

// The official maps have scripts. Older maps of players keep the rules that are built into the client.
function oldPack(name) {
  const folder = copyPack(path.join(__dirname, "..", "official-maps", name));
  fs.rmSync(path.join(folder, "script.luau"));
  fs.cpSync(path.join(__dirname, "old-rules", name), folder, { recursive: true });
  // The first official MOBA brought its own ground. Now the client paints it, so the old map borrows the one of the siege.
  const listed = fs.readFileSync(path.join(folder, "catalog.json"), "utf8");
  const siege = path.join(__dirname, "..", "official-maps", "siege", "textures");
  if (name === "moba") fs.readdirSync(siege).filter((file) => file.startsWith("ground")).forEach((file) => fs.copyFileSync(path.join(siege, file), path.join(folder, "textures", file)));
  // Heroes, monsters and items that came later.
  ["textures", "models"].filter((part) => fs.existsSync(path.join(folder, part))).forEach((part) => {
    fs.readdirSync(path.join(folder, part)).filter((file) => !listed.includes(part + "/" + file)).forEach((file) => fs.rmSync(path.join(folder, part, file)));
  });
  return folder;
}

function readOld(name) {
  const folder = oldPack(name);
  try {
    return validator.readFolder(folder);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

function copyPack(source) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "cgf-pack-"));
  fs.cpSync(source, folder, { recursive: true });
  return folder;
}

async function reseal(folder) {
  const manifestPath = path.join(folder, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  delete manifest.hash;
  delete manifest.bytes;
  const fileMap = validator.readFolder(folder);
  const hash = await validator.digest(validator.hashedFiles(fileMap, manifest));
  manifest.hash = hash;
  manifest.bytes = 0;
  for (let i = 0; i < 4; i++) {
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
    const next = validator.readFolder(folder);
    const total = Object.values(next).reduce((sum, bytes) => sum + bytes.length, 0);
    if (manifest.bytes === total) break;
    manifest.bytes = total;
  }
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  return manifest.hash;
}

describe("schema 2 pack validator", () => {
  it("keeps a schema 1 melee pack readable", async () => {
    const folder = copyPack(ashValley);
    try {
      const readable = await validator.validatePack(validator.readFolder(ashValley), { checkHash: false });
      assert.equal(readable.ok, true, readable.errors.join("; "));
      assert.equal(readable.schema, 1);
      await reseal(folder);
      const result = await validator.validatePack(validator.readFolder(folder));
      assert.equal(result.ok, true, result.errors.join("; "));
      assert.equal(result.schema, 1);
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  });

  it("accepts a good schema 2 pack", async () => {
    const folder = copyPack(twoCamps);
    try {
      await reseal(folder);
      const result = await validator.validatePack(validator.readFolder(folder));
      assert.equal(result.ok, true, result.errors.join("; "));
      assert.equal(result.schema, 2);
      assert.equal(result.mode, "two-camps");
      const logic = JSON.parse(fs.readFileSync(path.join(folder, "logic.json"), "utf8"));
      const gameMap = JSON.parse(fs.readFileSync(path.join(folder, "map.json"), "utf8"));
      assert.equal(gameMap.width, 64);
      assert.equal(gameMap.height, 35);
      assert.equal(logic.economy.baseIncome, 7.5);
      assert.equal(logic.economy.mineIncome, 3.75);
      assert.equal(logic.builder.move, "own-half");
      const catalog = JSON.parse(fs.readFileSync(path.join(folder, "catalog.json"), "utf8"));
      const peasant = catalog.units.find((item) => item.id === "peasant");
      assert.equal(peasant.builderTexture, "textures/aniol-budowniczy.png");
      assert.equal(peasant.attackType, "Normalny");
      assert.equal(peasant.armorType, "Nieopancerzony");
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  });

  it("accepts the official tower-defense pack", async () => {
    const folder = copyPack(towerDefense);
    try {
      await reseal(folder);
      const result = await validator.validatePack(validator.readFolder(folder));
      assert.equal(result.ok, true, result.errors.join("; "));
      assert.equal(result.mode, "tower-defense");
      const logic = JSON.parse(fs.readFileSync(path.join(folder, "logic.json"), "utf8"));
      const gameMap = JSON.parse(fs.readFileSync(path.join(folder, "map.json"), "utf8"));
      assert.equal(logic.win, "survive-waves");
      assert.equal(logic.script, "script.luau");
      assert.equal(logic.march.rule, "maze");
      assert.equal(gameMap.width, 42);
      assert.equal(gameMap.height, 34);
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  });

  it("checks the upgrades of towers", async () => {
    const tree = { straznica: ["lucznicza"], lucznicza: ["magiczna", "lodowa"] };
    const cases = [
      [tree, true, null, ""],
      [tree, false, null, "wymagają czasownika upgrade"],
      [{}, true, null, "nieznany czasownik upgrade"],
      [{ straznica: ["nie-ma"] }, true, null, "nieznane id nie-ma"],
      [{ straznica: ["portal"] }, true, null, "tylko wieżę w wieżę"],
      [{ straznica: ["magiczna"], lucznicza: ["magiczna"] }, true, null, "więcej niż jeden budynek"],
      [{ straznica: ["lucznicza"], lucznicza: ["straznica"] }, true, null, "za dużo stopni"],
      [tree, true, (kind) => { if (kind.id === "lodowa") kind.size = 1; }, "musi mieć ten sam rozmiar"],
      [tree, true, (kind) => { if (kind.id === "lodowa") kind.cost = 0; }, "musi kosztować"],
      [{ straznica: ["lucznicza", "magiczna", "lodowa", "ogniowa"] }, true, null, "złe upgrades"],
    ];
    for (const [upgrades, verb, change, problem] of cases) {
      const folder = oldPack("tower-defense");
      try {
        const edit = (name, work) => {
          const file = path.join(folder, name);
          const value = JSON.parse(fs.readFileSync(file, "utf8"));
          work(value);
          fs.writeFileSync(file, JSON.stringify(value));
        };
        edit("catalog.json", (catalog) => catalog.buildings.forEach((kind) => {
          if (upgrades[kind.id]) kind.upgrades = upgrades[kind.id];
          if (change) change(kind);
        }));
        if (verb) edit("logic.json", (logic) => logic.verbs.push("upgrade"));
        await reseal(folder);
        const result = await validator.validatePack(validator.readFolder(folder));
        assert.equal(result.ok, problem === "", problem + ": " + result.errors.join("; "));
        assert.ok(result.errors.join("; ").includes(problem), problem + ": " + result.errors.join("; "));
      } finally {
        fs.rmSync(folder, { recursive: true, force: true });
      }
    }
  });

  it("accepts the official rts pack", async () => {
    const folder = copyPack(rts);
    try {
      await reseal(folder);
      const result = await validator.validatePack(validator.readFolder(folder));
      assert.equal(result.ok, true, result.errors.join("; "));
      assert.equal(result.mode, "rts");
      const gameMap = JSON.parse(fs.readFileSync(path.join(folder, "map.json"), "utf8"));
      const logic = JSON.parse(fs.readFileSync(path.join(folder, "logic.json"), "utf8"));
      assert.equal(gameMap.width, 128);
      assert.equal(gameMap.height, 128);
      assert.equal(gameMap.starts.length, 2);
      assert.deepEqual(logic.races.map((race) => race.name), ["Anioły", "Demony"]);
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  });

  it("accepts the 2v2 packs and refuses uneven teams", async () => {
    for (const id of ["rts-2v2", "moba-2v2", "tower-defense-2v2", "two-camps-2v2"]) {
      const files = validator.readFolder(path.join(__dirname, "..", "official-maps", id));
      const result = await validator.validatePack(files);
      assert.equal(result.ok, true, id + ": " + result.errors.join("; "));
      const map = JSON.parse(Buffer.from(files["map.json"]).toString("utf8"));
      map.starts[3].team = 1;
      const answer = await validator.validatePack(Object.assign({}, files, { "map.json": Buffer.from(JSON.stringify(map)) }), { checkHash: false });
      assert.match(answer.errors.join("; "), /tylu samo startów/);
    }
  });

  it("accepts the official packs with their scripts and refuses broken ones", async () => {
    for (const id of ["siege", "moba", "rts", "tower-defense", "two-camps"]) {
      const files = validator.readFolder(path.join(__dirname, "..", "official-maps", id));
      const result = await validator.validatePack(files);
      assert.equal(result.ok, true, id + ": " + result.errors.join("; "));
      assert.ok(files["script.luau"], id);
      const wrong = async (change) => {
        const logic = JSON.parse(Buffer.from(files["logic.json"]).toString("utf8"));
        const copy = Object.assign({}, files);
        change(logic, copy);
        copy["logic.json"] = Buffer.from(JSON.stringify(logic));
        return (await validator.validatePack(copy, { checkHash: false })).errors.join("; ");
      };
      assert.match(await wrong((logic) => { logic.scriptApi = 99; }), /scriptApi/, id);
      assert.match(await wrong((logic, copy) => { delete copy["script.luau"]; }), /wymaga pliku/, id);
      assert.match(await wrong((logic) => { delete logic.script; delete logic.scriptApi; }), /script/, id);
      // The hash covers the script.
      const other = Object.assign({}, files, { "script.luau": Buffer.from("cgf.win(1)\n") });
      assert.match((await validator.validatePack(other)).errors.join("; "), /hash/i, id);
    }
  });

  it("accepts a tower-defense pack with the old rules", async () => {
    const files = readOld("tower-defense");
    assert.deepEqual((await validator.validatePack(files, { checkHash: false })).errors, []);
    const logic = JSON.parse(Buffer.from(files["logic.json"]).toString("utf8"));
    delete logic.waves;
    const answer = await validator.validatePack(Object.assign({}, files, { "logic.json": Buffer.from(JSON.stringify(logic)) }), { checkHash: false });
    assert.match(answer.errors.join("; "), /waves/);
  });

  it("accepts a moba pack with the old rules and refuses a broken one", async () => {
    const files = readOld("moba");
    const result = await validator.validatePack(files, { checkHash: false });
    assert.equal(result.ok, true, result.errors.join("; "));
    assert.equal(result.mode, "moba");
    const broken = async (name, change) => {
      const data = JSON.parse(Buffer.from(files[name]).toString("utf8"));
      change(data);
      const copy = Object.assign({}, files, { [name]: Buffer.from(JSON.stringify(data)) });
      const answer = await validator.validatePack(copy, { checkHash: false });
      assert.equal(answer.ok, false, name);
      return answer.errors.join("; ");
    };
    assert.match(await broken("catalog.json", (data) => data.units[0].skills.pop()), /czterech umiejętności/);
    assert.match(await broken("catalog.json", (data) => data.decorations.pop()), /decorations/);
    assert.match(await broken("map.json", (data) => data.structures.pop()), /nexusa/);
    assert.match(await broken("logic.json", (data) => { data.waveMs = 0; }), /logic\.waveMs/);
    assert.match(await broken("logic.json", (data) => { data.script = "x"; }), /nieznane pola/);
  });

  it("accepts a siege pack with the old rules and refuses a broken one", async () => {
    const files = readOld("siege");
    const result = await validator.validatePack(files);
    assert.equal(result.ok, true, result.errors.join("; "));
    assert.equal(result.mode, "siege");
    const broken = async (name, change) => {
      const data = JSON.parse(Buffer.from(files[name]).toString("utf8"));
      change(data);
      const answer = await validator.validatePack(Object.assign({}, files, { [name]: Buffer.from(JSON.stringify(data)) }), { checkHash: false });
      return answer.errors.join("; ");
    };
    assert.match(await broken("map.json", (data) => { data.starts[0].team = 2; }), /jednej drużyny/);
    assert.match(await broken("map.json", (data) => { data.roads = []; }), /map\.roads/);
    assert.match(await broken("logic.json", (data) => { data.waves[0].groups[0].id = "aurelion"; }), /nieznany atakujący/);
    assert.match(await broken("logic.json", (data) => { data.waves[0].groups[0].road = "zachod"; }), /nieznana droga/);
    assert.match(await broken("logic.json", (data) => { data.win = "destroy-nexus"; }), /logic siege/);
  });

  it("accepts a pack with a script and refuses a broken one", async () => {
    const folder = oldPack("siege");
    try {
      const change = (name, edit) => {
        const file = path.join(folder, name);
        const data = JSON.parse(fs.readFileSync(file, "utf8"));
        edit(data);
        fs.writeFileSync(file, JSON.stringify(data));
      };
      change("manifest.json", (data) => { data.mode = "script"; });
      change("map.json", (data) => { data.points = [{ id: "brama", px: 1000, py: 2000 }]; });
      change("logic.json", (data) => {
        Object.assign(data, { mode: "script", win: "script", script: "script.luau", scriptApi: 1 });
        ["waves", "firstWaveMs", "waveMs", "waveGapMs", "growPercent", "breakMs"].forEach((field) => delete data[field]);
      });
      fs.writeFileSync(path.join(folder, "script.luau"), "cgf.win()\n");
      const first = await reseal(folder);
      const files = validator.readFolder(folder);
      const result = await validator.validatePack(files);
      assert.equal(result.ok, true, result.errors.join("; "));
      assert.equal(result.mode, "script");
      // Both validators have to agree about the hash.
      const python = spawnSync(process.platform === "win32" ? "python" : "python3", [path.join(__dirname, "validate_pack.py"), folder], { encoding: "utf8" });
      assert.equal(python.status, 0, python.stdout + python.stderr);
      assert.ok(python.stdout.includes(first));

      const tried = async (changes) => (await validator.validatePack(Object.assign({}, files, changes), { checkHash: false })).errors.join("; ");
      assert.match((await validator.validatePack(Object.assign({}, files, { "script.luau": Buffer.from("cgf.lose()\n") }))).errors.join("; "), /hash/);
      assert.match(await tried({ "script.luau": Buffer.alloc(300 * 1024, 97) }), /256 KB/);
      assert.match(await tried({ "script.luau": Buffer.from([6, 3, 1, 255]) }), /UTF-8/);
      assert.match(await tried({ "script.luau": Buffer.from("local key = 'sk-abcdefghijklmnop'") }), /sekret/);
      assert.match(await tried({ "other.luau": Buffer.from("x") }), /niedozwolony plik/);
      const logic = JSON.parse(files["logic.json"].toString("utf8"));
      assert.match(await tried({ "logic.json": Buffer.from(JSON.stringify({ ...logic, scriptApi: 99 })) }), /scriptApi/);
      // Players against players: teams of one size, and a nexus for both or for none.
      const ground = JSON.parse(files["map.json"].toString("utf8"));
      const duel = (edit, rules) => {
        const map = structuredClone(ground);
        const nexus = map.structures.find((place) => place.id === "aniol-nexus");
        map.starts = [{ ...map.starts[0], team: 1 }, { ...map.starts[1], team: 2 }];
        map.structures = [nexus, { ...nexus, py: nexus.py + 9000, team: 2 }];
        edit(map);
        const manifest = { ...JSON.parse(files["manifest.json"].toString("utf8")), players: map.starts.length };
        return tried({ "map.json": Buffer.from(JSON.stringify(map)), "manifest.json": Buffer.from(JSON.stringify(manifest)), "logic.json": Buffer.from(JSON.stringify({ ...logic, ...rules })) });
      };
      assert.equal(await duel(() => {}), "");
      assert.equal(await duel((map) => { map.structures = []; }), "");
      assert.match(await duel((map) => { map.starts.push({ ...map.starts[1], id: "trzeci" }); }), /tylu samo startów/);
      assert.match(await duel((map) => { map.structures.pop(); }), /nexusa dla obu/);
      // A game without heroes: own ground, painted by the client, and a field to build on for everybody.
      const overseen = (editMap, editLogic) => {
        const map = structuredClone(ground);
        ["ground", "groundColumns", "groundParts"].forEach((field) => delete map[field]);
        map.theme = "las";
        map.fields = [{ team: 1, player: 1, x: 5, y: 5, w: 9, h: 9 }];
        const rules = { ...logic, scriptApi: 3, overseer: true, startWood: 40 };
        (editMap || (() => {}))(map);
        (editLogic || (() => {}))(rules);
        return tried({ "map.json": Buffer.from(JSON.stringify(map)), "logic.json": Buffer.from(JSON.stringify(rules)) });
      };
      assert.equal(await overseen(), "");
      assert.match(await overseen((map) => { map.theme = "morze"; }), /map.theme/);
      assert.match(await overseen((map) => { delete map.theme; }), /groundParts/);
      assert.match(await overseen((map) => { map.fields[0].x = 9999; }), /złe pole budowy/);
      assert.match(await overseen((map) => { map.fields = []; }), /map.fields/);
      assert.match(await overseen(null, (rules) => { rules.scriptApi = 2; }), /wersji 3/);
      assert.match(await overseen(null, (rules) => { delete rules.overseer; }), /tylko w grze bez bohaterów/);
      // The rules of one lane and the panel at the top came with version 4.
      const lane = (rules, edit) => duel((map) => (edit || (() => {}))(map), { scriptApi: 4, panel: "score", laneRules: true, ...rules });
      assert.equal(await lane({}), "");
      assert.match(await lane({ panel: "zegar" }), /logic.panel/);
      assert.match(await lane({ laneRules: "tak" }), /true albo false/);
      assert.match(await lane({ scriptApi: 3 }), /wersji 4/);
      assert.match(await lane({}, (map) => { map.roads = []; }), /dwóch drużyn z bohaterami i drogi/);
      assert.match(await lane({}, (map) => { map.starts.pop(); }), /dwóch drużyn z bohaterami i drogi/);
      // Several lanes: a tower names its road. Older clients do not know that.
      const lanes = (rules, road = 1) => lane({ scriptApi: 5, ...rules }, (map) => { map.structures.push({ ...map.structures[0], id: "aniol-wieza", road }); });
      assert.equal(await lanes({}), "");
      assert.match(await lanes({}, 9), /nieznaną drogę/);
      assert.match(await lanes({}, "1"), /nieznaną drogę/);
      assert.match(await lanes({ scriptApi: 4 }), /wersji 5/);
      assert.match(await lanes({ laneRules: false }), /tylko z laneRules/);
      assert.match(await lanes({ scriptApi: 7 }), /nieznana wersja/);
      // Items made of parts came with version 6. A part stands earlier in the list and is not dearer than the whole.
      const shop = (edit, rules) => {
        const items = JSON.parse(JSON.stringify(logic.items.slice(0, 3))).map((item, i) => ({ ...item, cost: [300, 400, 900][i], parts: i === 2 ? [logic.items[0].id, logic.items[1].id] : [] }));
        (edit || (() => {}))(items);
        return tried({ "logic.json": Buffer.from(JSON.stringify({ ...logic, scriptApi: 6, items, ...rules })) });
      };
      assert.equal(await shop(), "");
      assert.match(await shop(null, { scriptApi: 5 }), /wersji 6/);
      assert.match(await shop((items) => { items[2].cost = 600; }), /części kosztują więcej/);
      assert.match(await shop((items) => { items[0].parts = [items[2].id]; }), /wcześniejszych/);
      assert.match(await shop((items) => { items[2].parts = Array(5).fill(items[0].id); }), /wcześniejszych/);
      assert.match(await shop((items) => { items[2].parts = "miecz"; }), /wcześniejszych/);
      assert.match(await shop((items) => { items[2].parts = null; }), /wcześniejszych/);
      assert.match(await shop((items) => { items[1].id = items[0].id; }), /powtarza/);
      assert.match(await shop((items) => { items[1].haste = 80; }), /haste/);
      const catalog = JSON.parse(files["catalog.json"].toString("utf8"));
      catalog.units = catalog.units.filter((unit) => !["seraphine", "ignar"].includes(unit.id));
      const two = (id) => tried({ "catalog.json": Buffer.from(JSON.stringify(catalog)), "map.json": Buffer.from(JSON.stringify({ ...ground, id })) });
      assert.match(await two("gra-proba"), /wymaga bohatera seraphine/);
      assert.doesNotMatch(await two("moba"), /wymaga bohatera/);
      const siege = readOld("siege");
      const smuggled = await validator.validatePack(Object.assign({}, siege, { "script.luau": Buffer.from("x") }), { checkHash: false });
      assert.match(smuggled.errors.join("; "), /niedozwolony plik/);
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  });

  it("fails when catalog is missing", async () => {
    const folder = copyPack(twoCamps);
    try {
      fs.unlinkSync(path.join(folder, "catalog.json"));
      await reseal(folder);
      const result = await validator.validatePack(validator.readFolder(folder));
      assert.equal(result.ok, false);
      assert.equal(result.errors.some((item) => item.includes("catalog")), true);
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  });

  it("fails on an unknown verb", async () => {
    const folder = copyPack(twoCamps);
    try {
      const logicPath = path.join(folder, "logic.json");
      const logic = JSON.parse(fs.readFileSync(logicPath, "utf8"));
      logic.verbs[0] = "teleport";
      fs.writeFileSync(logicPath, JSON.stringify(logic, null, 2) + "\n");
      await reseal(folder);
      const result = await validator.validatePack(validator.readFolder(folder));
      assert.equal(result.ok, false);
      assert.equal(result.errors.some((item) => item.includes("czasownik")), true);
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  });

  it("changes hash when a texture or cost changes", async () => {
    const folder = copyPack(twoCamps);
    try {
      const original = await reseal(folder);
      const texturePath = path.join(folder, "textures", "aniol-budowniczy.png");
      fs.writeFileSync(texturePath, Buffer.concat([fs.readFileSync(texturePath), Buffer.from([0])]));
      const afterTexture = await reseal(folder);
      assert.notEqual(original, afterTexture);
      const catalogPath = path.join(folder, "catalog.json");
      const catalog = JSON.parse(fs.readFileSync(catalogPath, "utf8"));
      catalog.buildings.find((item) => item.id === "barracks").cost += 1;
      fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2) + "\n");
      const afterCost = await reseal(folder);
      assert.notEqual(afterTexture, afterCost);
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  });
});

describe("board game", () => {
  const sample = () => validator.readFolder(path.join(__dirname, "board-sample"));
  const info = (changes) => (data) => Buffer.from(JSON.stringify({ ...JSON.parse(data), ...changes }));
  const raw = (text) => () => Buffer.from(text, "latin1");
  const look = { id: "a", shape: "disc" };
  const own = (...looks) => info({ pieces: "own", signs: [], looks });
  // The other validator has the same list.
  const faults = [
    ["manifest.json", info({ schema: 2 })], ["manifest.json", info({ engine: 99 })], ["manifest.json", info({ players: 5 })], ["manifest.json", info({ minPlayers: 5 })], ["manifest.json", info({ view: "action3d" })], ["manifest.json", info({ extra: 1 })], ["manifest.json", info({ pictures: ["obraz-1"] })],
    ["manifest.json", info({ displayName: "Inna" })], ["board.json", info({ name: "X" })], ["board.json", info({ how: "Krótko" })], ["board.json", info({ maxPlayers: 3 })], ["board.json", info({ extra: 1 })], ["board.json", info({ pace: 10 })],
    ["board.json", info({ looks: [look] })], ["board.json", info({ pieces: "own" })], ["board.json", own(look, look)], ["board.json", own({ ...look, shape: "kula" })],
    ["board.json", own({ ...look, picture: "obraz-1" })], ["board.json", own({ ...look, color: "red" })], ["board.json", info({ signs: ["s99"] })], ["board.json", raw("{")],
    ["script.luau", raw(" ")], ["script.luau", raw("\xff\xfe")], ["script.luau", raw("-".repeat(256 * 1024 + 1))], ["script.luau", raw("-- sk-aaaaaaaaaaaaaaaa")], ["script.luau", null],
    ["preview.png", raw("GIF")], ["preview.png", null], ["map.json", raw("{}")], ["pictures/obraz-1.gif", raw("GIF")], ["pictures/obraz-1.png", raw("GIF")], ["run.exe", raw("MZ")],
  ];

  it("accepts the game made by cgf-sim and refuses broken ones", async () => {
    const good = await validator.validatePack(sample());
    assert.deepEqual([good.errors, good.kind], [[], "board"]);
    for (const [index, [name, change]] of faults.entries()) {
      const files = sample();
      const old = files[name];
      delete files[name];
      if (change) files[name] = change(old);
      assert.equal((await validator.validatePack(files, { checkHash: false })).ok, false, index + " " + name);
    }
    const files = sample();
    files["script.luau"] = Buffer.concat([files["script.luau"], Buffer.from("\n")]);
    assert.match((await validator.validatePack(files)).errors.join(), /hash/);
  });
});
