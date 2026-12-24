const { boardOf } = require("./boards");

const ACTIVE_MAP_IDS = new Set(["two-camps", "tower-defense", "rts", "moba", "rts-2v2", "moba-2v2", "tower-defense-2v2", "two-camps-2v2", "siege"]);

function isInactiveMapId(id) {
  return !ACTIVE_MAP_IDS.has(String(id || ""));
}

function mapIsOffered(item) {
  return Boolean(
    item
    && item.official
    && item.hash
    && item.listed !== false
    && !isInactiveMapId(item.id),
  );
}

// Maps made by players: "m-<time>-<random>", and "…-test" for the version that only the author can play.
function isPlayerMapId(id) {
  return /^m-[a-z0-9]+-[0-9a-f]{8}(-test)?$/.test(String(id || ""));
}

function isTestMapId(id) {
  return isPlayerMapId(id) && String(id).endsWith("-test");
}

function mapIsPlayable(item, sub) {
  if (!item) return false;
  if (!isPlayerMapId(item.id)) return mapIsOffered(item);
  return Boolean(item.hash && (isTestMapId(item.id) ? item.ownerSub === sub : item.listed));
}

function lobbyMapIsOffered(lobby) {
  if (!lobby || isTestMapId(lobby.mapId)) return false;
  return isPlayerMapId(lobby.mapId) || Boolean(boardOf(lobby.mapId)) || !isInactiveMapId(lobby.mapId);
}

module.exports = {
  ACTIVE_MAP_IDS,
  isInactiveMapId,
  isPlayerMapId,
  isTestMapId,
  mapIsOffered,
  mapIsPlayable,
  lobbyMapIsOffered,
};
