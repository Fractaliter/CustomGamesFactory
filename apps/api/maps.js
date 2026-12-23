const ACTIVE_MAP_IDS = new Set(["two-camps", "tower-defense", "rts", "moba"]);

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

function lobbyMapIsOffered(lobby) {
  return Boolean(lobby && !isInactiveMapId(lobby.mapId));
}

module.exports = {
  ACTIVE_MAP_IDS,
  isInactiveMapId,
  mapIsOffered,
  lobbyMapIsOffered,
};
