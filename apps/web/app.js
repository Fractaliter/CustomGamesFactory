(function () {
  const AUTH = window.CGF_AUTH || {};
  const STORE = {
    verifier: "cgf.pkce.verifier",
    state: "cgf.pkce.state",
    tokens: "cgf.tokens",
    afterAuth: "cgf.afterAuth",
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
      return { email: claims.email || claims["cognito:username"] || "konto", sub: claims.sub, tokens };
    } catch {
      return null;
    }
  }

  async function startAuth(path) {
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
    window.location.assign(AUTH.domain + path + "?" + params.toString());
  }

  async function finishCallback() {
    const params = new URLSearchParams(window.location.search);
    const error = params.get("error");
    if (error) {
      renderError(params.get("error_description") || error);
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
    const next = sessionStorage.getItem(STORE.afterAuth);
    sessionStorage.removeItem(STORE.afterAuth);
    const allowed = next === "/admin" || next === "/resources" || (next && next.startsWith("/resources/"));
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
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || data.message || ("Serwer odrzucił żądanie (" + response.status + ")."));
    return data;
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
      nav.innerHTML = "";
      const email = document.createElement("span");
      email.className = "muted";
      email.textContent = user.email;
      const path = window.location.pathname.replace(/\/+$/, "") || "/";
      const channel = document.createElement("a");
      channel.href = "/lobby";
      channel.className = path === "/lobby" || path.startsWith("/play/") ? "button primary" : "button";
      channel.textContent = "Kanał";
      const resources = document.createElement("a");
      resources.href = "/resources";
      resources.className = path === "/resources" || path.startsWith("/resources/") ? "button primary" : "button";
      resources.textContent = "Zasoby";
      const client = document.createElement("button");
      client.type = "button";
      client.textContent = "Uruchom CGFClient";
      client.addEventListener("click", () => {
        if (window.CGFClient) window.CGFClient.launch();
      });
      const account = document.createElement("a");
      account.href = "/account";
      account.className = path === "/account" ? "button primary" : "button";
      account.textContent = "Konto";
      const out = document.createElement("button");
      out.type = "button";
      out.textContent = "Wyloguj";
      out.addEventListener("click", signOut);
      nav.append(email, channel, resources, client, account, out);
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
    nav.append(login, register);
  }

  function renderHome() {
    app.innerHTML = "";
    const logo = document.createElement("img");
    logo.className = "logo";
    logo.src = "/logo-rock.jpg";
    logo.alt = "Custom Games Factory";
    const note = document.createElement("p");
    note.className = "muted panel";
    note.textContent = currentUser()
      ? "Jesteś zalogowany. Kanał gier jest w stylu pokoju Battle.net."
      : "Przeglądanie landingu nie wymaga konta. Kanał gier otwiera się po zalogowaniu.";
    app.append(logo, note);
    if (currentUser()) {
      const enter = document.createElement("a");
      enter.href = "/lobby";
      enter.className = "button primary";
      enter.textContent = "Wejdź do kanału";
      app.append(enter);
      const launch = document.createElement("button");
      launch.type = "button";
      launch.className = "primary";
      launch.textContent = "Uruchom CGFClient";
      launch.addEventListener("click", () => {
        if (window.CGFClient) window.CGFClient.launch();
      });
      const install = document.createElement("a");
      install.href = "/klient";
      install.className = "button";
      install.textContent = "Instalacja klienta";
      app.append(launch, install);
    }
  }

  function renderClient() {
    app.innerHTML = "";
    const panel = document.createElement("div");
    panel.className = "panel";
    const title = document.createElement("h1");
    title.textContent = "CGFClient";
    const text = document.createElement("p");
    text.textContent = "Klient Windows liczy mecz. Upload i hosting map zostają na tej stronie. Po zalogowaniu przycisk uruchamia zainstalowany klient na tym samym koncie Cognito.";
    const steps = document.createElement("p");
    steps.className = "muted";
    steps.textContent = "Zainstaluj CGFClient-Setup.exe. Instalator nie wymaga administratora, rejestruje protokół cgfclient:// i kładzie klienta w %LOCALAPPDATA%\\CGFClient.";
    panel.append(title, text, steps);
    if (window.CGFClient && window.CGFClient.isPhone()) {
      const phone = document.createElement("p");
      phone.textContent = window.CGFClient.phoneMessage;
      panel.append(phone);
    } else {
      const download = document.createElement("a");
      download.href = "/download/CGFClient-Setup.exe";
      download.className = "button primary";
      download.textContent = "Pobierz CGFClient";
      panel.append(download);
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
    const channel = document.createElement("a");
    channel.href = "/lobby";
    channel.className = "button primary";
    channel.textContent = "Kanał gier";
    const out = document.createElement("button");
    out.type = "button";
    out.textContent = "Wyloguj";
    out.addEventListener("click", signOut);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Usuń konto";
    remove.addEventListener("click", deleteAccount);
    panel.append(title, email, nickLine, hint, form, channel, out, remove);
    app.append(panel);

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
    const email = user.email || "gracz";
    const name = email.split("@")[0];
    return name.slice(0, 16) || "gracz";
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
    panel.innerHTML = "<p class='muted'>Wczytuję pokój i mapę…</p>";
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
      const preview = document.createElement("img");
      preview.className = "play-preview";
      preview.src = map.previewUrl;
      preview.alt = map.name;
      const mapName = document.createElement("p");
      mapName.textContent = "Mapa: " + map.name;
      const view = document.createElement("p");
      view.textContent = "Widok: " + map.view + " · " + map.players + " graczy · " + map.bytes + " B";
      const hash = document.createElement("p");
      hash.className = "play-hash";
      hash.textContent = "Hash: " + map.hash;
      const status = document.createElement("p");
      status.textContent = lobby.status === "started"
        ? "Pokój wystartował. Uruchom CGFClient na tym samym koncie, żeby wejść do meczu."
        : "Pokój jeszcze nie wystartował. Wróć do lobby i ustaw gotowość.";
      const launch = document.createElement("button");
      launch.type = "button";
      launch.className = "primary";
      launch.textContent = "Uruchom CGFClient";
      launch.addEventListener("click", () => {
        if (window.CGFClient) window.CGFClient.launch(lobbyId);
      });
      const hint = document.createElement("p");
      hint.className = "muted";
      hint.textContent = "Token konta nie idzie w adresie. Mapa zostaje na tej stronie.";
      const manifest = document.createElement("a");
      manifest.href = map.previewUrl.replace(/preview\.png$/, "manifest.json");
      manifest.textContent = "Manifest paczki";
      const back = document.createElement("a");
      back.href = "/lobby";
      back.className = "button";
      back.textContent = "Wróć do kanału";
      panel.append(title, preview, mapName, view, hash, status, launch, hint, manifest, back);
      if (window.CGFClient) window.CGFClient.launch(lobbyId);
      const beat = setInterval(() => {
        fetch(api + "/lobbies/" + encodeURIComponent(lobbyId) + "/heartbeat", {
          method: "POST",
          headers: { authorization: "Bearer " + token, "content-type": "application/json" },
          body: "{}",
        }).catch(() => {});
      }, 30000);
      window.addEventListener("pagehide", () => clearInterval(beat), { once: true });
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
      gate.className = "bnet bnet-gate";
      const title = document.createElement("h1");
      title.className = "bnet-room-title";
      title.textContent = "Custom Games";
      const text = document.createElement("p");
      text.textContent = "Kanał gier jest dostępny po zalogowaniu.";
      const login = document.createElement("button");
      login.type = "button";
      login.className = "bnet-btn";
      login.textContent = "Zaloguj";
      login.addEventListener("click", () => startAuth("/oauth2/authorize"));
      const register = document.createElement("button");
      register.type = "button";
      register.className = "bnet-btn";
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
    if (!(path === "/resources" || path.startsWith("/resources/"))) {
      document.body.classList.remove("resources-mode");
    }
    if (path === "/callback") {
      app.innerHTML = "<p class='muted'>Kończę logowanie…</p>";
      finishCallback().catch(() => renderError("Logowanie nie powiodło się."));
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
    if (path === "/klient") {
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

  function renderAdmin() {
    document.body.classList.add("admin-mode");
    document.body.classList.remove("bnet-mode");
    if (!window.CGFAdmin) {
      renderError("Panel admina nie wstał.");
      return;
    }
    window.CGFAdmin.render(app);
  }

  window.CGFApp = { currentUser, startAuth };

  route();
})();
