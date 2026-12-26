const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const rootDir = __dirname;

function createDom(options) {
  const settings = options || {};
  const store = new Map();
  const sessionStorage = {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(String(key), String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
  };

  function matches(node, selector) {
    if (!node || node.nodeType !== 1) return false;
    if (selector.startsWith(".")) return String(node.className || "").split(/\s+/).includes(selector.slice(1));
    if (selector.startsWith("#")) return node.id === selector.slice(1);
    return node.tagName === selector.toUpperCase();
  }

  function walk(node, visit) {
    visit(node);
    (node.childNodes || []).forEach((child) => walk(child, visit));
  }

  function collectText(node) {
    if (!node) return "";
    if (node.nodeType === 3) return node.textContent || "";
    return (node.childNodes || []).map(collectText).join("");
  }

  function makeClassList(node) {
    return {
      add(...names) {
        const set = new Set(String(node.className || "").split(/\s+/).filter(Boolean));
        names.forEach((name) => set.add(name));
        node.className = Array.from(set).join(" ");
      },
      remove(...names) {
        const drop = new Set(names);
        node.className = String(node.className || "").split(/\s+/).filter((name) => name && !drop.has(name)).join(" ");
      },
      toggle(name, force) {
        const has = String(node.className || "").split(/\s+/).includes(name);
        const next = force === undefined ? !has : Boolean(force);
        if (next) this.add(name);
        else this.remove(name);
        return next;
      },
      contains(name) {
        return String(node.className || "").split(/\s+/).includes(name);
      },
    };
  }

  function createElement(tag) {
    const node = {
      nodeType: 1,
      tagName: String(tag).toUpperCase(),
      childNodes: [],
      attributes: {},
      dataset: {},
      style: {},
      className: "",
      id: "",
      value: "",
      href: "",
      type: "",
      name: "",
      hidden: false,
      disabled: false,
      selected: false,
      placeholder: "",
      parentNode: null,
      listeners: {},
      files: null,
      get children() {
        return this.childNodes.filter((child) => child.nodeType === 1);
      },
      get textContent() {
        return collectText(this);
      },
      set textContent(value) {
        this.childNodes = [];
        if (value != null && value !== "") {
          this.childNodes.push({ nodeType: 3, textContent: String(value), parentNode: this });
        }
      },
      get innerHTML() {
        return this.textContent;
      },
      set innerHTML(value) {
        this.childNodes = [];
        if (value) this.textContent = String(value).replace(/<[^>]+>/g, "");
      },
      append(...nodes) {
        nodes.forEach((item) => {
          const child = typeof item === "string" ? { nodeType: 3, textContent: item, parentNode: node } : item;
          child.parentNode = node;
          node.childNodes.push(child);
          if (node.tagName === "SELECT" && child.selected) node.value = child.value;
        });
      },
      appendChild(child) {
        this.append(child);
        return child;
      },
      replaceChildren(...nodes) {
        this.childNodes = [];
        this.append(...nodes);
      },
      setAttribute(name, value) {
        this.attributes[name] = String(value);
        if (name === "class") this.className = String(value);
        if (name === "id") this.id = String(value);
        if (name === "download") this.download = String(value);
      },
      getAttribute(name) {
        return Object.prototype.hasOwnProperty.call(this.attributes, name) ? this.attributes[name] : null;
      },
      addEventListener(type, handler) {
        this.listeners[type] = this.listeners[type] || [];
        this.listeners[type].push(handler);
      },
      dispatch(type, event) {
        (this.listeners[type] || []).forEach((handler) => handler(event || { preventDefault() {} }));
      },
      click() {
        this.dispatch("click");
      },
      querySelector(selector) {
        return this.querySelectorAll(selector)[0] || null;
      },
      querySelectorAll(selector) {
        const found = [];
        walk(this, (item) => {
          if (item !== this && matches(item, selector)) found.push(item);
        });
        return found;
      },
    };
    node.classList = makeClassList(node);
    return node;
  }

  const body = createElement("body");
  const app = createElement("main");
  app.id = "app";
  body.append(app);

  const document = {
    body,
    createElement,
    getElementById(id) {
      if (id === "app") return app;
      const found = [];
      walk(body, (item) => {
        if (item.nodeType === 1 && item.id === id) found.push(item);
      });
      return found[0] || null;
    },
    querySelector(selector) {
      return body.querySelector(selector);
    },
    querySelectorAll(selector) {
      return body.querySelectorAll(selector);
    },
  };

  const location = {
    pathname: settings.pathname || "/resources",
    origin: "http://localhost:8088",
    search: settings.search || "",
    assign() {},
    replace() {},
  };
  const fetches = [];
  const windowObj = {
    location,
    origin: location.origin,
    history: {
      replaceState(_state, _title, url) {
        const next = String(url || "");
        const q = next.indexOf("?");
        location.pathname = q === -1 ? next : next.slice(0, q);
        location.search = q === -1 ? "" : next.slice(q);
      },
    },
    CGF_AUTH: { clientId: "test", domain: "https://example.test", apiBase: "/api" },
    CGFApp: { startAuth() {} },
    sessionStorage,
    document,
    addEventListener() {},
  };
  windowObj.window = windowObj;

  const context = {
    window: windowObj,
    document,
    sessionStorage,
    console,
    URL,
    URLSearchParams,
    Blob,
    Uint8Array,
    TextEncoder,
    fetch: async (url) => {
      fetches.push(String(url));
      if (String(url) === "/api/maps") {
        return {
          ok: true,
          json: async () => ({
            maps: [{ id: "two-camps", name: "Dwa obozy", players: 2, view: "isometric", previewUrl: "/preview.png" }],
          }),
        };
      }
      if (String(url).includes("/api/resources")) {
        return { ok: true, json: async () => ({ resources: settings.own || [] }) };
      }
      return { ok: false, json: async () => ({}) };
    },
    setTimeout,
    clearTimeout,
  };
  context.globalThis = context;
  context.self = windowObj;
  vm.createContext(context);
  return { context, windowObj, document, app, location, fetches };
}

function loadResources(env) {
  vm.runInContext(fs.readFileSync(path.join(rootDir, "map-list.js"), "utf8"), env.context, { filename: "map-list.js" });
  const source = fs.readFileSync(path.join(rootDir, "resources.js"), "utf8");
  vm.runInContext(source, env.context, { filename: "resources.js" });
}

function signedIn() {
  return {
    email: "alice@example.com",
    sub: "alice",
    tokens: { id_token: "token", access_token: "token" },
  };
}

const ALL = ["map: 1", "model-unit: 10", "model-building: 2", "model-tower: 2", "sprite-unit: 10", "sprite-building: 10", "sprite-tower: 10", "sprite-other: 3", "own: 0"];

// The sections on the screen with the number of cards in each.
function sectionsOf(env) {
  return Array.from(env.app.querySelectorAll(".resources-section").filter((box) => !box.hidden), (box) => box.dataset.section + ": " + box.querySelectorAll(".resources-catalog-card").length);
}

async function renderSignedIn(env) {
  loadResources(env);
  env.windowObj.CGFResources.render(env.app, signedIn(), "");
  await new Promise((resolve) => setTimeout(resolve, 20));
}

describe("factory resources page", () => {
  it("asks signed-out visitors to log in and hides filters", () => {
    const env = createDom();
    loadResources(env);
    env.windowObj.CGFResources.render(env.app, null, "");
    const text = env.app.textContent;
    assert.match(text, /dostępna po zalogowaniu/);
    assert.equal(text.includes("Szukaj"), false);
    assert.equal(env.app.querySelectorAll(".resources-catalog-card").length, 0);
  });

  it("lists official sprites, models, and the map with type and search filters", async () => {
    const env = createDom();
    await renderSignedIn(env);
    const api = env.windowObj.CGFResources;
    assert.equal(api.SPRITES.length, 70);
    assert.equal(api.SPRITES.some((item) => item.id === "farm"), true);
    assert.equal(api.SPRITES.some((item) => item.id === "gold-mine"), true);
    assert.equal(api.SPRITES.some((item) => item.id === "tree"), true);
    assert.equal(api.SPRITES.some((item) => item.id === "builder"), true);
    assert.equal(api.SPRITES.some((item) => item.id === "budowniczy"), true);
    assert.equal(api.SPRITES.every((item) => !/Castle Fight|Dwa obozy/i.test(item.note)), true);
    assert.equal(api.SPRITES.find((item) => item.id === "farm").note, "Budynek");
    assert.equal(api.SPRITES.find((item) => item.id === "builder").note, "Budowniczy");
    assert.equal(api.SPRITES.find((item) => item.id === "tree").note, "Dekoracja mapy");
    const towers = [
      ["straznica", "Strażnica"],
      ["lucznicza", "Łucznicza"],
      ["magiczna", "Magiczna"],
      ["lodowa", "Lodowa"],
      ["ogniowa", "Ogniowa"],
      ["kamienna", "Kamienna"],
      ["gromowa", "Gromowa"],
      ["jadowa", "Jadowa"],
      ["obleznicza", "Oblężnicza"],
      ["swieta", "Święta"],
    ];
    towers.forEach(([id, name]) => {
      const tower = api.SPRITES.find((item) => item.id === id);
      assert.equal(tower.name, name);
      assert.equal(tower.note, "Wieża");
      assert.equal(tower.folder, "tower-defense");
      assert.equal(tower.map, "Tower Defense");
      assert.deepEqual(Object.keys(tower.clips), ["idle", "work"]);
      assert.equal(tower.previewClip, "idle");
      const bytes = fs.readFileSync(path.join(rootDir, "sprites/tower-defense", id + ".png"));
      assert.equal(bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), true);
      ["idle", "work"].forEach((clip) => {
        const sheet = fs.readFileSync(path.join(rootDir, "sprites/tower-defense", id + "-" + clip + ".png"));
        assert.equal(sheet.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), true);
      });
    });
    const builder = api.SPRITES.find((item) => item.id === "builder");
    const carpenter = api.SPRITES.find((item) => item.id === "budowniczy");
    const castle = api.SPRITES.find((item) => item.id === "castle");
    const tree = api.SPRITES.find((item) => item.id === "tree");
    const wand = api.SPRITES.find((item) => item.id === "wand");
    assert.deepEqual(Object.keys(builder.clips), ["walk", "attack", "mine"]);
    assert.equal(builder.clips.mine.frames, 6);
    assert.equal(builder.previewClip, "walk");
    assert.equal(carpenter.name, "Budowniczy");
    assert.deepEqual(Object.keys(carpenter.clips), ["walk", "attack"]);
    assert.equal(carpenter.previewClip, "walk");
    assert.deepEqual(Object.keys(api.SPRITES.find((item) => item.id === "warrior").clips), ["walk", "attack"]);
    assert.deepEqual(Object.keys(castle.clips), ["idle", "work"]);
    assert.equal(castle.previewClip, "idle");
    assert.equal(tree.clips, undefined);
    assert.equal(wand.clips, undefined);
    assert.match(env.app.textContent, /Moje zasoby/);
    assert.match(env.app.textContent, /Typ/);
    assert.match(env.app.textContent, /Szukaj/);
    const cards = env.app.querySelectorAll(".resources-catalog-card");
    // At most ten things in each section.
    assert.equal(api.PAGE_SIZE, 10);
    assert.deepEqual(sectionsOf(env), ALL);
    assert.equal(cards.length, 1 + 10 + 2 + 2 + 10 + 10 + 10 + 3);
    const kinds = {};
    api.officialItems([], [{ id: "t-1", name: "Stary" }, { id: "t-2", name: "Nowa", kind: "tower" }]).forEach((item) => { kinds[item.type + "-" + item.kind] = (kinds[item.type + "-" + item.kind] || 0) + 1; });
    assert.deepEqual(kinds, { "sprite-building": 28, "sprite-unit": 26, "sprite-other": 3, "sprite-tower": 13, "model-unit": 15, "model-tower": 3, "model-building": 2, "model-other": 1 });
    assert.equal(env.app.textContent.includes("Castle Fight"), false);
    assert.match(env.app.textContent, /Następna/);
    const items = api.officialItems([{ id: "two-camps", name: "Dwa obozy", players: 2, view: "isometric" }]);
    assert.equal(items.length, 1 + api.SPRITES.length + api.MODELS.length);
    const pair = api.officialItems([
      { id: "two-camps", name: "Dwa obozy", players: 2, view: "isometric" },
      { id: "rts-2v2", name: "RTS 2v2", players: 4, view: "isometric" },
      { id: "rts", name: "RTS", players: 2, view: "isometric" },
      { id: "siege", name: "Oblężenie", players: 4, view: "action3d" },
      { id: "nowa", name: "Nowa", players: 3 },
    ]).filter((item) => item.type === "map");
    assert.deepEqual(Array.from(pair, (item) => item.name + ": " + item.note), [
      "RTS: 1v1 i 2v2 · widok izometryczny",
      "Oblężenie: 1–4 graczy razem · widok 3D",
      "Dwa obozy: 1v1 · widok izometryczny",
      "Nowa: do 3 graczy",
    ]);
    assert.equal(api.filterItems(pair, { type: "map", q: "rts 2v2", page: 1 }).length, 1);
    const sprites = api.filterItems(items, { type: "sprite", q: "", page: 1 });
    assert.equal(sprites.length, api.SPRITES.length);
    const mine = api.filterItems(items, { type: "all", q: "kopalnia", page: 1 });
    assert.equal(mine.some((item) => item.id === "gold-mine"), true);
    assert.equal(mine.some((item) => item.id === "rts-gold-mine"), true);
    const folded = api.filterItems(items, { type: "sprite", q: "lucznik", page: 1 });
    assert.equal(folded[0].id, "archer");
    const towerSearch = api.filterItems(items, { type: "sprite", q: "straznica", page: 1 });
    assert.equal(towerSearch.length, 1);
    assert.equal(towerSearch[0].id, "straznica");
    assert.equal(towerSearch[0].name, "Strażnica");
    const polishTower = api.filterItems(items, { type: "sprite", q: "lucznicza", page: 1 });
    assert.equal(polishTower[0].id, "lucznicza");
    const towerKind = api.filterItems(items, { type: "sprite", q: "wieza", page: 1 });
    assert.equal(towerKind.filter((item) => item.note === "Wieża").length, 13);
    assert.equal(towerKind.length, 13);
    const tdMap = api.filterItems(items, { type: "sprite", q: "tower defense", page: 1 });
    assert.equal(tdMap.length, 15);
    const page = api.pageSlice(items, 2);
    assert.equal(page.page, 2);
    assert.equal(page.items.length, api.PAGE_SIZE);
    const walk = api.filterItems(items, { type: "sprite", q: "walk", page: 1 });
    assert.equal(walk.some((item) => item.id === "builder"), true);
    assert.equal(walk.some((item) => item.id === "budowniczy"), true);
    assert.equal(walk.some((item) => item.id === "tree"), false);
    const mineClip = api.filterItems(items, { type: "sprite", q: "mine", page: 1 });
    assert.equal(mineClip.some((item) => item.id === "builder"), true);
    assert.equal(mineClip.some((item) => item.id === "aniol-budowniczy"), true);
    assert.equal(mineClip.some((item) => item.id === "warrior"), false);
    const rts = api.filterItems(items, { type: "sprite", q: "rts", page: 1 });
    assert.equal(rts.length, 35);
    assert.equal(rts.some((item) => item.id === "aniol-straznik"), true);
    assert.equal(rts.some((item) => item.id === "demon-koszary"), true);
  });

  it("animates Dwa obozy unit and building sheets on the shelf and sprite pages", async () => {
    const env = createDom({ search: "?type=sprite" });
    await renderSignedIn(env);
    const cards = env.app.querySelectorAll(".resources-catalog-card");
    assert.equal(cards.length, 33);
    const castleCard = cards.find((card) => card.textContent.includes("Ratusz"));
    const castleAnim = castleCard.querySelector(".resources-sprite-anim");
    assert.equal(castleAnim.dataset.clip, "idle");
    assert.equal(castleAnim.dataset.sheet, "castle-idle.png");
    assert.equal(castleAnim.dataset.frames, "4");
    assert.match(String(castleAnim.style.backgroundImage), /castle-idle\.png/);

    const unitEnv = createDom({ search: "?type=sprite&q=piechur" });
    await renderSignedIn(unitEnv);
    const warriorCard = unitEnv.app.querySelector(".resources-catalog-card");
    const warriorAnim = warriorCard.querySelector(".resources-sprite-anim");
    assert.equal(warriorAnim.dataset.clip, "walk");
    assert.equal(warriorAnim.dataset.sheet, "warrior-walk.png");

    const treeEnv = createDom({ search: "?type=sprite&q=drzewo" });
    await renderSignedIn(treeEnv);
    const treeCard = treeEnv.app.querySelector(".resources-catalog-card");
    assert.equal(treeCard.querySelector(".resources-sprite-anim"), null);
    assert.equal(treeCard.querySelector("img").src, "/sprites/two-camps/tree.png");

    const detail = createDom();
    loadResources(detail);
    detail.windowObj.CGFResources.render(detail.app, signedIn(), "sprites/builder");
    assert.match(detail.app.textContent, /Chłop kopie arkuszem górnika/);
    const builderAnims = detail.app.querySelectorAll(".resources-sprite-anim");
    assert.equal(builderAnims.length, 3);
    assert.equal(builderAnims[0].dataset.clip, "walk");
    assert.equal(builderAnims[1].dataset.clip, "attack");
    assert.equal(builderAnims[1].dataset.frames, "6");
    assert.equal(builderAnims[2].dataset.clip, "mine");
    assert.equal(builderAnims[2].dataset.sheet, "builder-mine.png");
    assert.equal(builderAnims[2].dataset.frames, "6");
    assert.match(String(builderAnims[2].style.backgroundImage), /builder-mine\.png/);
    assert.equal(builderAnims[0].style.backgroundPosition, "0px 0px");
    assert.equal(builderAnims[0].style.backgroundSize, "1728px 288px");
    assert.equal(builderAnims[0].style.width, "216px");
    assert.equal(builderAnims[0].style.height, "288px");
    assert.equal(builderAnims[0].style.boxSizing, "content-box");
    const animCss = fs.readFileSync(path.join(rootDir, "styles.css"), "utf8");
    assert.match(animCss, /\.resources-sprite-anim \{[^}]*box-sizing:\s*content-box/);
    assert.match(detail.app.textContent, /Chód/);
    assert.match(detail.app.textContent, /Atak/);
    assert.match(detail.app.textContent, /Kopanie/);
    assert.equal(detail.app.textContent.includes("Budowniczy"), true);
    assert.equal(detail.app.textContent.includes("Castle Fight"), false);

    const carpenter = createDom();
    loadResources(carpenter);
    carpenter.windowObj.CGFResources.render(carpenter.app, signedIn(), "sprites/budowniczy");
    const carpenterAnims = carpenter.app.querySelectorAll(".resources-sprite-anim");
    assert.equal(carpenterAnims.length, 2);
    assert.equal(carpenterAnims[0].dataset.clip, "walk");
    assert.equal(carpenterAnims[0].dataset.sheet, "budowniczy-walk.png");
    assert.equal(carpenterAnims[1].dataset.clip, "attack");
    assert.match(String(carpenterAnims[0].style.backgroundImage), /\/sprites\/two-camps\/budowniczy-walk\.png/);
    assert.match(carpenter.app.textContent, /Budowniczy startu Dwa obozy/);

    const barracks = createDom();
    loadResources(barracks);
    barracks.windowObj.CGFResources.render(barracks.app, signedIn(), "sprites/barracks");
    const barracksAnims = barracks.app.querySelectorAll(".resources-sprite-anim");
    assert.equal(barracksAnims.length, 2);
    assert.equal(barracksAnims[0].dataset.clip, "idle");
    assert.equal(barracksAnims[1].dataset.clip, "work");
    assert.match(barracks.app.textContent, /Bezczynność/);
    assert.match(barracks.app.textContent, /Praca/);

    const still = createDom();
    loadResources(still);
    still.windowObj.CGFResources.render(still.app, signedIn(), "sprites/wand");
    assert.equal(still.app.querySelectorAll(".resources-sprite-anim").length, 0);
    assert.equal(still.app.querySelector(".resources-sprite-hero").src, "/sprites/two-camps/wand.png");

    const towerCardEnv = createDom({ search: "?type=sprite&q=straznica" });
    await renderSignedIn(towerCardEnv);
    const towerCard = towerCardEnv.app.querySelector(".resources-catalog-card");
    const towerAnim = towerCard.querySelector(".resources-sprite-anim");
    assert.equal(towerAnim.dataset.clip, "idle");
    assert.equal(towerAnim.dataset.sheet, "straznica-idle.png");
    assert.equal(towerAnim.dataset.square, "1");
    assert.match(String(towerAnim.style.backgroundImage), /\/sprites\/tower-defense\/straznica-idle\.png/);
    assert.equal(towerAnim.style.backgroundSize, "576px 144px");
    assert.match(towerCard.textContent, /Strażnica/);
    assert.match(towerCard.textContent, /Wieża/);
    assert.equal(towerCard.textContent.includes("Castle Fight"), false);

    const towerDetail = createDom();
    loadResources(towerDetail);
    towerDetail.windowObj.CGFResources.render(towerDetail.app, signedIn(), "sprites/swieta");
    assert.match(towerDetail.app.textContent, /Święta/);
    assert.match(towerDetail.app.textContent, /Wieża/);
    assert.match(towerDetail.app.textContent, /Sprite 2D mapy Tower Defense/);
    assert.equal(towerDetail.app.textContent.includes("Castle Fight"), false);
    const towerAnims = towerDetail.app.querySelectorAll(".resources-sprite-anim");
    assert.equal(towerAnims.length, 2);
    assert.equal(towerAnims[0].dataset.clip, "idle");
    assert.equal(towerAnims[1].dataset.clip, "work");
    assert.equal(towerAnims[0].style.backgroundSize, "1152px 288px");
    assert.match(String(towerAnims[1].style.backgroundImage), /\/sprites\/tower-defense\/swieta-work\.png/);

    const rtsDetail = createDom();
    loadResources(rtsDetail);
    rtsDetail.windowObj.CGFResources.render(rtsDetail.app, signedIn(), "sprites/aniol-budowniczy");
    const rtsAnims = rtsDetail.app.querySelectorAll(".resources-sprite-anim");
    assert.equal(rtsAnims.length, 3);
    assert.equal(rtsAnims[2].dataset.sheet, "aniol-budowniczy-mine.png");
    assert.match(String(rtsAnims[0].style.backgroundImage), /\/sprites\/rts\/aniol-budowniczy-walk\.png/);
    assert.match(rtsDetail.app.textContent, /Sprite 2D mapy RTS/);

    const rtsMine = createDom();
    loadResources(rtsMine);
    rtsMine.windowObj.CGFResources.render(rtsMine.app, signedIn(), "sprites/rts-gold-mine");
    const rtsMineAnims = rtsMine.app.querySelectorAll(".resources-sprite-anim");
    assert.equal(rtsMineAnims.length, 2);
    assert.equal(rtsMineAnims[0].dataset.sheet, "gold-mine-idle.png");
    assert.match(String(rtsMineAnims[1].style.backgroundImage), /\/sprites\/rts\/gold-mine-work\.png/);
  });

  it("has a file with whole frames for every sprite, clip and model", () => {
    const env = createDom();
    loadResources(env);
    const api = env.windowObj.CGFResources;
    const size = (file) => {
      const bytes = fs.readFileSync(path.join(rootDir, file));
      return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
    };
    api.SPRITES.forEach((sprite) => {
      const stem = "sprites/" + (sprite.folder || "two-camps") + "/" + sprite.file.replace(".png", "");
      const still = size(stem + ".png");
      Object.entries(sprite.clips || {}).forEach(([clip, spec]) => {
        const width = sprite.wide ? 144 : sprite.square ? 96 : 72;
        assert.deepEqual(still, [width, 96], sprite.id);
        assert.deepEqual(size(stem + "-" + clip + ".png"), [width * spec.frames, 96], sprite.id + " " + clip);
      });
    });
    api.MODELS.forEach((model) => {
      assert.equal(fs.existsSync(path.join(rootDir, "models", model.file)), true, model.id);
      assert.equal(fs.existsSync(path.join(rootDir, "models/thumbs", model.id + ".jpg")), true, model.id + ": run tools/make-model-thumbs.mjs");
    });
  });

  it("filters the signed-in shelf by type and search", async () => {
    const env = createDom({ search: "?type=model" });
    await renderSignedIn(env);
    const cards = env.app.querySelectorAll(".resources-catalog-card");
    assert.equal(cards.length, 14);
    assert.equal(cards[0].querySelector("img").src, "/models/thumbs/bonebeast.jpg");
    assert.deepEqual(sectionsOf(env), ["model-unit: 10", "model-building: 2", "model-tower: 2", "own: 0"]);
    assert.match(env.app.textContent, /Kościana Bestia/);
    assert.equal(env.app.textContent.includes("Kopalnia"), false);

    const searchEnv = createDom();
    await renderSignedIn(searchEnv);
    const input = searchEnv.document.getElementById("resource-search");
    input.value = "drzewo";
    input.dispatch("input");
    const found = searchEnv.app.querySelectorAll(".resources-catalog-card");
    assert.equal(found.length, 2);
    assert.deepEqual(sectionsOf(searchEnv), ["sprite-other: 2", "own: 0"]);
    assert.match(searchEnv.app.textContent, /Drzewo/);
    assert.equal(searchEnv.location.search.includes("q=drzewo"), true);
  });

  it("pages through my own things without touching the rest", async () => {
    const own = Array.from({ length: 12 }, (_, i) => ({ id: "r-" + i, name: "Moje " + i, kind: "2d", fileName: i + ".png" }));
    const env = createDom({ own });
    await renderSignedIn(env);
    assert.equal(sectionsOf(env).at(-1), "own: 10");
    const mine = env.app.querySelectorAll(".resources-section").at(-1);
    mine.querySelectorAll("button").find((button) => button.textContent === "Następna").click();
    assert.deepEqual(sectionsOf(env), [...ALL.slice(0, -1), "own: 2"]);
  });

  it("pages through the catalog", async () => {
    const env = createDom();
    await renderSignedIn(env);
    const names = (section) => env.app.querySelectorAll(".resources-section").find((box) => box.dataset.section === section).querySelectorAll(".resources-catalog-card").map((card) => card.textContent);
    const models = names("model-unit");
    const sprites = names("sprite-unit");
    const shelf = env.app.querySelectorAll(".resources-section").find((box) => box.dataset.section === "model-unit");
    const [prev, next] = shelf.querySelectorAll("button");
    assert.equal(prev.disabled, true);
    next.click();
    assert.equal(names("model-unit").length, 5);
    assert.notDeepEqual(names("model-unit"), models);
    assert.deepEqual(names("sprite-unit"), sprites);
    assert.equal(next.disabled, true);
    assert.equal(env.location.search, "?page-model-unit=2");

    // The address brings back the same pages, and a page that is too far becomes the last one.
    const back = createDom({ search: "?page-model-unit=2&page-sprite-unit=99" });
    await renderSignedIn(back);
    assert.deepEqual(sectionsOf(back), ALL.map((line) => ({ "model-unit: 10": "model-unit: 5", "sprite-unit: 10": "sprite-unit: 6" })[line] || line));
    assert.equal(back.location.search, "?page-model-unit=2&page-sprite-unit=3");

    const towers = createDom({ search: "?kind=tower" });
    await renderSignedIn(towers);
    assert.deepEqual(sectionsOf(towers), ["model-tower: 2", "sprite-tower: 10", "own: 0"]);
  });

  it("shows the plain sprite type on the detail page", async () => {
    const env = createDom({ pathname: "/resources/sprites/farm" });
    loadResources(env);
    env.windowObj.CGFResources.render(env.app, signedIn(), "sprites/farm");
    assert.match(env.app.textContent, /Farma/);
    assert.match(env.app.textContent, /Budynek/);
    assert.equal(env.app.textContent.includes("Castle Fight"), false);
    assert.match(env.app.textContent, /Sprite 2D mapy Dwa obozy/);
  });
});
