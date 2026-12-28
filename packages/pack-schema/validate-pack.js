(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.CGFPackValidator = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const MAX_BYTES = 32 * 1024 * 1024;
  const MAX_TRIS = 40000;
  const MAX_SPRITE_SIDE = 1024;
  const SCHEMA1_FILES = new Set(["manifest.json", "map.json", "logic.json", "preview.png"]);
  const SCHEMA2_FILES = new Set(["manifest.json", "map.json", "logic.json", "preview.png", "catalog.json", "paths.json"]);
  // A board game made by the agent: rules in a script, pictures of the author, and no map.
  const BOARD_FILES = ["board.json", "manifest.json", "preview.png", "script.luau"];
  const BOARD_ENGINE = 4;
  const BOARD_BYTES = 8 * 1024 * 1024;
  const BOARD_SCRIPT = 256 * 1024;
  const BOARD_PICTURES = 100;
  const BOARD_LOOKS = 200;
  const BOARD_TEXTS = { name: [2, 30], note: [2, 40], about: [10, 160], how: [100, 1200] };
  const BOARD_SHAPES = ["", "disc", "pawn", "card", "tile", "hex", "house", "tower", "road"];
  const PICTURE_RE = /^pictures\/[a-z][a-z0-9-]{0,24}\.png$/;
  const LOOK_RE = /^[a-z0-9_ąćęłńóśźż-]{1,24}$/;
  const CARD_RE = /^[cdhs]([2-9]|1[0-4])$/;
  const COLOR_RE = /^[0-9a-f]{6}$/;
  const SCHEMA1_UNITS = new Set(["town-hall", "peasant", "footman", "archer", "farm", "barracks", "gold-mine"]);
  const SCHEMA1_VERBS = ["select", "move", "attack", "hold", "gather", "train"];
  const TWO_CAMPS_VERBS = [
    "select-builder", "move-builder", "build", "stop-production", "sell",
    "income", "spawn", "march", "auto-fight", "bounty", "recruit", "mine",
  ];
  const TOWER_DEFENSE_VERBS = [
    "select-builder", "move-builder", "place-tower", "sell", "income",
    "wave", "march", "auto-fight", "bounty", "leak", "lives",
  ];
  // Only for maps whose towers or production buildings have upgrades. Clients before 1.2.1 refuse it.
  const UPGRADE_VERB = "upgrade";
  const RTS_VERBS = ["select", "move", "attack", "gather", "train", "build"];
  const RTS_RACE_NAMES = new Set(["Anioły", "Demony"]);
  const CATALOG_SHEETS = [
    ["walkSheet", "walkFrames"], ["attackSheet", "attackFrames"], ["mineSheet", "mineFrames"],
    ["idleSheet", "idleFrames"], ["workSheet", "workFrames"],
    ["builderWalkSheet", "builderWalkFrames"], ["builderAttackSheet", "builderAttackFrames"],
  ];
  const ATTACK_TYPES = new Set(["Normalny", "Przebijający", "Oblężniczy", "Magiczny", "Chaos", "Bohater"]);
  const ARMOR_TYPES = new Set(["Lekki", "Średni", "Ciężki", "Umocniony", "Bohater", "Nieopancerzony"]);
  const KNOWN_MODES = new Set(["two-camps", "tower-defense", "rts", "moba", "siege", "script"]);
  const KNOWN_WINS = new Set(["eliminate-starts", "destroy-life", "survive-waves", "destroy-nexus", "survive-siege", "script"]);
  const MOBA_VERBS = ["select", "move", "attack"];
  const MOBA_ROLES = new Set(["hero", "melee", "ranged", "summon", "tower", "nexus", "prop", "boss"]);
  const MOBA_SKILLS = new Set(["line", "shield", "blink", "zone", "cone", "dash", "summon", "heal"]);
  const MOBA_PASSIVES = new Set(["radiance", "lifesteal"]);
  const MOBA_NUMBERS = [
    "startGold", "goldPerSecond", "heroKillGold", "towerGold", "maxLevel", "xpFirst", "xpStep", "xpRange",
    "firstWaveMs", "waveMs", "waveGapMs", "meleePerWave", "rangedPerWave", "growEveryWaves", "growPercent",
    "respawnMs", "respawnPerLevelMs", "recallMs", "fountainRange",
  ];
  // A siege has a list of waves in place of the waves of a lane.
  const SIEGE_NUMBERS = MOBA_NUMBERS.filter((field) => !["meleePerWave", "rangedPerWave", "growEveryWaves"].includes(field)).concat("breakMs", "shareGoldPercent");
  // A script decides who comes and when, so there is nothing about waves.
  const SCRIPT_NUMBERS = SIEGE_NUMBERS.filter((field) => !["firstWaveMs", "waveMs", "waveGapMs", "growPercent", "breakMs"].includes(field)).concat("scriptApi");
  const SCRIPT_FILE = "script.luau";
  // Modes seen from above keep their mode when a script brings the rules. Their table of functions has its own version.
  const MATCH_MODES = ["two-camps", "tower-defense", "rts"];
  const MATCH_SCRIPT_API = 2;
  const SCRIPT_BYTES = 256 * 1024;
  const SCRIPT_API = 6;
  const ITEM_NUMBERS = ["hp", "mana", "damage", "power", "armor", "speed", "lifesteal", "hpRegen", "manaRegen", "haste"];
  const ITEM_LIMITS = { lifesteal: 100, haste: 40 };
  // The client paints the ground of these by itself, so such a map brings no pictures of it.
  const SCRIPT_THEMES = new Set(["las", "popiol", "snieg", "pustynia"]);
  const SCRIPT_HEROES = ["aurelion", "noctis", "seraphine", "ignar"];
  // These official maps had only the first two heroes, and their old packs must stay valid.
  const TWO_HERO_MAPS = new Set(["moba", "moba-2v2", "moba-4v4"]);
  // What stands at the top of the screen: the wave and the nexus, or the score of two teams.
  const SCRIPT_PANELS = new Set(["wave", "score"]);
  const MOBA_POSITIVE = new Set(["maxLevel", "xpFirst", "waveMs", "waveGapMs", "growEveryWaves"]);
  const TILES = new Set(["g", "f", "p", "w", "r", "m"]);
  const WALK = new Set(["g", "p"]);
  const ID_RE = /^[a-z][a-z0-9-]{0,24}$/;
  const TEXTURE_RE = /^textures\/[a-z0-9._-]+\.png$/;
  const MODEL_RE = /^models\/[a-z0-9._-]+\.glb$/;
  const SECRET_RE = /(api[_-]?key|secret[_-]?key|authorization|bearer\s+[a-z0-9]|sk-[a-z0-9]{10,}|AKIA[0-9A-Z]{16}|BEGIN (RSA |OPENSSH )?PRIVATE KEY)/i;
  const FORBIDDEN_SUFFIXES = new Set([
    ".exe", ".dll", ".so", ".dylib", ".js", ".mjs", ".cjs", ".lua", ".cs", ".py",
    ".sh", ".bat", ".cmd", ".msi", ".wasm", ".jar", ".com", ".scr",
  ]);
  const CATALOG_ROLES = new Set([
    "start", "worker", "melee", "ranged", "caster", "holy", "air", "siege",
    "supply", "production", "tower", "resource", "support", "artillery",
    "income", "legendary", "wave", "army", "producer",
  ]);

  function isInt(value) {
    return Number.isInteger(value);
  }

  function isNumber(value) {
    return typeof value === "number" && Number.isFinite(value);
  }

  function canonical(value) {
    if (value === null || typeof value !== "object") return JSON.stringify(value);
    if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
    const keys = Object.keys(value).sort();
    return "{" + keys.map((key) => JSON.stringify(key) + ":" + canonical(value[key])).join(",") + "}";
  }

  function canonicalManifest(manifest) {
    const data = {};
    Object.keys(manifest).forEach((key) => {
      if (key !== "hash" && key !== "bytes") data[key] = manifest[key];
    });
    return new TextEncoder().encode(canonical(data));
  }

  function asBytes(data) {
    if (data instanceof Uint8Array) return data;
    if (typeof Buffer !== "undefined" && Buffer.isBuffer(data)) return new Uint8Array(data);
    if (typeof data === "string") return new TextEncoder().encode(data);
    return new Uint8Array(data);
  }

  async function digest(files) {
    const parts = [];
    files.slice().sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)).forEach((file) => {
      const bytes = asBytes(file.bytes);
      parts.push(new TextEncoder().encode(file.path), Uint8Array.of(0));
      const lenBytes = new Uint8Array(8);
      let n = bytes.length;
      for (let i = 7; i >= 0; i--) {
        lenBytes[i] = n & 0xff;
        n = Math.floor(n / 256);
      }
      parts.push(lenBytes, bytes);
    });
    let size = 0;
    parts.forEach((part) => {
      size += part.length;
    });
    const joined = new Uint8Array(size);
    let offset = 0;
    parts.forEach((part) => {
      joined.set(part, offset);
      offset += part.length;
    });
    if (typeof crypto !== "undefined" && crypto.subtle) {
      const hash = await crypto.subtle.digest("SHA-256", joined);
      return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    const { createHash } = require("crypto");
    return createHash("sha256").update(Buffer.from(joined)).digest("hex");
  }

  function pngSize(data) {
    const bytes = asBytes(data);
    if (bytes.length < 24) return null;
    const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    for (let i = 0; i < 8; i++) if (bytes[i] !== sig[i]) return null;
    if (String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]) !== "IHDR") return null;
    const width = (bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19];
    const height = (bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23];
    return { width: width >>> 0, height: height >>> 0 };
  }

  function hashedFiles(fileMap, manifest) {
    const schema = manifest.schema || 1;
    const files = [{ path: "manifest.json", bytes: canonicalManifest(manifest) }];
    const names = ["map.json", "logic.json", "preview.png"];
    if (schema >= 2) names.push("catalog.json", "paths.json");
    if (manifest.mode === "script" || MATCH_MODES.includes(manifest.mode)) names.push(SCRIPT_FILE);
    names.forEach((name) => {
      if (fileMap[name]) files.push({ path: name, bytes: fileMap[name] });
    });
    if (schema >= 2) {
      Object.keys(fileMap).filter((name) => TEXTURE_RE.test(name)).sort().forEach((name) => {
        files.push({ path: name, bytes: fileMap[name] });
      });
    }
    Object.keys(fileMap).filter((name) => MODEL_RE.test(name)).sort().forEach((name) => {
      files.push({ path: name, bytes: fileMap[name] });
    });
    return files;
  }

  function requireKeys(obj, keys, label, errors) {
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
      errors.push(label + " musi być obiektem");
      return false;
    }
    const missing = keys.filter((key) => !(key in obj));
    if (missing.length) {
      errors.push(label + ": brak pól " + missing.join(","));
      return false;
    }
    return true;
  }

  function checkNumber(value, minimum, maximum, label, errors, integer) {
    const ok = integer ? isInt(value) : isNumber(value);
    if (!ok || value < minimum || value > maximum) errors.push(label + " poza budżetem");
  }

  function cell(gameMap, x, y, errors, label) {
    if (!isInt(x) || !isInt(y) || x < 0 || y < 0 || x >= gameMap.width || y >= gameMap.height) {
      errors.push(label + ": komórka poza mapą " + x + "," + y);
      return null;
    }
    const row = (gameMap.tiles || [])[y];
    if (typeof row !== "string" || x >= row.length) {
      errors.push(label + ": brak kafelka " + x + "," + y);
      return null;
    }
    return row[x];
  }

  function checkManifest(manifest, errors) {
    if (!requireKeys(manifest, ["schema", "id", "displayName", "author", "view", "license", "kind", "players", "preview", "hash", "bytes"], "manifest", errors)) {
      return 1;
    }
    const allowed = new Set(["schema", "id", "displayName", "author", "view", "license", "kind", "mode", "players", "preview", "hash", "bytes", "models"]);
    Object.keys(manifest).forEach((key) => {
      if (!allowed.has(key)) errors.push("manifest: nieznane pole " + key);
    });
    let schema = manifest.schema;
    if (schema !== 1 && schema !== 2) {
      errors.push("manifest.schema musi być 1 albo 2");
      schema = 1;
    }
    if (typeof manifest.id !== "string" || !ID_RE.test(manifest.id)) errors.push("manifest.id jest niepoprawne");
    if (manifest.view !== "action3d" && manifest.view !== "isometric") errors.push("manifest.view musi być action3d albo isometric");
    if (manifest.kind !== "strategy") errors.push("manifest.kind musi być strategy");
    if (manifest.preview !== "preview.png") errors.push("manifest.preview musi być preview.png");
    if (!isInt(manifest.players) || manifest.players < 2 || manifest.players > 8) errors.push("manifest.players musi być od 2 do 8");
    if (typeof manifest.hash !== "string" || !/^[a-f0-9]{64}$/.test(manifest.hash)) errors.push("manifest.hash musi być SHA-256");
    if (!isInt(manifest.bytes) || manifest.bytes < 1 || manifest.bytes > MAX_BYTES) errors.push("manifest.bytes poza limitem 32 MB");
    if (schema >= 2) {
      if (typeof manifest.mode !== "string" || !ID_RE.test(manifest.mode)) errors.push("schema 2 wymaga pola mode");
      else if (!KNOWN_MODES.has(manifest.mode)) errors.push("nieznany mode " + manifest.mode);
      if (KNOWN_MODES.has(manifest.mode) && ![2, 4, 6, 8].includes(manifest.players)) errors.push("mode " + manifest.mode + " wymaga 2, 4, 6 albo 8 graczy");
    }
    (manifest.models || []).forEach((model) => {
      if (!model || !MODEL_RE.test(String(model.path || ""))) errors.push("manifest.models ma złą ścieżkę");
      else if (!isInt(model.tris) || model.tris < 1 || model.tris > MAX_TRIS) errors.push(model.path + ": tris poza limitem");
    });
    return schema;
  }

  function checkMapCommon(gameMap, manifest, errors) {
    if (!requireKeys(gameMap, ["schema", "width", "height", "tiles", "starts", "placements"], "map", errors)) return;
    if (!isInt(gameMap.width) || !isInt(gameMap.height) || gameMap.width < 8 || gameMap.width > 128 || gameMap.height < 8 || gameMap.height > 128) {
      errors.push("map: zły rozmiar");
      return;
    }
    if (!Array.isArray(gameMap.tiles) || gameMap.tiles.length !== gameMap.height) {
      errors.push("map: wysokość terenu się nie zgadza");
      return;
    }
    gameMap.tiles.forEach((row) => {
      if (typeof row !== "string" || row.length !== gameMap.width || [...row].some((tile) => !TILES.has(tile))) {
        errors.push("map: zły wiersz terenu");
      }
    });
    const starts = Array.isArray(gameMap.starts) ? gameMap.starts : [];
    if (starts.length !== manifest.players || starts.length < 2) errors.push("map: liczba startów musi równać się liczbie graczy");
    const seen = new Set();
    starts.forEach((start) => {
      const tile = cell(gameMap, start.x, start.y, errors, "start " + start.id);
      if (tile && !WALK.has(tile)) errors.push("start " + start.id + " nie stoi na przejściu");
      const key = start.x + "," + start.y;
      if (seen.has(key)) errors.push("dwa starty na jednej komórce");
      seen.add(key);
    });
  }

  function checkSchema1(gameMap, logic, fileMap, errors) {
    if (gameMap.schema !== 1) errors.push("map.schema musi być 1 dla paczki schema 1");
    const mines = Array.isArray(gameMap.mines) ? gameMap.mines : [];
    if (!mines.length) errors.push("map schema 1 wymaga kopalń");
    const mineCells = new Set(mines.map((mine) => mine.x + "," + mine.y));
    mines.forEach((mine) => {
      const tile = cell(gameMap, mine.x, mine.y, errors, "kopalnia");
      if (tile && tile !== "m") errors.push("kopalnia nie stoi na znaku m");
    });
    const halls = new Set((gameMap.placements || []).filter((item) => item.unit === "town-hall").map((item) => item.start));
    const starts = new Set((gameMap.starts || []).map((item) => item.id));
    if (halls.size !== starts.size || [...starts].some((id) => !halls.has(id))) errors.push("każdy start musi mieć ratusz");
    (gameMap.placements || []).forEach((place) => {
      if (!SCHEMA1_UNITS.has(place.unit)) errors.push("nieznana jednostka " + place.unit);
      const tile = cell(gameMap, place.x, place.y, errors, String(place.unit));
      if (place.unit === "gold-mine") {
        if (!mineCells.has(place.x + "," + place.y)) errors.push("jednostka kopalni nie pokrywa się z kopalnią");
      } else if (tile && !WALK.has(tile)) {
        errors.push(place.unit + " nie stoi na przejściu");
      }
    });
    if (!requireKeys(logic, ["schema", "verbs", "units", "win"], "logic", errors)) return;
    if (logic.schema !== 1) errors.push("logic.schema musi być 1 dla paczki schema 1");
    if (JSON.stringify(logic.verbs) !== JSON.stringify(SCHEMA1_VERBS) || logic.win !== "eliminate-starts") {
      errors.push("logika schema 1 musi być zamkniętym zbiorem strategii");
    }
    (logic.units || []).forEach((unit) => {
      if (!SCHEMA1_UNITS.has(unit)) errors.push("logika wskazuje jednostkę spoza katalogu");
    });
    if (fileMap["catalog.json"] || fileMap["paths.json"] || Object.keys(fileMap).some((name) => name.startsWith("textures/"))) {
      errors.push("paczka schema 1 nie może nieść catalog, paths ani textures");
    }
  }

  function catalogEntries(catalog, errors) {
    const entries = [];
    const ids = new Set();
    ["units", "buildings"].forEach((group) => {
      const items = catalog[group];
      if (!Array.isArray(items) || !items.length) {
        errors.push("catalog." + group + " musi być niepustą listą");
        return;
      }
      // Ten towers with a tree of three upgrades each take 41 places.
      if (items.length > 48) errors.push("catalog." + group + " przekracza limit typów");
      items.forEach((item) => {
        if (!item || typeof item.id !== "string" || !ID_RE.test(item.id)) {
          errors.push("catalog." + group + ": złe id");
          return;
        }
        if (ids.has(item.id)) errors.push("powtórzone id katalogu " + item.id);
        ids.add(item.id);
        entries.push(item);
        requireKeys(item, [
          "id", "label", "role", "texture", "hp", "damage", "range", "attackPeriod",
          "mobile", "canAttack", "ranged", "size", "life", "cost", "spawn",
          "spawnPeriod", "buildTime", "projectileSpeed", "bounty",
        ], "catalog " + item.id, errors);
        if (!CATALOG_ROLES.has(item.role)) errors.push(item.id + ": nieznana rola");
        if (typeof item.texture !== "string" || !TEXTURE_RE.test(item.texture)) errors.push(item.id + ": zła tekstura");
        checkNumber(item.hp, 0, 10000, item.id + ".hp", errors, true);
        checkNumber(item.cost, 0, 10000, item.id + ".cost", errors, true);
        if ("lumber" in item) checkNumber(item.lumber, 0, 10000, item.id + ".lumber", errors, true);
        checkNumber(item.bounty, 0, 1000, item.id + ".bounty", errors, true);
        if ("income" in item) checkNumber(item.income, 0, 1000, item.id + ".income", errors, false);
        checkNumber(item.spawnPeriod, 0, 600, item.id + ".spawnPeriod", errors, false);
        checkNumber(item.damage, 0, 1000, item.id + ".damage", errors, false);
        CATALOG_SHEETS.forEach((pair) => {
          if (pair[0] in item && (typeof item[pair[0]] !== "string" || !TEXTURE_RE.test(item[pair[0]]))) {
            errors.push(item.id + ": zły " + pair[0]);
          }
          if (pair[1] in item) checkNumber(item[pair[1]], 1, 16, item.id + "." + pair[1], errors, true);
        });
        ["model", "model2"].forEach((key) => {
          if (key in item && (typeof item[key] !== "string" || !MODEL_RE.test(item[key]))) errors.push(item.id + ": zły " + key);
        });
        if ("race" in item && item.race !== "" && (typeof item.race !== "string" || !ID_RE.test(item.race))) errors.push(item.id + ": zła rasa");
        if ("trains" in item && (!Array.isArray(item.trains) || item.trains.some((unit) => typeof unit !== "string" || !ID_RE.test(unit)))) {
          errors.push(item.id + ": zły trains");
        }
        if ("upgrades" in item && (!Array.isArray(item.upgrades) || !item.upgrades.length || item.upgrades.length > 3
          || item.upgrades.some((one) => typeof one !== "string" || !ID_RE.test(one)))) errors.push(item.id + ": złe upgrades");
        if ("trainTime" in item) checkNumber(item.trainTime, 0, 120, item.id + ".trainTime", errors, false);
        if ("supply" in item) checkNumber(item.supply, 0, 100, item.id + ".supply", errors, true);
        if ("builderTexture" in item && (typeof item.builderTexture !== "string" || !TEXTURE_RE.test(item.builderTexture))) {
          errors.push(item.id + ": zły builderTexture");
        }
        if ("attackType" in item && !ATTACK_TYPES.has(item.attackType)) errors.push(item.id + ": nieznany typ ataku");
        if ("armorType" in item && !ARMOR_TYPES.has(item.armorType)) errors.push(item.id + ": nieznany typ pancerza");
      });
    });
    return { entries, ids };
  }

  function checkTwoCampsLogic(logic, gameMap, ids, byId, errors) {
    const required = ["schema", "mode", "verbs", "win", "life", "builders", "producers", "economy", "sell", "bounty", "build", "shop", "builder", "march", "mines"];
    if (!requireKeys(logic, required, "logic", errors)) return;
    const extra = Object.keys(logic).filter((key) => !required.includes(key) && key !== "modes");
    if (extra.length) errors.push("logic schema 2: nieznane pola " + extra.join(","));
    const verbs = withoutUpgrades(logic.verbs, byId, errors);
    const unknown = verbs.find((verb) => !TWO_CAMPS_VERBS.includes(verb));
    if (unknown) errors.push("nieznany czasownik " + unknown);
    if (verbs.length !== TWO_CAMPS_VERBS.length || TWO_CAMPS_VERBS.some((verb) => !verbs.includes(verb))) {
      errors.push("logic two-camps musi włączać znany zamknięty zbiór czasowników");
    }
    if (!KNOWN_WINS.has(logic.win)) errors.push("nieznana reguła wygranej");
    ["life", "builders", "producers"].forEach((field) => {
      const values = logic[field];
      if (!Array.isArray(values) || !values.length) {
        errors.push("logic." + field + " musi być niepustą listą");
        return;
      }
      values.forEach((itemId) => {
        if (!ids.has(itemId)) errors.push("logic." + field + " wskazuje nieznane id " + itemId);
      });
    });
    const starts = gameMap.starts || [];
    if (!evenTeams(gameMap)) errors.push("mode two-camps wymaga tylu samo startów dla drużyny 1 i 2");
    const placements = gameMap.placements || [];
    const lifeIds = new Set(logic.life || []);
    const builderIds = new Set(logic.builders || []);
    starts.forEach((start) => {
      const unitsHere = new Set(placements.filter((item) => item.start === start.id).map((item) => item.unit));
      if (![...unitsHere].some((id) => lifeIds.has(id))) errors.push(start.id + ": brak budynku życia");
      if (![...unitsHere].some((id) => builderIds.has(id))) errors.push(start.id + ": brak budowniczego");
    });
    const producerIds = new Set(logic.producers || []);
    if (!Object.keys(byId).some((id) => producerIds.has(id) || byId[id].role === "production")) {
      errors.push("mode two-camps wymaga co najmniej jednego producenta");
    }
    const economy = logic.economy || {};
    checkNumber(economy.startingGold, 0, 10000, "economy.startingGold", errors, true);
    checkNumber(economy.startingLumber, 0, 10000, "economy.startingLumber", errors, true);
    checkNumber(economy.baseIncome, 0, 1000, "economy.baseIncome", errors, false);
    checkNumber(economy.baseLumber, 0, 1000, "economy.baseLumber", errors, true);
    checkNumber(economy.incomeInterval, 0.1, 120, "economy.incomeInterval", errors, false);
    checkNumber(economy.mineIncome, 0, 1000, "economy.mineIncome", errors, false);
    checkNumber(economy.recruitCost, 0, 10000, "economy.recruitCost", errors, true);
    checkNumber(economy.mineCapacity, 1, 8, "economy.mineCapacity", errors, true);
    if (!["flat", "buildings", "base-and-buildings"].includes(economy.incomeModel)) errors.push("nieznany model dochodu");
    const sell = logic.sell || {};
    checkNumber(sell.goldRefund, 0, 1, "sell.goldRefund", errors, false);
    checkNumber(sell.lockSeconds, 0, 60, "sell.lockSeconds", errors, false);
    if (!logic.build || logic.build.rule !== "own-zone") errors.push("nieznana reguła budowy");
    if (!logic.bounty || typeof logic.bounty.enabled !== "boolean" || typeof logic.bounty.buildings !== "boolean") {
      errors.push("bounty wymaga flag enabled i buildings");
    }
    if (!Array.isArray(logic.shop)) errors.push("logic.shop musi być listą");
    if (!logic.builder || logic.builder.move !== "own-half") errors.push("nieznany ruch budowniczego");
    if (!logic.march || logic.march.rule !== "lanes") errors.push("nieznana reguła marszu");
    if (!logic.march || typeof logic.march.tile !== "string" || logic.march.tile.length !== 1 || !TILES.has(logic.march.tile)) {
      errors.push("march.tile musi być jednym znakiem terenu");
    }
    checkNumber(logic.march && logic.march.leaveRadius, 0, 8, "march.leaveRadius", errors, true);
    if (!logic.mines || logic.mines.ownHalf !== true) errors.push("mines.ownHalf musi być true");
  }

  function objects(value) {
    return Array.isArray(value) ? value.filter((item) => item && typeof item === "object" && !Array.isArray(item)) : [];
  }

  // A MOBA pack keeps heroes, skills, and items in its own fields, so it has its own checks.
  // A siege is the same with one team, one nexus, and roads and waves in place of the lane.
  function checkMoba(mode, gameMap, logic, catalog, paths, fileMap, errors) {
    const script = mode === "script";
    // One team against what comes by the roads.
    const siege = mode === "siege" || script;
    const numbers = script ? SCRIPT_NUMBERS : siege ? SIEGE_NUMBERS : MOBA_NUMBERS;
    if (gameMap.schema !== 2 || logic.schema !== 2 || catalog.schema !== 2) errors.push("mode " + mode + " wymaga schema 2 w map, logic i catalog");
    if (!paths || !Array.isArray(paths.paths)) errors.push("paths.json musi mieć listę paths");
    [
      ["map", gameMap, ["schema", "id", "name", "width", "height", "tiles", "starts", "placements", "structures", siege ? "roads" : "lane", ...(script ? ["points", "fields", "theme"] : []), "props", "ground", "groundColumns", "groundParts"]],
      ["catalog", catalog, ["schema", "id", "displayName", "units", "buildings", "decorations"]],
      ["logic", logic, ["schema", "mode", "verbs", "win", "items", ...(script ? ["script", "overseer", "startWood", "panel", "laneRules"] : siege ? ["waves"] : []), ...numbers]],
    ].forEach(([label, data, known]) => {
      const extra = Object.keys(data).filter((key) => !known.includes(key)).sort();
      if (extra.length) errors.push(label + " " + mode + ": nieznane pola " + extra.join(", "));
    });

    const listed = new Set(objects(catalog.decorations).map((item) => item.texture));
    listed.forEach((texture) => {
      const size = fileMap[texture] ? pngSize(fileMap[texture]) : null;
      if (!TEXTURE_RE.test(String(texture)) || !size) errors.push("brak tekstury " + texture + " albo nie jest PNG");
      else if (Math.max(size.width, size.height) > MAX_SPRITE_SIDE) errors.push(texture + " przekracza " + MAX_SPRITE_SIDE + " px");
    });
    // A client downloads only the textures that the catalog names, so a hidden one would be missing in a match.
    const picture = (value, label, own) => {
      if (!listed.has(value) && !(own && fileMap[value] && pngSize(fileMap[value]))) errors.push(label + ": tekstury nie ma w catalog.decorations");
    };

    const byId = new Map();
    ["units", "buildings"].forEach((group) => {
      const items = objects(catalog[group]);
      if (items.length < 1 || items.length > 32) errors.push("catalog." + group + " musi mieć od 1 do 32 typów");
      items.forEach((item) => {
        const id = String(item.id);
        if (!ID_RE.test(id) || byId.has(id)) errors.push("catalog." + group + ": złe albo powtórzone id " + id);
        byId.set(id, item);
        if (!MOBA_ROLES.has(item.role)) errors.push(id + ": nieznana rola");
        const model = MODEL_RE.test(String(item.model)) ? fileMap[item.model] : null;
        if (!model || String.fromCharCode(model[0], model[1], model[2], model[3]) !== "glTF") errors.push(id + ": brak modelu GLB");
        Object.keys(item).forEach((key) => {
          const value = item[key];
          if (typeof value === "number" && (!isInt(value) || value < 0 || value > 1000000)) errors.push(id + "." + key + " poza budżetem");
        });
        checkNumber(item.height, 1, 20000, id + ".height", errors, true);
        if (group !== "units") return;
        checkNumber(item.hp, 1, 100000, id + ".hp", errors, true);
        checkNumber(item.radius, 1, 10000, id + ".radius", errors, true);
        checkNumber(item.attackMs, 100, 60000, id + ".attackMs", errors, true);
      });
    });
    const roleOf = (id) => (byId.get(id) || {}).role;
    const heroes = [...byId.values()].filter((item) => item.role === "hero");
    const minions = [...byId.values()].filter((item) => item.role === "melee" || item.role === "ranged");
    if (heroes.length < 2 || (siege ? !minions.length : minions.length !== 4)) errors.push(siege ? "mode " + mode + " wymaga dwóch bohaterów i atakujących" : "mode moba wymaga dwóch bohaterów i czterech rodzajów stworów");
    [...byId.values()].filter((item) => item.role === "boss").forEach((boss) => objects(boss.skills).forEach((skill) => {
      const label = boss.id + ": " + skill.name;
      if (!MOBA_SKILLS.has(skill.kind)) errors.push(label + ": nieznany rodzaj umiejętności");
      if (skill.kind === "summon" && !byId.has(skill.summon)) errors.push(label + ": przyzwanie wskazuje nieznane id");
    }));
    heroes.forEach((hero) => {
      picture(hero.texture, hero.id, true);
      const passive = hero.passive || {};
      if (!MOBA_PASSIVES.has(passive.kind)) errors.push(hero.id + ": nieznana umiejętność stała");
      picture(passive.texture, hero.id + ".passive");
      const skills = objects(hero.skills);
      if (skills.length !== 4) errors.push(hero.id + ": bohater wymaga czterech umiejętności");
      skills.forEach((skill) => {
        const label = hero.id + ": " + skill.name;
        if (!MOBA_SKILLS.has(skill.kind)) errors.push(label + ": nieznany rodzaj umiejętności");
        if (skill.kind === "summon" && !byId.has(skill.summon)) errors.push(label + ": przyzwanie wskazuje nieznane id");
        picture(skill.texture, label);
        ["mana", "cooldownMs"].forEach((field) => {
          const values = skill[field];
          if (!Array.isArray(values) || !values.length || values.some((value) => !isInt(value) || value < 0 || value > 600000)) errors.push(label + ": złe " + field);
        });
      });
    });

    const spot = (point, label) => {
      if (!isInt(point.px) || !isInt(point.py) || point.px < 0 || point.py < 0 || point.px > gameMap.width * 1000 || point.py > gameMap.height * 1000) {
        errors.push(label + ": punkt poza mapą");
      }
    };
    if ((gameMap.placements || []).length) errors.push("mode " + mode + " używa structures zamiast placements");
    const starts = objects(gameMap.starts);
    // Only a script may put players against each other.
    const versus = script && starts.some((start) => start.team === 2);
    if (versus) {
      if (!evenTeams(gameMap) || starts.length > 8) errors.push("mode script z dwiema drużynami wymaga tylu samo startów dla obu, razem najwyżej 8");
    } else if (siege) {
      if (starts.length < 1 || starts.length > 8 || starts.some((start) => start.team !== 1)) errors.push("mode " + mode + " wymaga od 1 do 8 startów jednej drużyny");
    } else if (!evenTeams(gameMap)) errors.push("mode moba wymaga tylu samo startów dla drużyny 1 i 2");
    const structures = objects(gameMap.structures);
    structures.forEach((place) => {
      spot(place, place.id);
      if (!["tower", "nexus"].includes(roleOf(place.id)) || ![1, 2].includes(place.team)) errors.push("map.structures: zły budynek " + place.id);
    });
    if (siege && !versus && structures.some((place) => place.team !== 1)) errors.push("map.structures: w " + mode + " wszystkie budynki są drużyny 1");
    const nexuses = structures.filter((place) => roleOf(place.id) === "nexus").map((place) => place.team);
    if (versus) {
      if (nexuses.length && nexuses.sort().join() !== "1,2") errors.push("mode script z dwiema drużynami wymaga nexusa dla obu albo dla żadnej");
    } else if (script && nexuses.length > 1) errors.push("mode script pozwala na jeden nexus");
    (script ? [] : siege ? [1] : [1, 2]).forEach((team) => {
      const roles = structures.filter((place) => place.team === team).map((place) => roleOf(place.id));
      if (roles.filter((role) => role === "nexus").length !== 1 || roles[roles.length - 1] !== "nexus" || !roles.includes("tower")) {
        errors.push("drużyna " + team + " wymaga wież i jednego nexusa na końcu listy");
      }
    });
    const lane = objects(gameMap.lane);
    if (!siege && lane.length < 2) errors.push("map.lane wymaga co najmniej dwóch punktów");
    lane.forEach((point) => spot(point, "map.lane"));
    if (script) checkScript(gameMap, logic, byId, spot, fileMap, errors);
    else if (siege) checkSiege(gameMap, logic, roleOf, spot, errors);
    const props = objects(gameMap.props);
    if (props.length > 400) errors.push("map.props przekracza 400 ozdób");
    props.forEach((place) => {
      spot(place, place.id);
      if (roleOf(place.id) !== "prop") errors.push("map.props wskazuje nieznane id " + place.id);
    });
    const parts = Array.isArray(gameMap.groundParts) ? gameMap.groundParts : [];
    const painted = script && gameMap.theme !== undefined && gameMap.ground === undefined && gameMap.groundParts === undefined;
    if (painted && !SCRIPT_THEMES.has(gameMap.theme)) errors.push("map.theme: nieznany wygląd terenu");
    else if (!painted && (!parts.length || !isInt(gameMap.groundColumns) || gameMap.groundColumns < 1 || parts.length % gameMap.groundColumns)) {
      errors.push("map.groundParts musi wypełniać całe rzędy");
    }
    if (!painted) [gameMap.ground, ...parts].forEach((texture) => picture(texture, "map.ground"));

    if (logic.mode !== mode || logic.win !== (script ? "script" : siege ? "survive-siege" : "destroy-nexus") || JSON.stringify(logic.verbs) !== JSON.stringify(MOBA_VERBS)) {
      errors.push("logic " + mode + " musi mieć znany tryb, warunek wygranej i czasowniki");
    }
    numbers.forEach((field) => checkNumber(logic[field], MOBA_POSITIVE.has(field) ? 1 : 0, 1000000, "logic." + field, errors, true));
    const items = objects(logic.items);
    if (items.length < 1 || items.length > 24) errors.push("logic.items musi mieć od 1 do 24 przedmiotów");
    items.forEach((item) => {
      if (!ID_RE.test(String(item.id))) errors.push("logic.items: złe id");
      checkNumber(item.cost, 1, 100000, item.id + ".cost", errors, true);
      picture(item.texture, item.id);
    });
    checkRecipes(items, logic, script, errors);
    if (!fileMap["preview.png"] || !pngSize(fileMap["preview.png"])) errors.push("preview.png musi być PNG");
  }

  // What the items give, and the parts they are made of. A part stands earlier in the list, so there are no circles.
  function checkRecipes(items, logic, script, errors) {
    const costs = new Map();
    let newer = false;
    items.forEach((item) => {
      const name = String(item.id);
      ITEM_NUMBERS.filter((field) => item[field] !== undefined).forEach((field) => checkNumber(item[field], 0, ITEM_LIMITS[field] || 100000, name + "." + field, errors, true));
      const parts = item.parts === undefined ? [] : item.parts;
      newer = newer || (Array.isArray(parts) && parts.length > 0) || !!item.haste || !!item.manaRegen;
      if (costs.has(name)) errors.push(name + ": id przedmiotu się powtarza");
      if (!Array.isArray(parts) || parts.length > 4 || !parts.every((part) => costs.has(part))) errors.push(name + ".parts: najwyżej 4 id wcześniejszych przedmiotów");
      else if (isInt(item.cost) && parts.reduce((sum, part) => sum + costs.get(part), 0) > item.cost) errors.push(name + ".cost: części kosztują więcej niż przedmiot");
      costs.set(name, isInt(item.cost) ? item.cost : 0);
    });
    if (newer && !(script && isInt(logic.scriptApi) && logic.scriptApi >= 6)) errors.push("logic.scriptApi: przedmioty z części wymagają wersji 6");
  }

  function checkScriptFile(logic, fileMap, api, errors) {
    if (logic.script !== SCRIPT_FILE || !fileMap[SCRIPT_FILE]) errors.push("logic.script wymaga pliku " + SCRIPT_FILE);
    else {
      const bytes = asBytes(fileMap[SCRIPT_FILE]);
      if (!bytes.length || bytes.length > SCRIPT_BYTES) errors.push(SCRIPT_FILE + " musi mieć od 1 bajta do 256 KB");
      let text = null;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch (error) {
        errors.push(SCRIPT_FILE + " musi być tekstem UTF-8");
      }
      if (text !== null && [...text].some((letter) => letter < " " && !"\n\t".includes(letter))) errors.push(SCRIPT_FILE + " musi być zwykłym tekstem z końcami linii LF");
      if (text !== null && SECRET_RE.test(text)) errors.push(SCRIPT_FILE + ": wygląda na klucz API albo sekret");
    }
    if (!isInt(logic.scriptApi) || logic.scriptApi < 1 || logic.scriptApi > api) errors.push("logic.scriptApi: nieznana wersja funkcji skryptu");
  }

  // The script runs only in the closed engine of the client. Here it has to be plain text of a sensible size.
  function checkScript(gameMap, logic, byId, spot, fileMap, errors) {
    checkRoads(gameMap, 0, spot, errors);
    const points = objects(gameMap.points);
    const names = new Set(points.map((point) => String(point.id)));
    if (points.length > 64 || names.size !== points.length || [...names].some((name) => !ID_RE.test(name))) errors.push("map.points: najwyżej 64 punkty, każdy z innym id");
    points.forEach((point) => spot(point, "map.points"));
    checkScriptFile(logic, fileMap, SCRIPT_API, errors);
    const fields = objects(gameMap.fields);
    if (logic.overseer !== undefined && typeof logic.overseer !== "boolean") errors.push("logic.overseer musi być true albo false");
    if (logic.startWood !== undefined) checkNumber(logic.startWood, 0, 1000000, "logic.startWood", errors, true);
    if (logic.overseer === true ? !fields.length || fields.length > 8 : fields.length) errors.push("map.fields: od 1 do 8 pól budowy, tylko w grze bez bohaterów");
    fields.forEach((field) => {
      const whole = ["team", "player", "x", "y", "w", "h"].every((key) => isInt(field[key]) && field[key] >= 0);
      if (!whole || ![1, 2].includes(field.team) || field.player > objects(gameMap.starts).length || field.w < 1 || field.h < 1 || field.x + field.w > gameMap.width || field.y + field.h > gameMap.height) errors.push("map.fields: złe pole budowy");
    });
    // An older client does not know these and would show an empty map.
    if ((gameMap.theme !== undefined || fields.length || logic.overseer !== undefined || logic.startWood !== undefined) && logic.scriptApi < 3) errors.push("logic.scriptApi: własny teren i gra bez bohaterów wymagają wersji 3");
    if (logic.panel !== undefined && !SCRIPT_PANELS.has(logic.panel)) errors.push("logic.panel: nieznany panel");
    if (logic.laneRules !== undefined && typeof logic.laneRules !== "boolean") errors.push("logic.laneRules musi być true albo false");
    // One lane goes from the base of one team to the base of the other.
    if (logic.laneRules === true && (logic.overseer === true || !objects(gameMap.roads).length || !objects(gameMap.starts).some((start) => start.team === 2))) errors.push("logic.laneRules: wymaga dwóch drużyn z bohaterami i drogi");
    if ((logic.panel !== undefined || logic.laneRules !== undefined) && logic.scriptApi < 4) errors.push("logic.scriptApi: panel i laneRules wymagają wersji 4");
    // A tower of one of several lanes. An older client would put all towers in one row.
    const lanes = objects(gameMap.structures).filter((place) => place.road !== undefined).map((place) => place.road);
    if (lanes.length) {
      if (lanes.some((road) => !isInt(road) || road < 1 || road > objects(gameMap.roads).length)) errors.push("map.structures: road wskazuje nieznaną drogę");
      if (logic.laneRules !== true) errors.push("map.structures: road działa tylko z laneRules");
      if (logic.scriptApi < 5) errors.push("logic.scriptApi: kilka ścieżek wymaga wersji 5");
    }
    SCRIPT_HEROES.slice(0, TWO_HERO_MAPS.has(gameMap.id) ? 2 : 4).forEach((id) => {
      if ((byId.get(id) || {}).role !== "hero") errors.push("mode script wymaga bohatera " + id);
    });
  }

  function checkRoads(gameMap, least, spot, errors) {
    const roads = objects(gameMap.roads);
    if (roads.length < least || roads.length > 8) errors.push("map.roads musi mieć od " + least + " do 8 dróg");
    roads.forEach((road) => {
      const points = objects(road.points);
      if (!ID_RE.test(String(road.id)) || points.length < 2) errors.push("map.roads: droga wymaga id i co najmniej dwóch punktów");
      points.forEach((point) => spot(point, "map.roads"));
    });
    return roads;
  }

  function checkSiege(gameMap, logic, roleOf, spot, errors) {
    const roads = checkRoads(gameMap, 1, spot, errors);
    const waves = objects(logic.waves);
    if (waves.length < 1 || waves.length > 60) errors.push("logic.waves musi mieć od 1 do 60 fal");
    waves.forEach((wave, index) => {
      const groups = objects(wave.groups);
      if (!groups.length) errors.push("fala " + (index + 1) + " jest pusta");
      groups.forEach((group) => {
        if (!["melee", "ranged", "boss"].includes(roleOf(group.id))) errors.push("fala " + (index + 1) + ": nieznany atakujący " + group.id);
        if (group.road && !roads.some((road) => road.id === group.road)) errors.push("fala " + (index + 1) + ": nieznana droga " + group.road);
        checkNumber(group.count, 1, 60, "fala " + (index + 1) + ".count", errors, true);
      });
    });
  }

  function checkSchema2(manifest, gameMap, logic, catalog, paths, fileMap, errors) {
    if (!fileMap["catalog.json"]) errors.push("paczka schema 2 wymaga catalog.json");
    if (!fileMap["paths.json"]) errors.push("paczka schema 2 wymaga paths.json");
    if (!catalog) return;
    if (["moba", "siege", "script"].includes(manifest.mode)) {
      checkMoba(manifest.mode, gameMap, logic, catalog, paths, fileMap, errors);
      return;
    }
    if (gameMap.schema !== 2) errors.push("map.schema musi być 2 dla paczki schema 2");
    (gameMap.paths || []).forEach((lane) => {
      const points = (lane && (lane.tiles || lane.points)) || [];
      if (!Array.isArray(points) || points.length < 2) errors.push("map.paths " + ((lane && lane.id) || "") + ": za mało punktów");
      else points.forEach((point) => cell(gameMap, point.x, point.y, errors, "map path " + lane.id));
    });
    const zones = Array.isArray(gameMap.buildZones) ? gameMap.buildZones : [];
    if (zones.length < 2) errors.push("schema 2 wymaga stref budowy");
    const teams = new Set((gameMap.starts || []).map((start) => start.team));
    const zoneTeams = new Set();
    let walkable = false;
    zones.forEach((zone) => {
      zoneTeams.add(zone.team);
      for (let yy = zone.y; yy < zone.y + zone.height; yy++) {
        for (let xx = zone.x; xx < zone.x + zone.width; xx++) {
          const tile = cell(gameMap, xx, yy, errors, "strefa budowy");
          if (WALK.has(tile)) walkable = true;
        }
      }
    });
    [...teams].forEach((team) => {
      if (!zoneTeams.has(team)) errors.push("każda drużyna musi mieć strefę budowy");
    });
    if (zones.length && !walkable) errors.push("strefy budowy nie mają pola na budynek");
    const spawnTiles = (gameMap.tiles || []).some((row) => typeof row === "string" && [...row].some((tile) => WALK.has(tile)));
    if (!spawnTiles) errors.push("mapa nie ma pola na spawn");
    const mines = gameMap.mines || [];
    const mineCells = new Set(mines.map((mine) => mine.x + "," + mine.y));
    mines.forEach((mine) => {
      const tile = cell(gameMap, mine.x, mine.y, errors, "kopalnia");
      if (tile && tile !== "m") errors.push("kopalnia nie stoi na znaku m");
    });
    if (catalog.schema !== 2) errors.push("catalog.schema musi być 2");
    (catalog.decorations || []).forEach((decor) => {
      if (!decor || typeof decor.texture !== "string" || !TEXTURE_RE.test(decor.texture)) errors.push("catalog.decorations ma złą teksturę");
    });
    const packed = catalogEntries(catalog, errors);
    const byId = {};
    packed.entries.forEach((item) => {
      byId[item.id] = item;
    });
    (gameMap.placements || []).forEach((place) => {
      if (!packed.ids.has(place.unit)) errors.push("mapa wskazuje nieznane id " + place.unit);
      const tile = cell(gameMap, place.x, place.y, errors, String(place.unit));
      const role = byId[place.unit] && byId[place.unit].role;
      if (place.unit === "gold-mine" || role === "resource") {
        if (mineCells.size && !mineCells.has(place.x + "," + place.y)) errors.push("jednostka kopalni nie pokrywa się z kopalnią");
      } else if (tile && !WALK.has(tile)) {
        errors.push(place.unit + " nie stoi na przejściu");
      }
    });
    if (!paths || (paths.schema !== 1 && paths.schema !== 2) || !Array.isArray(paths.paths)) errors.push("paths.json musi mieć schema 1 albo 2 i listę paths");
    else {
      paths.paths.forEach((path) => {
        const points = (path && (path.points || path.tiles)) || [];
        if (!Array.isArray(points) || (points.length && points.length < 2)) errors.push("path " + ((path && path.id) || "") + ": za mało punktów");
        else points.forEach((point) => cell(gameMap, point.x, point.y, errors, "path " + path.id));
      });
    }
    if (logic.schema !== 2) errors.push("logic.schema musi być 2 dla paczki schema 2");
    if (logic.mode !== manifest.mode) errors.push("logic.mode musi zgadzać się z manifest.mode");
    (gameMap.waveSpawns || []).forEach((spawn) => {
      cell(gameMap, spawn && spawn.x, spawn && spawn.y, errors, "waveSpawn");
    });
    // The script brings the waves, the lives, and the end. What the engine needs stays in logic.json as in a map without it.
    const scripted = MATCH_MODES.includes(manifest.mode) && ("script" in logic || "scriptApi" in logic || !!fileMap[SCRIPT_FILE]);
    if (scripted) {
      checkScriptFile(logic, fileMap, MATCH_SCRIPT_API, errors);
      logic = Object.fromEntries(Object.entries(logic).filter(([key]) => !["script", "scriptApi"].includes(key)));
    }
    if (manifest.mode === "two-camps") checkTwoCampsLogic(logic, gameMap, packed.ids, byId, errors);
    if (manifest.mode === "tower-defense") checkTowerDefenseLogic(logic, gameMap, packed.ids, byId, errors, scripted);
    if (manifest.mode === "rts") checkRtsLogic(logic, gameMap, packed.ids, byId, catalog, errors);
    const texturesNeeded = [];
    const modelsNeeded = [];
    packed.entries.forEach((item) => {
      if (item.texture) texturesNeeded.push(item.texture);
      CATALOG_SHEETS.forEach((pair) => {
        if (item[pair[0]]) texturesNeeded.push(item[pair[0]]);
      });
      if (item.builderTexture) texturesNeeded.push(item.builderTexture);
      if (item.model) modelsNeeded.push(item.model);
      if (item.model2) modelsNeeded.push(item.model2);
    });
    (catalog.decorations || []).forEach((decor) => {
      if (decor && decor.texture) texturesNeeded.push(decor.texture);
    });
    if (catalog.shop && catalog.shop.wandTexture) texturesNeeded.push(catalog.shop.wandTexture);
    (logic.shop || []).forEach((item) => {
      if (item && item.texture) texturesNeeded.push(item.texture);
    });
    texturesNeeded.forEach((texture) => {
      const data = fileMap[texture];
      if (!data) {
        errors.push("brak tekstury " + texture);
        return;
      }
      const size = pngSize(data);
      if (!size) errors.push(texture + " nie jest PNG");
      else if (Math.max(size.width, size.height) > MAX_SPRITE_SIDE) errors.push(texture + " przekracza " + MAX_SPRITE_SIDE + " px");
    });
    modelsNeeded.forEach((model) => {
      const data = fileMap[model];
      if (!data) errors.push("brak modelu " + model);
      else if (String.fromCharCode(data[0], data[1], data[2], data[3]) !== "glTF") errors.push(model + " nie jest GLB");
    });
    if (!fileMap["preview.png"] || !pngSize(fileMap["preview.png"])) errors.push("preview.png musi być PNG");
    packed.entries.forEach((item) => {
      if (item.spawn && !packed.ids.has(item.spawn)) errors.push(item.id + ": spawn wskazuje nieznane id " + item.spawn);
      if (item.upgradeTo && !packed.ids.has(item.upgradeTo)) errors.push(item.id + ": upgradeTo wskazuje nieznane id " + item.upgradeTo);
      (item.trains || []).forEach((trained) => {
        if (!packed.ids.has(trained)) errors.push(item.id + ": trains wskazuje nieznane id " + trained);
      });
    });
  }

  function checkModeLists(logic, ids, errors) {
    ["life", "builders"].forEach((field) => {
      const values = logic[field];
      if (!Array.isArray(values) || !values.length) {
        errors.push("logic." + field + " musi być niepustą listą");
        return;
      }
      values.forEach((itemId) => {
        if (!ids.has(itemId)) errors.push("logic." + field + " wskazuje nieznane id " + itemId);
      });
    });
    if (!Array.isArray(logic.producers)) errors.push("logic.producers musi być listą");
    else logic.producers.forEach((itemId) => {
      if (!ids.has(itemId)) errors.push("logic.producers wskazuje nieznane id " + itemId);
    });
  }

  // One start for each team, or two in a 2v2 map.
  function evenTeams(gameMap) {
    const teams = (Array.isArray(gameMap.starts) ? gameMap.starts : []).map((start) => start && start.team);
    const first = teams.filter((team) => team === 1).length;
    return first > 0 && teams.filter((team) => team === 2).length === first && teams.length === first * 2;
  }

  // With sharedLife one building for the whole team is enough: in Tower Defense two players guard one portal.
  function checkStartLifeAndBuilders(logic, gameMap, errors, sharedLife) {
    const starts = gameMap.starts || [];
    const placements = gameMap.placements || [];
    const lifeIds = new Set(logic.life || []);
    const builderIds = new Set(logic.builders || []);
    starts.forEach((start) => {
      const unitsHere = new Set(placements.filter((item) => item.start === start.id).map((item) => item.unit));
      const guarded = sharedLife
        ? placements.some((item) => lifeIds.has(item.unit) && starts.some((other) => other.id === item.start && other.team === start.team))
        : [...unitsHere].some((id) => lifeIds.has(id));
      if (!guarded) errors.push(start.id + ": brak budynku życia");
      if (![...unitsHere].some((id) => builderIds.has(id))) errors.push(start.id + ": brak budowniczego");
    });
  }

  // A tree of towers, or of buildings that send soldiers: every upgrade has one building before it, the same size and a price. True when there is any.
  function checkUpgrades(byId, errors) {
    const before = new Map();
    Object.values(byId).forEach((item) => {
      (Array.isArray(item.upgrades) ? item.upgrades : []).forEach((one) => {
        const other = Object.hasOwn(byId, one) ? byId[one] : null;
        if (!other) return errors.push(item.id + ": upgrades wskazuje nieznane id " + one);
        if (!["tower", "production"].includes(item.role) || other.role !== item.role) {
          errors.push(item.id + ": ulepszać można tylko wieżę w wieżę albo budynek z żołnierzami w taki sam");
        }
        if (before.has(one)) errors.push(one + ": ulepszenie ma więcej niż jeden budynek przed sobą");
        if (other.size !== item.size) errors.push(one + ": ulepszenie musi mieć ten sam rozmiar");
        if (!other.cost) errors.push(one + ": ulepszenie musi kosztować");
        before.set(one, item.id);
      });
    });
    for (const one of before.keys()) {
      let steps = 0;
      for (let at = one; before.has(at) && steps <= 3; steps++) at = before.get(at);
      if (steps > 3) errors.push(one + ": za dużo stopni ulepszeń");
    }
    return before.size > 0;
  }

  // The verbs without the one for upgrades, which a map must have exactly when something can be upgraded.
  function withoutUpgrades(all, byId, errors) {
    const verbs = Array.isArray(all) ? all.slice() : [];
    if (checkUpgrades(byId, errors)) {
      if (verbs.includes(UPGRADE_VERB)) verbs.splice(verbs.indexOf(UPGRADE_VERB), 1);
      else errors.push("ulepszenia budynków wymagają czasownika upgrade");
    }
    return verbs;
  }

  function checkTowerDefenseLogic(logic, gameMap, ids, byId, errors, scripted) {
    const required = ["schema", "mode", "verbs", "win", "life", "builders", "producers", "economy", "sell", "bounty", "build", "shop", "builder", "march"].concat(scripted ? [] : ["lives", "waves"]);
    if (!requireKeys(logic, required, "logic", errors)) return;
    const extra = Object.keys(logic).filter((key) => !required.includes(key));
    if (extra.length) errors.push("logic schema 2: nieznane pola " + extra.join(","));
    const verbs = withoutUpgrades(logic.verbs, byId, errors);
    const unknown = verbs.find((verb) => !TOWER_DEFENSE_VERBS.includes(verb));
    if (unknown) errors.push("nieznany czasownik " + unknown);
    if (verbs.length !== TOWER_DEFENSE_VERBS.length || TOWER_DEFENSE_VERBS.some((verb) => !verbs.includes(verb))) {
      errors.push("logic tower-defense musi włączać znany zamknięty zbiór czasowników");
    }
    if (logic.win !== "survive-waves") errors.push("nieznana reguła wygranej");
    checkModeLists(logic, ids, errors);
    if (!evenTeams(gameMap)) errors.push("mode tower-defense wymaga tylu samo startów dla drużyny 1 i 2");
    checkStartLifeAndBuilders(logic, gameMap, errors, true);
    if (!Object.keys(byId).some((id) => byId[id].role === "tower")) errors.push("mode tower-defense wymaga wieży");
    const economy = logic.economy || {};
    checkNumber(economy.startingGold, 0, 10000, "economy.startingGold", errors, true);
    checkNumber(economy.startingLumber, 0, 10000, "economy.startingLumber", errors, true);
    checkNumber(economy.baseIncome, 0, 1000, "economy.baseIncome", errors, false);
    checkNumber(economy.baseLumber, 0, 1000, "economy.baseLumber", errors, true);
    checkNumber(economy.incomeInterval, 0.1, 120, "economy.incomeInterval", errors, false);
    if (!["flat", "buildings", "base-and-buildings"].includes(economy.incomeModel)) errors.push("nieznany model dochodu");
    const sell = logic.sell || {};
    checkNumber(sell.goldRefund, 0, 1, "sell.goldRefund", errors, false);
    checkNumber(sell.lockSeconds, 0, 60, "sell.lockSeconds", errors, false);
    if (!logic.build || logic.build.rule !== "own-zone") errors.push("nieznana reguła budowy");
    if (!logic.bounty || typeof logic.bounty.enabled !== "boolean" || typeof logic.bounty.buildings !== "boolean") {
      errors.push("bounty wymaga flag enabled i buildings");
    }
    if (!Array.isArray(logic.shop)) errors.push("logic.shop musi być listą");
    if (!logic.builder || logic.builder.move !== "own-half") errors.push("nieznany ruch budowniczego");
    if (!logic.march || (logic.march.rule !== "lanes" && logic.march.rule !== "maze")) errors.push("nieznana reguła marszu");
    if (!logic.march || typeof logic.march.tile !== "string" || logic.march.tile.length !== 1 || !TILES.has(logic.march.tile)) {
      errors.push("march.tile musi być jednym znakiem terenu");
    }
    checkNumber(logic.march && logic.march.leaveRadius, 0, 8, "march.leaveRadius", errors, true);
    if (!Array.isArray(gameMap.waveSpawns) || gameMap.waveSpawns.length < 2) errors.push("mode tower-defense wymaga waveSpawns");
    if (scripted) return;
    checkNumber(logic.lives && logic.lives.start, 1, 100, "lives.start", errors, true);
    checkNumber(logic.lives && logic.lives.leak, 1, 20, "lives.leak", errors, true);
    const waves = logic.waves || {};
    checkNumber(waves.count, 1, 40, "waves.count", errors, true);
    const waveList = Array.isArray(waves.list) ? waves.list : [];
    if (!waveList.length) errors.push("waves.list musi być niepustą listą");
    if (isInt(waves.count) && waveList.length !== waves.count) errors.push("waves.count musi równać się długości waves.list");
    waveList.forEach((wave) => {
      ((wave && wave.units) || []).forEach((unit) => {
        if (!unit || !ids.has(unit.id)) errors.push("fala wskazuje nieznane id " + ((unit && unit.id) || ""));
      });
    });
  }

  function checkRtsLogic(logic, gameMap, ids, byId, catalog, errors) {
    const required = ["schema", "mode", "verbs", "win", "life", "builders", "producers", "races", "economy", "gather", "sell", "bounty", "build", "shop", "builder", "march"];
    if (!requireKeys(logic, required, "logic", errors)) return;
    const extra = Object.keys(logic).filter((key) => !required.includes(key) && key !== "supply");
    if (extra.length) errors.push("logic schema 2: nieznane pola " + extra.join(","));
    const verbs = Array.isArray(logic.verbs) ? logic.verbs : [];
    const unknown = verbs.find((verb) => !RTS_VERBS.includes(verb));
    if (unknown) errors.push("nieznany czasownik " + unknown);
    if (verbs.length !== RTS_VERBS.length || RTS_VERBS.some((verb) => !verbs.includes(verb))) {
      errors.push("logic rts musi włączać znany zamknięty zbiór czasowników");
    }
    if (logic.win !== "eliminate-starts") errors.push("nieznana reguła wygranej");
    checkModeLists(logic, ids, errors);
    if (!logic.producers || !logic.producers.length) errors.push("mode rts wymaga co najmniej jednego producenta");
    if (!evenTeams(gameMap)) errors.push("mode rts wymaga tylu samo startów dla drużyny 1 i 2");
    checkStartLifeAndBuilders(logic, gameMap, errors);
    const races = Array.isArray(logic.races) ? logic.races : [];
    const names = new Set(races.map((race) => race && race.name));
    if (races.length < 2 || names.size !== RTS_RACE_NAMES.size || [...RTS_RACE_NAMES].some((name) => !names.has(name))) {
      errors.push("mode rts wymaga ras Anioły i Demony");
    }
    races.forEach((race) => {
      ["hall", "worker", "melee", "ranged", "barracks", "range"].forEach((field) => {
        if (!race || !ids.has(race[field])) errors.push("rasa " + ((race && race.id) || "") + " wskazuje nieznane id " + ((race && race[field]) || ""));
      });
    });
    const catalogNames = new Set(((catalog && catalog.races) || []).map((race) => race && race.name));
    if (catalogNames.size !== RTS_RACE_NAMES.size || [...RTS_RACE_NAMES].some((name) => !catalogNames.has(name))) {
      errors.push("catalog rts wymaga ras Anioły i Demony");
    }
    if (logic.supply) {
      checkNumber(logic.supply.hall, 0, 100, "supply.hall", errors, true);
      checkNumber(logic.supply.house, 0, 100, "supply.house", errors, true);
      checkNumber(logic.supply.farm, 0, 100, "supply.farm", errors, true);
    }
    const economy = logic.economy || {};
    checkNumber(economy.startingGold, 0, 10000, "economy.startingGold", errors, true);
    checkNumber(economy.startingLumber, 0, 10000, "economy.startingLumber", errors, true);
    checkNumber(economy.baseIncome, 0, 1000, "economy.baseIncome", errors, false);
    checkNumber(economy.baseLumber, 0, 1000, "economy.baseLumber", errors, true);
    checkNumber(economy.incomeInterval, 0.1, 120, "economy.incomeInterval", errors, false);
    if (economy.incomeModel !== "gather") errors.push("nieznany model dochodu");
    const gather = logic.gather || {};
    checkNumber(gather.goldAmount, 1, 100, "gather.goldAmount", errors, true);
    checkNumber(gather.lumberAmount, 1, 100, "gather.lumberAmount", errors, true);
    checkNumber(gather.period, 0.1, 10, "gather.period", errors, false);
    const sell = logic.sell || {};
    checkNumber(sell.goldRefund, 0, 1, "sell.goldRefund", errors, false);
    checkNumber(sell.lockSeconds, 0, 60, "sell.lockSeconds", errors, false);
    if (!logic.build || logic.build.rule !== "own-zone") errors.push("nieznana reguła budowy");
    if (!logic.bounty || typeof logic.bounty.enabled !== "boolean" || typeof logic.bounty.buildings !== "boolean") {
      errors.push("bounty wymaga flag enabled i buildings");
    }
    if (!Array.isArray(logic.shop)) errors.push("logic.shop musi być listą");
    if (!logic.builder || logic.builder.move !== "free") errors.push("nieznany ruch budowniczego");
    if (!logic.march || logic.march.rule !== "tiles") errors.push("nieznana reguła marszu");
    if (!logic.march || typeof logic.march.tile !== "string" || logic.march.tile.length !== 1 || !TILES.has(logic.march.tile)) {
      errors.push("march.tile musi być jednym znakiem terenu");
    }
    checkNumber(logic.march && logic.march.leaveRadius, 0, 8, "march.leaveRadius", errors, true);
  }

  function checkBoardInfo(info, manifest, fileMap, errors) {
    const keys = ["about", "engine", "how", "maxPlayers", "minPlayers", "name", "note", "pieces"];
    if (!requireKeys(info, keys, "board.json", errors)) return;
    const extra = Object.keys(info).filter((key) => !keys.includes(key) && !["pace", "looks", "signs"].includes(key));
    if (extra.length) errors.push("board.json: nieznane pola " + extra.join(","));
    Object.entries(BOARD_TEXTS).forEach(([key, [low, high]]) => {
      if (typeof info[key] !== "string" || [...info[key]].length < low || [...info[key]].length > high) errors.push("board.json " + key + ": od " + low + " do " + high + " znaków");
    });
    if (info.name !== manifest.displayName || info.minPlayers !== manifest.minPlayers || info.maxPlayers !== manifest.players || info.engine !== manifest.engine) errors.push("board.json i manifest.json mówią co innego");
    if (info.pace !== undefined && (!isInt(info.pace) || (info.pace !== 0 && (info.pace < 300 || info.pace > 5000)))) errors.push("board.json pace: od 300 do 5000");
    const looks = info.looks === undefined ? [] : info.looks;
    const signs = info.signs === undefined ? [] : info.signs;
    if (!Array.isArray(looks) || !Array.isArray(signs) || looks.some((look) => !look || typeof look !== "object" || Array.isArray(look))) {
      errors.push("board.json: looks i signs to listy");
      return;
    }
    const own = info.pieces === "own";
    if ((!own && info.pieces !== "cards") || own !== looks.length > 0 || looks.length > BOARD_LOOKS) errors.push("board.json: pieces own ma od 1 do " + BOARD_LOOKS + " looks, a cards nie ma żadnych");
    const ids = looks.map((look) => look.id);
    looks.forEach((look) => {
      const fine = Object.entries(look).every(([key, value]) => ["id", "shape", "color", "ink", "sign", "text", "picture"].includes(key) && typeof value === "string")
        && LOOK_RE.test(look.id || "") && ids.filter((id) => id === look.id).length === 1 && BOARD_SHAPES.includes(look.shape || "")
        && [look.color, look.ink].every((color) => !color || COLOR_RE.test(color)) && /^[a-z]{0,24}$/.test(look.sign || "") && [...(look.text || "")].length <= 14;
      if (!fine) errors.push("board.json: zły wygląd " + look.id);
      else if (look.picture && !fileMap["pictures/" + look.picture + ".png"]) errors.push("board.json: brak obrazka " + look.picture);
    });
    if (signs.length > 3 || !signs.every((sign) => typeof sign === "string" && (own ? ids.includes(sign) : CARD_RE.test(sign)))) errors.push("board.json signs: do trzech elementów gry");
  }

  async function validateBoard(manifest, files, fileMap, total, checkHash) {
    const errors = [];
    const keys = ["schema", "id", "displayName", "author", "view", "license", "kind", "engine", "minPlayers", "players", "preview", "pictures", "hash", "bytes"];
    if (requireKeys(manifest, keys, "manifest", errors)) {
      const extra = Object.keys(manifest).filter((key) => !keys.includes(key));
      if (extra.length) errors.push("manifest: nieznane pola " + extra.join(","));
      if (manifest.schema !== 3 || manifest.view !== "board" || manifest.preview !== "preview.png") errors.push("manifest: planszówka ma schema 3, view board i preview.png");
      if (typeof manifest.id !== "string" || !ID_RE.test(manifest.id)) errors.push("manifest.id jest niepoprawne");
      if (![manifest.author, manifest.license].every((text) => typeof text === "string" && text && text.length <= 48)) errors.push("manifest: zły autor albo licencja");
      if (!isInt(manifest.engine) || manifest.engine < 1 || manifest.engine > BOARD_ENGINE) errors.push("manifest.engine od 1 do " + BOARD_ENGINE);
      if (!isInt(manifest.minPlayers) || !isInt(manifest.players) || manifest.minPlayers < 1 || manifest.minPlayers > manifest.players || manifest.players > 4) errors.push("manifest: planszówka jest dla 1 do 4 graczy");
    }
    if (total > BOARD_BYTES) errors.push("planszówka ma " + total + " B, limit to 8 MB");
    BOARD_FILES.filter((name) => !fileMap[name]).forEach((name) => errors.push("brak pliku " + name));
    const pictures = files.filter((file) => PICTURE_RE.test(file.path));
    files.forEach((file) => {
      if (!BOARD_FILES.includes(file.path) && !pictures.includes(file)) errors.push("niedozwolony plik " + file.path);
      if (file.path.endsWith(".json") && SECRET_RE.test(new TextDecoder().decode(file.bytes))) errors.push(file.path + ": wygląda na klucz API albo sekret");
      if (!pictures.includes(file) && file.path !== "preview.png") return;
      const size = pngSize(file.bytes);
      if (!size || Math.min(size.width, size.height) < 1 || Math.max(size.width, size.height) > MAX_SPRITE_SIDE) errors.push(file.path + " musi być PNG do " + MAX_SPRITE_SIDE + " px");
    });
    // The client downloads what the manifest lists.
    const listed = pictures.map((file) => file.path.slice("pictures/".length, -".png".length)).sort();
    if (JSON.stringify(manifest.pictures) !== JSON.stringify(listed)) errors.push("manifest.pictures nie zgadza się z obrazkami");
    if (pictures.length > BOARD_PICTURES) errors.push("planszówka ma najwyżej " + BOARD_PICTURES + " obrazków");
    const script = asBytes(fileMap["script.luau"] || new Uint8Array());
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(script);
      if (!text.trim() || script.length > BOARD_SCRIPT || text.includes("\0")) errors.push("script.luau musi być tekstem do 256 KB");
      if (SECRET_RE.test(text)) errors.push("script.luau: wygląda na klucz API albo sekret");
    } catch {
      errors.push("script.luau musi być tekstem UTF-8");
    }
    let info = null;
    try {
      if (fileMap["board.json"]) info = JSON.parse(new TextDecoder().decode(asBytes(fileMap["board.json"])));
    } catch {
      errors.push("board.json jest nieczytelny");
    }
    if (info) checkBoardInfo(info, manifest, fileMap, errors);
    if (checkHash) {
      const rest = files.filter((file) => file.path !== "manifest.json");
      if ((await digest([{ path: "manifest.json", bytes: canonicalManifest(manifest) }, ...rest])) !== manifest.hash) errors.push("hash paczki się nie zgadza");
      if (manifest.bytes !== total) errors.push("manifest.bytes nie zgadza się z rozmiarem paczki");
    }
    return { ok: !errors.length, errors, schema: 3, id: manifest.id, kind: "board", hash: manifest.hash, bytes: total };
  }

  async function validatePack(fileMap, options) {
    const checkHash = !options || options.checkHash !== false;
    if (fileMap["manifest.json"]) {
      let first = null;
      try {
        first = JSON.parse(new TextDecoder().decode(asBytes(fileMap["manifest.json"])));
      } catch {
        // The rest below says what is wrong with it.
      }
      if (first && first.kind === "board") {
        const all = Object.keys(fileMap).map((path) => ({ path, bytes: asBytes(fileMap[path]) }));
        return validateBoard(first, all, fileMap, all.reduce((sum, file) => sum + file.bytes.length, 0), checkHash);
      }
    }
    const errors = [];
    const files = Object.keys(fileMap).map((path) => ({ path, bytes: asBytes(fileMap[path]) }));
    let total = 0;
    files.forEach((file) => {
      total += file.bytes.length;
      if (file.path.includes("..") || file.path.startsWith("/") || file.path.includes("\\")) errors.push("niedozwolona ścieżka " + file.path);
      const suffix = file.path.slice(file.path.lastIndexOf(".")).toLowerCase();
      if (FORBIDDEN_SUFFIXES.has(suffix)) errors.push("plik wykonywalny albo skrypt: " + file.path);
      if (file.path.endsWith(".json") && SECRET_RE.test(new TextDecoder().decode(file.bytes))) {
        errors.push(file.path + ": wygląda na klucz API albo sekret");
      }
    });
    if (total > MAX_BYTES) errors.push("paczka ma " + total + " B, limit to 32 MB");
    ["manifest.json", "map.json", "logic.json", "preview.png"].forEach((name) => {
      if (!fileMap[name]) errors.push("brak pliku " + name);
    });
    if (!fileMap["manifest.json"]) return { ok: false, errors };
    let manifest;
    let gameMap;
    let logic;
    try {
      manifest = JSON.parse(new TextDecoder().decode(asBytes(fileMap["manifest.json"])));
      gameMap = fileMap["map.json"] ? JSON.parse(new TextDecoder().decode(asBytes(fileMap["map.json"]))) : {};
      logic = fileMap["logic.json"] ? JSON.parse(new TextDecoder().decode(asBytes(fileMap["logic.json"]))) : {};
    } catch (error) {
      return { ok: false, errors: ["nieczytelny JSON: " + error.message] };
    }
    const schema = checkManifest(manifest, errors);
    const allowedRoot = schema >= 2 ? SCHEMA2_FILES : SCHEMA1_FILES;
    files.forEach((file) => {
      if (allowedRoot.has(file.path) || MODEL_RE.test(file.path) || (schema >= 2 && TEXTURE_RE.test(file.path))) return;
      if (file.path === SCRIPT_FILE && (manifest.mode === "script" || MATCH_MODES.includes(manifest.mode))) return;
      errors.push("niedozwolony plik " + file.path);
    });
    checkMapCommon(gameMap, manifest, errors);
    if (schema >= 2) {
      let catalog = null;
      let paths = null;
      try {
        if (fileMap["catalog.json"]) catalog = JSON.parse(new TextDecoder().decode(asBytes(fileMap["catalog.json"])));
      } catch (error) {
        errors.push("catalog.json jest nieczytelny");
      }
      try {
        if (fileMap["paths.json"]) paths = JSON.parse(new TextDecoder().decode(asBytes(fileMap["paths.json"])));
      } catch (error) {
        errors.push("paths.json jest nieczytelny");
      }
      checkSchema2(manifest, gameMap, logic, catalog, paths, fileMap, errors);
    } else {
      checkSchema1(gameMap, logic, fileMap, errors);
    }
    (manifest.models || []).forEach((model) => {
      if (model && model.path && !fileMap[model.path]) errors.push("brak pliku " + model.path);
    });
    if (checkHash && manifest.hash) {
      const computed = await digest(hashedFiles(fileMap, manifest));
      if (computed !== manifest.hash) errors.push("hash paczki się nie zgadza");
      if (manifest.bytes !== total) errors.push("manifest.bytes nie zgadza się z rozmiarem paczki");
    }
    return {
      ok: errors.length === 0,
      errors,
      schema,
      id: manifest.id,
      mode: manifest.mode,
      hash: manifest.hash,
      bytes: total,
    };
  }

  function readFolder(folder) {
    const fs = require("fs");
    const path = require("path");
    const fileMap = {};
    function walk(dir, prefix) {
      fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
        const rel = prefix ? prefix + "/" + entry.name : entry.name;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full, rel);
        else fileMap[rel] = fs.readFileSync(full);
      });
    }
    walk(folder, "");
    return fileMap;
  }

  return {
    validatePack,
    readFolder,
    digest,
    hashedFiles,
    canonicalManifest,
    TWO_CAMPS_VERBS,
    TOWER_DEFENSE_VERBS,
    RTS_VERBS,
  };
});
