(function () {
  const AUTH = window.CGF_AUTH || {};
  const API = ((AUTH.apiBase) || "/api").replace(/\/+$/, "");
  // A group and its pages. The number of things that wait comes with the overview.
  const MENU = [
    ["", [["overview", "Przegląd"]]],
    ["Gracze", [["users", "Konta"], ["rooms", "Pokoje"], ["reports", "Zgłoszenia"]]],
    ["Treści", [["maps", "Oficjalne mapy"], ["how", "Instrukcje „Jak grać”"], ["models", "Modele 3D"]]],
    ["Pieniądze", [["payments", "Wpłaty i pakiety"], ["credits", "Kredyty graczy"]]],
    ["System", [["keys", "Klucze i usługi"], ["usage", "Zużycie AWS"], ["audit", "Dziennik"]]],
  ];
  const VIEWS = MENU.flatMap(([, items]) => items.map(([id]) => id));
  const ACTIONS = {
    "user.block": "Blokada konta", "user.unblock": "Odblokowanie konta", "user.group.add": "Dodanie do grupy", "user.group.remove": "Zdjęcie z grupy", "user.mfa": "Wymuszenie MFA",
    "map.publish": "Mapa na półkę", "map.unpublish": "Mapa z półki", "map.how.write": "Instrukcja od agenta", "map.how.save": "Zapis instrukcji",
    "room.close": "Zamknięcie pokoju", "report.close": "Zamknięcie zgłoszenia", "key.replace": "Zmiana klucza", "key.test": "Próba usługi",
    "credits.settings": "Ustawienia modeli", "credits.grant": "Zmiana kredytów", "payments.settings": "Ustawienia sprzedaży", "payments.mail": "Ponowne potwierdzenie zakupu",
  };
  const PAY_STATUS = { open: "Nieopłacona", paid: "Opłacona", refunded: "Zwrócona", check: "Do sprawdzenia", lost: "Przegrana reklamacja" };
  const ACCESS = [["off", "Wyłączone"], ["admin", "Tylko admin, do testów"], ["all", "Wszyscy gracze"]];
  const SERVERS = { match: "Mecze", tables: "Planszówki oficjalne", "player-tables": "Planszówki graczy" };
  const FUNCTIONS = { "customgamesfactory-lobby": "Strona i pokoje", "customgamesfactory-agent": "Agent", "customgamesfactory-models": "Modele 3D" };
  // The names from the bill. The others stay as AWS writes them.
  const SERVICES = {
    "Amazon Virtual Private Cloud": "Publiczne adresy IP", "Amazon Elastic Compute Cloud - Compute": "Serwery", "EC2 - Other": "Dyski i transfer serwerów",
    "Amazon Simple Storage Service": "Pliki (S3)", "Amazon DynamoDB": "Baza danych", "AWS Lambda": "Funkcje (Lambda)", "AWS Key Management Service": "Klucz szyfrujący",
    "AWS Secrets Manager": "Sejf na klucze", "Amazon Route 53": "Domeny", "Amazon CloudFront": "CDN strony", "AWS Cost Explorer": "Odczyt kosztów", "Tax": "Podatek",
  };
  const dollars = (amount) => amount.toLocaleString("pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " USD";
  const zloty = (amount) => (amount / 100).toLocaleString("pl-PL", { minimumFractionDigits: 2 }) + " zł";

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
      document.body.classList.add("admin-mode", "studio-mode");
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

      const shell = el("div", "side-shell");
      const nav = el("nav", "side-nav");
      nav.setAttribute("aria-label", "Panel admina");
      const main = el("section", "side-main admin-main");
      // The menu comes with the first answer of the server, so other players do not see what the panel has.
      shell.append(main);
      root.append(shell);

      const viewNow = () => (VIEWS.includes(window.location.hash.slice(1)) ? window.location.hash.slice(1) : "overview");
      let view = viewNow();
      let visit = 0;
      let screen = null;
      const links = new Map();
      MENU.forEach(([group, items]) => {
        if (group) nav.append(el("span", "side-group", group));
        items.forEach(([id, label]) => {
          const item = el("a", "", label);
          item.href = "#" + id;
          links.set(id, item);
          nav.append(item);
        });
      });
      // A link in the menu, in the overview and the Back button of the browser all work the same way.
      window.addEventListener("hashchange", () => {
        view = viewNow();
        load();
      });

      function paintNav() {
        links.forEach((item, id) => {
          item.classList.toggle("is-here", id === view);
          if (id === view) item.setAttribute("aria-current", "page");
          else item.removeAttribute("aria-current");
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
        visit += 1;
        const here = visit;
        // A slow answer must not cover the page the admin has opened in the meantime.
        const ask = async (...paths) => {
          const answers = await Promise.all(paths.map((path) => api(path)));
          return here === visit ? answers : null;
        };
        try {
          let got = null;
          if (view === "overview") {
            if ((got = await ask("/admin/overview"))) renderOverview(got[0].overview);
          } else if (view === "users") {
            if ((got = await ask("/admin/users"))) renderUsers(got[0].users || []);
          } else if (view === "maps") {
            if ((got = await ask("/admin/maps"))) renderMaps(got[0].maps || []);
          } else if (view === "how") {
            if ((got = await ask("/admin/maps"))) {
              main.innerHTML = "";
              screen = renderHow((got[0].maps || []).filter((map) => map.listed));
            }
          } else if (view === "models") {
            if ((got = await ask("/admin/models"))) renderModels(got[0]);
          } else if (view === "credits") {
            if ((got = await ask("/admin/credits", "/admin/users"))) renderCredits(got[0].settings, got[1].users || []);
          } else if (view === "payments") {
            if ((got = await ask("/admin/payments", "/admin/users"))) renderPayments(got[0], got[1].users || []);
          } else if (view === "rooms") {
            if ((got = await ask("/admin/rooms"))) renderRooms(got[0].rooms || []);
          } else if (view === "reports") {
            if ((got = await ask("/admin/reports"))) renderReports(got[0].reports || []);
          } else if (view === "keys") {
            if ((got = await ask("/admin/keys"))) renderKeys(got[0].keys || {});
          } else if (view === "usage") {
            if ((got = await ask("/admin/usage"))) renderUsage(got[0].usage);
          } else if ((got = await ask("/admin/audit"))) renderAudit(got[0].audit || []);
          showNav();
        } catch (error) {
          if (here !== visit) return;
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
        const todo = overview.todo || [];
        const wait = window.CGFStudio.block("Do zrobienia");
        if (!todo.length) wait.append(el("p", "side-note is-good", "Wszystko działa, nic nie czeka."));
        todo.forEach((item) => {
          const row = el("a", item.bad ? "todo is-bad" : "todo", item.text);
          row.href = "#" + item.view;
          wait.append(row);
        });

        const money = overview.money || { access: "off", count: 0, amount: 0 };
        const on = { off: "wyłączone", admin: "tylko admin", all: "dla wszystkich" };
        const grid = el("div", "stats");
        [
          ["users", "Konta", overview.users, ""],
          ["rooms", "Otwarte pokoje", overview.rooms, ""],
          ["maps", "Mapy na półce", overview.listedMaps, "z " + overview.maps],
          ["payments", "Wpłaty, 30 dni", zloty(money.amount), "Sprzedaż: " + on[money.access] + (money.mode === "test" ? ", klucz testowy" : "")],
          ["models", "Modele dla graczy", on[overview.models] || "—", ""],
        ].forEach(([target, label, value, note]) => {
          const card = el("a", "stat");
          card.href = "#" + target;
          card.append(el("span", "muted", label), el("strong", "big-number", String(value)));
          if (note) card.append(el("span", "muted", note));
          grid.append(card);
        });

        const last = window.CGFStudio.block("Ostatnie zmiany");
        const all = el("a", "", "Cały dziennik");
        all.href = "#audit";
        last.querySelector(".side-head").append(all);
        last.append(auditTable(overview.recent || []));
        const stack = el("div", "side-stack");
        stack.append(wait, grid, last);
        main.append(stack);
      }

      // Rows with a field above them that leaves only the matching ones.
      function searchable(label, heads, rows) {
        const box = el("div", "side-stack");
        const search = document.createElement("input");
        search.type = "search";
        search.placeholder = label;
        search.setAttribute("aria-label", label);
        const body = document.createElement("tbody");
        rows.forEach((row) => body.append(row));
        search.addEventListener("input", () => {
          const wanted = search.value.trim().toLocaleLowerCase("pl");
          rows.forEach((row) => { row.hidden = !row.textContent.toLocaleLowerCase("pl").includes(wanted); });
        });
        box.append(search, tableOf(heads, body));
        return box;
      }

      function tableOf(heads, body) {
        const table = el("table", "admin-table");
        const head = document.createElement("thead");
        const row = document.createElement("tr");
        heads.forEach((text) => row.append(el("th", "", text)));
        head.append(row);
        table.append(head, body);
        const scroll = el("div", "my-maps-scroll");
        scroll.append(table);
        return scroll;
      }

      function renderUsers(users) {
        main.innerHTML = "";
        main.append(el("h1", "", "Konta"));
        const me = window.CGFApp.currentUser().sub;
        const problem = el("p", "error", "");
        problem.setAttribute("role", "alert");
        const act = async (user, action, body) => {
          problem.textContent = "";
          try {
            await api("/admin/users/" + encodeURIComponent(user.username) + action, { method: "POST", body: body || {} });
            load();
          } catch (error) {
            problem.textContent = error.message;
          }
        };
        const rows = users.map((user) => {
          const row = document.createElement("tr");
          row.append(
            cell(user.email || user.username),
            cell(!user.enabled ? "Zablokowane" : user.status === "CONFIRMED" ? "Aktywne" : user.status === "EXTERNAL_PROVIDER" ? "Aktywne, wchodzi przez Google" : user.status === "UNCONFIRMED" ? "Bez potwierdzenia e-maila" : user.status),
            cell(user.mfa ? "tak" : "nie"),
            cell((user.groups || []).join(", ") || "—"),
          );
          const actions = document.createElement("td");
          if (user.username !== me) actions.append(button(user.enabled ? "Zablokuj" : "Odblokuj", () => {
            if (!user.enabled || window.confirm("Zablokować konto " + (user.email || user.username) + "? Gracz zostanie wylogowany.")) act(user, user.enabled ? "/block" : "/unblock");
          }));
          // The API does not let anybody give this group, so there is only the way back.
          if (user.groups.includes("admin") && user.username !== me) actions.append(button("Zdejmij admin", () => act(user, "/group", { group: "admin", enabled: false })));
          if (!user.mfa && user.status !== "EXTERNAL_PROVIDER") actions.append(button("Wymuś MFA", () => act(user, "/mfa")));
          row.append(actions);
          return row;
        });
        main.append(problem, searchable("Szukaj konta", ["E-mail", "Stan", "MFA", "Grupy", ""], rows));
      }

      function renderPayments(data, users) {
        main.innerHTML = "";
        main.append(el("h1", "", "Wpłaty i pakiety"));
        const names = new Map(users.map((user) => [user.username, user.email || user.username]));
        const problem = el("p", "error", "");
        problem.setAttribute("role", "alert");
        const stack = el("div", "side-stack");

        const sale = window.CGFStudio.block("Sprzedaż kredytów");
        if (!data.ready) {
          const note = el("p", "side-note", "Stripe nie jest podłączony. ");
          const go = el("a", "", "Wpisz klucze");
          go.href = "#keys";
          note.append(go);
          sale.append(note);
        } else if (data.mode === "test") sale.append(el("p", "side-note", "Klucz jest testowy. Zakup zobaczysz tylko Ty, a karta 4242 4242 4242 4242 nic nie kosztuje."));
        const checks = el("ul", "key-steps");
        for (const [good, yes, no] of [
          [data.ready, "Klucze Stripe są wpisane.", "Brakuje kluczy Stripe."],
          [data.mode === "live", "Klucz Stripe jest na żywo.", "Klucz Stripe jest testowy."],
          [data.mailReady, "Potwierdzenia zakupu dochodzą e-mailem.", "Poczta nie jest gotowa, więc potwierdzenia zakupu nie dojdą do graczy."],
          [data.settings.tax, "VAT jest naliczany.", "VAT nie jest naliczany."],
        ]) checks.append(el("li", good ? "" : "muted", (good ? "Gotowe: " : "Czeka: ") + (good ? yes : no)));
        const access = select("Kto może kupować", ACCESS, data.settings.access);
        const list = el("div", "pack-rows");
        const addRow = (item) => {
          const row = el("div", "pack-row");
          const credits = document.createElement("input");
          credits.type = "number";
          credits.min = 1;
          credits.value = item.credits;
          const price = document.createElement("input");
          price.inputMode = "decimal";
          price.value = item.price ? (item.price / 100).toFixed(2).replace(".", ",") : "";
          const each = el("span", "muted", "");
          const read = () => ({ credits: Number(credits.value), price: Math.round(Number(price.value.replace(",", ".")) * 100) });
          const count = () => {
            const { credits: amount, price: cost } = read();
            each.textContent = amount > 0 && cost > 0 ? "100 kredytów za " + zloty(Math.round(cost / amount * 100)) : "";
          };
          credits.addEventListener("input", count);
          price.addEventListener("input", count);
          count();
          row.read = read;
          row.append(field("Kredyty", credits), field("Cena w zł", price), each, button("Usuń", () => row.remove()));
          list.append(row);
        };
        data.settings.packages.forEach(addRow);
        const saved = el("span", "muted", "");
        const row = el("div", "admin-key");
        row.append(button("Dodaj pakiet", () => addRow({ credits: 500, price: 0 })), button("Zapisz", async () => {
          problem.textContent = saved.textContent = "";
          if (access.value() === "all" && !window.confirm("Kredyty kupią wszyscy gracze, za prawdziwe pieniądze. Włączyć?")) return;
          try {
            await api("/admin/payments", { method: "POST", body: { access: access.value(), tax: tax.checked, packages: Array.from(list.children, (item) => item.read()) } });
            saved.textContent = "Zapisano";
          } catch (error) {
            problem.textContent = error.message;
          }
        }, true), saved);
        const tax = document.createElement("input");
        tax.type = "checkbox";
        tax.checked = data.settings.tax === true;
        const taxRow = el("label", "legal-consent", "");
        taxRow.append(tax, el("span", "", "Naliczaj VAT przez Stripe Tax. Cena dla gracza się nie zmienia, VAT jest w niej zawarty."));
        sale.append(checks, access, list, taxRow, el("p", "muted", "Najpierw dodaj w panelu Stripe rejestrację VAT, w Tax → Registrations. Bez niej podatek wyniesie 0 zł."), row, problem);

        const past = window.CGFStudio.block("Wpłaty");
        if (!data.payments.length) past.append(el("p", "muted", "Nie ma jeszcze żadnej wpłaty."));
        else past.append(searchable("Szukaj wpłaty", ["Czas", "Konto", "Kredyty", "Kwota", "Stan"], data.payments.map((item) => {
          const line = document.createElement("tr");
          line.append(
            cell(new Date(item.paidAt || item.createdAt).toLocaleString("pl-PL")),
            cell(names.get(item.sub) || "konto usunięte"),
            cell(String(item.credits)),
            cell(zloty(item.amount) + (item.tax ? ", w tym VAT " + zloty(item.tax) : "") + (item.returned ? ", oddano " + zloty(item.returned) : "")),
            cell(PAY_STATUS[item.status] + (item.live ? "" : " (test)") + (item.disputed ? ", reklamacja w banku" : "")),
          );
          if (item.paidAt && !item.mailed) line.lastChild.append(" ", button("Wyślij potwierdzenie", async () => {
            problem.textContent = "";
            try {
              await api("/admin/payments", { method: "POST", body: { resend: item.id } });
              load();
            } catch (error) {
              problem.textContent = error.message;
              problem.scrollIntoView({ block: "center" });
            }
          }));
          if (item.disputed || item.status === "check" || item.status === "lost") line.className = "is-bad";
          return line;
        })));
        past.append(el("p", "muted", "Pieniądze oddajesz w panelu Stripe. Kredyty znikną wtedy z konta gracza same, tak samo po przegranej reklamacji. Gdy zwrot się nie uda, wrócą."));
        stack.append(sale, past);
        main.append(stack);
      }

      function renderMaps(maps) {
        main.innerHTML = "";
        main.append(el("h1", "", "Oficjalne mapy"));
        main.append(el("p", "muted", "Zdjęta mapa znika graczom, ale jej pliki zostają i można ją przywrócić."));
        const table = el("table", "admin-table");
        table.innerHTML = "<thead><tr><th>Mapa</th><th>Gracze</th><th>Półka</th><th>Instrukcja</th><th>Wersja</th><th></th></tr></thead>";
        const body = document.createElement("tbody");
        maps.forEach((map) => {
          const row = document.createElement("tr");
          row.append(cell(map.name), cell(String(map.players)), cell(map.listed ? "widoczna" : "zdjęta"), cell(!map.how.text ? "brak" : map.how.old ? "starsza niż mapa" : "jest"), cell(map.hash.slice(0, 8)));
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
          if (!window.confirm("Agent napisze instrukcje: " + missing.length + ". Zapłaci twój klucz Claude z zakładki Konto, razem około " + (missing.length * HOW_USD).toFixed(2).replace(".", ",") + " USD.")) return;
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
          part.append(el("h2", "", map.name), state, text, row);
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

        main.append(el("h1", "", "Instrukcje „Jak grać”"), el("p", "muted", "Krótka instrukcja, którą gracz widzi na stronie mapy i w grze. Pisze ją agent na twoim kluczu Claude z zakładki Konto, a gracze zobaczą ją dopiero po zapisaniu."), all, problem);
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
        main.append(el("h1", "", "Kredyty graczy"));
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
        const access = select("Kto może generować", ACCESS, settings.access);
        const price = document.createElement("input");
        price.type = "number";
        price.min = 1;
        price.value = settings.price;
        const daily = document.createElement("input");
        daily.type = "number";
        daily.min = 1;
        daily.value = settings.daily;
        const saved = el("span", "muted", "");
        const settingsRow = el("div", "admin-key");
        settingsRow.append(access, field("Cena modelu w kredytach", price), field("Dzienny limit wszystkich graczy, w kredytach Tripo", daily), button("Zapisz", () => act(async () => {
          saved.textContent = "";
          if (access.value() === "all" && !window.confirm("Generowanie zobaczą wszyscy zalogowani gracze. Włączyć?")) return;
          await api("/admin/credits", { method: "POST", body: { access: access.value(), price: Number(price.value), daily: Number(daily.value) } });
          saved.textContent = "Zapisano";
        }), true), saved);
        main.append(settingsRow);

        main.append(el("h2", "", "Kredyty gracza"));
        main.append(el("p", "muted", "Dopisujesz je bez wpłaty. Liczba z minusem odejmuje."));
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

      function renderReports(reports) {
        main.innerHTML = "";
        main.append(el("h1", "", "Zgłoszenia"), el("p", "muted", "Gracze wysyłają je z gry. Odpowiedz bez zwłoki: zablokuj konto (Konta), zdejmij mapę albo zamknij zgłoszenie, gdy jest niesłuszne."));
        if (!reports.length) return main.append(el("p", "muted", "Nie ma zgłoszeń."));
        const kinds = { chat: "Wiadomość", player: "Gracz", room: "Pokój", map: "Mapa" };
        const reasons = { insult: "Obrażanie", sex: "Treści seksualne", hate: "Nienawiść albo przemoc", cheat: "Oszukiwanie", spam: "Spam", other: "Inny powód" };
        const table = el("table", "admin-table");
        table.innerHTML = "<thead><tr><th>Kiedy</th><th>Co</th><th>Powód</th><th>Treść</th><th>Zgłasza</th><th></th></tr></thead>";
        const body = document.createElement("tbody");
        reports.forEach((item) => {
          const row = document.createElement("tr");
          const what = [kinds[item.kind], item.who, item.place, item.mapId].filter(Boolean).join(" · ");
          row.append(cell(new Date(item.at).toLocaleString("pl-PL")), cell(what), cell(reasons[item.reason] || item.reason), cell([item.text, item.note].filter(Boolean).join(" — ")), cell(item.by));
          const actions = document.createElement("td");
          if (item.open) actions.append(button("Zamknij", async () => {
            await api("/admin/reports/" + encodeURIComponent(item.id) + "/close", { method: "POST", body: {} });
            load();
          }));
          else actions.append(el("span", "muted", "Zamknięte"));
          row.append(actions);
          body.append(row);
        });
        table.append(body);
        main.append(table);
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
        main.append(el("h1", "", "Klucze i usługi"));
        main.append(el("p", "muted", "Zapisanego klucza nikt już nie odczyta na stronie, można go tylko zastąpić."));
        const problem = el("p", "error", "");
        problem.setAttribute("role", "alert");
        const keyRow = (box, id, label, hint) => {
          const row = el("div", "key-row");
          const set = Boolean(keys[id] && keys[id].set);
          const input = document.createElement("input");
          input.type = "password";
          input.placeholder = hint;
          input.autocomplete = "off";
          input.setAttribute("aria-label", label);
          row.append(el("strong", "", label), el("span", set ? "key-state is-set" : "key-state", set ? "ustawiony" : "brak"), input, button("Zapisz", async () => {
            problem.textContent = "";
            const value = input.value;
            input.value = "";
            try {
              await api("/admin/keys", { method: "POST", body: { name: id, value } });
              load();
            } catch (error) {
              problem.textContent = label + ": " + error.message;
              problem.scrollIntoView({ block: "center" });
            }
          }, true));
          box.append(row);
        };
        const stripe = window.CGFStudio.block("Stripe, płatności za kredyty");
        const address = window.location.origin + "/api/stripe/webhook";
        const steps = el("ol", "key-steps");
        steps.append(
          el("li", "", "W Stripe otwórz konto fabryki i na początek zostań w trybie testowym."),
          el("li", "", "Skopiuj tajny klucz (sk_test_…) do pierwszego pola."),
          el("li", "", "Dodaj webhook z adresem " + address + " i zdarzeniami: checkout.session.completed, checkout.session.async_payment_succeeded, charge.refunded, refund.updated, refund.failed, charge.dispute.created, charge.dispute.closed."),
          el("li", "", "Skopiuj jego sekret (whsec_…) do drugiego pola. Potem włącz sprzedaż w zakładce Wpłaty i pakiety."),
        );
        stripe.append(steps);
        keyRow(stripe, "stripe", "Tajny klucz", "sk_test_… albo sk_live_…");
        keyRow(stripe, "stripe-webhook", "Sekret webhooka", "whsec_…");
        const post = window.CGFStudio.block("Mailjet, potwierdzenia zakupu");
        post.append(el("p", "muted", "Wpisz oba klucze razem, z dwukropkiem: API key:Secret key. Domenę customgamesfactory.com dodaj w Mailjet jako nadawcę."));
        keyRow(post, "mailjet", "Klucz Mailjet", "API key:Secret key");
        const others = window.CGFStudio.block("Sztuczna inteligencja");
        keyRow(others, "tripo", "Tripo, modele 3D", "Nowy klucz");
        keyRow(others, "ai-agent", "Agenci AI", "Nowy klucz");
        others.append(el("p", "muted", "Edytor map używa osobnego klucza Claude, który każdy wpisuje na swoim koncie."));
        const errors = window.CGFStudio.block("Błędy");
        const stack = el("div", "side-stack");
        stack.append(problem, stripe, post, others, errors);
        main.append(stack);
        renderSentry(errors, keys.sentry || {});
      }

      // The address of Sentry is not a secret, it only lets errors in. It needs no new client.
      function renderSentry(box, state) {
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
        box.append(row, said);
      }

      function renderAudit(rows) {
        main.innerHTML = "";
        main.append(el("h1", "", "Dziennik"));
        main.append(auditTable(rows));
      }

      function renderUsage(usage) {
        main.innerHTML = "";
        main.append(el("h1", "", "Zużycie AWS"));
        const time = (at) => new Date(at).toLocaleString("pl-PL", { dateStyle: "short", timeStyle: "short" });
        const monthName = (month) => new Date(month + "-15").toLocaleDateString("pl-PL", { month: "long", year: "numeric" });
        const bad = (text) => el("p", "side-note", text);
        const closed = (part) => bad(part.problem === "access" ? "API nie ma jeszcze prawa do tych danych." : "Nie udało się tego odczytać. Spróbuj za chwilę.");
        const stats = (cards) => {
          const grid = el("div", "stats");
          cards.forEach(([label, value, note]) => {
            const card = el("div", "stat");
            card.append(el("span", "muted", label), el("strong", "big-number", value));
            if (note) card.append(el("span", "muted", note));
            grid.append(card);
          });
          return grid;
        };
        const table = (heads, rows) => {
          const body = document.createElement("tbody");
          rows.forEach((cells) => {
            const row = document.createElement("tr");
            if (cells.bad) row.className = "is-bad";
            row.append(...cells.map(cell));
            body.append(row);
          });
          return tableOf(heads, body);
        };

        const cost = window.CGFStudio.block("Koszt w tym miesiącu", button("Odśwież", load));
        if (usage.month.data) {
          const { actual, forecast, limit, updatedAt } = usage.month.data;
          if (actual > limit) cost.append(el("p", "error", "Limit miesiąca jest przekroczony."));
          else if (forecast > limit) cost.append(bad("Prognoza jest wyższa niż limit."));
          cost.append(stats([
            ["Do tej pory", dollars(actual), updatedAt ? "Stan z " + time(updatedAt) : ""],
            ["Prognoza na cały miesiąc", forecast === null ? "—" : dollars(forecast), forecast === null ? "AWS jeszcze jej nie podał" : ""],
            ["Limit", dollars(limit), "Wydano " + Math.round(actual / limit * 100) + "%"],
          ]));
        } else cost.append(closed(usage.month));
        cost.append(el("p", "muted", "To rachunek całego konta AWS, razem z projektem zrobpostep. AWS liczy koszty kilka razy dziennie, więc dzisiejsze pojawią się później."));

        const servers = window.CGFStudio.block("Serwery gier");
        const seen = usage.servers.data || [];
        if (usage.servers.problem) servers.append(closed(usage.servers));
        else if (!seen.length) servers.append(el("p", "muted", "Żaden serwer nie jest podłączony."));
        else {
          servers.append(table(["Serwer", "Stan", "Gry teraz", "Gracze", "Pamięć", "Działa od"], seen.map((server) => {
            const got = server.stats;
            const state = !server.on ? "Nie odpowiada" : server.open ? "Działa" : "Działa, bez nowych gier";
            const cells = [SERVERS[server.kind], state, ...(got ? [got.rooms + " z " + got.max, String(got.players), got.memoryMb + " MB", time(got.startedAt)] : ["—", "—", "—", "—"])];
            cells.bad = !server.on;
            return cells;
          })));
          if (seen.some((server) => server.on && !server.stats)) servers.append(el("p", "muted", "Kreski przy działającym serwerze oznaczają, że nie podaje on jeszcze liczb."));
          const desyncs = seen.reduce((sum, server) => sum + ((server.stats && server.stats.desyncs) || 0), 0);
          if (desyncs) servers.append(bad("Mecze, w których gracze widzieli co innego, od startu serwera: " + desyncs + "."));
        }

        const machine = window.CGFStudio.block("Maszyna z serwerami gier");
        const inside = (seen.find((server) => server.stats && server.stats.machine) || { stats: {} }).stats.machine;
        const cards = [];
        if (usage.metrics.data) {
          const { cpu, cpuMax, credits, failed } = usage.metrics.data.machine;
          const percent = (value) => (value === null ? "—" : value.toLocaleString("pl-PL", { maximumFractionDigits: 1 }) + "%");
          if (failed) machine.append(el("p", "error", "AWS zgłasza awarię maszyny."));
          cards.push(["Procesor", percent(cpu), "Najwięcej w 24 h: " + percent(cpuMax)], ["Zapas mocy procesora", credits === null ? "—" : String(Math.round(credits)), "Przy zerze maszyna zwalnia"]);
        } else machine.append(closed(usage.metrics));
        if (inside) {
          cards.push(["Wolna pamięć", inside.memoryFreeMb + " MB", "z " + inside.memoryMb + " MB"]);
          cards.push(["Wolny dysk", (inside.diskFreeMb / 1024).toLocaleString("pl-PL", { maximumFractionDigits: 1 }) + " GB", "z " + (inside.diskMb / 1024).toLocaleString("pl-PL", { maximumFractionDigits: 1 }) + " GB"]);
        }
        if (cards.length) machine.append(stats(cards));

        const calls = window.CGFStudio.block("Funkcje, ostatnie 24 godziny");
        if (usage.metrics.data) {
          calls.append(table(["Funkcja", "Wywołania", "Błędy"], usage.metrics.data.functions.map((item) => {
            const cells = [FUNCTIONS[item.name] || item.name, item.calls.toLocaleString("pl-PL"), item.errors.toLocaleString("pl-PL")];
            cells.bad = item.errors > 0;
            return cells;
          })));
        } else calls.append(closed(usage.metrics));

        const past = window.CGFStudio.block("Za co płacimy");
        if (usage.costs.data) {
          const [now, before] = usage.costs.data.months;
          if (now) {
            const names = [...new Set([now, before].filter(Boolean).flatMap((month) => month.services.map((item) => item.name)))];
            const of = (month, name) => { const item = month && month.services.find((one) => one.name === name); return item ? dollars(item.amount) : "—"; };
            past.append(table(["Usługa", monthName(now.month), ...(before ? [monthName(before.month)] : [])], names.map((name) => [SERVICES[name] || name, of(now, name), ...(before ? [of(before, name)] : [])])));
          }
          past.append(el("h3", "", "Ostatnie miesiące"), table(["Miesiąc", "Razem z podatkiem"], usage.costs.data.months.map((month) => [monthName(month.month), dollars(month.total)])));
          past.append(el("p", "muted", "Stan z " + time(usage.costs.data.at) + ". Ta część odświeża się raz na dobę, bo AWS bierze 0,01 USD za każde pytanie."));
        } else past.append(closed(usage.costs));

        const stack = el("div", "side-stack");
        stack.append(cost, servers, machine, calls, past);
        main.append(stack);
      }

      function auditTable(rows) {
        if (!rows.length) return el("p", "muted", "Nie ma jeszcze wpisów.");
        const body = document.createElement("tbody");
        rows.forEach((item) => {
          const row = document.createElement("tr");
          row.append(cell(item.at ? new Date(item.at).toLocaleString("pl-PL") : ""), cell(ACTIONS[item.action] || item.action), cell(item.target));
          body.append(row);
        });
        return tableOf(["Czas", "Zmiana", "Czego dotyczy"], body);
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
