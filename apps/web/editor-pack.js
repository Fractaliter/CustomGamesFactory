(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.CGFEditorPack = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const SLOTS = [
    { id: "town-hall", name: "Ratusz", group: "building", file: "castle.png" },
    { id: "farm", name: "Farma", group: "building", file: "farm.png" },
    { id: "barracks", name: "Koszary", group: "building", file: "barracks.png" },
    { id: "archery-range", name: "Strzelnica", group: "building", file: "archery-range.png" },
    { id: "gold-mine", name: "Kopalnia", group: "building", file: "gold-mine.png" },
    { id: "krag-magow", name: "Krąg Magów", group: "building", file: "krag-magow.png" },
    { id: "sanktuarium", name: "Sanktuarium", group: "building", file: "sanktuarium.png" },
    { id: "gniazdo", name: "Gniazdo", group: "building", file: "gniazdo.png" },
    { id: "warsztat", name: "Warsztat", group: "building", file: "warsztat.png" },
    { id: "baszta", name: "Baszta", group: "building", file: "baszta.png" },
    { id: "peasant", name: "Chłop", group: "unit", file: "builder.png" },
    { id: "footman", name: "Piechur", group: "unit", file: "warrior.png" },
    { id: "archer", name: "Łucznik", group: "unit", file: "archer.png" },
    { id: "miotacz", name: "Miotacz", group: "unit", file: "miotacz.png" },
    { id: "swietlisty", name: "Świetlisty", group: "unit", file: "swietlisty.png" },
    { id: "skrzydlak", name: "Skrzydlak", group: "unit", file: "skrzydlak.png" },
    { id: "zaklinacz", name: "Zaklinacz", group: "unit", file: "zaklinacz.png" },
  ];

  const OFFICIAL_SPRITES = [
    { id: "castle", name: "Ratusz", file: "castle.png" },
    { id: "farm", name: "Farma", file: "farm.png" },
    { id: "barracks", name: "Koszary", file: "barracks.png" },
    { id: "archery-range", name: "Strzelnica", file: "archery-range.png" },
    { id: "gold-mine", name: "Kopalnia", file: "gold-mine.png" },
    { id: "krag-magow", name: "Krąg Magów", file: "krag-magow.png" },
    { id: "sanktuarium", name: "Sanktuarium", file: "sanktuarium.png" },
    { id: "gniazdo", name: "Gniazdo", file: "gniazdo.png" },
    { id: "warsztat", name: "Warsztat", file: "warsztat.png" },
    { id: "baszta", name: "Baszta", file: "baszta.png" },
    { id: "builder", name: "Chłop", file: "builder.png" },
    { id: "warrior", name: "Piechur", file: "warrior.png" },
    { id: "archer", name: "Łucznik", file: "archer.png" },
    { id: "miotacz", name: "Miotacz", file: "miotacz.png" },
    { id: "swietlisty", name: "Świetlisty", file: "swietlisty.png" },
    { id: "skrzydlak", name: "Skrzydlak", file: "skrzydlak.png" },
    { id: "zaklinacz", name: "Zaklinacz", file: "zaklinacz.png" },
  ];

  const CRC_TABLE = (function () {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[i] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function u16(value) {
    return Uint8Array.of(value & 0xff, (value >>> 8) & 0xff);
  }

  function u32(value) {
    return Uint8Array.of(value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff);
  }

  function concat(parts) {
    let size = 0;
    parts.forEach((part) => {
      size += part.length;
    });
    const out = new Uint8Array(size);
    let offset = 0;
    parts.forEach((part) => {
      out.set(part, offset);
      offset += part.length;
    });
    return out;
  }

  function encodeName(name) {
    return new TextEncoder().encode(name);
  }

  function zipStore(files) {
    const locals = [];
    const centrals = [];
    let offset = 0;
    files.forEach((file) => {
      const name = encodeName(file.path);
      const data = file.bytes instanceof Uint8Array ? file.bytes : new Uint8Array(file.bytes);
      const crc = crc32(data);
      const local = concat([
        u32(0x04034b50),
        u16(20),
        u16(0),
        u16(0),
        u16(0),
        u16(0),
        u32(crc),
        u32(data.length),
        u32(data.length),
        u16(name.length),
        u16(0),
        name,
        data,
      ]);
      const central = concat([
        u32(0x02014b50),
        u16(20),
        u16(20),
        u16(0),
        u16(0),
        u16(0),
        u16(0),
        u32(crc),
        u32(data.length),
        u32(data.length),
        u16(name.length),
        u16(0),
        u16(0),
        u16(0),
        u16(0),
        u32(0),
        u32(offset),
        name,
      ]);
      locals.push(local);
      centrals.push(central);
      offset += local.length;
    });
    const centralDir = concat(centrals);
    const end = concat([
      u32(0x06054b50),
      u16(0),
      u16(0),
      u16(files.length),
      u16(files.length),
      u32(centralDir.length),
      u32(offset),
      u16(0),
    ]);
    return concat(locals.concat([centralDir, end]));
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

  function utf8(text) {
    return new TextEncoder().encode(text);
  }

  function jsonBytes(value) {
    return utf8(JSON.stringify(value, null, 2) + "\n");
  }

  async function sha256Hex(chunks) {
    const hasherParts = [];
    chunks.forEach((chunk) => {
      hasherParts.push(utf8(chunk.path), Uint8Array.of(0));
      const length = chunk.bytes.length;
      const lenBytes = new Uint8Array(8);
      let n = length;
      for (let i = 7; i >= 0; i--) {
        lenBytes[i] = n & 0xff;
        n = Math.floor(n / 256);
      }
      hasherParts.push(lenBytes, chunk.bytes);
    });
    const joined = concat(hasherParts);
    if (typeof crypto !== "undefined" && crypto.subtle) {
      const digest = await crypto.subtle.digest("SHA-256", joined);
      return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    const { createHash } = require("crypto");
    return createHash("sha256").update(Buffer.from(joined)).digest("hex");
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function applyTextures(catalog, choices) {
    const next = clone(catalog);
    const byId = {};
    SLOTS.forEach((slot) => {
      byId[slot.id] = "textures/" + slot.id + ".png";
    });
    (next.buildings || []).forEach((item) => {
      if (byId[item.id]) item.texture = byId[item.id];
    });
    (next.units || []).forEach((item) => {
      if (byId[item.id]) item.texture = byId[item.id];
    });
    if (!choices) return next;
    return next;
  }

  async function buildPack(input) {
    const catalog = applyTextures(input.catalog, input.textures);
    const files = [];
    const textureFiles = [];
    SLOTS.forEach((slot) => {
      const bytes = input.textures[slot.id];
      if (!bytes || !bytes.length) throw new Error("Brak sprite'a dla " + slot.name + ".");
      textureFiles.push({ path: "textures/" + slot.id + ".png", bytes: bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes) });
    });
    if (input.wand) {
      textureFiles.push({ path: "textures/wand.png", bytes: input.wand instanceof Uint8Array ? input.wand : new Uint8Array(input.wand) });
    }
    const mapBytes = input.mapBytes instanceof Uint8Array ? input.mapBytes : jsonBytes(input.map);
    const logicBytes = input.logicBytes instanceof Uint8Array ? input.logicBytes : jsonBytes(input.logic);
    const previewBytes = input.preview instanceof Uint8Array ? input.preview : new Uint8Array(input.preview);
    const catalogBytes = jsonBytes(catalog);
    const pathsBytes = input.pathsBytes instanceof Uint8Array ? input.pathsBytes : jsonBytes(input.paths || { schema: 1, paths: [] });

    const manifest = {
      schema: 1,
      id: "two-camps",
      displayName: "Dwa obozy",
      author: String(input.author || "Custom Games Factory").slice(0, 48),
      view: "isometric",
      license: "community",
      kind: "strategy",
      players: 2,
      preview: "preview.png",
    };

    const hashed = [
      { path: "manifest.json", bytes: canonicalManifest(manifest) },
      { path: "map.json", bytes: mapBytes },
      { path: "logic.json", bytes: logicBytes },
      { path: "preview.png", bytes: previewBytes },
      { path: "catalog.json", bytes: catalogBytes },
      { path: "paths.json", bytes: pathsBytes },
    ].concat(textureFiles);
    hashed.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    const hash = await sha256Hex(hashed);

    let packed;
    for (let i = 0; i < 4; i++) {
      manifest.hash = hash;
      const manifestBytes = jsonBytes(manifest);
      packed = [
        { path: "manifest.json", bytes: manifestBytes },
        { path: "map.json", bytes: mapBytes },
        { path: "logic.json", bytes: logicBytes },
        { path: "preview.png", bytes: previewBytes },
        { path: "catalog.json", bytes: catalogBytes },
        { path: "paths.json", bytes: pathsBytes },
      ].concat(textureFiles);
      const total = packed.reduce((sum, file) => sum + file.bytes.length, 0);
      if (manifest.bytes === total) break;
      manifest.bytes = total;
    }
    packed[0] = { path: "manifest.json", bytes: jsonBytes(manifest) };
    const zip = zipStore(packed);
    return { manifest, files: packed, zip, hash, catalog };
  }

  return {
    SLOTS,
    OFFICIAL_SPRITES,
    applyTextures,
    buildPack,
    zipStore,
    canonicalManifest,
  };
});
