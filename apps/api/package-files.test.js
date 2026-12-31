const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// The function on AWS holds only the files named in two lists. A file missing there stops the whole server.
describe("Files of the lobby function", () => {
  const root = path.join(__dirname, "../..");
  const needed = new Set();
  (function follow(name) {
    if (needed.has(name)) return;
    needed.add(name);
    for (const [, next] of fs.readFileSync(path.join(__dirname, name), "utf8").matchAll(/require\("\.\/([a-z-]+)(?:\.js)?"\)/g)) follow(next + ".js");
  })("index.js");

  it("are all in the package that a deploy sends", () => {
    const line = fs.readFileSync(path.join(root, ".github/workflows/deploy.yml"), "utf8").split("\n").find((one) => one.includes("function.zip index.js"));
    assert.ok(line.includes(" legal.js "), "the terms for the purchase mail");
    assert.deepEqual([...needed].filter((name) => !line.split(/\s+/).includes(name)), []);
  });

  it("are all in the package of the provisioning script", () => {
    const script = fs.readFileSync(path.join(root, "infra/aws/provision-lobby.py"), "utf8");
    assert.ok(script.includes('"legal.js", "legal.js")'), "the terms for the purchase mail");
    assert.deepEqual([...needed].filter((name) => !script.includes(`archive.write(API_DIR / "${name}"`)), []);
  });
});
