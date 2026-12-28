// Board games with people. A room of a board game has "b-<game>" as its map. The table server (tools/tables in CGFClient)
// counts the game, and every room keeps one server until the end. A board game made by a player has the id of a player map and
// the view "board". Other servers count those, so a bad script of a player cannot stop the official games.
const { GetCommand } = require("@aws-sdk/lib-dynamodb");

const INDEX_URL = process.env.CGF_BOARDS_URL || "https://customgamesfactory.com/board-packs/index.json";
const KEEP_MS = 5 * 60 * 1000;
let cache = { at: 0, boards: [] };

function boardOf(mapId) {
  const match = /^b-([a-z0-9-]{1,24})$/.exec(String(mapId || ""));
  return match ? match[1] : "";
}

async function readBoards() {
  if (Date.now() - cache.at < KEEP_MS) return cache.boards;
  try {
    const response = await fetch(INDEX_URL, { cache: "no-store", signal: AbortSignal.timeout(4000) });
    cache = { at: Date.now(), boards: (await response.json()).boards };
  } catch {
    // The old list is better than none. The next try is in half a minute.
    cache.at = Date.now() - KEEP_MS + 30000;
  }
  return cache.boards;
}

async function findBoard(mapId) {
  const id = boardOf(mapId);
  const board = id && (await readBoards()).find((one) => one.id === id);
  // Only games that say for how many they are can be played with people.
  return board && board.name && board.maxPlayers >= 2 ? board : null;
}

// Also for a map record. Players of a board game have no teams and no races.
function isBoardRoom(lobby) {
  return Boolean(boardOf(lobby.mapId)) || lobby.mapView === "board";
}

// The list of table servers: { pk: "SERVERS", sk: "tables", servers: [{ url, open }] }, written by infra/aws/provision-tables.py.
// "player-tables" is the same for games of players.
// A server that is not open gets no new tables, and its old ones play to the end.
async function pickTableServer(ddb, table, mapId, chance = Math.random) {
  if (!process.env.TABLE_TICKET_KEY) return "";
  const { Item } = await ddb.send(new GetCommand({ TableName: table, Key: { pk: "SERVERS", sk: boardOf(mapId) ? "tables" : "player-tables" } }));
  const open = ((Item && Item.servers) || []).filter((server) => server.open);
  return open.length ? open[Math.floor(chance() * open.length)].url : "";
}

module.exports = { boardOf, findBoard, isBoardRoom, pickTableServer };
