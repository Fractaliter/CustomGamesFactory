const { it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

function page(hostname) {
  const heard = {};
  const sent = [];
  const origin = "https://" + hostname;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "errors.js"), "utf8"), {
    location: { hostname, origin, pathname: "/rooms/g-123" },
    navigator: { userAgent: "Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537" },
    window: { addEventListener: (name, listener) => { heard[name] = listener; } },
    fetch: async (url, options) => { sent.push({ url, body: JSON.parse(options.body) }); },
  });
  const throws = (message, file = origin + "/app.js") => heard.error({ message, error: Object.assign(new TypeError(message), { stack: "TypeError: " + message + "\n    at open (" + file + ":1:2)" }) });
  return { heard, sent, throws };
}

it("tells the API about an error once, without the id of the room", () => {
  const { sent, throws } = page("customgamesfactory.com");
  throws("a");
  throws("a");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, "/api/errors");
  assert.deepEqual([sent[0].body.from, sent[0].body.type, sent[0].body.place, sent[0].body.device, sent[0].body.system], ["web", "TypeError", "/rooms", "Chrome/140", "Windows"]);
});

it("is silent about extensions, answers of the API and after five errors", () => {
  const { heard, sent, throws } = page("customgamesfactory.com");
  throws("x", "chrome-extension://abc/inject.js");
  heard.error({ message: "Script error." });
  heard.unhandledrejection({ reason: Object.assign(new Error("Wymagane logowanie."), { status: 401 }) });
  assert.equal(sent.length, 0);
  for (let i = 0; i < 9; i += 1) throws("e" + i);
  assert.equal(sent.length, 5);
});

it("is silent outside the real site", () => {
  assert.deepEqual(page("localhost").heard, {});
});
