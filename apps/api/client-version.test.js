const test = require("node:test");
const assert = require("node:assert/strict");
const lib = require("@aws-sdk/lib-dynamodb");

// Which versions of the game the real handler lets in, with a table in memory.
const rows = new Map();
const keyOf = (item) => item.pk + "|" + item.sk;

async function send(command) {
  const input = command.input;
  if (command instanceof lib.GetCommand) return { Item: structuredClone(rows.get(keyOf(input.Key))) };
  if (command instanceof lib.QueryCommand) return { Items: [] };
  if (input.Item) rows.set(keyOf(input.Item), structuredClone(input.Item));
  return {};
}

lib.DynamoDBDocumentClient.from = () => ({ send });
process.env.TABLE_NAME = "test";
const { handler } = require("./index");

// The handler keeps the manifest for half a minute, so every release here comes a minute later.
let now = Date.now();
Date.now = () => now;
function release(manifest) {
  now += 60000;
  global.fetch = async () => {
    if (!manifest) throw new Error("offline");
    return { json: async () => ({ app: "CGFClient", installer: "/download/setup.exe", ...manifest }) };
  };
}

const GAME = "pg5rlljpurihvkqkbsoe6don0";

async function call(sub, rawPath, [platform, version], body) {
  const headers = { "x-cgf-client-version": version, ...(platform && { "x-cgf-client-platform": platform }) };
  const claims = { sub, aud: platform === "site" ? "site" : GAME, email: sub + "@example.com" };
  const result = await handler({
    rawPath, headers, body: JSON.stringify(body || {}),
    requestContext: { http: { method: "POST" }, authorizer: { jwt: { claims } } },
  });
  return { status: result.statusCode, ...JSON.parse(result.body) };
}

function room(clientVersion) {
  const row = {
    pk: "LOBBY#r", sk: "META", id: "r", name: "r", mapId: "rts", hostSub: "a", hostName: "a", slots: 2, clientVersion,
    players: [{ sub: "a", name: "a", ready: false, race: "Losowa", team: 1 }], chat: [], wire: [], wireAcks: {}, status: "open",
    countdownEndsAt: 0, createdAt: now, expiresAt: Math.floor(now / 1000) + 120, version: 1,
  };
  rows.set(keyOf(row), row);
  return () => rows.get(keyOf(row));
}

const beat = (client) => call("a", "/api/lobbies/r/heartbeat", client);
const join = (client) => call("a", "/api/lobbies/r/join", client);
const ready = (client) => call("a", "/api/lobbies/r/ready", client, { ready: true });

test("the App Store has its own required version", async () => {
  release({ required: "1.6.0", apple: { version: "1.5.1" } });
  room("1.5.1");
  for (const platform of ["ios", "macos"]) {
    assert.equal((await beat([platform, "1.5.1"])).status, 200);
    const old = await beat([platform, "1.5.0"]);
    assert.equal(old.status, 426);
    assert.equal(old.required, "1.5.1");
    // A game from the App Store must not send people to another place for a file.
    assert.equal(old.installer, undefined);
    assert.match(old.error, /App Store/);
  }
  for (const platform of ["", "windows"]) {
    const old = await beat([platform, "1.5.1"]);
    assert.equal(old.status, 426);
    assert.equal(old.installer, "/download/setup.exe");
  }
});

test("without a version for Apple the common one counts", async () => {
  release({ required: "1.6.0" });
  room("1.6.0");
  assert.equal((await beat(["ios", "1.5.1"])).status, 426);
  assert.equal((await beat(["ios", "1.6.0"])).status, 200);
});

test("the version for Apple stays when the manifest cannot be read", async () => {
  release({ required: "9.0.0", apple: { version: "1.5.0" } });
  room("1.5.0");
  assert.equal((await beat(["ios", "1.5.0"])).status, 200);
  release(null);
  assert.equal((await beat(["ios", "1.5.0"])).status, 200);
});

test("an old game from the App Store meets only its own version", async () => {
  release({ required: "1.6.0", apple: { version: "1.5.1" } });
  room("1.6.0");
  const refused = await join(["ios", "1.5.1"]);
  assert.equal(refused.status, 400);
  assert.match(refused.error, /1\.6\.0.*1\.5\.1/);
  room("1.5.1");
  assert.equal((await join(["", "1.6.0"])).status, 400);
  assert.equal((await ready(["", "1.6.0"])).status, 400);
  assert.equal((await join(["macos", "1.5.1"])).status, 200);
});

test("versions that are both new enough still meet", async () => {
  release({ required: "1.6.0", apple: { version: "1.5.1" } });
  room("1.6.0");
  assert.equal((await join(["", "1.6.1"])).status, 200);
});

test("a room from the site takes the version of the first game that is ready", async () => {
  release({ required: "1.6.0", apple: { version: "1.5.1" } });
  const row = room(undefined);
  assert.equal((await join(["site", ""])).status, 200);
  assert.equal(row().clientVersion, undefined);
  assert.equal((await ready(["ios", "1.5.1"])).status, 200);
  assert.equal(row().clientVersion, "1.5.1");
  assert.equal((await ready(["", "1.6.0"])).status, 400);
});
