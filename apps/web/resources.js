(function () {
  const MODELS = [
    { id: "bonebeast", name: "Bonebeast", note: "Przyzwanie Noctisa", file: "bonebeast.glb" },
    { id: "noctis", name: "Noctis", note: "Grywalna postać", file: "noctis.glb" },
    { id: "aurelion", name: "Aurelion", note: "Grywalna postać", file: "aurelion.glb" },
    { id: "cyclops", name: "Cyklop", note: "Boss HeavenFall", file: "cyclops.glb" },
    { id: "seraphine", name: "Seraphine", note: "Grywalna postać", file: "seraphine.glb" },
  ];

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

  function renderGate(root) {
    stopViewer();
    document.body.classList.add("resources-mode");
    document.body.classList.remove("bnet-mode", "admin-mode");
    root.innerHTML = "";
    const panel = el("section", "panel resources-gate");
    panel.append(el("h1", "", "Zasoby"));
    panel.append(el("p", "", "Półka modeli fabryki jest dostępna po zalogowaniu."));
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

  function renderList(root) {
    stopViewer();
    document.body.classList.add("resources-mode");
    document.body.classList.remove("bnet-mode", "admin-mode");
    root.innerHTML = "";
    const wrap = el("section", "resources");
    wrap.append(el("h1", "", "Zasoby"));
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
    render(root, user, modelId) {
      if (!user) {
        renderGate(root);
        return;
      }
      if (!modelId) {
        renderList(root);
        return;
      }
      const model = modelById(modelId);
      if (!model) {
        renderList(root);
        return;
      }
      renderModel(root, model);
    },
  };
})();
