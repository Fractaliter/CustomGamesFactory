const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const rootDir = __dirname;

function fakeJwt(claims) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return encode({ alg: "none", typ: "JWT" }) + "." + encode(claims) + ".sig";
}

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
  if (settings.tokens) sessionStorage.setItem("cgf.tokens", JSON.stringify(settings.tokens));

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
      hidden: false,
      parentNode: null,
      listeners: {},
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
        });
      },
      appendChild(child) {
        this.append(child);
        return child;
      },
      replaceWith(...nodes) {
        const parent = this.parentNode;
        nodes.forEach((child) => { child.parentNode = parent; });
        parent.childNodes.splice(parent.childNodes.indexOf(this), 1, ...nodes);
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
      click() {
        (this.listeners.click || []).forEach((handler) => handler({ preventDefault() {} }));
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
  const nav = createElement("nav");
  nav.id = "auth-nav";
  body.append(app, nav);

  const document = {
    body,
    createElement,
    getElementById(id) {
      if (id === "app") return app;
      if (id === "auth-nav") return nav;
      return null;
    },
    querySelector(selector) {
      return body.querySelector(selector);
    },
    querySelectorAll(selector) {
      return body.querySelectorAll(selector);
    },
  };

  const maps = [
    { id: "two-camps", name: "Dwa obozy", players: 2, view: "isometric", previewUrl: "/preview-two-camps.png", hash: "abc", bytes: 12 },
    { id: "tower-defense", name: "Tower Defense", players: 2, view: "isometric", previewUrl: "/preview-td.png", hash: "def", bytes: 34 },
    { id: "rts", name: "RTS", players: 2, view: "isometric", previewUrl: "/preview-rts.png", hash: "ghi", bytes: 56 },
  ];

  const fetches = [];
  const windowObj = {
    location: {
      pathname: settings.pathname || "/",
      origin: "http://localhost:8088",
      search: "",
      assign() {},
      replace() {},
    },
    history: { replaceState() {} },
    CGF_AUTH: { clientId: "test", domain: "https://example.test", apiBase: "/api", region: "eu-central-1" },
    sessionStorage,
    document,
    addEventListener() {},
  };
  windowObj.window = windowObj;
  windowObj.CGFLegal = { has: () => false };
  windowObj.CGFClient = { launch() {}, isAndroid: () => false };
  windowObj.CGFLobby = { render() {} };
  windowObj.CGFAdmin = { render() {} };
  windowObj.CGFResources = { render() {} };

  const context = {
    window: windowObj,
    document,
    sessionStorage,
    console,
    URL,
    Blob,
    Uint8Array,
    TextEncoder,
    crypto: require("crypto").webcrypto,
    atob: (value) => Buffer.from(value, "base64").toString("binary"),
    btoa: (value) => Buffer.from(value, "binary").toString("base64"),
    fetch: async (url) => {
      fetches.push(String(url));
      const href = String(url);
      if (href.endsWith("/api/maps") || href.endsWith("/maps")) {
        return {
          ok: true,
          json: async () => ({ maps }),
        };
      }
      const one = href.match(/\/api\/maps\/([^/?#]+)$/) || href.match(/\/maps\/([^/?#]+)$/);
      if (one) {
        const map = maps.find((item) => item.id === decodeURIComponent(one[1]));
        if (!map) {
          return { ok: false, json: async () => ({ error: "Nie ma tej mapy." }) };
        }
        return { ok: true, json: async () => ({ map }) };
      }
      return { ok: false, json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) };
    },
    setTimeout,
    clearTimeout,
  };
  context.globalThis = context;
  context.self = windowObj;
  vm.createContext(context);
  return { context, windowObj, document, app, nav, sessionStorage, fetches };
}

function loadScript(env, file) {
  if (file === "editor.js") ["map-list.js", "studio.js"].forEach((name) => loadScript(env, name));
  const source = fs.readFileSync(path.join(rootDir, file), "utf8");
  vm.runInContext(source, env.context, { filename: file });
  if (env.context.CGFEditor) env.windowObj.CGFEditor = env.context.CGFEditor;
  if (env.context.CGFApp) env.windowObj.CGFApp = env.context.CGFApp;
}

function signedToken(groups) {
  return { id_token: fakeJwt({ email: "a@example.com", sub: "a", "cognito:groups": groups, exp: Math.floor(Date.now() / 1000) + 3600 }), access_token: "access" };
}

function signedInUser() {
  return {
    email: "alice@example.com",
    sub: "alice",
    tokens: { id_token: "token", access_token: "token" },
  };
}

describe("map editor login gate", () => {
  it("asks signed-out visitors to log in and hides map browse and editing tools", async () => {
    const env = createDom({ pathname: "/editor" });
    loadScript(env, "editor.js");
    await env.windowObj.CGFEditor.render(env.app, null);
    const text = env.app.textContent;
    assert.match(text, /Edytor map jest dostępny po zalogowaniu/);
    assert.match(text, /Zaloguj/);
    assert.equal(env.app.querySelectorAll(".editor-map-card").length, 0);
    assert.equal(env.app.querySelectorAll("select").length, 0);
    assert.equal(text.includes("Złóż paczkę"), false);
    assert.equal(text.includes("Pobierz paczkę"), false);
    assert.equal(env.fetches.length, 0);
  });

  it("lets a signed-in user browse official maps and hides editing tools", async () => {
    const env = createDom({ pathname: "/editor" });
    loadScript(env, "editor.js");
    await env.windowObj.CGFEditor.render(env.app, signedInUser());
    const text = env.app.textContent;
    assert.match(text, /Edytor map/);
    assert.match(text, /jeszcze w testach/);
    assert.equal(env.app.querySelectorAll(".editor-map-card").length, 3);
    assert.match(text, /Dwa obozy/);
    assert.match(text, /Tower Defense/);
    assert.match(text, /RTS/);
    assert.equal(env.app.querySelectorAll("select").length, 0);
    assert.equal(text.includes("Złóż paczkę"), false);
    assert.equal(text.includes("Pobierz paczkę"), false);
    assert.equal(text.includes("Edytor map jest dostępny po zalogowaniu"), false);
    assert.equal(env.fetches.some((url) => url.includes("/api/maps")), true);
    assert.equal(env.fetches.some((url) => url.includes("/api/resources")), false);
  });

  it("shows a map preview page without editing tools", async () => {
    const env = createDom({ pathname: "/editor/maps/two-camps" });
    loadScript(env, "editor.js");
    await env.windowObj.CGFEditor.render(env.app, signedInUser(), "maps/two-camps");
    const text = env.app.textContent;
    assert.match(text, /Dwa obozy/);
    assert.match(text, /Wróć do edytora/);
    assert.equal(text.includes("Zrób własną wersję"), false);
    assert.equal(env.app.querySelectorAll(".editor-map-hero").length, 1);
    assert.equal(env.app.querySelectorAll("select").length, 0);
    assert.equal(text.includes("Złóż paczkę"), false);
    assert.equal(env.fetches.some((url) => url.includes("/api/maps/two-camps")), true);
  });

  it("hides the Studio tab until login and keeps it after login", async () => {
    const signedOut = createDom({ pathname: "/" });
    loadScript(signedOut, "editor.js");
    loadScript(signedOut, "app.js");
    assert.equal(signedOut.nav.textContent.includes("Studio"), false);
    assert.match(signedOut.nav.textContent, /Zaloguj/);

    const signedIn = createDom({
      pathname: "/editor",
      tokens: {
        id_token: fakeJwt({
          email: "alice@example.com",
          sub: "alice",
          exp: Math.floor(Date.now() / 1000) + 3600,
        }),
        access_token: "access",
      },
    });
    loadScript(signedIn, "editor.js");
    loadScript(signedIn, "app.js");
    assert.match(signedIn.nav.textContent, /Studio/);
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(signedIn.app.querySelectorAll(".editor-map-card").length, 3);
    assert.equal(signedIn.app.textContent.includes("Złóż paczkę"), false);
  });

  it("opens the agent in the editor only where the map agent runs", () => {
    for (const [mapAgent, groups, visible] of [[false, ["admin"], false], [true, undefined, true], ["admin", undefined, false], ["admin", ["admin"], true]]) {
      for (const [pathname, wanted] of [["/editor", ""], ["/editor/m-1", "m-1"]]) {
        const env = createDom({ pathname, tokens: signedToken(groups) });
        env.windowObj.CGF_AUTH.mapAgent = mapAgent;
        const shown = [];
        env.windowObj.CGFMyMaps = { starts: [{ id: "rts" }], render(_root, _user, id) { shown.push(id); } };
        loadScript(env, "editor.js");
        loadScript(env, "app.js");
        assert.deepEqual(shown, visible ? [wanted] : []);
      }
    }
  });

  it("offers an own version of an official map to an account with the agent", async () => {
    const env = createDom({ pathname: "/editor/maps/rts", tokens: signedToken(["admin"]) });
    env.windowObj.CGF_AUTH.mapAgent = "admin";
    env.windowObj.CGFMyMaps = { starts: [{ id: "rts" }], render() {} };
    loadScript(env, "editor.js");
    loadScript(env, "app.js");
    await new Promise((resolve) => setTimeout(resolve, 20));
    const own = env.app.querySelectorAll("a").find((link) => link.textContent === "Zrób własną wersję");
    assert.equal(own.href, "/editor?start=rts");
  });

  it("sends old links of my maps to the editor", () => {
    const env = createDom({ pathname: "/my-maps/m-1", tokens: signedToken() });
    let target = "";
    env.windowObj.location.replace = (url) => { target = url; };
    loadScript(env, "app.js");
    assert.equal(target, "/editor/m-1");
  });

  it("shows the Admin tab only to the admin group", () => {
    for (const [groups, visible] of [[undefined, false], [["author"], false], [["admin"], true]]) {
      const env = createDom({ pathname: "/lobby", tokens: signedToken(groups) });
      loadScript(env, "app.js");
      assert.equal(env.nav.querySelectorAll("a").some((link) => link.href === "/admin"), visible);
    }
  });

  it("keeps signed-out /editor on the login gate when the page routes", async () => {
    const env = createDom({ pathname: "/editor" });
    loadScript(env, "editor.js");
    loadScript(env, "app.js");
    assert.equal(env.nav.textContent.includes("Studio"), false);
    assert.match(env.app.textContent, /Edytor map jest dostępny po zalogowaniu/);
    assert.equal(env.app.querySelectorAll(".editor-map-card").length, 0);
    assert.equal(env.app.textContent.includes("Złóż paczkę"), false);
  });

  it("routes a signed-in visitor from /editor/maps/two-camps to the map preview", async () => {
    const env = createDom({
      pathname: "/editor/maps/two-camps",
      tokens: {
        id_token: fakeJwt({
          email: "alice@example.com",
          sub: "alice",
          exp: Math.floor(Date.now() / 1000) + 3600,
        }),
        access_token: "access",
      },
    });
    loadScript(env, "editor.js");
    loadScript(env, "app.js");
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.match(env.app.textContent, /Dwa obozy/);
    assert.equal(env.app.querySelectorAll(".editor-map-hero").length, 1);
    assert.equal(env.app.textContent.includes("Złóż paczkę"), false);
  });
});
