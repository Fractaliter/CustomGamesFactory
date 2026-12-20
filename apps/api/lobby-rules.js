const TWO_CAMPS_RACES = ["Losowa", "Człowiek", "Ork", "Nieumarły", "Nocny elf"];
const RTS_RACES = ["Losowa", "Anioły", "Demony", "anioly", "demony", "Kuźnicy", "Gajnicy", "Kuznicy", "kuznia", "gaj"];
const ALLOWED_SLOTS = [2, 4, 6, 8];

function allowedSlots(slots) {
  return ALLOWED_SLOTS.includes(Number(slots));
}

function racesForMap(mapId) {
  return String(mapId || "") === "rts" ? RTS_RACES : TWO_CAMPS_RACES;
}

function raceAllowed(mapId, race) {
  return racesForMap(mapId).includes(String(race || ""));
}

module.exports = {
  TWO_CAMPS_RACES,
  RTS_RACES,
  ALLOWED_SLOTS,
  allowedSlots,
  racesForMap,
  raceAllowed,
};
