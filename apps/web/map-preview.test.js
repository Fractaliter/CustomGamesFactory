const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const rootDir = __dirname;

function loadPreview() {
  const context = {
    window: {},
    document: {
      createElement() {
        return {
          className: "",
          width: 0,
          height: 0,
          setAttribute() {},
          getContext() {
            return null;
          },
        };
      },
    },
    fetch: async () => ({ ok: false }),
    Image: function Image() {},
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(rootDir, "map-preview.js"), "utf8"), context, {
    filename: "map-preview.js",
  });
  return context.CGFMapPreview;
}

function readMap(name) {
  return JSON.parse(fs.readFileSync(path.join(rootDir, "map-preview", name), "utf8"));
}

describe("two-camps website map preview", () => {
  it("draws the 0.6.7 isometric layout with three dirt lanes", () => {
    const api = loadPreview();
    const gameMap = readMap("two-camps.json");
    assert.equal(gameMap.width, 48);
    assert.equal(gameMap.height, 28);
    assert.equal(api.canRender("two-camps"), true);
    assert.equal(JSON.stringify(api.pathBands(gameMap)), JSON.stringify([6, 13, 20]));
    const units = gameMap.placements.map((item) => item.unit);
    assert.equal(units.includes("town-hall"), true);
    assert.equal(units.includes("barracks"), true);
    assert.equal(units.includes("gold-mine"), true);
    assert.equal(units.includes("peasant"), true);
    const mines = gameMap.tiles.join("");
    assert.equal(mines.includes("m"), true);
    assert.equal(gameMap.tiles[0].startsWith("w"), true);
    assert.equal(gameMap.tiles[1][1], "f");
    assert.equal(gameMap.tiles[1][24], "g");
  });

  it("prepares a two-side-path layout with 3-tile lanes and no middle lane", () => {
    const api = loadPreview();
    const gameMap = readMap("two-camps-side-lanes.json");
    const summary = api.sideLaneSummary(gameMap);
    assert.equal(summary.sidePaths, 2);
    assert.equal(JSON.stringify(summary.widths), JSON.stringify([3, 3]));
    assert.equal(summary.middleLane, false);
    assert.equal(gameMap.tiles[13].includes("pppp"), false);
    assert.equal(api.layouts["two-camps-side-lanes"], "/map-preview/two-camps-side-lanes.json");
  });
});
