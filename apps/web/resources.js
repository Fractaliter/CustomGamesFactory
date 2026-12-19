(function () {
  const MODELS = [
    { id: "bonebeast", name: "Bonebeast", note: "Przyzwanie Noctisa", file: "bonebeast.glb" },
    { id: "noctis", name: "Noctis", note: "Grywalna postać", file: "noctis.glb" },
    { id: "aurelion", name: "Aurelion", note: "Grywalna postać", file: "aurelion.glb" },
    { id: "cyclops", name: "Cyklop", note: "Boss HeavenFall", file: "cyclops.glb" },
    { id: "seraphine", name: "Seraphine", note: "Grywalna postać", file: "seraphine.glb" },
  ];
  const API = ((window.CGF_AUTH && window.CGF_AUTH.apiBase) || "/api").replace(/\/+$/, "");

  let viewer = null;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function stopViewer() {
    if (viewer) {
      viewer.dispose();
      viewer = null;
    }
  }

  function modelById(id) {
    return MODELS.find((item) => item.id === id) || null;
  }

  function fileUrl(model) {
    return "/models/" + model.file;
  }

  function mapIdFromPath(pathId) {
    if (!pathId) return "";
    if (pathId === "maps") return "";
    if (pathId.startsWith("maps/")) return decodeURIComponent(pathId.slice("maps/".length));
    return "";
  }

  async function loadMaps() {
    const response = await fetch(API + "/maps");
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Nie udało się wczytać map.");
    return data.maps || [];
  }

  async function loadMap(id) {
    const response = await fetch(API + "/maps/" + encodeURIComponent(id));
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Nie ma tej mapy.");
    return data.map;
  }

  function previewImage(url, alt, className) {
    if (!url) return el("div", className || "resources-map-preview", "");
    const img = document.createElement("img");
    img.className = className || "resources-map-preview";
    img.src = url;
    img.alt = alt || "Podgląd mapy";
    return img;
  }

  function renderGate(root) {
    stopViewer();
    document.body.classList.add("resources-mode");
    document.body.classList.remove("bnet-mode", "admin-mode");
    root.innerHTML = "";
    const panel = el("section", "panel resources-gate");
    panel.append(el("h1", "", "Zasoby"));
    panel.append(el("p", "", "Półka modeli i map jest dostępna po zalogowaniu."));
    const login = el("button", "primary", "Zaloguj");
    login.type = "button";
    login.addEventListener("click", () => {
      sessionStorage.setItem("cgf.afterAuth", "/resources");
      window.CGFApp.startAuth("/oauth2/authorize");
    });
    const register = el("button", "", "Zarejestruj");
    register.type = "button";
    register.addEventListener("click", () => {
      sessionStorage.setItem("cgf.afterAuth", "/resources");
      window.CGFApp.startAuth("/signup");
    });
    panel.append(login, register);
    root.append(panel);
  }

  async function renderList(root) {
    stopViewer();
    document.body.classList.add("resources-mode");
    document.body.classList.remove("bnet-mode", "admin-mode");
    root.innerHTML = "";
    const wrap = el("section", "resources");
    wrap.append(el("h1", "", "Zasoby"));
    wrap.append(el("h2", "", "Mapy"));
    const mapStatus = el("p", "muted", "Wczytuję oficjalne mapy…");
    wrap.append(mapStatus);
    const mapGrid = el("div", "resources-grid resources-maps");
    wrap.append(mapGrid);
    wrap.append(el("h2", "", "Modele"));
    wrap.append(el("p", "muted", "Modele fabryki. Otwórz kartę, obróć model i pobierz GLB."));
    const grid = el("div", "resources-grid");
    MODELS.forEach((model) => {
      const card = el("a", "resources-card");
      card.href = "/resources/" + model.id;
      card.append(el("strong", "", model.name));
      card.append(el("span", "muted", model.note));
      grid.append(card);
    });
    wrap.append(grid);
    root.append(wrap);

    try {
      const maps = await loadMaps();
      mapGrid.replaceChildren();
      if (!maps.length) {
        mapStatus.textContent = "Nie ma jeszcze oficjalnej mapy z hashem.";
        return;
      }
      mapStatus.textContent = "Oficjalne mapy z listy serwera.";
      maps.forEach((map) => {
        const card = el("a", "resources-card resources-map-card");
        card.href = "/resources/maps/" + encodeURIComponent(map.id);
        card.append(previewImage(map.previewUrl, map.name));
        card.append(el("strong", "", map.name));
        card.append(el("span", "muted", (map.players || "?") + " graczy · " + (map.view || "isometric")));
        mapGrid.append(card);
      });
    } catch (error) {
      mapStatus.className = "error";
      mapStatus.textContent = error.message;
    }
  }

  async function renderMap(root, mapId) {
    stopViewer();
    document.body.classList.add("resources-mode");
    document.body.classList.remove("bnet-mode", "admin-mode");
    root.innerHTML = "";
    const wrap = el("section", "resources");
    const back = el("a", "button", "Wróć do zasobów");
    back.href = "/resources";
    wrap.append(back);
    wrap.append(el("p", "muted", "Wczytuję mapę…"));
    root.append(wrap);
    try {
      const map = await loadMap(mapId);
      wrap.replaceChildren();
      wrap.append(back);
      wrap.append(el("h1", "", map.name));
      wrap.append(previewImage(map.previewUrl, map.name, "resources-map-hero"));
      wrap.append(el("p", "", "Widok: " + (map.view || "isometric") + " · " + map.players + " graczy · " + map.bytes + " B"));
      const hash = el("p", "muted resources-map-hash", "Hash: " + map.hash);
      wrap.append(hash);
    } catch (error) {
      wrap.replaceChildren();
      wrap.append(back);
      const text = el("p", "error", error.message);
      wrap.append(text);
    }
  }

  async function renderModel(root, model) {
    stopViewer();
    document.body.classList.add("resources-mode");
    document.body.classList.remove("bnet-mode", "admin-mode");
    root.innerHTML = "";
    const wrap = el("section", "resources");
    const back = el("a", "button", "Wróć do zasobów");
    back.href = "/resources";
    wrap.append(back);
    wrap.append(el("h1", "", model.name));
    wrap.append(el("p", "muted", model.note + ". Przeciągnij, żeby obrócić. Kółko albo szczypanie przybliża."));
    const canvas = document.createElement("canvas");
    canvas.className = "resources-canvas";
    canvas.setAttribute("aria-label", "Podgląd modelu " + model.name);
    wrap.append(canvas);
    const download = el("a", "button primary", "Pobierz");
    download.href = fileUrl(model);
    download.setAttribute("download", model.file);
    wrap.append(download);
    const status = el("p", "muted", "Wczytuję model…");
    wrap.append(status);
    root.append(wrap);

    try {
      const module = await import("/resources-viewer.js");
      viewer = module.mountViewer(canvas, fileUrl(model));
      await viewer.ready;
      status.textContent = "Model gotowy.";
    } catch (error) {
      status.className = "error";
      status.textContent = "Nie udało się wczytać modelu.";
    }
  }

  window.CGFResources = {
    render(root, user, pathId) {
      if (!user) {
        renderGate(root);
        return;
      }
      if (!pathId) {
        renderList(root);
        return;
      }
      const mapId = mapIdFromPath(pathId);
      if (pathId === "maps" || mapId) {
        if (!mapId) {
          renderList(root);
          return;
        }
        renderMap(root, mapId);
        return;
      }
      const model = modelById(pathId);
      if (!model) {
        renderList(root);
        return;
      }
      renderModel(root, model);
    },
  };
})();
