const TWO_CAMPS_RACES = ["Losowa", "Człowiek", "Ork", "Nieumarły", "Nocny elf"];
const RTS_RACES = ["Losowa", "Anioły", "Demony", "anioly", "demony", "Kuźnicy", "Gajnicy", "Kuznicy", "kuznia", "gaj"];
// A MOBA room keeps the chosen hero in the race field of a player.
const MOBA_HEROES = ["Losowa", "Aurelion", "Noctis", "aurelion", "noctis"];
const SIEGE_HEROES = [...MOBA_HEROES, "Seraphine", "Ignar", "seraphine", "ignar"];
const ALLOWED_SLOTS = [2, 4, 6, 8];
const LOBBY_NAME_MAX = 32;

function allowedSlots(slots) {
  return ALLOWED_SLOTS.includes(Number(slots));
}

function normalizeLobbyName(name) {
  return String(name || "").trim().slice(0, LOBBY_NAME_MAX);
}

function lobbyNameKey(name) {
  return normalizeLobbyName(name).toLocaleLowerCase("pl");
}

function openLobbyNameTaken(name, lobbies) {
  const key = lobbyNameKey(name);
  if (!key) return false;
  return (lobbies || []).some((lobby) => lobby && lobbyNameKey(lobby.name) === key);
}

// The 2v2 or 4v4 map of a mode has the id of the mode with this ending.
function modeOfMap(mapId) {
  return String(mapId || "").replace(/-(2v2|4v4)$/, "");
}

function racesForMap(mapId) {
  const mode = modeOfMap(mapId);
  if (mode === "moba") return MOBA_HEROES;
  if (mode === "siege") return SIEGE_HEROES;
  // A map of a player may have heroes or races. The server does not open its pack, so it lets through every known choice.
  if (mode.startsWith("m-")) return [...TWO_CAMPS_RACES, ...RTS_RACES, ...SIEGE_HEROES];
  return mode === "rts" ? RTS_RACES : TWO_CAMPS_RACES;
}

function teamSize(players, team) {
  return players.filter((player) => player.team === team).length;
}

// A new player goes to the smaller team.
function nextTeam(players) {
  return teamSize(players, 2) < teamSize(players, 1) ? 2 : 1;
}

function teamHasRoom(lobby, team) {
  return (team === 1 || team === 2) && teamSize(lobby.players, team) < lobby.slots / 2;
}

// Places of a room are numbered from 0. With teams they go 1, 2, 1, 2, so place 2 is the second one of team 1. Players of
// a team take its places in order. lobby.nobody holds the places where the computer does not play when they stay free.
function setPlace(nobody, place, empty) {
  const rest = (nobody || []).filter((one) => one !== place);
  return empty ? [...rest, place].sort((a, b) => a - b) : rest;
}

// All places at once. The taken ones count too, so a place stays without a computer when its player leaves.
function setAllPlaces(slots, empty) {
  return empty ? Array.from({ length: slots }, (_, place) => place) : [];
}

// A table has only as many seats as there are people and computers. The game still needs its least number of players.
function tableSeats(lobby) {
  const people = lobby.players.length;
  const empty = (lobby.nobody || []).filter((place) => place >= people && place < lobby.slots).length;
  return Math.max(people, lobby.minPlayers || 2, lobby.slots - empty);
}

function raceAllowed(mapId, race) {
  return racesForMap(mapId).includes(String(race || ""));
}

module.exports = {
  TWO_CAMPS_RACES,
  RTS_RACES,
  MOBA_HEROES,
  SIEGE_HEROES,
  ALLOWED_SLOTS,
  LOBBY_NAME_MAX,
  allowedSlots,
  normalizeLobbyName,
  lobbyNameKey,
  openLobbyNameTaken,
  modeOfMap,
  racesForMap,
  nextTeam,
  teamHasRoom,
  setPlace,
  setAllPlaces,
  tableSeats,
  raceAllowed,
};
