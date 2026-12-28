const crypto = require("crypto");
const { boardOf, isBoardRoom } = require("./boards");

// The longest match on the match server is 3 hours, and a player who comes back shows the same ticket.
const TICKET_SEC = 4 * 60 * 60;

// The other side is apps/match/ticket.js.
function issueTicket(claims, key) {
  const body = Buffer.from(JSON.stringify({ v: 1, ...claims })).toString("base64url");
  return body + "." + crypto.createHmac("sha256", key).update(body).digest("base64url");
}

// A place at a table. The computer takes the places after the last name.
function tableAccess(lobby, sub, env, nowSec) {
  const seats = lobby.seats || [];
  const seat = seats.findIndex((player) => player.sub === sub);
  if (!env.TABLE_TICKET_KEY || !lobby.server || lobby.status !== "started" || seat < 0) return undefined;
  // The game of a player is known by its pack, and the room keeps its version.
  const game = boardOf(lobby.mapId) ? { game: boardOf(lobby.mapId) } : { game: lobby.mapId, hash: lobby.mapHash };
  const claims = { kind: "table", room: lobby.id, ...game, seat, seats: lobby.tableSeats || lobby.slots, names: seats.map((player) => player.name), sub, exp: nowSec + TICKET_SEC };
  return { url: lobby.server, ticket: issueTicket(claims, env.TABLE_TICKET_KEY) };
}

// Only for a seated player of a started match with an opponent. Without the settings the match goes through lobby.wire.
function matchAccess(lobby, sub, env, nowSec) {
  if (isBoardRoom(lobby)) return tableAccess(lobby, sub, env, nowSec);
  const players = lobby.players || [];
  const seat = players.findIndex((player) => player.sub === sub);
  if (!env.MATCH_TICKET_KEY || !env.MATCH_URL || lobby.status !== "started" || players.length < 2 || seat < 0) return undefined;
  // An older client knows only lobby.wire, and both players must use the same way.
  if (!players.every((player) => player.net)) return undefined;
  const claims = { room: lobby.id, seat, seats: players.length, sub, name: players[seat].name, exp: nowSec + TICKET_SEC };
  return { url: env.MATCH_URL, ticket: issueTicket(claims, env.MATCH_TICKET_KEY) };
}

module.exports = { issueTicket, matchAccess };
