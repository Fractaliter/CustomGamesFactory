(function () {
  // The order of the home page. Other maps go after these.
  const ORDER = ["rts", "moba", "siege", "tower-defense", "two-camps"];
  const VIEWS = { isometric: "widok izometryczny", action3d: "widok 3D" };

  // The 2v2 map of a mode has the id of the mode with this ending.
  function baseOf(id) {
    return String(id || "").replace(/-2v2$/, "");
  }

  // One entry for a game: the 1v1 map stands for it, and "versions" holds all its maps, the smallest first.
  function group(maps) {
    const games = new Map();
    (maps || []).forEach((map) => {
      const base = baseOf(map.id);
      if (!games.has(base)) games.set(base, []);
      games.get(base).push(map);
    });
    const place = (id) => (ORDER.includes(id) ? ORDER.indexOf(id) : ORDER.length);
    return Array.from(games, ([base, versions]) => {
      versions.sort((a, b) => (a.players || 0) - (b.players || 0));
      return Object.assign({}, versions[0], { base, versions });
    }).sort((a, b) => place(a.base) - place(b.base));
  }

  function size(map) {
    if (map.id === "siege") return "1–4 graczy razem";
    if (map.players === 2) return "1v1";
    if (/-2v2$/.test(map.id)) return "2v2";
    return "do " + (map.players || "?") + " graczy";
  }

  function note(game) {
    const sizes = (game.versions || [game]).map(size).join(" i ");
    return VIEWS[game.view] ? sizes + " · " + VIEWS[game.view] : sizes;
  }

  // Links between the versions of the open map. Null for a map with one version.
  async function versionLinks(map, prefix, loadMaps) {
    const game = group(await loadMaps()).find((item) => item.base === baseOf(map.id));
    if (!game || game.versions.length < 2) return null;
    const row = document.createElement("p");
    row.className = "map-versions";
    game.versions.forEach((version) => {
      const link = document.createElement("a");
      link.className = version.id === map.id ? "button primary" : "button";
      link.href = prefix + encodeURIComponent(version.id);
      link.textContent = size(version);
      if (version.id === map.id) link.setAttribute("aria-current", "page");
      row.append(link);
    });
    return row;
  }

  window.CGFMapList = { baseOf, group, size, note, versionLinks };
})();
