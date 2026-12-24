const test = require("node:test");
const assert = require("node:assert/strict");
const lib = require("@aws-sdk/lib-dynamodb");

// The real handler on a table in memory. holdRead stops one read of a room after it took its copy,
// so another request can save the room in between.
const rows = new Map();
const keyOf = (item) => item.pk + "|" + item.sk;
let held = null;

async function send(command) {
  const input = command.input;
  if (command instanceof lib.GetCommand) {
    const copy = structuredClone(rows.get(keyOf(input.Key)));
    if (held && input.Key.pk.startsWith("LOBBY#")) {
      const { taken, release } = held;
      held = null;
      taken();
      await release;
    }
    return { Item: copy };
  }
  if (command instanceof lib.QueryCommand) return { Items: [] };
  if (command instanceof lib.DeleteCommand) {
    rows.delete(keyOf(input.Key));
    return {};
  }
  const old = rows.get(keyOf(input.Item));
  const wanted = input.ExpressionAttributeValues?.[":version"];
  if (wanted !== undefined && old?.version !== wanted) {
    throw Object.assign(new Error("conflict"), { name: "ConditionalCheckFailedException" });
  }
  rows.set(keyOf(input.Item), structuredClone(input.Item));
  return {};
}

lib.DynamoDBDocumentClient.from = () => ({ send });
process.env.TABLE_NAME = "test";
const { handler } = require("./index");

function holdRead() {
  let taken;
  let go;
  const reached = new Promise((resolve) => { taken = resolve; });
  const release = new Promise((resolve) => { go = resolve; });
  held = { taken, release };
  return { reached, go };
}

async function call(sub, method, rawPath, body) {
  const result = await handler({
    rawPath,
    body: body && JSON.stringify(body),
    requestContext: { http: { method }, authorizer: { jwt: { claims: { sub, email: sub + "@example.com" } } } },
  });
  return { status: result.statusCode, ...JSON.parse(result.body) };
}

// A room of two players whose countdown has just ended, so the next read has to save the start.
function counting(id) {
  const player = (sub) => ({ sub, name: sub, ready: true, race: "Losowa", team: 1 });
  const row = {
    pk: "LOBBY#" + id, sk: "META", id, name: id, mapId: "rts", hostSub: "a", hostName: "a", slots: 2,
    players: [player("a"), player("b")], chat: [], wire: [], wireAcks: {}, status: "counting",
    countdownEndsAt: Date.now() - 1, createdAt: Date.now(), expiresAt: Math.floor(Date.now() / 1000) + 120, version: 3,
  };
  rows.set(keyOf(row), row);
  return { path: "/api/lobbies/" + id, row: () => rows.get(keyOf(row)) };
}

test("a slow read at the end of the countdown keeps a chat line saved meanwhile", async () => {
  const room = counting("chat");
  const hold = holdRead();
  const slow = call("b", "GET", room.path);
  await hold.reached;
  assert.equal((await call("a", "POST", room.path + "/chat", { text: "hej" })).status, 200);
  hold.go();
  const seen = await slow;
  assert.equal(seen.lobby.status, "started");
  assert.ok(seen.lobby.chat.some((line) => line.text === "hej"));
  assert.ok(room.row().chat.some((line) => line.text === "hej"));
  assert.equal(room.row().chat.filter((line) => line.text === "Start.").length, 1);
});

test("a slow read does not bring back a room the host closed", async () => {
  const room = counting("closed");
  const hold = holdRead();
  const slow = call("b", "GET", room.path);
  await hold.reached;
  assert.equal((await call("a", "POST", room.path + "/leave")).closed, true);
  hold.go();
  assert.equal((await slow).status, 400);
  assert.equal(room.row(), undefined);
});

test("a read and a heartbeat start the match after the countdown", async () => {
  for (const [method, action] of [["GET", ""], ["POST", "/heartbeat"]]) {
    const room = counting("start" + method);
    assert.equal((await call("b", method, room.path + action)).lobby.status, "started");
    assert.equal(room.row().status, "started");
    assert.equal(room.row().version, 4);
  }
});

test("a read without changes saves nothing", async () => {
  const room = counting("quiet");
  room.row().status = "started";
  await call("b", "GET", room.path);
  assert.equal(room.row().version, 3);
});
