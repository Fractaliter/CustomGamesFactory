// The workplace of a signed-in player: one side menu for maps, characters, credits and the account.
(function () {
  const CLOSED_MAPS = "Tworzenie map z agentem jest jeszcze w testach. Dostaniesz je, gdy skończymy.";
  const CLOSED_MODELS = "Tworzenie postaci i modeli jest jeszcze w testach.";
  const ORDER_WAIT_MS = 2000;
  const ORDER_TRIES = 15;
  const SECTIONS = [
    ["studio", "/studio", "Start"],
    ["maps", "/editor", "Edytor map"],
    ["models", "/studio/models", "Postacie i modele"],
    ["credits", "/credits", "Kredyty"],
    ["account", "/account", "Konto"],
  ];

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function link(href, text, className) {
    const node = el("a", className || "", text);
    node.href = href;
    return node;
  }

  function button(text, className, action) {
    const node = el("button", className || "", text);
    node.type = "button";
    if (action) node.addEventListener("click", action);
    return node;
  }

  const api = (path, options) => window.CGFApp.api(path, options);
  const zloty = (amount) => (amount / 100).toFixed(2).replace(".", ",") + " zł";
  const count = (amount) => Number(amount).toLocaleString("pl-PL");

  // Puts the menu into the page and returns the place for the content.
  function shell(root, section) {
    document.body.classList.add("studio-mode");
    const nav = el("nav", "side-nav");
    nav.setAttribute("aria-label", "Studio");
    SECTIONS.forEach(([id, href, name]) => {
      const item = link(href, name, id === section ? "is-here" : "");
      if (id === section) item.setAttribute("aria-current", "page");
      nav.append(item);
    });
    const main = el("section", "side-main");
    const frame = el("div", "side-shell");
    frame.append(nav, main);
    root.replaceChildren(frame);
    return main;
  }

  function gate(root, text) {
    const panel = el("section", "panel");
    const go = (path) => () => {
      sessionStorage.setItem("cgf.afterAuth", window.location.pathname);
      window.CGFApp.startAuth(path);
    };
    panel.append(el("h1", "", "Studio"), el("p", "", text), button("Zaloguj", "primary", go("/oauth2/authorize")), button("Zarejestruj", "", go("/signup")));
    root.replaceChildren(panel);
  }

  function block(title, more) {
    const part = el("section", "side-block");
    const head = el("div", "side-head");
    head.append(el("h2", "", title));
    if (more) head.append(more);
    part.append(head);
    return part;
  }

  // One slow or closed part must not take the whole page with it.
  async function fill(part, work) {
    const wait = el("p", "muted", "Wczytuję…");
    part.append(wait);
    try {
      const nodes = await work();
      wait.replaceWith(...nodes);
    } catch (error) {
      wait.className = "error";
      wait.textContent = error.message;
    }
  }

  function renderStart(root, user) {
    const main = shell(root, "studio");
    const agent = window.CGFApp.mapAgentOn(user);
    main.append(el("h1", "", "Co dziś robimy?"));
    const choices = el("div", "start-choices");
    const choice = (href, art, name, text) => {
      const card = link(href, "", "start-choice");
      const image = el("img");
      image.src = art;
      image.alt = "";
      const words = el("span", "start-words");
      words.append(el("strong", "", name), el("span", "muted", text));
      card.append(image, words);
      return card;
    };
    choices.append(
      choice("/editor", "/art/card-rts.jpg", "Nowa mapa", agent ? "Opisz grę, a agent zbuduje teren i zasady." : "Zobacz oficjalne mapy. Tworzenie jest w testach."),
      // For now only the admin makes board games. The server checks it.
      ...(agent && user.groups && user.groups.includes("admin") ? [choice("/editor?start=board", "/art/card-board-warcaby.jpg", "Nowa planszówka", "Opisz grę, a agent poszuka zasad i zrobi stół.")] : []),
      choice("/studio/models", "/art/card-moba.jpg", "Nowa postać", "Opisz ją, a powstanie model 3D."),
    );
    main.append(choices);

    const maps = block("Ostatnie mapy", link("/editor", "Wszystkie"));
    main.append(maps);
    fill(maps, async () => {
      if (!agent) return [el("p", "muted", CLOSED_MAPS)];
      const list = (await api("/my-maps")).maps;
      return list.length ? [window.CGFMyMaps.cards(list.slice(0, 4))] : [el("p", "muted", "Nie masz jeszcze żadnej mapy. Zacznij od opisu, choćby jednym zdaniem.")];
    });

    const row = el("div", "start-row");
    const purse = block("Kredyty", link("/credits", "Historia i doładowanie"));
    fill(purse, async () => {
      const wallet = await api("/credits");
      return [el("p", "big-number", count(wallet.balance)), el("p", "muted", "Model 3D kosztuje " + count(wallet.modelPrice) + ".")];
    });
    const key = block("Klucz agenta", link("/account#klucz", "Zmień"));
    fill(key, async () => {
      if (!agent) return [el("p", "muted", CLOSED_MAPS)];
      const state = (await api("/agent/key")).key;
      return [el("p", "big-number", state.set ? "…" + state.last4 : "Brak"), el("p", "muted", state.set ? "Mapy powstają na twoim kluczu Claude." : "Bez klucza agent nie zrobi mapy.")];
    });
    row.append(purse, key);
    main.append(row);
  }

  async function renderModels(root) {
    const main = shell(root, "models");
    main.append(el("h1", "", "Postacie i modele"), el("p", "muted", "Opisz postać, budowlę albo przedmiot. Model widzisz tylko Ty."));
    const place = el("div", "side-block");
    main.append(place);
    await fill(place, async () => {
      const first = await api("/my-models");
      if (!first.enabled) return [el("p", "", CLOSED_MODELS)];
      const box = el("div", "resources-maker");
      place.append(box);
      window.CGFModels.mount(box, { api, path: "/my-models", first });
      return [];
    });
  }

  // Only the message from Stripe adds credits, so after the return the page waits for it.
  async function watchOrder(id, note, paint) {
    for (let attempt = 0; attempt < ORDER_TRIES; attempt += 1) {
      const wallet = await api("/credits?order=" + encodeURIComponent(id));
      if (!wallet.order) {
        note.remove();
        return;
      }
      if (wallet.order.status !== "open") {
        paint(wallet);
        const good = wallet.order.status === "paid";
        note.className = good ? "side-note is-good" : "side-note";
        note.textContent = good ? "Wpłata dotarła. Dodaliśmy " + count(wallet.order.credits) + " kredytów."
          : wallet.order.status === "refunded" ? "Ta wpłata została zwrócona." : "Sprawdzamy tę wpłatę. Odezwiemy się, jeśli będzie trzeba coś poprawić.";
        return;
      }
      note.textContent = "Czekamy na potwierdzenie wpłaty. To zwykle kilka sekund.";
      await new Promise((resolve) => setTimeout(resolve, ORDER_WAIT_MS));
      if (!note.isConnected) return;
    }
    note.textContent = "Potwierdzenie jeszcze nie przyszło. Możesz zamknąć stronę, kredyty dojdą same.";
  }

  async function renderCredits(root) {
    const main = shell(root, "credits");
    const problem = el("p", "error");
    problem.setAttribute("role", "alert");
    const body = el("div", "side-stack");
    const consent = window.CGFLegal.purchaseConsent();
    main.append(el("h1", "", "Kredyty"), body);

    function offer(item, best) {
      const card = el("div", best ? "offer is-best" : "offer");
      const buy = button("Kup za " + zloty(item.price), best ? "primary" : "", async () => {
        problem.textContent = "";
        if (!consent.box.checked) {
          problem.textContent = "Najpierw zaznacz zgodę na regulamin.";
          consent.box.focus();
          return;
        }
        body.querySelectorAll(".offer button").forEach((node) => { node.disabled = true; });
        try {
          window.location.assign((await api("/credits/checkout", { method: "POST", body: { package: item.id, agreed: true } })).url);
        } catch (error) {
          problem.textContent = error.message;
          body.querySelectorAll(".offer button").forEach((node) => { node.disabled = false; });
        }
      });
      card.append(el("strong", "big-number", count(item.credits)), el("span", "muted", "kredytów"));
      card.append(buy);
      return card;
    }

    function paint(wallet) {
      const purse = el("section", "purse");
      const have = el("div");
      const models = Math.max(0, Math.floor(wallet.balance / wallet.modelPrice));
      have.append(el("p", "muted", "Masz teraz"), el("p", "purse-number", count(wallet.balance)), el("p", "muted", "Model 3D kosztuje " + count(wallet.modelPrice) + ", więc starczy na: " + count(models) + "."));
      const use = el("ul", "purse-use");
      use.append(el("li", "", "Kredytami płacisz za postacie i modele 3D."), el("li", "", "Gdy model się nie uda, kredyty wracają same."), el("li", "", "Mapy robi agent na twoim kluczu Claude, bez kredytów."));
      purse.append(have, use);

      const top = block("Doładuj");
      if (wallet.open) {
        if (wallet.test) top.append(el("p", "side-note", "Tryb testowy. Widzi go tylko administrator, a karta 4242 4242 4242 4242 nic nie kosztuje."));
        const offers = el("div", "offers");
        // The best one gives the most credits for one grosz.
        const best = wallet.packages.reduce((a, b) => (b.credits / b.price > a.credits / a.price ? b : a));
        wallet.packages.forEach((item) => offers.append(offer(item, item === best && wallet.packages.length > 1)));
        top.append(consent.label, offers, problem, el("p", "muted", "Płatność prowadzi Stripe. Nie widzimy numeru karty ani danych z banku."));
      } else top.append(el("p", "muted", "Doładowania nie są jeszcze włączone."));

      const past = block("Historia");
      past.append(window.CGFModels.history(wallet.entries));
      body.replaceChildren(purse, top, past);
    }

    await fill(body, async () => {
      const order = new URLSearchParams(window.location.search).get("order");
      paint(await api("/credits"));
      if (order) {
        const note = el("p", "side-note", "Sprawdzam wpłatę…");
        note.setAttribute("role", "status");
        body.before(note);
        watchOrder(order, note, paint).catch((error) => { note.textContent = error.message; });
      }
      return [];
    });
  }

  function render(root, user, section) {
    if (!user) gate(root, "Mapy, postacie i kredyty są dostępne po zalogowaniu.");
    else if (section === "models") renderModels(root);
    else if (section === "credits") renderCredits(root);
    else renderStart(root, user);
  }

  window.CGFStudio = { CLOSED_MAPS, block, render, shell };
})();
