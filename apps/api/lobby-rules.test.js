const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { allowedSlots, raceAllowed, racesForMap } = require("./lobby-rules");

describe("lobby create and race rules", () => {
  it("allows a 6-slot room for the RTS map", () => {
    assert.equal(allowedSlots(2), true);
    assert.equal(allowedSlots(4), true);
    assert.equal(allowedSlots(6), true);
    assert.equal(allowedSlots(8), true);
    assert.equal(allowedSlots(3), false);
    assert.equal(allowedSlots(5), false);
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
});
