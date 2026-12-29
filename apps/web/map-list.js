(function () {
  // The order of the home page. Other maps go after these.
  const ORDER = ["rts", "moba", "siege", "tower-defense", "two-camps"];
  const VIEWS = { isometric: "widok izometryczny", action3d: "widok 3D" };

  // The 2v2 or 4v4 map of a mode has the id of the mode with this ending.
  function baseOf(id) {
    return String(id || "").replace(/-(2v2|4v4)$/, "");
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

  function isPlayerMap(map) {
    return /^m-/.test(String(map.id || ""));
  }

  function size(map) {
    // Players of such a map may be rivals or one team, only its rules know.
    if (isPlayerMap(map) && map.players === 1) return "dla jednej osoby";
    if (isPlayerMap(map)) return "do " + (map.players || "?") + " graczy";
    if (map.id === "siege") return "1–4 graczy razem";
    if (map.players === 2) return "1v1";
    if (/-2v2$/.test(map.id)) return "2v2";
    return "do " + (map.players || "?") + " graczy";
  }

  function note(game) {
    const sizes = (game.versions || [game]).map(size).join(" i ");
    return VIEWS[game.view] ? sizes + " · " + VIEWS[game.view] : sizes;
  }

  const money = (usd) => "około " + Number(usd || 0).toFixed(2).replace(".", ",") + " USD";
  // Minutes and seconds of work, without the time the map waited for the player.
  function time(seconds) {
    const all = Math.max(1, Math.round(seconds || 0));
    return all < 60 ? all + " s" : Math.floor(all / 60) + " min " + (all % 60) + " s";
  }

  // The price of the whole talk with the agent, up to the published version.
  function bill(map) {
    return map.seconds ? "koszt " + money(map.usd) + " · czas " + time(map.seconds) : "";
  }

  // The card of a map made by a player with the agent.
  function playerCard(map) {
    const kind = map.view === "board" ? "Planszówka" : map.game === "script" ? "Gra z własnymi zasadami" : "Tower Defense";
    return { id: map.id, name: map.name, text: kind + " · " + size(map) + " · autor: " + (map.author || "gracz"), note: map.seconds ? "Praca agenta: " + bill(map) : "", image: map.previewUrl };
  }

  // "Jak grać" of a map: lines like "Cel: ...", written by the agent. Null when the map has none.
  function howTo(text, title) {
    if (!text) return null;
    const part = document.createElement("section");
    part.className = "plate how-to";
    const head = document.createElement("h2");
    head.textContent = title || "Jak grać";
    part.append(head);
    String(text).split("\n").filter(Boolean).forEach((line) => {
      const row = document.createElement("p");
      const mark = line.match(/^([^:.]{2,20}): (.*)$/);
      if (mark) {
        const name = document.createElement("strong");
        name.textContent = mark[1] + ": ";
        row.append(name, document.createTextNode(mark[2]));
      } else row.textContent = line;
      part.append(row);
    });
    return part;
  }

  async function loadPlayerMaps() {
    const response = await fetch("/api/maps?source=players&boards=1");
    if (!response.ok) throw new Error("Nie udało się wczytać map graczy.");
    return (await response.json()).maps || [];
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

  window.CGFMapList = { baseOf, group, isPlayerMap, size, note, bill, playerCard, howTo, loadPlayerMaps, versionLinks };
})();
