(function () {
  const AUTH = window.CGF_AUTH || {};
  const API = ((AUTH.apiBase) || "/api").replace(/\/+$/, "");
  const MENU = [
    ["overview", "Przegląd"],
    ["users", "Użytkownicy"],
    ["maps", "Mapy"],
    ["models", "Modele"],
    ["credits", "Kredyty"],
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
    if (!response.ok) throw Object.assign(new Error(data.message || "Cognito odrzuciło żądanie."), { name: String(data.__type || "").split("#").pop() });
    return data;
  }

  function otpLink(secret, account) {
    const issuer = "Custom Games Factory";
    return "otpauth://totp/" + encodeURIComponent(issuer) + ":" + encodeURIComponent(account) + "?secret=" + secret + "&issuer=" + encodeURIComponent(issuer);
  }

  function mfaError(error) {
    if (["CodeMismatchException", "EnableSoftwareTokenMFAException", "ExpiredCodeException"].includes(error.name)) return "Zły kod. Poczekaj na następny w aplikacji i wpisz go.";
    if (error.name === "NotAuthorizedException") return "Sesja wygasła. Wyloguj się, zaloguj jeszcze raz i wróć tutaj.";
    if (/TooManyRequests|LimitExceeded|TooManyFailed/.test(error.name)) return "Za dużo prób. Odczekaj kilka minut.";
    return "Nie wyszło. Sprawdź internet i spróbuj jeszcze raz.";
  }

  function qrPicture(text) {
    if (typeof window.qrcode !== "function") return null;
    const code = window.qrcode(0, "M");
    code.addData(text);
    code.make();
    const picture = el("img", "admin-qr");
    picture.src = code.createDataURL(6, 24);
    picture.alt = "Kod QR do aplikacji z kodami";
    return picture;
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
      let screen = null;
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

      // The secret comes from Cognito straight to this page and is drawn here. It is never sent anywhere else.
      async function setupMfa() {
        main.innerHTML = "";
        main.append(el("h1", "", "Zabezpiecz panel"), el("p", "muted", "Panel wymaga kodu z telefonu (MFA). Ustawiasz to raz, zajmie to minutę."));
        let secret;
        try {
          secret = (await cognito("AssociateSoftwareToken", { AccessToken: accessToken() })).SecretCode;
        } catch (error) {
          main.append(el("p", "error", mfaError(error)));
          return;
        }
        const link = otpLink(secret, window.CGFApp.currentUser().email);
        const steps = el("ol", "admin-mfa");
        const scan = el("li");
        scan.append(el("p", "", "Zeskanuj ten kod aplikacją Google Authenticator, Microsoft Authenticator albo inną do kodów."));
        const picture = qrPicture(link);
        if (picture) scan.append(picture);
        const open = el("a", "", "Jesteś na telefonie? Dodaj konto jednym stuknięciem");
        open.href = link;
        const byHand = document.createElement("details");
        const copy = button("Kopiuj", async () => {
          try {
            await navigator.clipboard.writeText(secret);
            copy.textContent = "Skopiowane";
          } catch {
            copy.textContent = "Zaznacz i skopiuj ręcznie";
          }
        });
        byHand.append(el("summary", "", "Nie możesz zeskanować? Przepisz klucz"), el("p", "admin-secret", secret.replace(/(.{4})/g, "$1 ").trim()), copy);
        const phone = el("p");
        phone.append(open);
        scan.append(phone, byHand);

        const confirm = el("li");
        const label = el("label", "", "Wpisz 6 cyfr, które pokazuje aplikacja.");
        const form = document.createElement("form");
        const input = document.createElement("input");
        input.id = "admin-mfa-code";
        label.htmlFor = input.id;
        input.inputMode = "numeric";
        input.autocomplete = "one-time-code";
        input.placeholder = "123456";
        const go = el("button", "primary", "Włącz");
        go.type = "submit";
        const problem = el("p", "error", "");
        problem.setAttribute("role", "alert");
        let busy = false;
        form.addEventListener("submit", async (event) => {
          event.preventDefault();
          const code = input.value.replace(/\D/g, "");
          if (busy) return;
          if (code.length !== 6) {
            problem.textContent = "Kod ma 6 cyfr.";
            return;
          }
          busy = go.disabled = true;
          problem.textContent = "";
          try {
            await cognito("VerifySoftwareToken", { AccessToken: accessToken(), UserCode: code });
            await cognito("SetUserMFAPreference", { AccessToken: accessToken(), SoftwareTokenMfaSettings: { Enabled: true, PreferredMfa: true } });
          } catch (error) {
            busy = go.disabled = false;
            problem.textContent = mfaError(error);
            input.select();
            return;
          }
          // The API reads the setting from the account, so the panel opens without another login.
          load();
        });
        input.addEventListener("input", () => {
          if (input.value.replace(/\D/g, "").length === 6) form.requestSubmit();
        });
        form.append(input, go, problem);
        confirm.append(label, form);
        steps.append(scan, confirm);
        main.append(steps, el("p", "muted", "Od następnego logowania strona zapyta też o kod z aplikacji. Nie usuwaj z niej tego wpisu."));
        input.focus();
      }

      function showNav() {
        if (!nav.isConnected) shell.prepend(nav);
      }

      function leave() {
        if (screen) screen.stop();
        screen = null;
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
          } else if (view === "credits") {
            const [data, list] = await Promise.all([api("/admin/credits"), api("/admin/users")]);
            renderCredits(data.settings, list.users || []);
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
        const me = window.CGFApp.currentUser().sub;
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
          // The API does not let anybody give this group, so there is only the way back.
          if (user.groups.includes("admin") && user.username !== me) actions.append(button("Zdejmij admin", async () => {
            await api("/admin/users/" + encodeURIComponent(user.username) + "/group", { method: "POST", body: { group: "admin", enabled: false } });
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
        screen = renderHow(maps.filter((map) => map.listed));
      }

      // The agent writes on the admin's key, and players see a text only after the admin has saved it.
      function renderHow(maps) {
        const HOW_USD = 0.03;
        const path = (map) => "/admin/maps/" + encodeURIComponent(map.id) + "/how";
        const blocks = new Map();
        let timer = 0;
        let stopped = false;
        const problem = el("p", "error", "");
        problem.setAttribute("role", "alert");
        const all = button("", async () => {
          const missing = maps.filter((map) => blocks.get(map.id).missing());
          if (!window.confirm("Agent napisze instrukcje: " + missing.length + ". Zapłaci twój klucz API z Moich map, razem około " + (missing.length * HOW_USD).toFixed(2).replace(".", ",") + " USD.")) return;
          all.disabled = true;
          for (const map of missing) if (!(await act(map, { write: true }))) return;
        }, true);

        async function act(map, body) {
          problem.textContent = "";
          try {
            paint((await api(path(map), { method: "POST", body })).maps, map.id);
            return true;
          } catch (error) {
            problem.textContent = map.name + ": " + error.message;
            paint([]);
            return false;
          }
        }

        function block(map) {
          const part = el("section", "admin-how");
          const state = el("p", "muted");
          const text = el("textarea");
          text.rows = 7;
          text.maxLength = 1000;
          text.setAttribute("aria-label", "Jak grać: " + map.name);
          const save = button("Zapisz i pokaż graczom", () => act(map, { text: text.value }), true);
          const write = button("", () => {
            if (window.confirm("Agent napisze tekst na twoim kluczu API, około " + String(HOW_USD).replace(".", ",") + " USD. Obecny tekst zostanie, dopóki nie zapiszesz nowego.")) act(map, { write: true });
          });
          const row = el("div", "admin-how-row");
          row.append(save, write);
          part.append(el("h3", "", map.name), state, text, row);
          let how = map.how;
          let drawn = "";
          const checkSave = () => { save.disabled = how.status === "working" || !text.value.trim() || (text.value === how.text && !how.old); };
          text.addEventListener("input", checkSave);
          function draw(next, force) {
            const mark = JSON.stringify(next);
            // A look every few seconds must not wipe what the admin is typing.
            if (mark === drawn && !force) return;
            drawn = mark;
            how = next;
            text.value = how.draft || how.text;
            const working = how.status === "working";
            state.className = how.error ? "error" : "muted";
            state.textContent = working ? "Agent pisze…"
              : how.error ? how.error
              : how.draft ? "Nowy tekst od agenta, jeszcze niewidoczny dla graczy. Przeczytaj, popraw i zapisz. Koszt: " + how.usd.toFixed(3).replace(".", ",") + " USD."
              : !how.text ? "Ta mapa nie ma jeszcze instrukcji."
              : how.old ? "Gracze widzą ten tekst, ale mapa zmieniła się od czasu jego napisania." : "Gracze widzą ten tekst.";
            write.textContent = how.draft || how.text ? "Napisz od nowa" : "Napisz przez agenta";
            write.disabled = working;
            text.disabled = working;
            checkSave();
          }
          return { part, draw, working: () => how.status === "working", missing: () => !how.text && !how.draft && how.status !== "working" };
        }

        function paint(next, forced) {
          window.clearTimeout(timer);
          if (stopped) return;
          next.forEach((map) => { if (blocks.has(map.id)) blocks.get(map.id).draw(map.how, map.id === forced); });
          const count = maps.filter((map) => blocks.get(map.id).missing()).length;
          all.style.display = count ? "" : "none";
          all.disabled = false;
          all.textContent = "Napisz brakujące (" + count + ")";
          if (maps.some((map) => blocks.get(map.id).working())) timer = window.setTimeout(look, 3000);
        }

        async function look() {
          try {
            paint((await api("/admin/maps")).maps || []);
          } catch (error) {
            problem.textContent = error.message;
            if (!stopped) timer = window.setTimeout(look, 10000);
          }
        }

        main.append(el("h2", "", "Jak grać"), el("p", "muted", "Krótka instrukcja, którą gracz widzi na stronie mapy i w grze. Pisze ją agent na twoim kluczu z Moich map, a gracze zobaczą ją dopiero po zapisaniu."), all, problem);
        maps.forEach((map) => {
          blocks.set(map.id, block(map));
          main.append(blocks.get(map.id).part);
        });
        paint(maps);
        return { stop() { stopped = true; window.clearTimeout(timer); } };
      }

      function renderModels(first) {
        main.innerHTML = "";
        main.append(el("h1", "", "Modele 3D"));
        main.append(el("p", "muted", "Opis idzie do Tripo na kluczu fabryki. Gotowy model zostaje w naszej chmurze, a na oficjalną półkę trafia dopiero po publikacji."));
        screen = window.CGFModels.mount(main, { api, path: "/admin/models", admin: true, first });
      }

      function renderCredits(settings, users) {
        main.innerHTML = "";
        main.append(el("h1", "", "Kredyty"));
        const problem = el("p", "error", "");
        const act = async (work) => {
          problem.textContent = "";
          try {
            await work();
          } catch (error) {
            problem.textContent = error.message;
          }
        };

        main.append(el("h2", "", "Generowanie dla graczy"));
        const access = select("Kto może generować", [["off", "Wyłączone"], ["admin", "Tylko admin, do testów"], ["all", "Wszyscy gracze"]], settings.access);
        const price = document.createElement("input");
        price.type = "number";
        price.min = 1;
        price.value = settings.price;
        const saved = el("span", "muted", "");
        const settingsRow = el("div", "admin-key");
        settingsRow.append(access, field("Cena modelu w kredytach", price), button("Zapisz", () => act(async () => {
          saved.textContent = "";
          if (access.value() === "all" && !window.confirm("Generowanie zobaczą wszyscy zalogowani gracze. Włączyć?")) return;
          await api("/admin/credits", { method: "POST", body: { access: access.value(), price: Number(price.value) } });
          saved.textContent = "Zapisano";
        }), true), saved);
        main.append(settingsRow);

        main.append(el("h2", "", "Kredyty gracza"));
        main.append(el("p", "muted", "Kredyty testowe, bez płatności. Liczba z minusem odejmuje."));
        const who = select("Konto", users.map((user) => [user.username, user.email || user.username]), "");
        const amount = document.createElement("input");
        amount.type = "number";
        const note = document.createElement("input");
        note.maxLength = 100;
        const history = el("div");
        let key = crypto.randomUUID();
        const show = (credits) => history.replaceChildren(el("p", "", "Saldo: " + credits.balance), window.CGFModels.history(credits.entries));
        const open = () => act(async () => {
          history.replaceChildren();
          const name = who.value();
          const { credits } = await api("/admin/credits/" + encodeURIComponent(name));
          if (name === who.value()) show(credits);
        });
        who.addEventListener("change", open);
        const form = el("div", "admin-key");
        form.append(who, field("Liczba", amount), field("Powód", note), button("Dodaj", () => act(async () => {
          const { credits } = await api("/admin/credits/" + encodeURIComponent(who.value()), { method: "POST", body: { amount: Number(amount.value), note: note.value, key } });
          // A new key only after an answer, so a repeated click cannot add twice.
          key = crypto.randomUUID();
          amount.value = "";
          show(credits);
        }), true));
        main.append(form, problem, history);
        if (users.length) open();
      }

      function field(label, input) {
        const box = el("label", "admin-field", label);
        box.append(input);
        return box;
      }

      function select(label, options, value) {
        const input = document.createElement("select");
        options.forEach(([id, text]) => {
          const option = el("option", "", text);
          option.value = id;
          input.append(option);
        });
        if (value) input.value = value;
        const box = field(label, input);
        box.value = () => input.value;
        return box;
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
        renderSentry(keys.sentry || {});
      }

      // The address of Sentry is not a secret, it only lets errors in. It needs no new client.
      function renderSentry(state) {
        const said = el("p", "muted", "Do Sentry trafia treść błędu, miejsce w kodzie, wersja i rodzaj urządzenia. Bez adresów e-mail, nazw graczy, czatu i adresów IP.");
        const save = async (body, done) => {
          try {
            await api("/admin/keys", { method: "POST", body });
            done();
          } catch (error) {
            said.className = "error";
            said.textContent = error.message;
          }
        };
        const row = el("div", "admin-key");
        row.append(el("strong", "", "Sentry (błędy)"), el("span", "muted", state.set ? "włączone" : "wyłączone"));
        const input = document.createElement("input");
        input.placeholder = "Adres DSN: https://…@o123.ingest.de.sentry.io/456";
        input.autocomplete = "off";
        input.required = true;
        row.append(input, button("Zapisz", () => {
          if (input.reportValidity()) save({ name: "sentry", value: input.value }, load);
        }, true));
        if (state.set) {
          row.append(button("Wyślij próbny błąd", () => save({ name: "sentry-test" }, () => {
            said.className = "muted";
            said.textContent = "Wysłany. Za chwilę zobaczysz go w Sentry.";
          })), button("Wyłącz", () => save({ name: "sentry", value: "" }, load)));
          const link = el("a", "", "Otwórz Sentry");
          link.href = state.url;
          link.target = "_blank";
          link.rel = "noopener";
          row.append(link);
        }
        main.append(row, said);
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
