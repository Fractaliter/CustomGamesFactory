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
  windowObj.CGFClient = { launch() {} };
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
      if (String(url).includes("/api/resources")) {
        return {
          ok: true,
          json: async () => ({ resources: [] }),
        };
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
  const source = fs.readFileSync(path.join(rootDir, file), "utf8");
  vm.runInContext(source, env.context, { filename: file });
  if (env.context.CGFEditorPack) env.windowObj.CGFEditorPack = env.context.CGFEditorPack;
  if (env.context.CGFEditor) env.windowObj.CGFEditor = env.context.CGFEditor;
  if (env.context.CGFApp) env.windowObj.CGFApp = env.context.CGFApp;
}

describe("map editor login gate", () => {
  it("asks signed-out visitors to log in and hides slots and pack download", async () => {
    const env = createDom({ pathname: "/editor" });
    loadScript(env, "editor-pack.js");
    loadScript(env, "editor.js");
    await env.windowObj.CGFEditor.render(env.app, null);
    const text = env.app.textContent;
    assert.match(text, /Edytor map jest dostępny po zalogowaniu/);
    assert.match(text, /Zaloguj/);
    assert.equal(env.app.querySelectorAll(".editor-slot").length, 0);
    assert.equal(text.includes("Złóż paczkę"), false);
    assert.equal(text.includes("Pobierz paczkę"), false);
    assert.equal(text.includes("Ratusz"), false);
    assert.equal(env.fetches.length, 0);
  });

  it("shows the editor slots to a signed-in user", async () => {
    const env = createDom({ pathname: "/editor" });
    loadScript(env, "editor-pack.js");
    loadScript(env, "editor.js");
    const user = {
      email: "alice@example.com",
      sub: "alice",
      tokens: { id_token: "token", access_token: "token" },
    };
    await env.windowObj.CGFEditor.render(env.app, user);
    const text = env.app.textContent;
    assert.match(text, /Edytor map/);
    assert.equal(env.app.querySelectorAll(".editor-slot").length, 17);
    assert.match(text, /Ratusz/);
    assert.match(text, /Złóż paczkę/);
    assert.equal(text.includes("Edytor map jest dostępny po zalogowaniu"), false);
    assert.equal(env.fetches.some((url) => url.includes("/api/resources")), true);
  });

  it("hides the Edytor tab until login and keeps it after login", async () => {
    const signedOut = createDom({ pathname: "/" });
    loadScript(signedOut, "editor-pack.js");
    loadScript(signedOut, "editor.js");
    loadScript(signedOut, "app.js");
    assert.equal(signedOut.nav.textContent.includes("Edytor"), false);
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
    loadScript(signedIn, "editor-pack.js");
    loadScript(signedIn, "editor.js");
    loadScript(signedIn, "app.js");
    assert.match(signedIn.nav.textContent, /Edytor/);
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(signedIn.app.querySelectorAll(".editor-slot").length, 17);
    assert.match(signedIn.app.textContent, /Złóż paczkę/);
  });

  it("keeps signed-out /editor on the login gate when the page routes", async () => {
    const env = createDom({ pathname: "/editor" });
    loadScript(env, "editor-pack.js");
    loadScript(env, "editor.js");
    loadScript(env, "app.js");
    assert.equal(env.nav.textContent.includes("Edytor"), false);
    assert.match(env.app.textContent, /Edytor map jest dostępny po zalogowaniu/);
    assert.equal(env.app.querySelectorAll(".editor-slot").length, 0);
    assert.equal(env.app.textContent.includes("Złóż paczkę"), false);
  });
});
