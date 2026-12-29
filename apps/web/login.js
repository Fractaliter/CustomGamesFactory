// The Polish way into the account. The e-mail and the password are typed on the page of Amazon Cognito, which has no Polish,
// so this page says what the player will see there. docs/plan-logowania.md
(function () {
  const HELP = {
    login: ["Logowanie po angielsku", [
      ["Email address", "Twój adres e-mail"],
      ["Password", "hasło"],
      ["Sign in", "zaloguj"],
      ["Forgot your password?", "nie pamiętasz hasła, dostaniesz kod e-mailem"],
    ]],
    signup: ["Zakładanie konta po angielsku", [
      ["Email address", "Twój adres e-mail"],
      ["Password", "hasło: co najmniej 12 znaków, w tym mała litera, wielka litera i cyfra"],
      ["Confirm password", "to samo hasło jeszcze raz"],
      ["Sign up", "załóż konto. Potem wpisz kod, który przyjdzie e-mailem"],
    ]],
  };

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function button(text, className, action) {
    const node = el("button", className, text);
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  }

  function help([title, words]) {
    const box = el("details", "login-help");
    const list = el("dl");
    words.forEach(([word, meaning]) => {
      const name = el("dt", "", word);
      name.lang = "en";
      list.append(name, el("dd", "", meaning));
    });
    box.append(el("summary", "", title), list);
    return box;
  }

  // The look that Google asks for: its own sign on white.
  function withGoogle(open) {
    const node = button("", "google", () => open("/oauth2/authorize", "Google"));
    const sign = el("img");
    sign.src = "/google.svg";
    sign.alt = "";
    node.append(sign, el("span", "", "Wejdź przez Google"));
    return node;
  }

  // open(path, provider) leads to the page of Cognito, or through it straight to the provider. fresh: the player wants a new account.
  function render(app, { open, fresh, google }) {
    const panel = el("section", "panel seam login");
    const login = button("Wejdź e-mailem", fresh ? "" : "primary", () => open("/oauth2/authorize"));
    const signup = button("Załóż konto e-mailem", fresh ? "primary" : "", () => open("/signup"));
    // Who reads the site in English needs no help with the English page.
    const helped = !window.CGFLanguage || window.CGFLanguage.now === "pl";
    panel.append(
      el("h1", "", fresh ? "Załóż konto" : "Zaloguj się"),
      el("p", "muted", "Jedno konto na stronę i do CGFClient."),
      ...(google ? [withGoogle(open), el("p", "login-or", "albo")] : []),
      ...(fresh ? [signup, login] : [login, signup]),
      ...(helped ? [el("p", "muted", "E-mail i hasło wpiszesz na bezpiecznym ekranie Amazon Cognito. Jest po angielsku, więc tu masz podpowiedź:"), help(HELP.login), help(HELP.signup)] : []),
    );
    if (helped) panel.querySelectorAll("details")[fresh ? 1 : 0].open = true;
    const rules = el("p", "muted", "Zakładając konto, akceptujesz ");
    const link = (href, text) => Object.assign(el("a", "", text), { href });
    rules.append(link("/terms", "regulamin"), ". Co robimy z danymi, opisuje ", link("/privacy", "polityka prywatności"), ".");
    panel.append(rules);
    app.replaceChildren(panel);
  }

  window.CGFLogin = { render };
})();
