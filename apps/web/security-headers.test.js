const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const policy = JSON.parse(fs.readFileSync(path.join(__dirname, "../../infra/aws/content-security-policy.json"), "utf8"));
const page = fs.readFileSync(path.join(__dirname, "index.html"), "utf8").replace(/\r\n/g, "\n");

// A browser refuses an inline script that the policy does not name. After a change of this one, run
// provision-headers.py with the new mark before the page goes live.
test("the policy names every inline script of the page", () => {
  const inline = [...page.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((match) => match[1]);
  assert.ok(inline.length > 0);
  for (const script of inline) assert.ok(policy["script-src"].includes("'sha256-" + crypto.createHash("sha256").update(script).digest("base64") + "'"));
});

test("the policy lets the page talk to the login it uses", () => {
  const window = {};
  new Function("window", fs.readFileSync(path.join(__dirname, "config.js"), "utf8"))(window);
  assert.ok(policy["connect-src"].includes(window.CGF_AUTH.domain));
});
