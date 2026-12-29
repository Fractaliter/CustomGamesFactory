(function () {
  const AUTH = window.CGF_AUTH || {};
  const STORE = {
    verifier: "cgf.pkce.verifier",
    state: "cgf.pkce.state",
    tokens: "cgf.tokens",
    afterAuth: "cgf.afterAuth",
    joined: "cgf.joined",
  };

  // The answers of apps/api/signup.js.
  const REFUSED = {
    CGF_LINKED: "Połączyliśmy Google z Twoim kontem. Wejdź jeszcze raz.",
    CGF_ADMIN: "To konto wchodzi tylko e-mailem i hasłem.",
    CGF_BLOCKED: "To konto jest zablokowane.",
    CGF_UNVERIFIED: "Google nie potwierdza tego adresu e-mail. Wejdź e-mailem.",
  };

  const app = document.getElementById("app");
  const nav = document.getElementById("auth-nav");

  function ready() {
    return Boolean(AUTH.clientId && AUTH.domain);
  }

  function redirectUri() {
    return window.location.origin + "/callback";
  }

  function logoutUri() {
    return window.location.origin + "/";
  }

  function randomUrl(bytes) {
    const data = new Uint8Array(bytes);
    crypto.getRandomValues(data);
    return base64Url(data);
  }

  function base64Url(buffer) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    let text = "";
    bytes.forEach((b) => {
      text += String.fromCharCode(b);
    });
    return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  async function challenge(verifier) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
    return base64Url(digest);
  }

  function readTokens() {
    try {
      return JSON.parse(sessionStorage.getItem(STORE.tokens) || "null");
    } catch {
      return null;
    }
  }

  function writeTokens(tokens) {
    sessionStorage.setItem(STORE.tokens, JSON.stringify(tokens));
  }

  function clearSession() {
    sessionStorage.removeItem(STORE.tokens);
    sessionStorage.removeItem(STORE.verifier);
    sessionStorage.removeItem(STORE.state);
  }

  function decodeJwt(token) {
    const part = token.split(".")[1];
    const padded = part.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((part.length + 3) % 4);
    return JSON.parse(atob(padded));
  }

  function currentUser() {
    const tokens = readTokens();
    if (!tokens || !tokens.id_token) return null;
    try {
      const claims = decodeJwt(tokens.id_token);
      if (claims.exp && claims.exp * 1000 < Date.now()) return null;
      return { email: claims.email || claims["cognito:username"] || "konto", sub: claims.sub, groups: claims["cognito:groups"] || [], tokens };
    } catch {
      return null;
    }
  }

  // true: everyone, "admin": only that group, false: nobody.
  function mapAgentOn(user) {
    return AUTH.mapAgent === true || Boolean(AUTH.mapAgent && user && user.groups.includes(AUTH.mapAgent));
  }

  // Every button leads to our Polish page first, and that page to Cognito.
  function startAuth(path) {
    window.location.assign("/logowanie" + (path === "/signup" ? "?konto=nowe" : ""));
  }

  async function openCognito(path, provider) {
    if (!ready()) {
      renderError("Logowanie nie jest jeszcze skonfigurowane.");
      return;
    }
    const verifier = randomUrl(32);
    const state = randomUrl(16);
    sessionStorage.setItem(STORE.verifier, verifier);
    sessionStorage.setItem(STORE.state, state);
    const params = new URLSearchParams({
      client_id: AUTH.clientId,
      response_type: "code",
      scope: AUTH.scopes || "openid email profile",
      redirect_uri: redirectUri(),
      state,
      code_challenge: await challenge(verifier),
      code_challenge_method: "S256",
    });
    if (provider) params.set("identity_provider", provider);
    window.location.assign(AUTH.domain + path + "?" + params.toString());
  }

  async function finishCallback() {
    const params = new URLSearchParams(window.location.search);
    const error = params.get("error");
    if (error) {
      const text = params.get("error_description") || error;
      // The first entry with Google has just joined an account with a password. Now it opens, so the player does not have to click again.
      const ours = params.get("state") && params.get("state") === sessionStorage.getItem(STORE.state);
      if (/CGF_LINKED/.test(text) && ours && !sessionStorage.getItem(STORE.joined)) {
        sessionStorage.setItem(STORE.joined, "1");
        await openCognito("/oauth2/authorize", "Google");
        return;
      }
      const known = Object.keys(REFUSED).find((word) => text.includes(word));
      renderError(known ? REFUSED[known] : text);
      return;
    }
    const code = params.get("code");
    const state = params.get("state");
    const expected = sessionStorage.getItem(STORE.state);
    const verifier = sessionStorage.getItem(STORE.verifier);
    if (!code || !state || !expected || state !== expected || !verifier) {
      renderError("Powrót z logowania jest niekompletny albo obcy.");
      return;
    }
    const body = new URLSearchParams({
      grant_type: "authorization_code",
      client_id: AUTH.clientId,
      code,
      redirect_uri: redirectUri(),
      code_verifier: verifier,
    });
    const response = await fetch(AUTH.domain + "/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    if (!response.ok) {
      renderError("Nie udało się wymienić kodu na sesję.");
      return;
    }
    const tokens = await response.json();
    writeTokens(tokens);
    sessionStorage.removeItem(STORE.verifier);
    sessionStorage.removeItem(STORE.state);
    sessionStorage.removeItem(STORE.joined);
    const next = sessionStorage.getItem(STORE.afterAuth);
    sessionStorage.removeItem(STORE.afterAuth);
    const allowed = /^\/(admin|editor|resources|my-maps|studio|credits|account)(\/|$)/.test(next || "");
    window.location.replace(allowed ? next : "/lobby");
  }

  function signOut() {
    clearSession();
    if (!ready()) {
      window.location.replace("/");
      return;
    }
    const params = new URLSearchParams({
      client_id: AUTH.clientId,
      logout_uri: logoutUri(),
    });
    window.location.assign(AUTH.domain + "/logout?" + params.toString());
  }

  function apiBase() {
    return ((window.CGF_AUTH && window.CGF_AUTH.apiBase) || "/api").replace(/\/+$/, "");
  }

  function accessToken(user) {
    return user && user.tokens && (user.tokens.id_token || user.tokens.access_token);
  }

  async function api(path, options) {
    const settings = options || {};
    const user = currentUser();
    const headers = { "content-type": "application/json" };
    const token = accessToken(user);
    if (!token) throw new Error("Brak sesji.");
    headers.authorization = "Bearer " + token;
    const response = await fetch(apiBase() + path, {
      method: settings.method || "GET",
      headers,
      body: settings.body ? JSON.stringify(settings.body) : undefined,
    });
    // CloudFront replaces every 403 and 404 with the start page and status 200.
    if (response.ok && response.headers && /text\/html/.test(response.headers.get("content-type"))) throw new Error("Nie ma tego albo nie masz dostępu.");
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || data.message || ("Serwer odrzucił żądanie (" + response.status + ")."));
    return data;
  }

  // A private file of the player.
  async function file(path) {
    const response = await fetch(apiBase() + path, { headers: { authorization: "Bearer " + accessToken(currentUser()) } });
    if (!response.ok) throw new Error("Nie udało się pobrać pliku.");
    return response.blob();
  }

  async function deleteAccount() {
    const user = currentUser();
    if (!user) return;
    if (!window.confirm("Usunąć konto i adres e-mail z puli logowania?")) return;
    try {
      await api("/account/release", { method: "POST", body: {} });
    } catch {
      // Konto Cognito i tak ma zniknąć, nawet gdy nick nie da się zwolnić.
    }
    const response = await fetch("https://cognito-idp." + AUTH.region + ".amazonaws.com/", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-amz-json-1.1",
        "X-Amz-Target": "AWSCognitoIdentityProviderService.DeleteUser",
      },
      body: JSON.stringify({ AccessToken: user.tokens.access_token }),
    });
    if (!response.ok) {
      renderError("Nie udało się usunąć konta.");
      return;
    }
    signOut();
  }

  function renderNav() {
    const user = currentUser();
    if (user) {
      const path = window.location.pathname.replace(/\/+$/, "") || "/";
      const inside = (...roots) => roots.some((root) => path === root || path.startsWith(root + "/"));
      const tab = (href, text, here) => {
        const link = el("a", here ? "nav-link is-here" : "nav-link", text);
        link.href = href;
        if (here) link.setAttribute("aria-current", "page");
        return link;
      };
      const tabs = [
        tab("/lobby", "Kanał", inside("/lobby", "/play")),
        tab("/studio", "Studio", inside("/studio", "/editor", "/my-maps", "/credits")),
        tab("/resources", "Zasoby", inside("/resources")),
        tab("/download", "Pobierz", inside("/download")),
      ];
      // Only a shortcut. The server lets nobody else in and also asks for MFA.
      if (user.groups.includes("admin")) tabs.push(tab("/admin", "Admin", inside("/admin")));
      const account = tab("/account", user.email, inside("/account"));
      account.className += " nav-account";
      account.title = "Konto";
      const client = el("button", "primary", "Uruchom CGFClient");
      client.type = "button";
      client.addEventListener("click", () => {
        if (window.CGFClient) window.CGFClient.launch();
      });
      const out = el("button", "", "Wyloguj");
      out.type = "button";
      out.addEventListener("click", signOut);
      nav.replaceChildren(...tabs, client, account, out);
      return;
    }
    nav.innerHTML = "";
    const login = document.createElement("button");
    login.type = "button";
    login.textContent = "Zaloguj";
    login.addEventListener("click", () => startAuth("/oauth2/authorize"));
    const register = document.createElement("button");
    register.type = "button";
    register.className = "primary";
    register.textContent = "Zarejestruj";
    register.addEventListener("click", () => startAuth("/signup"));
    const download = document.createElement("a");
    download.href = "/download";
    download.className = "button";
    download.textContent = "Pobierz";
    nav.append(login, register, download);
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  // Download and launch buttons for Android, filled after the version check.
  function androidGame() {
    const actions = el("div", "client-gate-actions");
    window.CGFClient.androidActions().then((items) => actions.append(...items)).catch(() => {
      actions.append(el("p", "", "Nie można teraz sprawdzić wersji na Androida. Odśwież stronę."));
    });
    return [...window.CGFClient.androidLines.map((line) => el("p", "muted", line)), actions];
  }

  // Google and new players read here what this place is for. The same words without scripts are in index.html.
  function about() {
    const part = el("section", "home-about panel");
    const links = el("p", "muted");
    const privacy = el("a", "", "Polityka prywatności");
    privacy.href = "/privacy";
    const terms = el("a", "", "Regulamin");
    terms.href = "/terms";
    links.append(privacy, " · ", terms);
    const columns = el("div", "home-about-parts");
    [
      ["Gry", "Custom Games Factory to darmowa platforma z grami dla wielu graczy: strategie, MOBA, obrona wież i planszówki. Grasz z komputerem albo z ludźmi w programie CGFClient na Windows i Androidzie."],
      ["Własne mapy", "W Studiu tworzysz mapy, planszówki i modele 3D do gier. Pomaga w tym sztuczna inteligencja, która pracuje na opisie tekstowym. Nie przerabia zdjęć i nie służy do tworzenia wizerunków prawdziwych osób. Treści seksualne są zabronione."],
      ["Konto i dane", "Konto zapisuje Twój nick, mapy i wyniki. Jeśli wchodzisz przez Google, dostajemy tylko adres e-mail, informację, że jest potwierdzony, i numer konta Google. Używamy ich wyłącznie do logowania i nie przekazujemy ich sztucznej inteligencji."],
    ].forEach(([title, text]) => {
      const column = el("div");
      column.append(el("h3", "", title), el("p", "", text));
      columns.append(column);
    });
    part.append(el("h2", "", "Czym jest Custom Games Factory"), columns, links);
    return part;
  }

  function renderHome() {
    const android = Boolean(window.CGFClient && window.CGFClient.isAndroid());
    const user = currentUser();
    const home = el("div", "home");
    const hero = el("section", "home-hero");
    const logo = el("img", "logo");
    logo.src = "/logo-name.png";
    logo.alt = "Custom Games Factory";
    const enter = el("div", "panel seam home-enter");
    const launch = el("button", "primary", "Uruchom CGFClient");
    launch.type = "button";
    launch.addEventListener("click", () => {
      if (window.CGFClient) window.CGFClient.launch();
    });
    const more = el("div", "home-more");
    const install = el("a", "button", "Pobierz CGFClient");
    install.href = "/download";
    if (user) {
      const channel = el("a", "button", "Kanał");
      channel.href = "/lobby";
      more.append(...(android ? [channel] : [install, channel]));
    } else {
      const register = el("button", "", "Zarejestruj");
      register.type = "button";
      register.addEventListener("click", () => startAuth("/signup"));
      more.append(...(android ? [register] : [install, register]));
    }
    const now = el("p", "muted", "");
    if (android) {
      enter.append(el("h1", "", "Gra na Androida"), ...androidGame(), more, now);
    } else {
      enter.append(
        el("h1", "", "Wejdź do kuźni"),
        el("p", "muted", "Strategie, MOBA i wspólne Oblężenie: solo z komputerem, 1v1 albo 2v2. Do tego planszówki z komputerem albo z ludźmi. Grasz w CGFClient na Windows albo Androidzie, a konto jest to samo co tutaj."),
        launch,
        more,
        now,
      );
    }
    // On a phone the logo fills the first screen, so the buttons go above it.
    hero.append(...(android ? [enter, logo] : [logo, enter]));
    const modes = el("section", "modes");
    modes.setAttribute("aria-label", "Tryby gry");
    ((window.CGFLobby && window.CGFLobby.modes) || []).forEach((mode) => modes.append(window.CGFLobby.modeCard(mode)));
    home.append(hero, modes);
    if (window.CGFBoards) home.append(window.CGFBoards.section("home-boards"));
    const what = about();
    home.append(what);
    app.replaceChildren(home);
    if (window.CGFMapList) window.CGFMapList.loadPlayerMaps().then((maps) => {
      if (!maps.length) return;
      const made = el("section", "modes");
      made.setAttribute("aria-labelledby", "home-player-maps");
      const title = el("h2", "home-made", "Mapy graczy");
      title.id = "home-player-maps";
      made.append(title, ...maps.slice(0, 6).map((map) => window.CGFLobby.modeCard(window.CGFMapList.playerCard(map))));
      what.before(made);
    }).catch(() => {});
    fetch(apiBase() + "/lobbies").then((response) => (response.ok ? response.json() : Promise.reject())).then((data) => {
      const games = data.lobbies || [];
      now.textContent = games.length ? "Otwarte gry na kanale: " + games.length + "." : "Na kanale nie ma teraz otwartych gier.";
    }).catch(() => {});
  }

  function renderClient() {
    app.innerHTML = "";
    const panel = document.createElement("div");
    panel.className = "panel seam";
    const title = document.createElement("h1");
    title.textContent = "CGFClient";
    const steps = document.createElement("p");
    steps.className = "muted";
    steps.textContent = "Zainstaluj CGFClient-Setup.exe. Instalator nie wymaga administratora, rejestruje protokół cgfclient:// i kładzie klienta w %LOCALAPPDATA%\\CGFClient.";
    panel.append(title, steps);
    if (window.CGFClient && window.CGFClient.isAndroid()) {
      title.textContent = "Gra na Androida";
      steps.remove();
      panel.append(...androidGame());
    } else if (window.CGFClient && window.CGFClient.isPhone()) {
      const phone = document.createElement("p");
      phone.textContent = window.CGFClient.phoneMessage;
      panel.append(phone);
    } else {
      const download = document.createElement("a");
      download.href = "/download/CGFClient-Setup.exe";
      download.className = "button primary";
      download.textContent = "Pobierz CGFClient";
      panel.append(download);
      fetch("/download/client.json", { cache: "no-store" }).then((response) => response.json()).then((manifest) => {
        if (manifest && manifest.installer) download.href = manifest.installer;
      }).catch(() => {});
      if (currentUser() && window.CGFClient) {
        const launch = document.createElement("button");
        launch.type = "button";
        launch.className = "primary";
        launch.textContent = "Uruchom CGFClient";
        launch.addEventListener("click", () => window.CGFClient.launch());
        panel.append(launch);
      }
    }
    const home = document.createElement("a");
    home.href = "/";
    home.className = "button";
    home.textContent = "Wróć na start";
    panel.append(home);
    app.append(panel);
  }

  function renderAccount() {
    const user = currentUser();
    app.innerHTML = "";
    const panel = document.createElement("div");
    panel.className = "panel";
    if (!user) {
      panel.innerHTML = "<p>Ta strona jest dla zalogowanego konta.</p>";
      const login = document.createElement("button");
      login.type = "button";
      login.className = "primary";
      login.textContent = "Zaloguj";
      login.addEventListener("click", () => startAuth("/oauth2/authorize"));
      panel.append(login);
      app.append(panel);
      return;
    }
    const main = window.CGFStudio.shell(app, "account");
    const title = document.createElement("h1");
    title.textContent = "Konto";
    const email = document.createElement("p");
    email.textContent = user.email;
    const nickLine = document.createElement("p");
    nickLine.id = "account-nickname";
    nickLine.textContent = "Nick: wczytuję…";
    const hint = document.createElement("p");
    hint.className = "muted";
    hint.textContent = "Hasło zostaje w Amazon Cognito. Ta strona go nie widzi.";
    const form = document.createElement("form");
    form.className = "account-nick";
    form.setAttribute("aria-label", "Zmiana nicku");
    const label = document.createElement("label");
    label.htmlFor = "nickname-input";
    label.textContent = "Nowy nick";
    const input = document.createElement("input");
    input.id = "nickname-input";
    input.name = "nickname";
    input.type = "text";
    input.maxLength = 16;
    input.autocomplete = "nickname";
    input.placeholder = "3–16 znaków";
    const status = document.createElement("p");
    status.id = "nickname-status";
    status.className = "muted";
    const check = document.createElement("button");
    check.type = "button";
    check.textContent = "Sprawdź dostępność";
    const save = document.createElement("button");
    save.type = "submit";
    save.className = "primary";
    save.textContent = "Zapisz nick";
    form.append(label, input, check, save, status);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "danger";
    remove.textContent = "Usuń konto";
    remove.addEventListener("click", deleteAccount);
    const stack = el("div", "side-stack");
    const who = window.CGFStudio.block("Gracz");
    who.append(email, nickLine, form, hint);
    const end = window.CGFStudio.block("Usunięcie konta");
    end.append(el("p", "muted", "Znikają mapy, modele, kredyty i nick. Zostają tylko zapisy wpłat potrzebne do rozliczeń."), remove);
    stack.append(who, end);
    main.append(title, stack);
    if (mapAgentOn(user) && window.CGFMyMaps) {
      api("/agent/key").then(({ key }) => {
        end.before(window.CGFMyMaps.keyPanel(key, () => {}));
        if (window.location.hash === "#klucz") document.getElementById("klucz").scrollIntoView();
      }).catch(() => {});
    }

    function showNickname(name) {
      nickLine.textContent = "Nick: " + name;
      if (!input.value) input.value = name;
    }

    async function loadAccount() {
      try {
        const data = await api("/account");
        const nickname = data.account && data.account.nickname;
        if (nickname) showNickname(nickname);
        else nickLine.textContent = "Nick: brak";
      } catch (error) {
        nickLine.textContent = "Nick: " + fallbackNickname(user);
        status.className = "error";
        status.textContent = error.message;
      }
    }

    async function checkAvailability() {
      status.className = "muted";
      status.textContent = "Sprawdzam nick…";
      try {
        const data = await api("/account/nickname?nickname=" + encodeURIComponent(input.value.trim()));
        if (data.available) {
          status.textContent = "Nick " + data.nickname + " jest wolny.";
          return data;
        }
        status.className = "error";
        status.textContent = "Nick " + data.nickname + " jest zajęty.";
        return data;
      } catch (error) {
        status.className = "error";
        status.textContent = error.message;
        return null;
      }
    }

    check.addEventListener("click", () => {
      checkAvailability();
    });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const checked = await checkAvailability();
      if (!checked) return;
      if (!checked.available) return;
      status.className = "muted";
      status.textContent = "Zapisuję nick…";
      try {
        const saved = await api("/account/nickname", {
          method: "POST",
          body: { nickname: input.value.trim() },
        });
        input.value = saved.nickname;
        showNickname(saved.nickname);
        status.textContent = "Zapisano nick " + saved.nickname + ".";
      } catch (error) {
        status.className = "error";
        status.textContent = error.message;
      }
    });
    loadAccount();
  }

  function fallbackNickname(user) {
    // The same as defaultName in apps/api/account.js: nothing of the e-mail address.
    const mark = String(user.sub || "").replace(/[^a-z0-9]/gi, "").slice(0, 4);
    return mark ? "Gracz-" + mark : "Gracz";
  }

  function renderError(message) {
    app.innerHTML = "";
    const panel = document.createElement("div");
    panel.className = "panel";
    const text = document.createElement("p");
    text.className = "error";
    text.textContent = message;
    const home = document.createElement("a");
    home.href = "/";
    home.className = "button";
    home.textContent = "Wróć";
    panel.append(text, home);
    app.append(panel);
  }

  function renderPlay(lobbyId) {
    const user = currentUser();
    app.innerHTML = "";
    const panel = document.createElement("div");
    panel.className = "panel play-card";
    if (!user) {
      panel.innerHTML = "<p>Zaloguj się, żeby wejść do tej gry.</p>";
      const login = document.createElement("button");
      login.type = "button";
      login.className = "primary";
      login.textContent = "Zaloguj";
      login.addEventListener("click", () => startAuth("/oauth2/authorize"));
      panel.append(login);
      app.append(panel);
      return;
    }
    if (!lobbyId) {
      panel.innerHTML = "<p>Brak id pokoju.</p>";
      app.append(panel);
      return;
    }
    panel.innerHTML = "<p class='muted'>Wczytuję pokój…</p>";
    app.append(panel);
    const token = user.tokens.id_token || user.tokens.access_token;
    const api = ((window.CGF_AUTH && window.CGF_AUTH.apiBase) || "/api").replace(/\/+$/, "");
    fetch(api + "/lobbies/" + encodeURIComponent(lobbyId), {
      headers: { authorization: "Bearer " + token },
    }).then((response) => response.json().then((data) => ({ ok: response.ok, data }))).then(async (room) => {
      if (!room.ok) throw new Error(room.data.error || "Nie ma tego pokoju.");
      const lobby = room.data.lobby;
      const mapResponse = await fetch(api + "/maps/" + encodeURIComponent(lobby.mapId));
      const mapData = await mapResponse.json().catch(() => ({}));
      if (!mapResponse.ok) throw new Error(mapData.error || "Nie ma tej mapy.");
      const map = mapData.map;
      panel.innerHTML = "";
      const title = document.createElement("h1");
      title.textContent = lobby.name;
      const preview = (window.CGFMapPreview && window.CGFMapPreview.canRender(map.id))
        ? window.CGFMapPreview.create(map, "play-preview")
        : document.createElement("img");
      if (preview.tagName === "IMG") {
        preview.className = "play-preview";
        preview.src = map.previewUrl;
        preview.alt = map.name;
      }
      const mapName = document.createElement("p");
      mapName.textContent = "Mapa: " + map.name;
      const view = document.createElement("p");
      view.textContent = "Widok: " + map.view + " · " + map.players + " graczy · " + map.bytes + " B";
      const how = window.CGFMapList.howTo(map.how);
      const hash = document.createElement("p");
      hash.className = "play-hash";
      hash.textContent = "Hash: " + map.hash;
      const status = document.createElement("p");
      status.textContent = "Pokój prowadzi CGFClient. Uruchom klienta na tym samym koncie.";
      const launch = document.createElement("button");
      launch.type = "button";
      launch.className = "primary";
      launch.textContent = "Uruchom CGFClient";
      launch.addEventListener("click", () => {
        if (window.CGFClient) window.CGFClient.launch(lobbyId);
      });
      const back = document.createElement("a");
      back.href = "/lobby";
      back.className = "button";
      back.textContent = "Wróć do kanału";
      panel.append(title, preview, mapName, view, ...(how ? [how] : []), hash, status, launch, back);
      if (window.CGFClient) window.CGFClient.launch(lobbyId);
    }).catch((error) => {
      panel.innerHTML = "";
      const text = document.createElement("p");
      text.className = "error";
      text.textContent = error.message;
      const back = document.createElement("a");
      back.href = "/lobby";
      back.className = "button";
      back.textContent = "Wróć do kanału";
      panel.append(text, back);
    });
  }

  function renderLobby() {
    document.body.classList.add("bnet-mode");
    app.innerHTML = "";
    const user = currentUser();
    if (!user) {
      const gate = document.createElement("section");
      gate.className = "panel seam";
      const title = document.createElement("h1");
            title.textContent = "Custom Games";
      const text = document.createElement("p");
      text.textContent = "Podgląd kanału jest dostępny po zalogowaniu.";
      const login = document.createElement("button");
      login.type = "button";
      login.className = "primary";
      login.textContent = "Zaloguj";
      login.addEventListener("click", () => startAuth("/oauth2/authorize"));
      const register = document.createElement("button");
      register.type = "button";
            register.textContent = "Zarejestruj";
      register.addEventListener("click", () => startAuth("/signup"));
      gate.append(title, text, login, register);
      app.append(gate);
      return;
    }
    if (!window.CGFLobby) {
      renderError("Kanał gier nie wstał.");
      return;
    }
    window.CGFLobby.render(app, user);
  }

  function route() {
    renderNav();
    const path = window.location.pathname.replace(/\/+$/, "") || "/";
    document.body.classList.toggle("bnet-mode", path === "/lobby" || path.startsWith("/play/"));
    document.body.classList.toggle("resources-mode", path === "/resources" || path.startsWith("/resources/"));
    // The editor used to live here, and old links must keep working.
    if (path === "/my-maps" || path.startsWith("/my-maps/")) {
      window.location.replace("/editor" + path.slice("/my-maps".length));
      return;
    }
    if (window.CGFLegal.has(path)) {
      window.CGFLegal.render(app, path);
      return;
    }
    // The addresses from before 29 December 2026. Google, Cognito and old messages may still have them.
    if (path === "/regulamin" || path === "/prywatnosc") {
      window.location.replace(path === "/regulamin" ? "/terms" : "/privacy");
      return;
    }
    if (path === "/logowanie") {
      if (currentUser()) window.location.replace("/lobby");
      else window.CGFLogin.render(app, { open: openCognito, google: AUTH.google === true, fresh: new URLSearchParams(window.location.search).get("konto") === "nowe" });
      return;
    }
    if (path === "/callback") {
      app.innerHTML = "<p class='muted'>Kończę logowanie…</p>";
      finishCallback().catch(() => renderError("Logowanie nie powiodło się."));
      return;
    }
    if (path === "/boards" || path.startsWith("/boards/")) {
      window.CGFBoards.render(app, path.slice("/boards/".length));
      return;
    }
    if (path === "/studio" || path.startsWith("/studio/") || path === "/credits") {
      window.CGFStudio.render(app, currentUser(), path === "/credits" ? "credits" : path.slice("/studio/".length));
      return;
    }
    if (path === "/account") {
      renderAccount();
      return;
    }
    if (path === "/lobby") {
      renderLobby();
      return;
    }
    if (path.startsWith("/play/")) {
      renderPlay(path.slice("/play/".length));
      return;
    }
    if (path === "/admin") {
      renderAdmin();
      return;
    }
    if (path === "/resources" || path.startsWith("/resources/")) {
      renderResources(path === "/resources" ? "" : path.slice("/resources/".length));
      return;
    }
    if (path === "/editor" || path.startsWith("/editor/")) {
      renderEditor(path === "/editor" ? "" : path.slice("/editor/".length));
      return;
    }
    if (path === "/download" || path === "/klient") {
      if (path === "/klient") {
        window.history.replaceState({}, "", "/download");
      }
      renderClient();
      return;
    }
    renderHome();
  }

  function renderResources(modelId) {
    document.body.classList.add("resources-mode");
    document.body.classList.remove("bnet-mode", "admin-mode");
    if (!window.CGFResources) {
      renderError("Półka zasobów nie wstała.");
      return;
    }
    window.CGFResources.render(app, currentUser(), modelId);
  }

  function renderEditor(pathId) {
    if (!window.CGFEditor) {
      renderError("Edytor map nie wstał.");
      return;
    }
    window.CGFEditor.render(app, currentUser(), pathId);
  }

  function renderAdmin() {
    document.body.classList.add("admin-mode");
    document.body.classList.remove("bnet-mode");
    if (!window.CGFAdmin) {
      renderError("Panel admina nie wstał.");
      return;
    }
    window.CGFAdmin.render(app);
  }

  window.CGFApp = { api, currentUser, file, mapAgentOn, startAuth };

  route();
})();
