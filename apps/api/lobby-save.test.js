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
  if (old?.said >= input.ExpressionAttributeValues?.[":before"]) throw Object.assign(new Error("fast"), { name: "ConditionalCheckFailedException" });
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
  // The tests run faster than people write.
  for (const key of [...rows.keys()]) if (key.endsWith("|SAID")) rows.delete(key);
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

function open(id) {
  const room = counting(id);
  Object.assign(room.row(), { status: "open", countdownEndsAt: 0, slots: 4 });
  rows.set("MAP#rts|META", { pk: "MAP#rts", sk: "META", id: "rts", name: "RTS", official: true, listed: true, players: 4, hash: "h" });
  return room;
}

test("the host takes a player out, and that player cannot come back to this room", async () => {
  const room = open("kick");
  const after = await call("a", "POST", room.path + "/kick", { sub: "b" });
  assert.equal(after.status, 200);
  assert.deepEqual(after.lobby.players.map((player) => player.sub), ["a"]);
  assert.equal(after.lobby.kicked, undefined);
  assert.ok(after.lobby.chat.some((line) => line.text === "b wyrzucony przez gospodarza."));
  for (const [method, action, body] of [["GET", ""], ["POST", "/join"], ["POST", "/heartbeat"], ["POST", "/chat", { text: "hej" }], ["POST", "/ready", { ready: true }]]) {
    const refused = await call("b", method, room.path + action, body);
    assert.equal(refused.status, 400, action);
    assert.equal(refused.error, "Gospodarz usunął Cię z tego pokoju.");
  }
  assert.equal((await call("c", "POST", room.path + "/join")).status, 200);
  assert.equal((await call("b", "POST", open("other").path + "/join")).status, 200);
});

test("only the host may take out, not themselves, and not after the countdown began", async () => {
  const room = open("kick-rules");
  assert.equal((await call("b", "POST", room.path + "/kick", { sub: "a" })).status, 400);
  assert.equal((await call("x", "POST", room.path + "/kick", { sub: "a" })).status, 400);
  assert.equal((await call("a", "POST", room.path + "/kick", { sub: "a" })).status, 400);
  assert.equal((await call("a", "POST", room.path + "/kick", {})).status, 200);
  assert.equal(room.row().players.length, 2);
  room.row().status = "counting";
  room.row().countdownEndsAt = Date.now() + 60000;
  assert.equal((await call("a", "POST", room.path + "/kick", { sub: "b" })).status, 400);
  assert.equal(room.row().players.length, 2);
});

test("leaving a room twice, or after being taken out, says nothing in the chat", async () => {
  const room = open("leave");
  await call("a", "POST", room.path + "/kick", { sub: "b" });
  const lines = room.row().chat.length;
  assert.equal((await call("b", "POST", room.path + "/leave")).left, true);
  assert.equal(room.row().chat.length, lines);
});

test("the host says which free places stay empty, and people may still take them", async () => {
  const room = open("places");
  const set = (sub, place, nobody) => call(sub, "POST", room.path + "/place", { place, nobody });
  assert.equal((await set("b", 3, true)).error, "Miejsca ustawia tylko gospodarz.");
  for (const wrong of [4, -1, 1.5, "x"]) assert.equal((await set("a", wrong, true)).status, 400);
  await set("a", 3, true);
  assert.deepEqual((await set("a", 2, true)).lobby.nobody, [2, 3]);
  await set("a", 2, true);
  assert.deepEqual((await set("a", 2, false)).lobby.nobody, [3]);
  const all = (sub, nobody) => call(sub, "POST", room.path + "/place", { all: true, nobody });
  assert.equal((await all("b", true)).error, "Miejsca ustawia tylko gospodarz.");
  assert.deepEqual((await all("a", true)).lobby.nobody, [0, 1, 2, 3]);
  assert.deepEqual((await all("a", false)).lobby.nobody, []);
  await set("a", 3, true);
  assert.equal((await call("c", "POST", room.path + "/join")).status, 200);
  assert.equal((await call("d", "POST", room.path + "/join")).status, 200);
  room.row().status = "counting";
  room.row().countdownEndsAt = Date.now() + 60000;
  assert.equal((await set("a", 3, false)).status, 400);
});

test("a second line of chat at once is refused, and a line of the game is not", async () => {
  const room = counting("fast");
  room.row().status = "open";
  assert.equal((await call("b", "POST", room.path + "/chat", { text: "raz" })).status, 200);
  assert.equal((await call("b", "POST", room.path + "/chat", { text: "dwa" })).status, 400);
  assert.equal((await call("b", "POST", room.path + "/chat", { text: "~m~go" })).status, 200);
});

test("a mistake of ours does not tell the caller what is inside", async () => {
  const get = rows.get.bind(rows);
  rows.get = () => { throw new TypeError("table customgamesfactory-secret"); };
  try {
    const answer = await call("a", "GET", "/api/lobbies/none");
    assert.equal(answer.status, 500);
    assert.equal(answer.error, "Błąd serwera. Spróbuj za chwilę.");
  } finally {
    rows.get = get;
  }
});

test("a room can be closed right after a line of chat", async () => {
  const room = counting("closing");
  room.row().status = "open";
  assert.equal((await call("a", "POST", room.path + "/chat", { text: "koniec" })).status, 200);
  assert.equal((await call("a", "POST", room.path + "/leave")).status, 200);
  assert.equal(room.row(), undefined);
});
