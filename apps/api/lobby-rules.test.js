const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { allowedSlots, raceAllowed, racesForMap, normalizeLobbyName, openLobbyNameTaken, nextTeam, teamHasRoom } = require("./lobby-rules");

describe("lobby create and race rules", () => {
  it("allows a 6-slot room for the RTS map", () => {
    assert.equal(allowedSlots(2), true);
    assert.equal(allowedSlots(4), true);
    assert.equal(allowedSlots(6), true);
    assert.equal(allowedSlots(8), true);
    assert.equal(allowedSlots(3), false);
    assert.equal(allowedSlots(5), false);
  });

  it("uses the races and heroes of the mode on its 2v2 map", () => {
    assert.equal(raceAllowed("rts-2v2", "Demony"), true);
    assert.equal(raceAllowed("moba-2v2", "Noctis"), true);
    assert.equal(raceAllowed("moba-2v2", "Demony"), false);
  });

  it("sends a new player to the smaller team", () => {
    const teams = [];
    for (let i = 0; i < 4; i += 1) teams.push({ team: nextTeam(teams) });
    assert.deepEqual(teams.map((player) => player.team), [1, 2, 1, 2]);
    assert.equal(nextTeam([{ team: 1 }, { team: 2 }, { team: 2 }]), 1);
    assert.equal(nextTeam([{ team: 2 }]), 1);
  });

  it("lets a player change to a team with a free place only", () => {
    const lobby = { slots: 4, players: [{ team: 1 }, { team: 2 }, { team: 2 }] };
    assert.equal(teamHasRoom(lobby, 1), true);
    assert.equal(teamHasRoom(lobby, 2), false);
    assert.equal(teamHasRoom(lobby, 3), false);
    assert.equal(teamHasRoom({ slots: 2, players: [{ team: 1 }] }, 2), true);
  });

  it("lets a player's map have races or heroes", () => {
    for (const race of ["Ork", "Anioły", "demony", "Seraphine"]) assert.equal(raceAllowed("m-0123456789abcdef", race), true, race);
    assert.equal(raceAllowed("m-0123456789abcdef", "Smok"), false);
  });

  it("keeps Dwa obozy races unchanged", () => {
    assert.deepEqual(racesForMap("two-camps"), ["Losowa", "Człowiek", "Ork", "Nieumarły", "Nocny elf"]);
    assert.equal(raceAllowed("two-camps", "Losowa"), true);
    assert.equal(raceAllowed("two-camps", "Człowiek"), true);
    assert.equal(raceAllowed("two-camps", "Kuźnicy"), false);
    assert.equal(raceAllowed("two-camps", "Gajnicy"), false);
    assert.equal(raceAllowed("tower-defense", "Ork"), true);
    assert.equal(raceAllowed("tower-defense", "Kuźnicy"), false);
  });

  it("accepts Anioły and Demony on RTS rooms", () => {
    assert.equal(raceAllowed("rts", "Anioły"), true);
    assert.equal(raceAllowed("rts", "Demony"), true);
    assert.equal(raceAllowed("rts", "anioly"), true);
    assert.equal(raceAllowed("rts", "demony"), true);
    assert.equal(raceAllowed("rts", "Losowa"), true);
    assert.equal(raceAllowed("rts", "Kuźnicy"), true);
    assert.equal(raceAllowed("rts", "Gajnicy"), true);
    assert.equal(raceAllowed("rts", "Ork"), false);
    assert.equal(raceAllowed("rts", "Człowiek"), false);
  });

  it("accepts Aurelion and Noctis on MOBA rooms only", () => {
    ["Losowa", "Aurelion", "Noctis", "aurelion", "noctis"].forEach((hero) => assert.equal(raceAllowed("moba", hero), true, hero));
    assert.equal(raceAllowed("moba", "Anioły"), false);
    assert.equal(raceAllowed("moba", "Ignar"), false);
    ["Aurelion", "Noctis", "Seraphine", "Ignar", "ignar"].forEach((hero) => assert.equal(raceAllowed("siege", hero), true, hero));
    // A player map can have heroes too, but nothing outside the known names.
    assert.equal(raceAllowed("m-abc", "Ignar"), true);
    assert.equal(raceAllowed("m-abc", "<b>"), false);
    assert.equal(raceAllowed("rts", "Noctis"), false);
    assert.equal(raceAllowed("two-camps", "Aurelion"), false);
  });
});

describe("open room names", () => {
  it("treats a blank name as empty after trim", () => {
    assert.equal(normalizeLobbyName(""), "");
    assert.equal(normalizeLobbyName("   "), "");
    assert.equal(normalizeLobbyName(null), "");
    assert.equal(normalizeLobbyName("  Arena  "), "Arena");
  });

  it("rejects a name already used by an open room", () => {
    const open = [{ name: "Arena" }, { name: "Wieża" }];
    assert.equal(openLobbyNameTaken("Arena", open), true);
    assert.equal(openLobbyNameTaken(" arena ", open), true);
    assert.equal(openLobbyNameTaken("wieża", open), true);
    assert.equal(openLobbyNameTaken("Nowa", open), false);
    assert.equal(openLobbyNameTaken("Arena", []), false);
  });

  it("makes createLobby refuse an empty or taken open-room name", () => {
    const source = fs.readFileSync(path.join(__dirname, "index.js"), "utf8");
    const start = source.indexOf("async function createLobby");
    const end = source.indexOf("async function readLobby");
    const createLobby = source.slice(start, end);
    assert.match(createLobby, /if \(!name\) fail\(400, "Podaj nazwę gry."\)/);
    assert.match(createLobby, /openLobbyNameTaken\(name, open\)/);
    assert.match(createLobby, /fail\(409, "Ta nazwa pokoju jest już zajęta."\)/);
    const emptyAt = createLobby.indexOf('fail(400, "Podaj nazwę gry.")');
    const takenAt = createLobby.indexOf("openLobbyNameTaken");
    const putAt = createLobby.indexOf("PutCommand");
    assert.ok(emptyAt >= 0 && takenAt > emptyAt && putAt > takenAt);
  });
});

it("a table has no seats for places that stay empty, but never fewer than the game needs", () => {
  const { tableSeats } = require("./lobby-rules");
  const lobby = (people, nobody, minPlayers) => ({ slots: 4, players: Array(people).fill({}), nobody, minPlayers });
  assert.equal(tableSeats(lobby(2, [])), 4);
  assert.equal(tableSeats(lobby(2, [3])), 3);
  assert.equal(tableSeats(lobby(2, [2, 3])), 2);
  // Somebody sat down at a place that was to stay empty.
  assert.equal(tableSeats(lobby(3, [2, 3])), 3);
  assert.equal(tableSeats(lobby(1, [1, 2, 3])), 2);
  assert.equal(tableSeats(lobby(1, [1, 2, 3], 3)), 3);
  assert.equal(tableSeats({ slots: 2, players: [{}] }), 2);
});
