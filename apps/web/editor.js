(function () {
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function apiBase() {
    return ((window.CGF_AUTH && window.CGF_AUTH.apiBase) || "/api").replace(/\/+$/, "");
  }

  async function loadMaps() {
    const response = await fetch(apiBase() + "/maps");
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Nie udało się wczytać map.");
    return data.maps || [];
  }

  async function loadMap(id) {
    const response = await fetch(apiBase() + "/maps/" + encodeURIComponent(id));
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Nie ma tej mapy.");
    return data.map;
  }

  function previewImage(url, alt, className) {
    if (!url) return el("div", className, "");
    const img = document.createElement("img");
    img.className = className;
    img.src = url;
    img.alt = alt || "Podgląd mapy";
    return img;
  }

  function mapPreview(map, className) {
    if (window.CGFMapPreview && map && window.CGFMapPreview.canRender(map.id)) {
      return window.CGFMapPreview.create(map, className);
    }
    return previewImage(map && map.previewUrl, map && map.name, className);
  }

  function mapIdFromPath(pathId) {
    if (!pathId) return "";
    if (pathId === "maps") return "";
    if (pathId.startsWith("maps/")) return decodeURIComponent(pathId.slice("maps/".length));
    return "";
  }

  function renderGate(root) {
    root.innerHTML = "";
    const panel = el("section", "panel editor-gate");
    panel.append(el("h1", "", "Edytor map"));
    panel.append(el("p", "", "Edytor map jest dostępny po zalogowaniu."));
    const login = el("button", "primary", "Zaloguj");
    login.type = "button";
    login.addEventListener("click", () => {
      sessionStorage.setItem("cgf.afterAuth", "/editor");
      window.CGFApp.startAuth("/oauth2/authorize");
    });
    const register = el("button", "", "Zarejestruj");
    register.type = "button";
    register.addEventListener("click", () => {
      sessionStorage.setItem("cgf.afterAuth", "/editor");
      window.CGFApp.startAuth("/signup");
    });
    panel.append(login, register);
    root.append(panel);
  }

  function mapCard(map) {
    const card = el("a", "editor-map-card");
    card.href = "/editor/maps/" + encodeURIComponent(map.id);
    card.append(mapPreview(map, "editor-map-preview"));
    card.append(el("strong", "", map.name));
    card.append(el("span", "muted", window.CGFMapList.note(map)));
    return card;
  }

  function cardGrid(maps) {
    const grid = el("div", "editor-maps");
    window.CGFMapList.group(maps).forEach((map) => grid.append(mapCard(map)));
    return grid;
  }

  // For an account without the agent the editor only shows the official maps.
  async function renderShelf(root) {
    const main = window.CGFStudio.shell(root, "maps");
    const status = el("p", "muted", "Wczytuję oficjalne mapy…");
    main.append(el("h1", "", "Edytor map"), el("p", "side-note", window.CGFStudio.CLOSED_MAPS + " Na razie obejrzyj oficjalne mapy."), status);
    try {
      const maps = await loadMaps();
      if (maps.length) status.replaceWith(cardGrid(maps));
      else status.textContent = "Nie ma jeszcze oficjalnych map do podglądu.";
    } catch (error) {
      status.className = "error";
      status.textContent = error.message;
    }
  }

  async function renderMap(root, mapId, agent) {
    const main = window.CGFStudio.shell(root, "maps");
    const back = el("a", "", "Wróć do edytora");
    back.href = "/editor";
    const status = el("p", "muted", "Wczytuję mapę…");
    main.append(back, status);
    try {
      const map = await loadMap(mapId);
      const parts = [el("h1", "", map.name), mapPreview(map, "editor-map-hero")];
      const versions = await window.CGFMapList.versionLinks(map, "/editor/maps/", loadMaps).catch(() => null);
      if (versions) parts.push(versions);
      parts.push(el("p", "", window.CGFMapList.note(map) + " · " + (map.bytes / 1048576).toFixed(1).replace(".", ",") + " MB"));
      const base = window.CGFMapList.baseOf(map.id);
      if (agent && window.CGFMyMaps.starts.some((start) => start.id === base)) {
        const own = el("a", "button primary", "Zrób własną wersję");
        own.href = "/editor?start=" + encodeURIComponent(base);
        parts.push(own);
      }
      const how = window.CGFMapList.howTo(map.how);
      if (how) parts.push(how);
      status.replaceWith(...parts);
    } catch (error) {
      status.className = "error";
      status.textContent = error.message;
    }
  }

  async function render(root, user, pathId) {
    if (!user) {
      renderGate(root);
      return;
    }
    const agent = Boolean(window.CGFApp && window.CGFApp.mapAgentOn(user));
    const mapId = mapIdFromPath(pathId || "");
    if (mapId) await renderMap(root, mapId, agent);
    else if (agent) await window.CGFMyMaps.render(root, user, pathId === "maps" ? "" : pathId);
    else await renderShelf(root);
  }

  window.CGFEditor = { render };
})();
