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

  function soonNote() {
    const note = el("p", "editor-soon");
    note.append(el("strong", "", "Wkrótce"));
    note.append(". Edycja map pojawi się później. Na razie przeglądasz oficjalne mapy i ich podgląd.");
    return note;
  }

  function renderGate(root) {
    document.body.classList.add("editor-mode");
    document.body.classList.remove("bnet-mode", "admin-mode", "resources-mode");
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

  async function renderList(root) {
    const wrap = el("section", "editor");
    wrap.append(el("h1", "", "Edytor map"));
    wrap.append(soonNote());
    wrap.append(el("p", "muted", "Wczytuję oficjalne mapy…"));
    root.append(wrap);
    try {
      const maps = await loadMaps();
      wrap.replaceChildren();
      wrap.append(el("h1", "", "Edytor map"));
      wrap.append(soonNote());
      if (!maps.length) {
        wrap.append(el("p", "muted", "Nie ma jeszcze oficjalnych map do podglądu."));
        return;
      }
      const grid = el("div", "editor-maps");
      window.CGFMapList.group(maps).forEach((map) => grid.append(mapCard(map)));
      wrap.append(grid);
    } catch (error) {
      wrap.replaceChildren();
      wrap.append(el("h1", "", "Edytor map"));
      wrap.append(soonNote());
      wrap.append(el("p", "error", error.message));
    }
  }

  async function renderMap(root, mapId) {
    const wrap = el("section", "editor");
    const back = el("a", "button", "Wróć do listy map");
    back.href = "/editor";
    wrap.append(back);
    wrap.append(soonNote());
    wrap.append(el("p", "muted", "Wczytuję mapę…"));
    root.append(wrap);
    try {
      const map = await loadMap(mapId);
      wrap.replaceChildren();
      wrap.append(back);
      wrap.append(el("h1", "", map.name));
      wrap.append(soonNote());
      wrap.append(mapPreview(map, "editor-map-hero"));
      const versions = await window.CGFMapList.versionLinks(map, "/editor/maps/", loadMaps).catch(() => null);
      if (versions) wrap.append(versions);
      wrap.append(el("p", "", window.CGFMapList.note(map) + " · " + (map.bytes / 1048576).toFixed(1).replace(".", ",") + " MB"));
      wrap.append(el("p", "muted editor-hash", "Hash: " + map.hash));
    } catch (error) {
      wrap.replaceChildren();
      wrap.append(back);
      wrap.append(soonNote());
      wrap.append(el("p", "error", error.message));
    }
  }

  async function render(root, user, pathId) {
    if (!user) {
      renderGate(root);
      return;
    }
    document.body.classList.add("editor-mode");
    document.body.classList.remove("bnet-mode", "admin-mode", "resources-mode");
    root.innerHTML = "";
    const mapId = mapIdFromPath(pathId || "");
    if (mapId) {
      await renderMap(root, mapId);
      return;
    }
    await renderList(root);
  }

  window.CGFEditor = { render };
})();
