const TWO_CAMPS_RACES = ["Losowa", "Człowiek", "Ork", "Nieumarły", "Nocny elf"];
const RTS_RACES = ["Losowa", "Anioły", "Demony", "anioly", "demony", "Kuźnicy", "Gajnicy", "Kuznicy", "kuznia", "gaj"];
// A MOBA room keeps the chosen hero in the race field of a player.
const MOBA_HEROES = ["Losowa", "Aurelion", "Noctis", "aurelion", "noctis"];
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

function racesForMap(mapId) {
  if (String(mapId || "") === "moba") return MOBA_HEROES;
  return String(mapId || "") === "rts" ? RTS_RACES : TWO_CAMPS_RACES;
}

function raceAllowed(mapId, race) {
  return racesForMap(mapId).includes(String(race || ""));
}

module.exports = {
  TWO_CAMPS_RACES,
  RTS_RACES,
  MOBA_HEROES,
  ALLOWED_SLOTS,
  LOBBY_NAME_MAX,
  allowedSlots,
  normalizeLobbyName,
  lobbyNameKey,
  openLobbyNameTaken,
  racesForMap,
  raceAllowed,
};
