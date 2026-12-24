const test = require("node:test");
const assert = require("node:assert/strict");
const { Room } = require("./room");

function conn() {
  return {
    got: [],
    closed: null,
    send(text) { this.got.push(JSON.parse(text)); },
    close(code, reason) { this.closed = [code, reason]; },
    of(type) { return this.got.filter((item) => item.t === type); },
  };
}

const claims = (seat, seats = 2) => ({ seat, seats, sub: "p" + seat, name: "P" + seat });

function started(seats = 2, limits = {}) {
  const room = new Room("r", seats, 0, limits);
  const players = Array.from({ length: seats }, () => conn());
  players.forEach((player, i) => assert.equal(room.join(claims(i, seats), player, 0, 0), ""));
  room.tick(0);
  return { room, players };
}

test("the match starts when everyone is in", () => {
  const room = new Room("r", 2, 0);
  const a = conn();
  room.join(claims(0), a, 0, 0);
  room.tick(100);
  assert.equal(room.turn, 0);
  room.join(claims(1), conn(), 0, 150);
  room.tick(200);
  assert.equal(room.turn, 1);
  assert.equal(a.of("turn").length, 1);
});

test("a player who never comes is dropped after the start wait", () => {
  const room = new Room("r", 2, 0, { startWaitMs: 1000 });
  const a = conn();
  room.join(claims(0), a, 0, 0);
  room.tick(1000);
  assert.deepEqual(a.of("turn")[0], { t: "turn", n: 1, c: [[1, 0, "!left"]] });
});

test("every player gets the same orders in the same turn", () => {
  const { room, players } = started(4);
  room.message(2, { t: "cmd", id: 1, c: "b" }, 0);
  room.message(0, { t: "cmd", id: 1, c: "a" }, 0);
  room.tick(100);
  for (const player of players) {
    assert.deepEqual(player.of("turn").at(-1), { t: "turn", n: 2, c: [[2, 1, "b"], [0, 1, "a"]] });
  }
});

test("a repeated order counts once", () => {
  const { room, players } = started();
  room.message(0, { t: "cmd", id: 1, c: "a" }, 0);
  room.message(0, { t: "cmd", id: 1, c: "a" }, 0);
  room.tick(100);
  room.message(0, { t: "cmd", id: 1, c: "a" }, 0);
  room.tick(200);
  assert.equal(players[1].of("turn").flatMap((turn) => turn.c || []).length, 1);
});

test("the match waits for a lost player and sends the missed turns on return", () => {
  const { room, players } = started();
  room.message(1, { t: "cmd", id: 1, c: "x" }, 0);
  room.tick(100);
  room.disconnect(1, players[1], 100);
  room.tick(200);
  room.tick(300);
  assert.equal(room.turn, 2);
  assert.deepEqual(players[0].of("wait").at(-1).seats, [1]);
  const back = conn();
  assert.equal(room.join(claims(1), back, 1, 400), "");
  assert.equal(back.of("welcome")[0].lastId, 1);
  assert.deepEqual(back.of("welcome")[0].wait, [1]);
  assert.deepEqual(back.of("log"), [{ t: "log", to: 2, turns: [[2, [[1, 1, "x"]]]] }]);
  room.tick(500);
  assert.equal(room.turn, 3);
  assert.deepEqual(players[0].of("wait").at(-1).seats, []);
});

test("a return from zero covers empty turns too", () => {
  const { room, players } = started();
  room.tick(100);
  room.tick(200);
  room.disconnect(1, players[1], 200);
  const back = conn();
  room.join(claims(1), back, 0, 300);
  assert.deepEqual(back.of("log"), [{ t: "log", to: 3, turns: [] }]);
});

test("a player who does not return leaves inside a turn", () => {
  const { room, players } = started(3, { returnMs: 1000 });
  room.disconnect(2, players[2], 0);
  room.tick(500);
  room.tick(1000);
  assert.deepEqual(players[0].of("turn").at(-1).c, [[2, 0, "!left"]]);
  assert.equal(room.join(claims(2, 3), conn(), 1, 1100), "left");
});

test("a slow player stops the match, then is dropped", () => {
  const { room, players } = started(2, { maxLag: 3, slowMs: 1000 });
  let now = 0;
  for (let i = 0; i < 8; i += 1) {
    now += 100;
    room.message(0, { t: "ack", n: room.turn }, now);
    room.tick(now);
  }
  assert.equal(room.turn, 4);
  assert.deepEqual(players[0].of("wait").at(-1).seats, [1]);
  room.tick(now + 1000);
  assert.equal(players[1].closed[0], 4000);
  assert.equal(room.turn, 5);
});

test("a player who keeps leaving and returning runs out of pauses", () => {
  const { room, players } = started(2, { returnMs: 1000, pauseTotalMs: 3000 });
  let mine = players[1];
  let now = 0;
  while (!room.seats[1].gone && now < 20000) {
    now += 100;
    room.message(0, { t: "ack", n: room.turn }, now);
    if (now % 900 === 0) {
      mine = conn();
      room.join(claims(1), mine, room.turn, now);
      room.disconnect(1, mine, now);
    } else if (now === 100) room.disconnect(1, mine, now);
    room.tick(now);
  }
  assert.ok(now >= 3000 && now < 4000, "dropped at " + now);
  assert.equal(room.join(claims(1), conn(), room.turn, now), "left");
});

test("pauses of one player do not count for another", () => {
  const { room, players } = started(2, { returnMs: 1000, pauseTotalMs: 1500 });
  const seats = [...players];
  let now = 0;
  for (const seat of [0, 1]) {
    room.disconnect(seat, seats[seat], now);
    for (let i = 0; i < 9; i += 1) room.tick(now += 100);
    seats[seat] = conn();
    assert.equal(room.join(claims(seat), seats[seat], room.turn, now), "");
    room.tick(now += 100);
  }
  assert.deepEqual(room.seats.map((seat) => seat.gone), [false, false]);
});

test("different checksums are reported once", () => {
  const { room, players } = started();
  room.message(0, { t: "hash", n: 1, h: "aa" }, 0);
  room.message(1, { t: "hash", n: 1, h: "bb" }, 0);
  room.message(1, { t: "hash", n: 1, h: "cc" }, 0);
  assert.deepEqual(players[0].of("desync"), [{ t: "desync", n: 1, hashes: { 0: "aa", 1: "bb" } }]);
});

test("broken messages are refused", () => {
  const { room } = started();
  for (const bad of [
    null, 5, { t: "nope" }, { t: "cmd", id: 0, c: "a" }, { t: "cmd", id: 1, c: "!left" }, { t: "cmd", id: 1, c: "a".repeat(201) },
    { t: "ack", n: 99 }, { t: "ack", n: -1 }, { t: "hash", n: 1, h: 5 }, { t: "hash", n: 99, h: "a" },
  ]) assert.equal(room.message(0, bad, 0), false, JSON.stringify(bad));
});

test("a seat belongs to one account and a new connection replaces the old one", () => {
  const { room, players } = started();
  assert.equal(room.join({ ...claims(0), sub: "thief" }, conn(), 0, 0), "seat");
  const again = conn();
  assert.equal(room.join(claims(0), again, 1, 0), "");
  assert.equal(players[0].closed[1], "replaced");
  room.disconnect(0, players[0], 0);
  room.tick(100);
  assert.equal(again.of("turn").length, 1);
});

test("a client from before a server restart learns that the match is lost", () => {
  const room = new Room("r", 2, 0);
  assert.equal(room.join(claims(0), conn(), 50, 0), "lost");
});

test("the room ends when everyone left", () => {
  const { room } = started();
  room.message(0, { t: "leave" }, 0);
  room.message(1, { t: "leave" }, 0);
  room.tick(100);
  assert.equal(room.phase, "over");
});
