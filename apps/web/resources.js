(function () {
  const MODELS = [
    { id: "bonebeast", name: "Bonebeast", note: "Przyzwanie Noctisa", file: "bonebeast.glb" },
    { id: "noctis", name: "Noctis", note: "Grywalna postać", file: "noctis.glb" },
    { id: "aurelion", name: "Aurelion", note: "Grywalna postać", file: "aurelion.glb" },
    { id: "cyclops", name: "Cyklop", note: "Boss HeavenFall", file: "cyclops.glb" },
    { id: "seraphine", name: "Seraphine", note: "Grywalna postać", file: "seraphine.glb" },
  ];
  const SPRITES = [
    { id: "builder", name: "Chłop", note: "Budowniczy Castle Fight", file: "builder.png" },
    { id: "warrior", name: "Piechur", note: "Wojownik Castle Fight", file: "warrior.png" },
    { id: "archer", name: "Łucznik", note: "Strzelec Castle Fight", file: "archer.png" },
    { id: "castle", name: "Ratusz", note: "Zamek startu Castle Fight", file: "castle.png" },
  ];
  let viewer = null;
  let objectUrls = [];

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

  function revokeUrls() {
    objectUrls.forEach((url) => URL.revokeObjectURL(url));
    objectUrls = [];
  }

  function rememberUrl(url) {
    objectUrls.push(url);
    return url;
  }

  function modelById(id) {
    return MODELS.find((item) => item.id === id) || null;
  }

  function spriteById(id) {
    return SPRITES.find((item) => item.id === id) || null;
  }

  function fileUrl(model) {
    return "/models/" + model.file;
  }

  function spriteUrl(sprite) {
    return "/sprites/two-camps/" + sprite.file;
  }

  function mapIdFromPath(pathId) {
    if (!pathId) return "";
    if (pathId === "maps") return "";
    if (pathId.startsWith("maps/")) return decodeURIComponent(pathId.slice("maps/".length));
    return "";
  }

  function spriteIdFromPath(pathId) {
    if (!pathId) return "";
    if (pathId === "sprites") return "";
    if (pathId.startsWith("sprites/")) return decodeURIComponent(pathId.slice("sprites/".length));
    return "";
  }

  function uploadIdFromPath(pathId) {
    if (!pathId) return "";
    if (pathId === "uploads") return "";
    if (pathId.startsWith("uploads/")) return decodeURIComponent(pathId.slice("uploads/".length));
    return "";
  }

  function tokenOf(user) {
    return user && user.tokens && (user.tokens.id_token || user.tokens.access_token);
  }

  function apiBase() {
    return ((window.CGF_AUTH && window.CGF_AUTH.apiBase) || "/api").replace(/\/+$/, "");
  }

  async function apiJson(user, path, options) {
    const settings = options || {};
    const token = tokenOf(user);
    if (!token) throw new Error("Brak sesji.");
    const response = await fetch(apiBase() + path, {
      method: settings.method || "GET",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + token,
      },
      body: settings.body ? JSON.stringify(settings.body) : undefined,
    });
    const data = await response.json().catch(() => null);
    if (!data) throw new Error("Serwer zasobów nie odpowiedział.");
    if (!response.ok) throw new Error(data.error || data.message || ("Serwer odrzucił żądanie (" + response.status + ")."));
    return data;
  }

  async function apiFile(user, path) {
    const token = tokenOf(user);
    if (!token) throw new Error("Brak sesji.");
    const response = await fetch(apiBase() + path, {
      headers: { authorization: "Bearer " + token },
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || data.message || "Nie udało się pobrać zasobu.");
    }
    return response.blob();
  }

  async function loadMaps() {
    const response = await fetch("/api/maps");
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Nie udało się wczytać map.");
    return data.maps || [];
  }

  async function loadMap(id) {
    const response = await fetch("/api/maps/" + encodeURIComponent(id));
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

  function kindFromFile(file) {
    const name = String(file && file.name || "").toLowerCase();
    if (/\.(png|jpe?g|webp|gif)$/.test(name)) return "2d";
    if (/\.(glb|gltf)$/.test(name)) return "3d";
    return "";
  }

  function renderGate(root) {
    stopViewer();
    revokeUrls();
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

  function spriteCard(sprite) {
    const card = el("a", "resources-card resources-sprite-card");
    card.href = "/resources/sprites/" + sprite.id;
    const img = document.createElement("img");
    img.className = "resources-sprite";
    img.src = spriteUrl(sprite);
    img.alt = sprite.name;
    card.append(img);
    card.append(el("strong", "", sprite.name));
    card.append(el("span", "muted", sprite.note));
    return card;
  }

  async function renderList(root, user) {
    stopViewer();
    revokeUrls();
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
    wrap.append(el("h2", "", "Sprite'y mapy Dwa obozy"));
    wrap.append(el("p", "muted", "Sprite'y 2D, których mecz używa na mapie Dwa obozy."));
    const spriteGrid = el("div", "resources-grid resources-sprites");
    SPRITES.forEach((sprite) => spriteGrid.append(spriteCard(sprite)));
    wrap.append(spriteGrid);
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
    wrap.append(el("h2", "", "Moje zasoby"));
    wrap.append(el("p", "muted", "Wgraj własny obraz 2D albo model 3D. Widzisz je tylko Ty."));
    const uploadForm = el("form", "resources-upload");
    uploadForm.setAttribute("aria-label", "Wgraj własny zasób");
    const fileLabel = el("label", "", "Plik 2D albo 3D");
    fileLabel.htmlFor = "resource-file";
    const fileInput = document.createElement("input");
    fileInput.id = "resource-file";
    fileInput.name = "file";
    fileInput.type = "file";
    fileInput.accept = ".png,.jpg,.jpeg,.webp,.gif,.glb,.gltf,image/png,image/jpeg,image/webp,image/gif,model/gltf-binary,model/gltf+json";
    const nameLabel = el("label", "", "Nazwa");
    nameLabel.htmlFor = "resource-name";
    const nameInput = document.createElement("input");
    nameInput.id = "resource-name";
    nameInput.name = "name";
    nameInput.type = "text";
    nameInput.maxLength = 48;
    nameInput.placeholder = "Opcjonalna nazwa";
    const uploadBtn = el("button", "primary", "Wgraj");
    uploadBtn.type = "submit";
    const uploadStatus = el("p", "muted", "");
    uploadForm.append(fileLabel, fileInput, nameLabel, nameInput, uploadBtn, uploadStatus);
    wrap.append(uploadForm);
    const uploadGrid = el("div", "resources-grid resources-uploads");
    wrap.append(uploadGrid);
    root.append(wrap);

    try {
      const maps = await loadMaps();
      mapGrid.replaceChildren();
      if (!maps.length) {
        mapStatus.textContent = "Nie ma jeszcze oficjalnej mapy z hashem.";
      } else {
        mapStatus.textContent = "Oficjalne mapy z listy serwera.";
        maps.forEach((map) => {
          const card = el("a", "resources-card resources-map-card");
          card.href = "/resources/maps/" + encodeURIComponent(map.id);
          card.append(previewImage(map.previewUrl, map.name));
          card.append(el("strong", "", map.name));
          card.append(el("span", "muted", (map.players || "?") + " graczy · " + (map.view || "isometric")));
          mapGrid.append(card);
        });
      }
    } catch (error) {
      mapStatus.className = "error";
      mapStatus.textContent = error.message;
    }

    async function paintUploads() {
      uploadGrid.replaceChildren();
      try {
        const data = await apiJson(user, "/resources");
        const items = data.resources || [];
        if (!items.length) {
          uploadGrid.append(el("p", "muted", "Nie masz jeszcze własnych zasobów."));
          return;
        }
        for (const item of items) {
          const card = el("a", "resources-card resources-upload-card");
          card.href = "/resources/uploads/" + encodeURIComponent(item.id);
          if (item.kind === "2d") {
            try {
              const blob = await apiFile(user, "/resources/" + encodeURIComponent(item.id) + "/file");
              const img = document.createElement("img");
              img.className = "resources-sprite";
              img.src = rememberUrl(URL.createObjectURL(blob));
              img.alt = item.name;
              card.append(img);
            } catch {
              card.append(el("span", "muted", "Podgląd 2D"));
            }
          }
          card.append(el("strong", "", item.name));
          card.append(el("span", "muted", (item.kind === "3d" ? "Model 3D" : "Obraz 2D") + " · " + item.fileName));
          uploadGrid.append(card);
        }
      } catch (error) {
        uploadGrid.append(el("p", "error", error.message));
      }
    }

    uploadForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const file = fileInput.files && fileInput.files[0];
      if (!file) {
        uploadStatus.className = "error";
        uploadStatus.textContent = "Wybierz plik.";
        return;
      }
      const kind = kindFromFile(file);
      if (!kind) {
        uploadStatus.className = "error";
        uploadStatus.textContent = "Dozwolone są obrazy 2D i modele GLB albo glTF.";
        return;
      }
      uploadStatus.className = "muted";
      uploadStatus.textContent = "Wgrywam…";
      try {
        const created = await apiJson(user, "/resources", {
          method: "POST",
          body: {
            kind,
            fileName: file.name,
            bytes: file.size,
            name: nameInput.value.trim(),
            contentType: file.type,
          },
        });
        const put = await fetch(created.uploadUrl, {
          method: "PUT",
          headers: created.headers || { "content-type": file.type || "application/octet-stream" },
          body: file,
        });
        if (!put.ok) throw new Error("Magazyn odrzucił plik.");
        await apiJson(user, "/resources/" + encodeURIComponent(created.resource.id) + "/complete", {
          method: "POST",
          body: {},
        });
        fileInput.value = "";
        nameInput.value = "";
        uploadStatus.textContent = "Zapisano prywatny zasób.";
        await paintUploads();
      } catch (error) {
        uploadStatus.className = "error";
        uploadStatus.textContent = error.message;
      }
    });

    await paintUploads();
  }

  async function renderMap(root, mapId) {
    stopViewer();
    revokeUrls();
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

  function renderSprite(root, sprite) {
    stopViewer();
    revokeUrls();
    document.body.classList.add("resources-mode");
    document.body.classList.remove("bnet-mode", "admin-mode");
    root.innerHTML = "";
    const wrap = el("section", "resources");
    const back = el("a", "button", "Wróć do zasobów");
    back.href = "/resources";
    wrap.append(back);
    wrap.append(el("h1", "", sprite.name));
    wrap.append(el("p", "muted", sprite.note + ". Sprite 2D mapy Dwa obozy."));
    const img = document.createElement("img");
    img.className = "resources-sprite-hero";
    img.src = spriteUrl(sprite);
    img.alt = sprite.name;
    wrap.append(img);
    root.append(wrap);
  }

  async function renderModel(root, model) {
    stopViewer();
    revokeUrls();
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

  async function renderUpload(root, user, uploadId) {
    stopViewer();
    revokeUrls();
    document.body.classList.add("resources-mode");
    document.body.classList.remove("bnet-mode", "admin-mode");
    root.innerHTML = "";
    const wrap = el("section", "resources");
    const back = el("a", "button", "Wróć do zasobów");
    back.href = "/resources";
    wrap.append(back);
    wrap.append(el("p", "muted", "Wczytuję zasób…"));
    root.append(wrap);
    try {
      const data = await apiJson(user, "/resources/" + encodeURIComponent(uploadId));
      const item = data.resource;
      const blob = await apiFile(user, "/resources/" + encodeURIComponent(uploadId) + "/file");
      const url = rememberUrl(URL.createObjectURL(blob));
      wrap.replaceChildren();
      wrap.append(back);
      wrap.append(el("h1", "", item.name));
      wrap.append(el("p", "muted", (item.kind === "3d" ? "Prywatny model 3D." : "Prywatny obraz 2D.") + " " + item.fileName));
      if (item.kind === "2d") {
        const img = document.createElement("img");
        img.className = "resources-sprite-hero";
        img.src = url;
        img.alt = item.name;
        wrap.append(img);
      } else {
        const canvas = document.createElement("canvas");
        canvas.className = "resources-canvas";
        canvas.setAttribute("aria-label", "Podgląd modelu " + item.name);
        wrap.append(canvas);
        const status = el("p", "muted", "Wczytuję model…");
        wrap.append(status);
        try {
          const module = await import("/resources-viewer.js");
          viewer = module.mountViewer(canvas, url);
          await viewer.ready;
          status.textContent = "Model gotowy.";
        } catch {
          status.className = "error";
          status.textContent = "Nie udało się wczytać modelu.";
        }
      }
      const download = el("a", "button primary", "Pobierz");
      download.href = url;
      download.setAttribute("download", item.fileName);
      wrap.append(download);
    } catch (error) {
      wrap.replaceChildren();
      wrap.append(back);
      wrap.append(el("p", "error", error.message));
    }
  }

  window.CGFResources = {
    render(root, user, pathId) {
      if (!user) {
        renderGate(root);
        return;
      }
      if (!pathId) {
        renderList(root, user);
        return;
      }
      const mapId = mapIdFromPath(pathId);
      if (pathId === "maps" || mapId) {
        if (!mapId) {
          renderList(root, user);
          return;
        }
        renderMap(root, mapId);
        return;
      }
      const spriteId = spriteIdFromPath(pathId);
      if (pathId === "sprites" || spriteId) {
        if (!spriteId) {
          renderList(root, user);
          return;
        }
        const sprite = spriteById(spriteId);
        if (!sprite) {
          renderList(root, user);
          return;
        }
        renderSprite(root, sprite);
        return;
      }
      const uploadId = uploadIdFromPath(pathId);
      if (pathId === "uploads" || uploadId) {
        if (!uploadId) {
          renderList(root, user);
          return;
        }
        renderUpload(root, user, uploadId);
        return;
      }
      const model = modelById(pathId);
      if (!model) {
        renderList(root, user);
        return;
      }
      renderModel(root, model);
    },
  };
})();
