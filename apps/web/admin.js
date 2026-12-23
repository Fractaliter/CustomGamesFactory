(function () {
  const AUTH = window.CGF_AUTH || {};
  const API = ((AUTH.apiBase) || "/api").replace(/\/+$/, "");
  const MENU = [
    ["overview", "Przegląd"],
    ["users", "Użytkownicy"],
    ["maps", "Mapy"],
    ["models", "Modele"],
    ["rooms", "Pokoje"],
    ["keys", "Klucze"],
    ["audit", "Dziennik"],
  ];

  function token() {
    const user = window.CGFApp && window.CGFApp.currentUser && window.CGFApp.currentUser();
    return user && user.tokens && (user.tokens.id_token || user.tokens.access_token);
  }

  function accessToken() {
    const user = window.CGFApp && window.CGFApp.currentUser && window.CGFApp.currentUser();
    return user && user.tokens && user.tokens.access_token;
  }

  async function api(path, options) {
    const settings = options || {};
    const headers = { "content-type": "application/json" };
    const access = token();
    if (!access) throw Object.assign(new Error("Brak sesji."), { status: 401 });
    headers.authorization = "Bearer " + access;
    const response = await fetch(API + path, {
      method: settings.method || "GET",
      headers,
      body: settings.body ? JSON.stringify(settings.body) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error || "Żądanie nie wyszło.");
      error.status = response.status;
      error.mfaRequired = Boolean(data.mfaRequired);
      throw error;
    }
    return data;
  }

  async function cognito(target, payload) {
    const response = await fetch("https://cognito-idp." + AUTH.region + ".amazonaws.com/", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-amz-json-1.1",
        "X-Amz-Target": "AWSCognitoIdentityProviderService." + target,
      },
      body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || "Cognito odrzuciło żądanie.");
    return data;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function button(label, onClick, primary) {
    const node = el("button", primary ? "primary" : "", label);
    node.type = "button";
    node.addEventListener("click", onClick);
    return node;
  }

  window.CGFAdmin = {
    render(root) {
      document.body.classList.add("admin-mode");
      document.body.classList.remove("bnet-mode");
      root.innerHTML = "";
      const user = window.CGFApp && window.CGFApp.currentUser && window.CGFApp.currentUser();
      if (!user) {
        const gate = el("section", "admin-gate");
        gate.append(el("h1", "", "Panel fabryki"));
        gate.append(el("p", "muted", "Wejdź kontem z grupy admin. MFA jest obowiązkowe."));
        gate.append(button("Zaloguj", () => {
          sessionStorage.setItem("cgf.afterAuth", "/admin");
          window.CGFApp.startAuth("/oauth2/authorize");
        }, true));
        root.append(gate);
        return;
      }

      const shell = el("div", "admin-shell");
      const nav = el("nav", "admin-nav");
      const main = el("section", "admin-main");
      // The menu comes with the first answer of the server, so other players do not see what the panel has.
      shell.append(main);
      root.append(shell);

      let view = MENU.some(([id]) => "#" + id === window.location.hash) ? window.location.hash.slice(1) : "overview";
      let viewer = null;
      let timer = 0;
      MENU.forEach(([id, label]) => {
        const item = button(label, () => {
          view = id;
          paintNav();
          load();
        });
        item.dataset.view = id;
        nav.append(item);
      });

      function paintNav() {
        Array.from(nav.children).forEach((item) => {
          item.classList.toggle("active", item.dataset.view === view);
        });
      }

      function notice(text, isError) {
        main.innerHTML = "";
        main.append(el("p", isError ? "error" : "muted", text));
      }

      async function setupMfa() {
        main.innerHTML = "";
        main.append(el("h1", "", "Włącz MFA"));
        main.append(el("p", "muted", "Grupa admin wymaga aplikacji TOTP. Sekret pojawia się raz, przy konfiguracji."));
        try {
          const started = await cognito("AssociateSoftwareToken", { AccessToken: accessToken() });
          const secret = started.SecretCode || "";
          const box = el("p", "admin-secret", secret);
          main.append(el("p", "", "Dodaj konto w aplikacji i przepisz sekret:"));
          main.append(box);
          const input = document.createElement("input");
          input.placeholder = "Kod z aplikacji";
          input.autocomplete = "one-time-code";
          const go = button("Potwierdź", async () => {
            try {
              await cognito("VerifySoftwareToken", {
                AccessToken: accessToken(),
                UserCode: input.value.trim(),
              });
              await cognito("SetUserMFAPreference", {
                AccessToken: accessToken(),
                SoftwareTokenMfaSettings: { Enabled: true, PreferredMfa: true },
              });
              notice("MFA włączone. Wyloguj się i zaloguj ponownie.");
            } catch (error) {
              notice(error.message, true);
            }
          }, true);
          main.append(input, go);
        } catch (error) {
          notice(error.message, true);
        }
      }

      function showNav() {
        if (!nav.isConnected) shell.prepend(nav);
      }

      function leave() {
        clearTimeout(timer);
        if (viewer) viewer.dispose();
        viewer = null;
      }

      async function load() {
        leave();
        paintNav();
        notice("Wczytuję…");
        try {
          if (view === "overview") {
            const data = await api("/admin/overview");
            renderOverview(data.overview);
          } else if (view === "users") {
            const data = await api("/admin/users");
            renderUsers(data.users || []);
          } else if (view === "maps") {
            const data = await api("/admin/maps");
            renderMaps(data.maps || []);
          } else if (view === "models") {
            const data = await api("/admin/models");
            renderModels(data);
          } else if (view === "rooms") {
            const data = await api("/admin/rooms");
            renderRooms(data.rooms || []);
          } else if (view === "keys") {
            const data = await api("/admin/keys");
            renderKeys(data.keys || {});
          } else {
            const data = await api("/admin/audit");
            renderAudit(data.audit || []);
          }
          showNav();
        } catch (error) {
          if (error.mfaRequired || /MFA/i.test(error.message)) {
            setupMfa();
            return;
          }
          if (error.status !== 401 && error.status !== 403) showNav();
          notice(error.message, true);
        }
      }

      function renderOverview(overview) {
        main.innerHTML = "";
        main.append(el("h1", "", "Przegląd"));
        const grid = el("div", "admin-cards");
        [
          ["Użytkownicy", overview.users],
          ["Mapy na półce", overview.listedMaps + " / " + overview.maps],
          ["Pokoje", overview.rooms],
          ["Klucz Tripo", overview.keys.tripo.set ? "ustawiony" : "brak"],
          ["Klucz agentów", overview.keys["ai-agent"].set ? "ustawiony" : "brak"],
        ].forEach(([label, value]) => {
          const card = el("div", "admin-card");
          card.append(el("span", "muted", label), el("strong", "", String(value)));
          grid.append(card);
        });
        main.append(grid);
      }

      function renderUsers(users) {
        main.innerHTML = "";
        main.append(el("h1", "", "Użytkownicy"));
        const table = el("table", "admin-table");
        table.innerHTML = "<thead><tr><th>E-mail</th><th>Stan</th><th>MFA</th><th>Grupy</th><th></th></tr></thead>";
        const body = document.createElement("tbody");
        users.forEach((user) => {
          const row = document.createElement("tr");
          row.append(
            cell(user.email || user.username),
            cell(user.enabled ? user.status : "zablokowany"),
            cell(user.mfa ? "tak" : "nie"),
            cell((user.groups || []).join(", ") || "—"),
          );
          const actions = document.createElement("td");
          actions.append(button(user.enabled ? "Zablokuj" : "Odblokuj", async () => {
            await api("/admin/users/" + encodeURIComponent(user.username) + (user.enabled ? "/block" : "/unblock"), { method: "POST", body: {} });
            load();
          }));
          actions.append(button(user.groups.includes("admin") ? "Zdejmij admin" : "Nadaj admin", async () => {
            await api("/admin/users/" + encodeURIComponent(user.username) + "/group", {
              method: "POST",
              body: { group: "admin", enabled: !user.groups.includes("admin") },
            });
            load();
          }));
          actions.append(button("Wymuś MFA", async () => {
            await api("/admin/users/" + encodeURIComponent(user.username) + "/mfa", { method: "POST", body: {} });
            load();
          }));
          row.append(actions);
          body.append(row);
        });
        table.append(body);
        main.append(table);
      }

      function renderMaps(maps) {
        main.innerHTML = "";
        main.append(el("h1", "", "Półka oficjalna"));
        main.append(el("p", "muted", "Zdjęcie z półki nie kasuje paczki pod hashem."));
        const table = el("table", "admin-table");
        table.innerHTML = "<thead><tr><th>Mapa</th><th>Gracze</th><th>Półka</th><th>Hash</th><th></th></tr></thead>";
        const body = document.createElement("tbody");
        maps.forEach((map) => {
          const row = document.createElement("tr");
          row.append(cell(map.name), cell(String(map.players)), cell(map.listed ? "widoczna" : "zdjęta"), cell(map.hash));
          const actions = document.createElement("td");
          actions.append(button(map.listed ? "Zdejmij" : "Przywróć", async () => {
            await api("/admin/maps/" + encodeURIComponent(map.id) + (map.listed ? "/unpublish" : "/publish"), { method: "POST", body: {} });
            load();
          }));
          row.append(actions);
          body.append(row);
        });
        table.append(body);
        main.append(table);
      }

      // The list is painted again while something is being made, so the form keeps its text apart from it.
      function renderModels(first) {
        main.innerHTML = "";
        main.append(el("h1", "", "Modele 3D"));
        main.append(el("p", "muted", "Opis idzie do Tripo na kluczu fabryki. Gotowy model zostaje w naszej chmurze, a na oficjalną półkę trafia dopiero po publikacji."));

        const connection = el("div", "admin-key");
        const state = el("span", "muted", "");
        const check = button("Sprawdź połączenie z Tripo", () => act(async () => {
          paintCheck((await api("/admin/models/check", { method: "POST", body: {} })).check);
          schedule(2000);
        }));
        connection.append(check, state);

        const form = el("form", "admin-model-form");
        const prompt = document.createElement("textarea");
        prompt.placeholder = "Opisz model, np. kamienny golem z mchem na ramionach, stoi prosto, ręce lekko odsunięte";
        prompt.maxLength = 1024;
        prompt.rows = 4;
        prompt.required = true;
        prompt.setAttribute("aria-label", "Opis modelu");
        const name = document.createElement("input");
        name.placeholder = "Nazwa (opcjonalna)";
        name.maxLength = 48;
        name.setAttribute("aria-label", "Nazwa modelu");
        const faces = document.createElement("select");
        faces.setAttribute("aria-label", "Szczegółowość");
        [["20000", "do 20 000 trójkątów (bohater, boss)"], ["10000", "do 10 000 (jednostka)"], ["5000", "do 5 000 (tłum, ozdoba)"]].forEach(([value, label]) => {
          const option = document.createElement("option");
          option.value = value;
          option.textContent = label;
          faces.append(option);
        });
        const send = el("button", "primary", "Wygeneruj");
        send.type = "submit";
        form.append(prompt, name, faces, send, el("p", "muted", "Według cennika Tripo z grudnia 2026 jeden model kosztuje około 40 kredytów Tripo."));
        form.addEventListener("submit", (event) => {
          event.preventDefault();
          send.disabled = true;
          act(async () => {
            await api("/admin/models", { method: "POST", body: { prompt: prompt.value, name: name.value, faces: Number(faces.value) } });
            prompt.value = "";
            name.value = "";
            await refresh();
          }).finally(() => { send.disabled = false; });
        });

        const problem = el("p", "error", "");
        const detail = el("div", "admin-model-detail");
        const list = el("div", "admin-models");
        main.append(connection, form, problem, detail, list);
        let opened = "";
        const cards = new Map();

        async function act(work) {
          problem.textContent = "";
          try {
            await work();
          } catch (error) {
            problem.textContent = error.message;
          }
        }

        function schedule(delay) {
          clearTimeout(timer);
          timer = setTimeout(async () => {
            if (!main.contains(list)) return;
            try {
              await refresh();
            } catch (error) {
              problem.textContent = error.message;
              schedule(15000);
            }
          }, delay);
        }

        function paintCheck(item) {
          state.className = item && item.error ? "error" : "muted";
          state.textContent = !item ? "Nie sprawdzano" : item.waiting ? "Sprawdzam…"
            : item.ok ? "Działa. Saldo: " + item.balance + " kredytów Tripo (" + new Date(item.at).toLocaleString("pl-PL") + ")"
              : item.error || "Brak odpowiedzi. Spróbuj ponownie.";
        }

        async function refresh() {
          const data = await api("/admin/models");
          if (main.contains(list)) paint(data);
        }

        function paint(data) {
          paintCheck(data.check);
          const ids = new Set(data.models.map((model) => model.id));
          Array.from(cards.keys()).filter((id) => !ids.has(id)).forEach((id) => {
            cards.get(id).node.remove();
            cards.delete(id);
          });
          data.models.forEach((model, index) => {
            // Links to pictures change with every answer, so only a real change paints a card again.
            const mark = JSON.stringify({ ...model, previewUrl: "" });
            const old = cards.get(model.id);
            if (!old || old.mark !== mark) {
              const node = modelCard(model);
              if (old) old.node.replaceWith(node);
              cards.set(model.id, { mark, node });
            }
            const { node } = cards.get(model.id);
            if (list.children[index] !== node) list.insertBefore(node, list.children[index] || null);
          });
          if (data.models.some((model) => model.status === "working") || (data.check && data.check.waiting)) schedule(4000);
        }

        function modelCard(model) {
          const card = el("article", "admin-model");
          if (model.previewUrl) {
            const image = document.createElement("img");
            image.src = model.previewUrl;
            image.alt = model.name;
            card.append(image);
          }
          card.append(el("strong", "", model.name));
          const about = el("p", "muted", model.prompt);
          about.title = model.prompt;
          card.append(about);
          const post = (action) => act(async () => {
            await api("/admin/models/" + encodeURIComponent(model.id) + "/" + action, { method: "POST", body: {} });
            await refresh();
          });
          if (model.status === "working") {
            const bar = document.createElement("progress");
            bar.max = 100;
            bar.value = model.progress;
            card.append(bar, el("span", "muted", "Powstaje… " + model.progress + "%"));
            return card;
          }
          const actions = el("div", "admin-model-actions");
          if (model.status === "error") {
            card.append(el("span", "error", model.error));
            actions.append(button(model.paidRetry ? "Ponów (nowe zlecenie)" : "Ponów bez opłaty", () => post("retry"), true));
          } else {
            card.append(el("span", "muted", (model.bytes / 1048576).toFixed(1).replace(".", ",") + " MB · " + model.credits + " kredytów Tripo" + (model.listed ? " · na półce" : "")));
            actions.append(button("Obejrzyj", () => act(() => show(model.id))));
            actions.append(button(model.listed ? "Zdejmij z półki" : "Na półkę fabryki", () => post(model.listed ? "unpublish" : "publish"), !model.listed));
          }
          if (!model.listed) {
            actions.append(button("Usuń", () => {
              if (!window.confirm("Usunąć model „" + model.name + "”? Pliku nie da się odzyskać.")) return;
              if (opened === model.id) closeDetail();
              post("delete");
            }));
          }
          card.append(actions);
          return card;
        }

        function closeDetail() {
          opened = "";
          if (viewer) viewer.dispose();
          viewer = null;
          detail.replaceChildren();
        }

        async function show(id) {
          closeDetail();
          opened = id;
          const { model } = await api("/admin/models/" + encodeURIComponent(id));
          const module = await import("/resources-viewer.js");
          if (opened !== id || !main.contains(detail)) return;
          const canvas = document.createElement("canvas");
          canvas.className = "resources-canvas";
          canvas.setAttribute("aria-label", "Podgląd modelu " + model.name);
          const status = el("p", "muted", "Wczytuję model…");
          detail.append(el("h2", "", model.name), canvas, status, button("Zamknij podgląd", closeDetail));
          detail.scrollIntoView({ block: "start" });
          viewer = module.mountViewer(canvas, model.fileUrl);
          try {
            await viewer.ready;
            status.textContent = "Przeciągnij, żeby obrócić. Kółko przybliża.";
          } catch {
            status.className = "error";
            status.textContent = "Nie udało się wczytać modelu.";
          }
        }

        paint(first);
      }

      function renderRooms(rooms) {
        main.innerHTML = "";
        main.append(el("h1", "", "Pokoje"));
        if (!rooms.length) {
          main.append(el("p", "muted", "Nie ma otwartych pokoi."));
          return;
        }
        const table = el("table", "admin-table");
        table.innerHTML = "<thead><tr><th>Pokój</th><th>Mapa</th><th>Gracze</th><th>Stan</th><th></th></tr></thead>";
        const body = document.createElement("tbody");
        rooms.forEach((room) => {
          const row = document.createElement("tr");
          row.append(cell(room.name), cell(room.mapName), cell(room.players + "/" + room.slots), cell(room.status));
          const actions = document.createElement("td");
          actions.append(button("Zamknij", async () => {
            await api("/admin/rooms/" + encodeURIComponent(room.id) + "/close", { method: "POST", body: {} });
            load();
          }));
          row.append(actions);
          body.append(row);
        });
        table.append(body);
        main.append(table);
      }

      function renderKeys(keys) {
        main.innerHTML = "";
        main.append(el("h1", "", "Klucze"));
        main.append(el("p", "muted", "Zapis idzie do Secrets Manager. Przeglądarka nie dostaje zapisanej wartości."));
        [["tripo", "Tripo"], ["ai-agent", "Agenci AI"]].forEach(([id, label]) => {
          const row = el("div", "admin-key");
          const state = keys[id] && keys[id].set ? "ustawiony" : "brak";
          row.append(el("strong", "", label), el("span", "muted", state));
          const input = document.createElement("input");
          input.type = "password";
          input.placeholder = "Nowy klucz";
          input.autocomplete = "off";
          row.append(input, button("Zapisz", async () => {
            await api("/admin/keys", { method: "POST", body: { name: id, value: input.value } });
            input.value = "";
            load();
          }, true));
          main.append(row);
        });
      }

      function renderAudit(rows) {
        main.innerHTML = "";
        main.append(el("h1", "", "Dziennik"));
        if (!rows.length) {
          main.append(el("p", "muted", "Nie ma jeszcze wpisów."));
          return;
        }
        const table = el("table", "admin-table");
        table.innerHTML = "<thead><tr><th>Czas</th><th>Akcja</th><th>Cel</th><th>Kto</th></tr></thead>";
        const body = document.createElement("tbody");
        rows.forEach((item) => {
          const row = document.createElement("tr");
          const when = item.at ? new Date(item.at).toLocaleString("pl-PL") : "";
          row.append(cell(when), cell(item.action), cell(item.target), cell(item.actorSub));
          body.append(row);
        });
        table.append(body);
        main.append(table);
      }

      function cell(text) {
        const td = document.createElement("td");
        td.textContent = text;
        return td;
      }

      load();
    },
  };
})();
