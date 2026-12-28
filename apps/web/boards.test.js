const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const read = (name) => fs.readFileSync(path.join(__dirname, name), "utf8");

function node(tag) {
  return {
    tag, children: [], textContent: "",
    append(...items) { this.children.push(...items); },
    replaceChildren(...items) { this.children = items; },
    setAttribute() {}, addEventListener() {},
  };
}

function all(root) {
  return [root, ...(root.children || []).flatMap(all)];
}

function load(android) {
  const window = { CGFClient: { isAndroid: () => android, androidActions: async () => [], launch() {} } };
  const context = { window, encodeURIComponent, document: { createElement: node, createTextNode: (text) => ({ textContent: text }) } };
  vm.runInNewContext(read("lobby.js"), context);
  vm.runInNewContext(read("boards.js"), context);
  return window.CGFBoards;
}

describe("board games on the site", () => {
  it("has pictures for every game", () => {
    load(false).games.forEach((game) => ["card-board-", "board-"].forEach((name) => assert.ok(fs.statSync(path.join(__dirname, "art", name + game.id + ".jpg")).size > 5000)));
  });

  it("links every card to the page of its game", () => {
    const boards = load(false);
    const links = all(boards.section("x")).filter((item) => item.tag === "a").map((item) => item.href);
    assert.deepEqual([...links], ["/boards/poker", "/boards/rumi", "/boards/slowolejka", "/boards/warcaby", "/boards/wyscig", "/boards/ostatnia", "/boards/brzegi"]);
  });

  it("draws rules on the page of a game and the list for an unknown one", () => {
    [false, true].forEach((android) => {
      const boards = load(android);
      const root = node("main");
      boards.games.forEach((game) => {
        boards.render(root, game.id);
        const nodes = all(root);
        assert.ok(nodes.some((item) => item.tag === "h1" && item.textContent === game.name));
        assert.equal(nodes.filter((item) => item.tag === "li").length, game.steps.length);
        assert.equal(nodes.some((item) => item.href === "https://sjp.pl/sl/growy/"), game.id === "slowolejka");
      });
      ["", "nie-ma"].forEach((id) => {
        boards.render(root, id);
        assert.equal(all(root).filter((item) => item.tag === "a").length, 7);
      });
    });
  });

  it("is loaded before the start page", () => {
    const html = read("index.html");
    assert.ok(html.indexOf("/lobby.js") < html.indexOf("/boards.js") && html.indexOf("/boards.js") < html.indexOf("/app.js"));
  });
});
