(function () {
  const POLL_MS = 2500;
  const DIFFICULTY = { easy: "Łatwa", medium: "Średnia", hard: "Trudna" };
  const MODEL = { "claude-opus-5-6": "Opus 5.6, dokładniejszy", "claude-sonnet-5-6": "Sonnet 5.6, tańszy" };
  const KIND = { td: "Tower Defense", script: "Gra z własnymi zasadami" };
  const ROLE = {
    melee: "wręcz", ranged: "strzelec", boss: "wódz", tower: "wieża", wave: "potwór z fali", army: "wojsko", worker: "robotnik", start: "baza", supply: "zaopatrzenie",
    producer: "szkoli wojsko", production: "przyzywa wojsko", caster: "czarodziej", holy: "święty", air: "lata", siege: "oblężnik",
  };
  const EXAMPLE = {
    td: "Na przykład: bagno pełne pająków, dużo wody, na końcu wielka pajęcza królowa",
    script: "Na przykład: moja wersja Legion TD, w której stawiamy strażników, a co trzy fale przychodzi wódz",
  };
  const STATUS = { working: "Agent pracuje", ready: "Szkic", error: "Zatrzymane" };
  const WHO = { player: "Ty", agent: "Agent", bot: "Bot", map: "Nowa wersja", problem: "Problem" };
  const TILE = { g: "#3e6e34", p: "#c4a36a", f: "#1c4020", w: "#244878" };
  let visit = 0;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function button(text, className, action) {
    const node = el("button", className, text);
    node.type = "button";
    if (action) node.addEventListener("click", action);
    return node;
  }

  function field(id, text, control) {
    const label = el("label", "", text);
    label.htmlFor = id;
    control.id = id;
    const wrap = el("div", "my-maps-field");
    wrap.append(label, control);
    return wrap;
  }

  function select(options) {
    const node = document.createElement("select");
    Object.keys(options).forEach((value) => {
      const option = el("option", "", options[value]);
      option.value = value;
      node.append(option);
    });
    return node;
  }

  function writing(placeholder, rows) {
    const node = document.createElement("textarea");
    node.maxLength = 2000;
    node.rows = rows;
    node.placeholder = placeholder;
    node.required = true;
    return node;
  }

  const bill = (from) => window.CGFMapList.bill(from);
  const mapUrl = (id, rest) => "/my-maps/" + encodeURIComponent(id) + (rest || "");
  function state(map) {
    if (map.status !== "ready") return STATUS[map.status];
    if (map.asking) return "Agent czeka na twoją odpowiedź";
    if (!map.version) return STATUS.ready;
    if (map.published === map.version) return "Opublikowana";
    return map.played === map.version ? "Gotowa do publikacji" : STATUS.ready;
  }
  const title = (map) => map.name || map.description;

  function renderGate(root) {
    const panel = el("section", "panel");
    panel.append(el("h1", "", "Moje mapy"), el("p", "", "Mapy robione z agentem są dostępne po zalogowaniu."));
    const go = (path) => () => {
      sessionStorage.setItem("cgf.afterAuth", window.location.pathname);
      window.CGFApp.startAuth(path);
    };
    panel.append(button("Zaloguj", "primary", go("/oauth2/authorize")), button("Zarejestruj", "", go("/signup")));
    root.append(panel);
  }

  function keyPanel(key, changed) {
    const panel = el("section", "plate my-maps-key");
    const status = el("p", "error");
    status.setAttribute("role", "alert");
    const act = async (path, body) => {
      status.textContent = "";
      try {
        const answer = await window.CGFApp.api(path, { method: "POST", body });
        const next = keyPanel(answer.key, changed);
        panel.replaceWith(next);
        changed(answer.key);
      } catch (error) {
        status.textContent = error.message;
      }
    };
    panel.append(el("h2", "", "Klucz API Claude"));
    if (key.set) {
      panel.append(el("p", "", "Klucz ustawiony, kończy się na " + key.last4 + "."));
      panel.append(button("Usuń klucz", "", () => {
        if (window.confirm("Usunąć klucz? Mapy zostaną, ale agent nie będzie mógł pracować.")) act("/agent/key/delete", {});
      }), status);
      return panel;
    }
    const input = document.createElement("input");
    input.type = "password";
    input.autocomplete = "off";
    input.placeholder = "sk-ant-…";
    input.required = true;
    const form = document.createElement("form");
    const submit = button("Zapisz klucz", "primary");
    submit.type = "submit";
    form.append(field("agent-key", "Klucz", input), submit);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      submit.disabled = true;
      const value = input.value;
      input.value = "";
      await act("/agent/key", { key: value });
      submit.disabled = false;
    });
    panel.append(
      el("p", "", "Agent pracuje na twoim kluczu i to ty płacisz dostawcy. Mapa Tower Defense kosztuje zwykle kilka do kilkunastu centów, gra z własnymi zasadami więcej."),
      form,
      status,
      el("p", "muted", "Klucz zapisujemy zaszyfrowany i nikt nie odczyta go przez stronę, ty też nie. Nasz serwer odszyfrowuje go tylko na czas pytania do modelu. Załóż osobny klucz z limitem wydatków, żeby w każdej chwili móc go wyłączyć."),
    );
    return panel;
  }

  function mapCard(map) {
    const card = el("a", "resources-card");
    card.href = mapUrl(map.id);
    card.append(el("strong", "", title(map)));
    card.append(el("span", map.status === "error" ? "error" : "muted", state(map) + (map.version ? " · wersja " + map.version : "")));
    card.append(el("span", "muted", (map.kind === "script" ? KIND.script + " · " : "") + DIFFICULTY[map.difficulty] + (map.seconds ? " · " + bill(map) : "")));
    return card;
  }

  async function renderList(root, user) {
    const wrap = el("div", "my-maps");
    wrap.append(el("h1", "", "Moje mapy"), el("p", "muted", "Wczytuję…"));
    root.append(wrap);
    const [{ key }, { maps }, shelf] = await Promise.all([
      window.CGFApp.api("/agent/key"), window.CGFApp.api("/my-maps"), window.CGFMapList.loadPlayerMaps().catch(() => []),
    ]);

    const form = el("form", "plate my-maps-new");
    const text = writing(EXAMPLE.td, 4);
    const difficulty = select(DIFFICULTY);
    difficulty.value = "medium";
    const model = select(MODEL);
    const submit = button("Zrób mapę", "primary");
    submit.type = "submit";
    submit.disabled = !key.set;
    const status = el("p", "error");
    status.setAttribute("role", "alert");
    form.append(el("h2", "", "Nowa mapa"), field("map-text", "Opisz mapę", text));
    const choices = el("div", "my-maps-row");
    const kind = select(KIND);
    const price = el("p", "muted", "Gra z własnymi zasadami to więcej pracy niż mapa Tower Defense. Agent zatrzymuje się po 3 USD na jedną wiadomość i pyta, czy pracować dalej.");
    price.hidden = true;
    kind.addEventListener("change", () => {
      text.placeholder = EXAMPLE[kind.value];
      price.hidden = kind.value !== "script";
    });
    // The server checks it too.
    if (user.groups && user.groups.includes("admin")) choices.append(field("map-kind", "Rodzaj", kind));
    choices.append(field("map-difficulty", "Trudność", difficulty), field("map-model", "Model", model), submit);
    form.append(choices, price);
    if (shelf.length) form.append(el("p", "muted", "Opublikowane mapy: " + shelf.slice(0, 3).map((map) => map.name + " (" + bill(map) + ")").join(", ") + "."));
    form.append(status);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      submit.disabled = true;
      status.textContent = "";
      try {
        const answer = await window.CGFApp.api("/my-maps", { method: "POST", body: { text: text.value, kind: kind.value, difficulty: difficulty.value, model: model.value } });
        window.location.assign(mapUrl(answer.map.id));
      } catch (error) {
        status.textContent = error.message;
        submit.disabled = false;
      }
    });

    const grid = el("div", "resources-grid");
    maps.forEach((map) => grid.append(mapCard(map)));
    wrap.replaceChildren(el("h1", "", "Moje mapy"), keyPanel(key, (now) => { submit.disabled = !now.set; }), form,
      maps.length ? grid : el("p", "muted", "Nie masz jeszcze żadnej mapy."));
  }

  function drawField(canvas, shown) {
    const { rows, portal, spawn, path } = shown.field;
    const size = 16;
    canvas.width = rows[0].length * size;
    canvas.height = rows.length * size;
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "Pole gracza na mapie " + shown.name);
    const ctx = canvas.getContext("2d");
    rows.forEach((row, y) => [...row].forEach((tile, x) => {
      ctx.fillStyle = TILE[tile] || TILE.g;
      ctx.fillRect(x * size, y * size, size, size);
    }));
    ctx.strokeStyle = "rgba(255, 236, 200, 0.75)";
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    path.forEach((point, index) => ctx[index ? "lineTo" : "moveTo"]((point.x + 0.5) * size, (point.y + 0.5) * size));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#7ec8ff";
    ctx.fillRect(portal.x * size, portal.y * size, 3 * size, 3 * size);
    ctx.fillStyle = "#f07830";
    ctx.beginPath();
    ctx.arc((spawn.x + 0.5) * size, (spawn.y + 0.5) * size, size * 0.75, 0, Math.PI * 2);
    ctx.fill();
  }

  function table(caption, heads, rows) {
    const node = el("table", "my-maps-table");
    node.append(el("caption", "", caption));
    const head = el("tr");
    heads.forEach((text) => head.append(el("th", "", text)));
    node.append(head);
    rows.forEach((cells) => {
      const row = el("tr");
      cells.forEach((text) => row.append(el("td", "", String(text))));
      node.append(row);
    });
    const scroll = el("div", "my-maps-scroll");
    scroll.append(node);
    return scroll;
  }

  function drawGame(canvas, shown) {
    const { rows, roads, points, buildings, starts } = shown.field;
    const size = 10;
    canvas.width = rows[0].length * size;
    canvas.height = rows.length * size;
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "Mapa gry " + shown.name);
    const ctx = canvas.getContext("2d");
    rows.forEach((row, y) => [...row].forEach((tile, x) => {
      ctx.fillStyle = TILE[tile] || TILE.g;
      ctx.fillRect(x * size, y * size, size, size);
    }));
    ctx.strokeStyle = "rgba(255, 236, 200, 0.75)";
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 6]);
    roads.forEach((road) => {
      ctx.beginPath();
      road.forEach((point, index) => ctx[index ? "lineTo" : "moveTo"](point.x * size, point.y * size));
      ctx.stroke();
    });
    ctx.setLineDash([]);
    const dots = (list, color, wide) => list.forEach((point) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(point.x * size, point.y * size, wide, 0, Math.PI * 2);
      ctx.fill();
    });
    dots(buildings, "#7ec8ff", 9);
    dots(points, "#f07830", 5);
    dots(starts, "#ffffff", 4);
  }

  function previewGame(shown) {
    const canvas = el("canvas", "my-maps-canvas");
    drawGame(canvas, shown);
    const rules = el("details");
    const code = el("pre", "my-maps-scroll", shown.script);
    rules.append(el("summary", "", "Skrypt zasad"), code);
    return [
      canvas,
      el("p", "muted", "Niebieskie koła to budynki graczy, białe to start, pomarańczowe to kopalnie albo miejsca używane przez skrypt, linie to drogi."),
      el("p", "", "Gracze: " + shown.players + " · złoto na start: " + shown.gold),
      table("Jednostki", ["Nazwa", "Rodzaj", "Życie", "Obrażenia", "Zasięg"], shown.units.map((unit) => [unit.name, ROLE[unit.role] || unit.role, unit.hp, unit.damage + " co " + String(unit.attackMs / 1000).replace(".", ",") + " s", String(unit.range).replace(".", ",")])),
      rules,
    ];
  }

  function previewParts(shown) {
    if (shown.kind === "script") return previewGame(shown);
    const canvas = el("canvas", "my-maps-canvas");
    drawField(canvas, shown);
    const names = {};
    shown.monsters.forEach((monster) => { names[monster.id] = monster.label; });
    const legend = el("p", "muted", "Pole jednego gracza, drugi ma takie samo. Niebieski kwadrat to portal, pomarańczowe koło to wejście potworów, linia to ich droga bez wież.");
    return [
      canvas,
      legend,
      el("p", "", "Życia: " + shown.lives + " · złoto na start: " + shown.gold + " · fale: " + shown.waves.length),
      table("Wieże", ["Nazwa", "Koszt", "Obrażenia", "Zasięg", "Atak"], shown.towers.map((tower) => [tower.label, tower.cost, tower.damage + " co " + String(tower.attackPeriod).replace(".", ",") + " s", tower.range, tower.attackType])),
      table("Potwory", ["Nazwa", "Zdrowie", "Złoto", "Pancerz"], shown.monsters.map((monster) => [monster.label, monster.hp, monster.bounty, monster.armorType])),
      table("Fale", ["Nr", "Zdrowie", "Potwory"], shown.waves.map((wave, index) => [index + 1, "×" + String(wave.hpScale).replace(".", ","), wave.units.map((unit) => unit.count + " × " + names[unit.id]).join(", ")])),
    ];
  }

  // The way of a ready version to the public shelf. The server checks the same order.
  function publishParts(map, act, write) {
    const live = map.published === map.version;
    const played = live || map.played === map.version;
    const steps = el("ol");
    const step = (done, text) => steps.append(el("li", done ? "is-done" : "", (done ? "✓ " : "") + text));
    step(true, "Wersja " + map.version + " jest zapisana. Każda poprawka od agenta zapisuje się sama jako nowa wersja.");
    step(Boolean(map.how), map.how ? "Instrukcja „Jak grać” jest gotowa. Zobaczą ją gracze na stronie i w grze." : "Agent musi napisać krótką instrukcję „Jak grać”. To kilka centów z twojego klucza.");
    step(played, "Zagraj tę wersję w CGFClient. Wybierz w menu Mapy graczy, a przy tej mapie Testuj. Wystarczy wejść do meczu.");
    step(live, live ? "Wszyscy widzą nazwę, autora i pracę agenta: " + bill(map) + "." : "Opublikuj mapę. Wszyscy zobaczą nazwę, autora i pracę agenta: " + bill(map) + ".");
    const row = el("div", "my-maps-row");
    if (!played && window.CGFClient && (window.CGFClient.isAndroid() || !window.CGFClient.isPhone())) row.append(button("Uruchom CGFClient", "primary", () => window.CGFClient.launch()));
    if (!map.how) row.append(button("Napisz instrukcję", "primary", write));
    if (!live) {
      const publish = button("Opublikuj wersję " + map.version, played ? "primary" : "", () => act("/publish"));
      publish.disabled = !played || !map.how;
      row.append(publish);
    }
    if (map.published) {
      const link = el("a", "button", "Strona mapy");
      link.href = "/resources/maps/" + encodeURIComponent(map.id);
      row.append(link, button("Zdejmij z półki", "", () => {
        if (window.confirm("Zdjąć mapę z półki? Szkic i rozmowa zostaną, a gracze nie założą nowych pokoi.")) act("/unpublish");
      }));
    }
    const parts = [el("h2", "", live ? "Mapa jest opublikowana" : "Publikacja"), steps];
    if (map.published && !live) parts.push(el("p", "muted", "Gracze widzą teraz wersję " + map.published + "."));
    return [...parts, row];
  }

  async function renderMap(root, id, here) {
    const wrap = el("div", "my-maps my-maps-open");
    const back = el("a", "", "Wszystkie moje mapy");
    back.href = "/my-maps";
    const heading = el("h1", "", "Wczytuję…");
    const facts = el("p", "muted");
    const log = el("div", "my-maps-log");
    log.setAttribute("role", "log");
    log.setAttribute("aria-label", "Rozmowa z agentem");
    const progress = el("p", "my-maps-progress");
    const status = el("p", "error");
    status.setAttribute("role", "alert");
    const text = writing("Na przykład: daj trudniejsze fale albo zmień nazwę na Bagno", 3);
    const send = button("Wyślij", "primary");
    send.type = "submit";
    const again = button("Ponów", "", () => post({ retry: true }));
    const form = document.createElement("form");
    const actions = el("div", "my-maps-row");
    actions.append(send, again);
    form.append(field("map-remark", "Napisz agentowi, co zmienić w mapie, albo o coś zapytaj", text), actions);
    const talk = el("section", "plate my-maps-talk");
    talk.append(el("h2", "", "Zmiany i rozmowa z agentem"), log, progress, status, form);
    const preview = el("section", "plate my-maps-preview");
    const publishing = el("section", "plate my-maps-publish");
    publishing.hidden = true;
    const publishError = el("p", "error");
    publishError.setAttribute("role", "alert");
    async function publishAct(action) {
      publishError.textContent = "";
      publishing.querySelectorAll("button").forEach((node) => { node.disabled = true; });
      let problem = "";
      try {
        await window.CGFApp.api(mapUrl(id, action), { method: "POST", body: {} });
      } catch (error) {
        problem = error.message;
      }
      await refresh();
      publishError.textContent = problem;
    }
    const remove = button("Usuń mapę", "", async () => {
      if (!window.confirm("Usunąć mapę razem z rozmową? Zniknie też z półki dla graczy. Tego nie da się cofnąć.")) return;
      try {
        await window.CGFApp.api(mapUrl(id, "/delete"), { method: "POST", body: {} });
        window.location.assign("/my-maps");
      } catch (error) {
        status.textContent = error.message;
      }
    });
    const columns = el("div", "my-maps-columns");
    columns.append(talk, preview);
    const howPlace = el("div");
    wrap.append(back, heading, facts, publishing, howPlace, columns, remove);
    root.append(wrap);

    let version = -1;
    let entries = -1;
    let timer = 0;

    async function refresh() {
      window.clearTimeout(timer);
      if (here !== visit) return;
      let working = true;
      try {
        const { map, log: lines } = await window.CGFApp.api(mapUrl(id));
        working = map.status === "working";
        heading.textContent = title(map);
        facts.textContent = state(map) + (map.version ? " · wersja " + map.version : "") + " · trudność na start: " + DIFFICULTY[map.difficulty].toLowerCase() + (map.seconds ? " · razem " + bill(map) : "");
        progress.textContent = map.writing ? "Agent pisze instrukcję „Jak grać”. To trwa do minuty." : working ? "Agent pracuje, próba " + Math.min(map.attempt + 1, map.attempts || 5) + " z najwyżej " + (map.attempts || 5) + ". Jedna trwa od pół minuty do kilku minut. Możesz zamknąć stronę." : "";
        publishing.hidden = working || !map.version;
        if (!publishing.hidden) publishing.replaceChildren(...publishParts(map, publishAct, () => post({ retry: true })), publishError);
        send.disabled = working;
        remove.disabled = working;
        again.hidden = map.status !== "error";
        // The talk already says what went wrong, unless the work stopped outside of it.
        const last = lines[lines.length - 1];
        status.textContent = map.status === "error" && !(last && last.text === map.error) ? map.error : "";
        if (lines.length !== entries) {
          entries = lines.length;
          log.replaceChildren(...lines.map((line) => {
            const row = el("div", "my-maps-line is-" + line.who);
            row.append(el("strong", "", WHO[line.who] || line.who), el("p", "", line.who === "bot" ? line.text.replace(/ Życia na początku[^.]*\./, "") : line.text.replace(/\*\*(.+?)\*\*/g, "$1")));
            if (line.seconds) row.append(el("p", "muted", "Ta wersja: " + bill(line)));
            return row;
          }));
          log.scrollTop = log.scrollHeight;
        }
        const how = window.CGFMapList.howTo(map.how);
        howPlace.replaceChildren(...(how ? [how] : []));
        if (map.version !== version) {
          preview.replaceChildren(el("h2", "", map.version ? "Podgląd, wersja " + map.version : "Podgląd"), ...(map.version
            ? previewParts(await window.CGFApp.api(mapUrl(id, "/preview"))) : [el("p", "muted", "Mapa pojawi się tu, gdy agent skończy.")]));
          version = map.version;
        }
      } catch (error) {
        status.textContent = error.message;
        if (version < 0) {
          heading.textContent = "Nie ma tej mapy";
          columns.remove();
          publishing.remove();
          remove.remove();
          wrap.append(status);
          return;
        }
      }
      if (working && here === visit) timer = window.setTimeout(refresh, POLL_MS);
    }

    async function post(body) {
      send.disabled = true;
      status.textContent = "";
      try {
        await window.CGFApp.api(mapUrl(id, "/messages"), { method: "POST", body });
        if (body.text) text.value = "";
        await refresh();
      } catch (error) {
        status.textContent = error.message;
        send.disabled = false;
      }
    }

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      post({ text: text.value });
    });
    // The author comes back here from a match in the client.
    window.addEventListener("focus", () => {
      if (here === visit) refresh();
    });
    await refresh();
  }

  async function render(root, user, id) {
    visit += 1;
    root.replaceChildren();
    if (!user) {
      renderGate(root);
      return;
    }
    try {
      if (id) await renderMap(root, decodeURIComponent(id), visit);
      else await renderList(root, user);
    } catch (error) {
      root.append(el("p", "error", error.message));
    }
  }

  window.CGFMyMaps = { render };
})();
