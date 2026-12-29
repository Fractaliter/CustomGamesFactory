const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

// CGFClient takes new versions of board games from here. tools/publish-boards.py in CGFClient makes the folder.
const root = path.join(__dirname, "board-packs");
const { boards } = JSON.parse(fs.readFileSync(path.join(root, "index.json"), "utf8"));

test("every board game is whole and unchanged", () => {
  assert.ok(boards.length >= 3);
  const used = new Set();
  for (const board of boards) {
    assert.match(board.id, /^[a-z0-9-]{1,24}$/);
    assert.ok(board.version >= 1 && board.engine >= 1);
    for (const file of board.files) {
      const data = fs.readFileSync(path.join(root, "files", file.sha256 + ".bin"));
      assert.equal(data.length, file.size, file.path);
      assert.equal(crypto.createHash("sha256").update(data).digest("hex"), file.sha256, file.path);
      used.add(file.sha256 + ".bin");
      if (file.path === board.id + "/board.json") {
        const info = JSON.parse(data);
        assert.deepEqual([info.id, info.version, info.engine], [board.id, board.version, board.engine]);
      }
    }
    for (const name of ["board.json", "script.luau"]) assert.ok(board.files.some((file) => file.path === board.id + "/" + name), board.id + " " + name);
  }
  assert.deepEqual(new Set(fs.readdirSync(path.join(root, "files"))), used);
});

// Two are on the shelf of players. Older clients still take them from board-packs.
test("the site has a page for every board game", () => {
  global.window = {};
  require("./boards.js");
  assert.deepEqual(window.CGFBoards.games.map((game) => game.id).sort(), boards.map((board) => board.id).filter((id) => !["brzegi", "poker"].includes(id)).sort());
});
