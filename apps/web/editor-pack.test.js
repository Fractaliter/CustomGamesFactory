const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const pack = require("./editor-pack");

const root = path.join(__dirname);
const catalog = JSON.parse(fs.readFileSync(path.join(root, "editor-data/castle-fight-catalog.json"), "utf8"));
const logic = JSON.parse(fs.readFileSync(path.join(root, "editor-data/castle-fight-logic.json"), "utf8"));
const mapBytes = fs.readFileSync(path.join(root, "editor-data/two-camps-map.json"));
const preview = fs.readFileSync(path.join(root, "editor-data/two-camps-preview.png"));
const wand = fs.readFileSync(path.join(root, "sprites/two-camps/wand.png"));

function officialTextures() {
  const textures = {};
  pack.SLOTS.forEach((slot) => {
    textures[slot.id] = fs.readFileSync(path.join(root, "sprites/two-camps", slot.file));
  });
  return textures;
}

describe("two-camps map editor pack", () => {
  it("covers every named building and mob", () => {
    assert.deepEqual(pack.SLOTS.map((slot) => slot.name), [
      "Ratusz", "Farma", "Koszary", "Strzelnica", "Kopalnia", "Krąg Magów", "Sanktuarium", "Gniazdo", "Warsztat", "Baszta",
      "Chłop", "Piechur", "Łucznik", "Miotacz", "Świetlisty", "Skrzydlak", "Zaklinacz",
    ]);
    pack.SLOTS.forEach((slot) => {
      const file = path.join(root, "sprites/two-camps", slot.file);
      assert.equal(fs.existsSync(file), true, slot.file);
      assert.equal(fs.readFileSync(file).subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])), true);
    });
  });

  it("builds a zip pack with chosen textures and a hash", async () => {
    const textures = officialTextures();
    const custom = Buffer.from(textures.peasant);
    textures["town-hall"] = custom;
    const built = await pack.buildPack({
      catalog,
      logic,
      mapBytes,
      preview,
      wand,
      textures,
      author: "tester",
    });
    assert.equal(built.hash.length, 64);
    assert.equal(built.manifest.id, "two-camps");
    assert.equal(built.manifest.displayName, "Dwa obozy");
    assert.equal(built.zip[0], 0x50);
    assert.equal(built.zip[1], 0x4b);
    const catalogFile = built.files.find((file) => file.path === "catalog.json");
    const packedCatalog = JSON.parse(Buffer.from(catalogFile.bytes).toString("utf8"));
    const hall = packedCatalog.buildings.find((item) => item.id === "town-hall");
    assert.equal(hall.texture, "textures/town-hall.png");
    const hallPng = built.files.find((file) => file.path === "textures/town-hall.png");
    assert.equal(Buffer.from(hallPng.bytes).equals(custom), true);
    pack.SLOTS.forEach((slot) => {
      assert.equal(built.files.some((file) => file.path === "textures/" + slot.id + ".png"), true);
    });
  });
});
