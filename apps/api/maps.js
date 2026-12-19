const INACTIVE_MAP_IDS = new Set(["two-camps"]);

function isInactiveMapId(id) {
  return INACTIVE_MAP_IDS.has(String(id || ""));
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
  INACTIVE_MAP_IDS,
  isInactiveMapId,
  mapIsOffered,
  lobbyMapIsOffered,
};
