(function () {
  const AUTH = window.CGF_AUTH || {};
  const STORE = {
    verifier: "cgf.pkce.verifier",
    state: "cgf.pkce.state",
    tokens: "cgf.tokens",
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
    window.location.replace("/lobby");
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

  async function deleteAccount() {
    const user = currentUser();
    if (!user) return;
    if (!window.confirm("Usunąć konto i adres e-mail z puli logowania?")) return;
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
      const channel = document.createElement("a");
      channel.href = "/lobby";
      channel.className = "button primary";
      channel.textContent = "Kanał";
      const account = document.createElement("a");
      account.href = "/account";
      account.className = "button";
      account.textContent = "Konto";
      const out = document.createElement("button");
      out.type = "button";
      out.textContent = "Wyloguj";
      out.addEventListener("click", signOut);
      nav.append(email, channel, account, out);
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
    }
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
    const hint = document.createElement("p");
    hint.className = "muted";
    hint.textContent = "Hasło zostaje w Amazon Cognito. Ta strona go nie widzi.";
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
    panel.append(title, email, hint, channel, out, remove);
    app.append(panel);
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
    document.body.classList.toggle("bnet-mode", path === "/lobby");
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
    renderHome();
  }

  route();
})();
