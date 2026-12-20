(function () {
  const packApi = window.CGFEditorPack;
  let objectUrls = [];

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function revokeUrls() {
    objectUrls.forEach((url) => URL.revokeObjectURL(url));
    objectUrls = [];
  }

  function rememberUrl(url) {
    objectUrls.push(url);
    return url;
  }

  function tokenOf(user) {
    return user && user.tokens && (user.tokens.id_token || user.tokens.access_token);
  }

  function apiBase() {
    return ((window.CGF_AUTH && window.CGF_AUTH.apiBase) || "/api").replace(/\/+$/, "");
  }

  async function apiJson(user, path) {
    const token = tokenOf(user);
    if (!token) throw new Error("Brak sesji.");
    const response = await fetch(apiBase() + path, {
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + token,
      },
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

  async function loadBytes(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error("Nie udało się wczytać " + url);
    return new Uint8Array(await response.arrayBuffer());
  }

  async function loadJson(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error("Nie udało się wczytać " + url);
    return response.json();
  }

  function spriteUrl(file) {
    return "/sprites/two-camps/" + file;
  }

  function defaultChoice(slot) {
    const official = packApi.OFFICIAL_SPRITES.find((item) => item.file === slot.file);
    return official ? "official:" + official.id : "official:" + packApi.OFFICIAL_SPRITES[0].id;
  }

  async function blobToPng(blob) {
    if (blob.type === "image/png") return new Uint8Array(await blob.arrayBuffer());
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bitmap, 0, 0);
    const png = await new Promise((resolve, reject) => {
      canvas.toBlob((out) => (out ? resolve(out) : reject(new Error("Nie udało się zapisać PNG."))), "image/png");
    });
    return new Uint8Array(await png.arrayBuffer());
  }

  async function loadPrivateSprites(user) {
    if (!user) return [];
    const data = await apiJson(user, "/resources");
    const items = (data.resources || []).filter((item) => item.kind === "2d");
    const sprites = [];
    for (const item of items) {
      try {
        const blob = await apiFile(user, "/resources/" + encodeURIComponent(item.id) + "/file");
        const bytes = await blobToPng(blob);
        sprites.push({
          id: item.id,
          name: item.name,
          bytes,
          url: rememberUrl(URL.createObjectURL(new Blob([bytes], { type: "image/png" }))),
        });
      } catch {
        // Skip a private file the owner cannot preview as a sprite.
      }
    }
    return sprites;
  }

  function choicePreview(choice, privateSprites) {
    if (choice.startsWith("private:")) {
      const id = choice.slice("private:".length);
      const found = privateSprites.find((item) => item.id === id);
      return found ? found.url : "";
    }
    const id = choice.slice("official:".length);
    const official = packApi.OFFICIAL_SPRITES.find((item) => item.id === id);
    return official ? spriteUrl(official.file) : "";
  }

  async function choiceBytes(choice, privateSprites) {
    if (choice.startsWith("private:")) {
      const id = choice.slice("private:".length);
      const found = privateSprites.find((item) => item.id === id);
      if (!found) throw new Error("Ten prywatny sprite nie należy do zalogowanego konta.");
      return found.bytes;
    }
    const id = choice.slice("official:".length);
    const official = packApi.OFFICIAL_SPRITES.find((item) => item.id === id);
    if (!official) throw new Error("Nie ma tego oficjalnego sprite'a.");
    return loadBytes(spriteUrl(official.file));
  }

  function fillSelect(select, privateSprites, current) {
    select.replaceChildren();
    const officialGroup = document.createElement("optgroup");
    officialGroup.label = "Oficjalne sprite'y Dwa obozy";
    packApi.OFFICIAL_SPRITES.forEach((sprite) => {
      const option = document.createElement("option");
      option.value = "official:" + sprite.id;
      option.textContent = sprite.name;
      officialGroup.append(option);
    });
    select.append(officialGroup);
    if (privateSprites.length) {
      const privateGroup = document.createElement("optgroup");
      privateGroup.label = "Moje wgrane obrazy";
      privateSprites.forEach((sprite) => {
        const option = document.createElement("option");
        option.value = "private:" + sprite.id;
        option.textContent = sprite.name;
        privateGroup.append(option);
      });
      select.append(privateGroup);
    }
    select.value = current;
  }

  function renderSlot(slot, choices, privateSprites) {
    const row = el("div", "editor-slot");
    row.dataset.slot = slot.id;
    const preview = document.createElement("img");
    preview.className = "editor-slot-preview";
    preview.alt = slot.name;
    preview.src = choicePreview(choices[slot.id], privateSprites);
    const meta = el("div", "editor-slot-meta");
    meta.append(el("strong", "", slot.name));
    meta.append(el("span", "muted", slot.group === "building" ? "Budynek" : "Mob"));
    const select = document.createElement("select");
    select.setAttribute("aria-label", "Sprite dla " + slot.name);
    fillSelect(select, privateSprites, choices[slot.id]);
    select.addEventListener("change", () => {
      choices[slot.id] = select.value;
      preview.src = choicePreview(select.value, privateSprites);
    });
    row.append(preview, meta, select);
    return row;
  }

  function renderGate(root) {
    revokeUrls();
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

  async function render(root, user) {
    if (!user) {
      renderGate(root);
      return;
    }
    revokeUrls();
    document.body.classList.add("editor-mode");
    document.body.classList.remove("bnet-mode", "admin-mode", "resources-mode");
    root.innerHTML = "";
    const wrap = el("section", "editor");
    wrap.append(el("h1", "", "Edytor map"));
    wrap.append(el("p", "muted", "Na razie składasz paczkę tylko dla trybu Castle Fight na mapie Dwa obozy. Wybierasz sprite budynku i moba, potem pobierasz paczkę."));
    const mode = el("p", "", "Tryb: Castle Fight · mapa: Dwa obozy");
    wrap.append(mode);
    wrap.append(el("p", "muted", "Lista prywatnych sprite'ów pokazuje tylko Twoje wgrane obrazy 2D."));

    const status = el("p", "muted", "Wczytuję katalog sprite'ów…");
    wrap.append(status);
    root.append(wrap);

    const choices = {};
    packApi.SLOTS.forEach((slot) => {
      choices[slot.id] = defaultChoice(slot);
    });

    let privateSprites = [];
    try {
      privateSprites = await loadPrivateSprites(user);
    } catch (error) {
      wrap.append(el("p", "error", error.message));
    }

    wrap.append(el("h2", "", "Budynki"));
    const buildings = el("div", "editor-slots");
    packApi.SLOTS.filter((slot) => slot.group === "building").forEach((slot) => {
      buildings.append(renderSlot(slot, choices, privateSprites));
    });
    wrap.append(buildings);
    wrap.append(el("h2", "", "Moby"));
    const units = el("div", "editor-slots");
    packApi.SLOTS.filter((slot) => slot.group === "unit").forEach((slot) => {
      units.append(renderSlot(slot, choices, privateSprites));
    });
    wrap.append(units);

    const build = el("button", "primary", "Złóż paczkę");
    build.type = "button";
    const result = el("div", "editor-result");
    wrap.append(build, result);
    status.textContent = privateSprites.length
      ? "Katalog gotowy. Oficjalne sprite'y i Twoje obrazy 2D."
      : "Katalog gotowy. Oficjalne sprite'y mapy Dwa obozy.";

    build.addEventListener("click", async () => {
      result.replaceChildren();
      status.className = "muted";
      status.textContent = "Składam paczkę…";
      try {
        const textures = {};
        for (const slot of packApi.SLOTS) {
          textures[slot.id] = await choiceBytes(choices[slot.id], privateSprites);
        }
        const built = await packApi.buildPack({
          catalog: await loadJson("/editor-data/castle-fight-catalog.json"),
          logic: await loadJson("/editor-data/castle-fight-logic.json"),
          paths: await loadJson("/editor-data/castle-fight-paths.json"),
          mapBytes: await loadBytes("/editor-data/two-camps-map.json"),
          preview: await loadBytes("/editor-data/two-camps-preview.png"),
          wand: await loadBytes("/sprites/two-camps/wand.png"),
          textures,
          author: user && user.email ? String(user.email).split("@")[0] : "Custom Games Factory",
        });
        const blob = new Blob([built.zip], { type: "application/zip" });
        const url = rememberUrl(URL.createObjectURL(blob));
        const download = el("a", "button primary", "Pobierz paczkę");
        download.href = url;
        download.setAttribute("download", "two-camps.gpack");
        result.append(el("p", "", "Paczka Dwa obozy jest gotowa."));
        result.append(el("p", "muted editor-hash", "Hash: " + built.hash));
        result.append(download);
        status.textContent = "Paczka złożona. Plik zostaje u Ciebie, półka oficjalna się nie zmienia.";
      } catch (error) {
        status.className = "error";
        status.textContent = error.message;
      }
    });
  }

  window.CGFEditor = { render };
})();
