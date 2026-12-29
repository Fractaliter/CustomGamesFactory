const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { WebSocket } = require("ws");
const { createMatchServer } = require("./server");
const { issueTicket, readTicket } = require("./ticket");

const KEY = "k".repeat(40);
const exp = () => Math.floor(Date.now() / 1000) + 60;
const claims = (seat, room = "r1") => ({ room, seat, seats: 2, sub: "p" + seat, name: "P" + seat, exp: exp() });

async function open(port, first) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/match`);
  socket.got = [];
  socket.on("message", (raw) => socket.got.push(JSON.parse(raw)));
  await once(socket, "open");
  if (first) socket.send(typeof first === "string" ? first : JSON.stringify(first));
  return socket;
}

async function until(check) {
  for (let i = 0; i < 100; i += 1) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.fail("timeout: " + check);
}

test("tickets: only a fresh one with a right signature works", () => {
  const good = issueTicket(claims(0), KEY);
  assert.equal(readTicket(good, KEY, Date.now()).sub, "p0");
  assert.equal(readTicket(good, "x".repeat(40), Date.now()), null);
  assert.equal(readTicket(good, KEY, Date.now() + 120_000), null);
  const [, mark] = good.split(".");
  const forged = Buffer.from(JSON.stringify({ v: 1, ...claims(1) })).toString("base64url") + "." + mark;
  assert.equal(readTicket(forged, KEY, Date.now()), null);
  assert.equal(readTicket(issueTicket({ ...claims(0), seat: 2 }, KEY), KEY, Date.now()), null);
  for (const bad of ["", "a", "a.b", null, "..", {}]) assert.equal(readTicket(bad, KEY, Date.now()), null);
});

test("the numbers of the server are only for the ticket of the admin panel", async () => {
  const server = createMatchServer({ key: KEY });
  const port = await server.listen(0, "127.0.0.1");
  try {
    const ask = (ticket) => fetch(`http://127.0.0.1:${port}/match`, { headers: ticket ? { authorization: "Bearer " + ticket } : {} });
    for (const bad of [null, issueTicket(claims(0), KEY), issueTicket({ kind: "stats", exp: exp() }, "x".repeat(40)), issueTicket({ kind: "stats", exp: exp() - 120 }, KEY)]) {
      assert.equal((await ask(bad)).status, 404);
    }
    const ticket = issueTicket({ kind: "stats", exp: exp() }, KEY);
    const player = await open(port, { t: "join", ticket: issueTicket(claims(0), KEY) });
    await until(() => player.got.length);
    const got = await (await ask(ticket)).json();
    assert.deepEqual([got.rooms, got.players, got.max, got.desyncs], [1, 1, 200, 0]);
    assert.ok(got.memoryMb > 0 && got.startedAt <= Date.now());
    assert.ok(got.machine.memoryMb >= got.machine.memoryFreeMb && got.machine.diskMb >= got.machine.diskFreeMb && got.machine.diskMb > 0);
    // The other way round it does not open a place in a match.
    const thief = await open(port, { t: "join", ticket });
    const [code] = await once(thief, "close");
    assert.equal(code, 4003);
    player.close();
  } finally {
    await server.close();
  }
});

test("the server needs a long key", () => {
  assert.throws(() => createMatchServer({ key: "short" }));
});

test("two players exchange orders over the network", async () => {
  const server = createMatchServer({ key: KEY });
  const port = await server.listen(0, "127.0.0.1");
  try {
    const a = await open(port, { t: "join", ticket: issueTicket(claims(0), KEY) });
    const b = await open(port, { t: "join", ticket: issueTicket(claims(1), KEY) });
    await until(() => b.got.some((item) => item.t === "turn"));
    a.send(JSON.stringify({ t: "cmd", id: 1, c: "0|mv|5" }));
    for (const socket of [a, b]) {
      await until(() => socket.got.some((item) => item.c && item.c[0][2] === "0|mv|5"));
    }
    const health = await fetch(`http://127.0.0.1:${port}/health`);
    assert.deepEqual(await health.json(), { ok: true });

    // Everyone leaves, and the old ticket does not open the room again.
    a.send('{"t":"leave"}');
    b.send('{"t":"leave"}');
    await until(() => server.stats().rooms === 0);
    const late = await open(port, { t: "join", ticket: issueTicket(claims(0), KEY) });
    const [code] = await once(late, "close");
    assert.equal(code, 4004);
  } finally {
    await server.close();
  }
});

test("bad connections are closed", async () => {
  const server = createMatchServer({ key: KEY, maxRooms: 1 });
  const port = await server.listen(0, "127.0.0.1");
  try {
    const closed = async (first) => (await once(await open(port, first), "close"))[0];
    assert.equal(await closed({ t: "join", ticket: "a.b" }), 4003);
    assert.equal(await closed("not json"), 1008);
    assert.equal(await closed("x".repeat(5000)), 1009);
    const player = await open(port, { t: "join", ticket: issueTicket(claims(0), KEY) });
    await until(() => player.got.length > 0);
    assert.equal(await closed({ t: "join", ticket: issueTicket(claims(0, "r2"), KEY) }), 1013);
    player.send('{"t":"nope"}');
    assert.equal((await once(player, "close"))[0], 1008);
  } finally {
    await server.close();
  }
});
