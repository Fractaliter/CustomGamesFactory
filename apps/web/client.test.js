const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const MANIFEST = {
  app: "CGFClient",
  required: "1.0.0",
  installer: "/download/setup.exe",
  android: { version: "1.0.0", apk: "/download/game.apk", size: 60 * 1048576 },
};

function node() {
  return {
    childNodes: [],
    append(...items) { this.childNodes.push(...items); },
    replaceChildren() { this.childNodes = []; },
    addEventListener() {},
    remove() {},
  };
}

function load(userAgent, manifest) {
  const body = node();
  const context = {
    navigator: { userAgent },
    document: { body, createElement: node, getElementById: () => body.childNodes[0] || null },
    location: { origin: "https://example.com", href: "" },
    fetch: async () => ({ ok: true, json: async () => manifest }),
    setTimeout,
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "client.js"), "utf8"), context);
  return { client: context.CGFClient, body, context };
}

const links = (item) => [item, ...item.childNodes.flatMap(links)].filter((child) => child.href);

const ANDROID = "Mozilla/5.0 (Linux; Android 17; A059) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Mobile/15E148";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0 Safari/537.36";

describe("client launch on phones", () => {
  it("offers the APK and the installed game on Android", async () => {
    const { client, body } = load(ANDROID, MANIFEST);
    const result = await client.launch();
    assert.equal(result.reason, "android");
    const [apk, open] = links(body).map((link) => link.href);
    assert.equal(apk, "/download/game.apk");
    assert.match(open, /^intent:\/\/launch#Intent;scheme=cgfclient;package=com\.customgamesfactory\.trial;/);
    assert.ok(open.includes("S.browser_fallback_url=" + encodeURIComponent("https://example.com/download")));
  });

  it("treats an Android tablet like a phone", () => {
    assert.equal(load(ANDROID.replace(" Mobile", ""), MANIFEST).client.isAndroid(), true);
  });

  it("gives no download when the manifest has no Android version", async () => {
    const { client, body } = load(ANDROID, { ...MANIFEST, android: undefined });
    await client.launch();
    assert.equal(links(body).length, 0);
  });

  it("shows no APK on an iPhone and on Windows", async () => {
    const phone = load(IPHONE, MANIFEST);
    assert.equal((await phone.client.launch()).reason, "phone");
    assert.equal(links(phone.body).length, 0);
    assert.equal(load(WINDOWS, MANIFEST).client.isAndroid(), false);
  });
});
