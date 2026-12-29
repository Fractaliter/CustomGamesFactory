const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const lib = require("@aws-sdk/lib-dynamodb");

// Rooms of board games on the real handler, with a table in memory.
const rows = new Map();
const keyOf = (item) => item.pk + "|" + item.sk;
lib.DynamoDBDocumentClient.from = () => ({
  async send(command) {
    const input = command.input;
    if (command instanceof lib.GetCommand) return { Item: structuredClone(rows.get(keyOf(input.Key))) };
    if (command instanceof lib.QueryCommand) return { Items: [...rows.values()].filter((row) => row.gsi1pk === input.ExpressionAttributeValues[":pk"]) };
    if (command instanceof lib.DeleteCommand) rows.delete(keyOf(input.Key));
    else rows.set(keyOf(input.Item), structuredClone(input.Item));
    return {};
  },
});
const key = "t".repeat(40);
process.env.TABLE_NAME = "test";
process.env.TABLE_TICKET_KEY = key;
global.fetch = async () => ({ json: async () => ({ boards: [
  { id: "poker", name: "Texas Hold'em", minPlayers: 2, maxPlayers: 4, version: 1, engine: 1, files: [] },
  { id: "pasjans", name: "Pasjans", minPlayers: 1, maxPlayers: 1, version: 1, engine: 1, files: [] },
  { id: "stara", version: 1, engine: 1, files: [] },
] }) });
const { handler } = require("./index");
const { pickTableServer } = require("./boards");

const servers = (...list) => rows.set("SERVERS|tables", { pk: "SERVERS", sk: "tables", servers: list });
const one = { url: "wss://one/table", open: true };

async function call(sub, method, rawPath, body) {
  const result = await handler({ rawPath, body: body && JSON.stringify(body), requestContext: { http: { method }, authorizer: { jwt: { claims: { sub, email: sub + "@example.com" } } } } });
  return { status: result.statusCode, ...JSON.parse(result.body) };
}

let count = 0;
const create = (slots, mapId = "b-poker") => call("a", "POST", "/api/lobbies", { name: "Stół " + (count += 1), mapId, slots });

async function started(...others) {
  servers(one);
  const { lobby } = await create(4);
  const path = "/api/lobbies/" + lobby.id;
  for (const sub of others) assert.equal((await call(sub, "POST", path + "/join")).status, 200);
  for (const sub of ["a", ...others]) assert.equal((await call(sub, "POST", path + "/ready", { ready: true })).status, 200);
  const start = await call("a", "POST", path + "/start");
  const row = rows.get("LOBBY#" + lobby.id + "|META");
  row.countdownEndsAt = Date.now() - 1;
  return { path, row: () => rows.get("LOBBY#" + lobby.id + "|META"), start };
}

function claims(access) {
  const [body, mark] = access.ticket.split(".");
  assert.equal(mark, crypto.createHmac("sha256", key).update(body).digest("base64url"));
  return JSON.parse(Buffer.from(body, "base64url"));
}

test("a room of a board game has from two places to as many as the game allows", async () => {
  servers(one);
  const { status, lobby } = await create(3);
  assert.equal(status, 200);
  assert.deepEqual([lobby.mapId, lobby.mapName, lobby.mapView, lobby.slots], ["b-poker", "Texas Hold'em", "board", 3]);
  assert.ok((await call("b", "GET", "/api/lobbies")).lobbies.some((room) => room.id === lobby.id));
  for (const slots of [1, 5, 2.5, "x"]) assert.equal((await create(slots)).status, 400, String(slots));
  for (const mapId of ["b-obca", "b-pasjans", "b-stara", "b-../poker"]) assert.equal((await create(2, mapId)).status, 400, mapId);
  assert.equal((await call("a", "POST", "/api/lobbies/" + lobby.id + "/race", { race: "Anioły" })).status, 400);
  assert.equal((await call("a", "POST", "/api/lobbies/" + lobby.id + "/team", { team: 2 })).status, 400);
  rows.clear();
});

test("a place that stays empty is not at the table", async () => {
  const room = await started("b");
  Object.assign(room.row(), { status: "open", nobody: [2, 3], tableSeats: undefined, seats: undefined });
  await call("a", "POST", room.path + "/start");
  room.row().countdownEndsAt = Date.now() - 1;
  assert.equal(claims((await call("b", "GET", room.path)).lobby.match).seats, 2);
});

test("without an open table server there are no rooms of board games", async () => {
  servers({ ...one, open: false });
  const refused = await create(2);
  assert.equal(refused.status, 400);
  assert.match(refused.error, /zamknięte/);
  rows.clear();
  assert.equal((await create(2)).status, 400);
});

test("a started room gives everybody their own place at one table", async () => {
  const room = await started("b", "c");
  assert.equal(room.start.lobby.status, "counting");
  assert.equal(room.start.lobby.match, undefined);
  const first = await call("b", "GET", room.path);
  assert.equal(first.lobby.status, "started");
  assert.equal(first.lobby.match.url, one.url);
  const ticket = claims(first.lobby.match);
  assert.ok(ticket.exp > Date.now() / 1000 + 3600);
  assert.deepEqual({ ...ticket, exp: 0 }, { v: 1, kind: "table", room: room.row().id, game: "poker", seat: 1, seats: 4, names: ["Gracz-a", "Gracz-b", "Gracz-c"], sub: "b", exp: 0 });
  // Another server opens and somebody leaves: the others keep their server and their places.
  servers({ url: "wss://two/table", open: true });
  await call("b", "POST", room.path + "/leave");
  const third = (await call("c", "GET", room.path)).lobby;
  assert.equal(third.match.url, one.url);
  assert.equal(claims(third.match).seat, 2);
  assert.equal((await call("d", "GET", room.path)).lobby.match, undefined);
  assert.equal(JSON.stringify(third).includes('"seats"'), false);
  rows.clear();
});

test("a person alone in a room plays there with the computer", async () => {
  const room = await started();
  assert.deepEqual(claims((await call("a", "GET", room.path)).lobby.match).names, ["Gracz-a"]);
  rows.clear();
});

test("new tables go only to open servers", async () => {
  const ddb = { send: async () => ({ Item: { servers: [{ url: "1", open: false }, { url: "2", open: true }, { url: "3", open: true }] } }) };
  assert.equal(await pickTableServer(ddb, "test", "b-poker", () => 0), "2");
  assert.equal(await pickTableServer(ddb, "test", "b-poker", () => 0.99), "3");
});

test("a board game of a player has its own servers, and the table gets its pack", async () => {
  const id = "m-abc-0123abcd";
  const map = (more) => rows.set("MAP#" + (more.id || id) + "|META", { pk: "MAP#" + id, sk: "META", id, gsi1pk: "PLAYERMAPS", name: "Lewy", view: "board", hash: "ab".repeat(32), players: 3, minPlayers: 1, listed: true, author: "Ala", ...more });
  map({});
  servers(one);
  assert.match((await create(2, id)).error, /zamknięte/);
  rows.set("SERVERS|player-tables", { pk: "SERVERS", sk: "player-tables", servers: [{ url: "wss://one/player-table", open: true }] });
  for (const slots of [1, 4]) assert.equal((await create(slots, id)).status, 400, String(slots));
  const { lobby } = await create(3, id);
  assert.deepEqual([lobby.mapView, lobby.slots, lobby.minPlayers], ["board", 3, 2]);
  const path = "/api/lobbies/" + lobby.id;
  assert.equal((await call("a", "POST", path + "/team", { team: 2 })).status, 400);
  await call("a", "POST", path + "/ready", { ready: true });
  assert.equal((await call("a", "POST", path + "/start")).status, 200);
  rows.get("LOBBY#" + lobby.id + "|META").countdownEndsAt = Date.now() - 1;
  // The next version does not change a game that has begun.
  map({ hash: "cd".repeat(32) });
  const { match } = (await call("a", "GET", path)).lobby;
  assert.equal(match.url, "wss://one/player-table");
  const ticket = claims(match);
  assert.deepEqual([ticket.game, ticket.hash, ticket.seats], [id, "ab".repeat(32), 3]);
  // Old clients do not get these games.
  const shelf = async (query) => JSON.parse((await handler({ rawPath: "/api/maps", queryStringParameters: { source: "players", ...query }, requestContext: { http: { method: "GET" } } })).body).maps.map((item) => item.minPlayers);
  assert.deepEqual([await shelf({}), await shelf({ boards: "1" })], [[], [1]]);
  map({ players: 1 });
  assert.match((await create(1, id)).error, /jednej osoby/);
  rows.clear();
});
