const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { matchAccess } = require("./ticket");
const { readTicket } = require("../match/ticket");
const { lobbyMapIsOffered } = require("./maps");

const env = { MATCH_TICKET_KEY: "k".repeat(32), MATCH_URL: "wss://example/match" };
const lobby = { id: "g-1", status: "started", players: [{ sub: "a", name: "Ala", net: true }, { sub: "b", name: "Bartek", net: true }] };

describe("match ticket", () => {
  it("opens the own seat on the match server", () => {
    const access = matchAccess(lobby, "b", env, 1000);
    assert.equal(access.url, env.MATCH_URL);
    const claims = readTicket(access.ticket, env.MATCH_TICKET_KEY, 1_000_000);
    assert.deepEqual([claims.room, claims.seat, claims.seats, claims.sub, claims.name], ["g-1", 1, 2, "b", "Bartek"]);
    assert.equal(readTicket(access.ticket, "x".repeat(32), 1_000_000), null);
  });

  it("is only for players of a started match with an opponent", () => {
    assert.equal(matchAccess(lobby, "c", env, 0), undefined);
    assert.equal(matchAccess({ ...lobby, status: "counting" }, "a", env, 0), undefined);
    assert.equal(matchAccess({ ...lobby, players: lobby.players.slice(0, 1) }, "a", env, 0), undefined);
    assert.equal(matchAccess(lobby, "a", {}, 0), undefined);
    assert.equal(matchAccess({ ...lobby, players: [lobby.players[0], { sub: "b", name: "Bartek" }] }, "a", env, 0), undefined);
  });

  it("a room on a tested draft is not on the list", () => {
    assert.equal(lobbyMapIsOffered({ mapId: "m-abc1-0123abcd" }), true);
    assert.equal(lobbyMapIsOffered({ mapId: "m-abc1-0123abcd-test" }), false);
    assert.equal(lobbyMapIsOffered({ mapId: "obca" }), false);
  });
});
