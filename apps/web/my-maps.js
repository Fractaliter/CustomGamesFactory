(function () {
  const POLL_MS = 2500;
  const DIFFICULTY = { easy: "Łatwa", medium: "Średnia", hard: "Trudna" };
  const MODEL = { "claude-opus-5-6": "Opus 5.6, dokładniejszy", "claude-sonnet-5-6": "Sonnet 5.6, tańszy" };
  const KIND = { td: "Tower Defense", script: "Gra z własnymi zasadami", board: "Planszówka" };
  // Where a new map begins. The agent reads `say`, the player sees the rest. Only "td" is open to everybody, the server checks it too.
  const STARTS = [
    { id: "td", name: "Tower Defense", text: "Nowe pole, wieże i fale. Najtańsza.", art: "tower-defense", kind: "td" },
    { id: "own", name: "Od zera", text: "Własny teren i własne zasady.", art: "", kind: "script" },
    { id: "board", name: "Planszówka", text: "Karty, pionki albo plansza, do 4 osób.", art: "board-brzegi", kind: "board" },
    { id: "rts", name: "RTS", text: "Bazy, kopalnie i wojsko.", art: "rts", kind: "script", say: "oficjalna gra RTS (rts)" },
    { id: "moba", name: "MOBA", text: "Bohaterowie, drogi i nexusy.", art: "moba", kind: "script", say: "oficjalna gra MOBA (moba)" },
    { id: "siege", name: "Oblężenie", text: "Wspólna obrona przed falami.", art: "siege", kind: "script", say: "oficjalna gra Oblężenie (siege)" },
    { id: "tower-defense", name: "Tower Defense z zasadami", text: "Oficjalna gra z twoimi zmianami.", art: "tower-defense", kind: "script", say: "oficjalna gra Tower Defense (tower-defense)" },
    { id: "two-camps", name: "Dwa obozy", text: "Budynki przyzywają wojsko.", art: "two-camps", kind: "script", say: "oficjalna gra Dwa obozy (two-camps)" },
  ];
  const SIZES = { "": "Niech agent wybierze", "1 na 1": "1 na 1", "2 na 2": "2 na 2", "3 na 3": "3 na 3", "4 na 4": "4 na 4", "wszyscy razem, do 4 graczy": "Razem, do 4 graczy" };
  const SEATS = { "": "Niech agent wybierze", "od 2 do 4": "Od 2 do 4", "2": "2", "3": "3", "4": "4", "1": "1" };
  // As many as a board game takes. The server checks it too.
  const MAX_PICTURES = 30;
  const ROLE = {
    melee: "wręcz", ranged: "strzelec", boss: "wódz", tower: "wieża", wave: "potwór z fali", army: "wojsko", worker: "robotnik", start: "baza", supply: "zaopatrzenie",
    producer: "szkoli wojsko", production: "przyzywa wojsko", caster: "czarodziej", holy: "święty", air: "lata", siege: "oblężnik",
  };
  // Maps built from parts. In new versions of the maps seen from above the pictures stay official.
  const WITH_LOOKS = new Set(["own", "moba", "siege"]);
  const MODEL_KIND = { building: "budynek", tower: "wieża" };
  // What Tripo takes for one model. The server counts the same (apps/api/models.js).
  const TRIPO_COST = 40;
  const EXAMPLE = {
    td: "Na przykład: bagno pełne pająków, dużo wody, na końcu wielka pajęcza królowa",
    own: "Na przykład: wyspa z czterema mostami, na środku skarb, którego pilnuje golem",
    board: "Na przykład: coś jak Osadnicy z Catanu, ale na wyspach smoków, dla 2 do 4 osób",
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
    // The server takes 2000 with the starting point added below the text.
    node.maxLength = 1800;
    node.rows = rows;
    node.placeholder = placeholder;
    node.required = true;
    return node;
  }

  const bill = (from) => window.CGFMapList.bill(from);
  const mapUrl = (id, rest) => "/my-maps/" + encodeURIComponent(id) + (rest || "");
  const pageUrl = (id) => "/editor/" + encodeURIComponent(id);
  function state(map) {
    if (map.status !== "ready") return STATUS[map.status];
    if (map.asking) return "Agent czeka na twoją odpowiedź";
    if (!map.version) return STATUS.ready;
    if (map.published === map.version) return "Opublikowana";
    return map.played === map.version ? "Gotowa do publikacji" : STATUS.ready;
  }
  const title = (map) => map.name || map.description;

  function keyPanel(key, changed) {
    const panel = el("section", "side-block my-maps-key");
    panel.id = "klucz";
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
    panel.append(el("h2", "", "Klucz Claude dla agenta"));
    if (key.set) {
      panel.append(el("p", "", "Klucz jest zapisany i kończy się na " + key.last4 + ". Używa go edytor map i każda rozmowa z agentem."));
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
    const card = el("a", "map-card is-" + map.status);
    card.href = pageUrl(map.id);
    card.append(el("strong", "", title(map)));
    card.append(el("span", map.status === "error" ? "error" : "muted", state(map) + (map.version ? " · wersja " + map.version : "")));
    card.append(el("span", "muted", (map.kind === "script" ? KIND.script + " · " : "") + (map.kind === "board" ? KIND.board : DIFFICULTY[map.difficulty]) + (map.seconds ? " · " + bill(map) : "")));
    return card;
  }

  function cards(maps) {
    const grid = el("div", "map-cards");
    maps.forEach((map) => grid.append(mapCard(map)));
    return grid;
  }

  // Pictures of uploaded models are drawn here, one after another.
  let drawing = Promise.resolve();
  function drawUpload(place, id) {
    drawing = drawing.then(async () => {
      const file = await window.CGFApp.file("/resources/" + encodeURIComponent(id) + "/file");
      const url = URL.createObjectURL(file);
      try {
        const viewer = await import("/resources-viewer.js");
        place.style.backgroundImage = "url(" + URL.createObjectURL(await viewer.snapshot(url)) + ")";
      } finally {
        URL.revokeObjectURL(url);
      }
    }).catch(() => {});
  }

  // Which models buildings and towers of the new map may have. value() is what the API takes, or throws what is missing.
  function lookChooser(admin) {
    const box = el("fieldset", "looks");
    box.append(el("legend", "", "Modele budynków i wież"));
    const check = (text, checked) => {
      const label = el("label", "looks-source");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = checked;
      label.append(input, document.createTextNode(text));
      return { label, input };
    };
    const official = check("Oficjalne", true);
    const mine = check("Moje", false);
    const fresh = check("Nowe", false);
    const sources = el("div", "looks-sources");
    sources.append(official.label, mine.label, fresh.label);
    fresh.label.hidden = !admin;
    const grid = el("div", "starts");
    const note = el("p", "muted");
    const picked = new Set();
    let loaded = false;
    // How many new models, what they cost, and whether the credits are enough. The admin pays with the credits of Tripo.
    const number = document.createElement("input");
    number.type = "number";
    number.min = "1";
    number.step = "1";
    number.inputMode = "numeric";
    number.value = "2";
    const numberField = field("map-new-models", "Ile nowych modeli", number);
    const cost = el("p", "looks-cost");
    cost.setAttribute("role", "status");
    let purse = null;

    const wanted = () => (fresh.input.checked ? Number(number.value) : 0);
    const badNumber = () => !Number.isInteger(wanted()) || wanted() < 1;
    const lacking = () => (purse && purse.balance !== null ? Math.max(0, wanted() * purse.price - purse.balance) : 0);

    function paintCost() {
      const kind = admin ? " kredytów Tripo" : " kredytów";
      cost.classList.toggle("error", badNumber() || lacking() > 0 || Boolean(purse && purse.error));
      if (badNumber()) cost.textContent = "Podaj liczbę całkowitą od 1.";
      else if (!purse) cost.textContent = "Sprawdzam stan kredytów…";
      else if (purse.error) cost.textContent = purse.error;
      else {
        cost.textContent = "Koszt: " + (admin ? "około " : "") + wanted() * purse.price + kind + " (" + wanted() + " × " + purse.price + "). Masz " + purse.balance + ". "
          + (lacking() ? "Brakuje " + lacking() + ". Starczy na " + Math.floor(purse.balance / purse.price) + "." : "Kredyty zejdą dopiero, gdy zatwierdzisz plan.");
        if (lacking() && !admin) {
          const link = el("a", "", "Doładuj kredyty");
          link.href = "/credits";
          cost.append(" ", link);
        }
      }
    }

    // The balance of Tripo is known only after its worker has asked.
    async function readPurse() {
      purse = null;
      paintCost();
      try {
        if (!admin) {
          const { price, balance } = await window.CGFApp.api("/my-models");
          purse = { price, balance };
        } else {
          let { check: state } = await window.CGFApp.api("/admin/models/check", { method: "POST", body: {} });
          for (let i = 0; i < 15 && state.waiting; i += 1) {
            await new Promise((resolve) => window.setTimeout(resolve, 1500));
            state = (await window.CGFApp.api("/admin/models")).check;
          }
          purse = state.ok ? { price: TRIPO_COST, balance: state.balance } : { price: TRIPO_COST, balance: null, error: state.error || "Tripo nie odpowiada. Spróbuj za chwilę." };
        }
      } catch (error) {
        purse = { price: 0, balance: null, error: error.message };
      }
      paintCost();
    }
    number.addEventListener("input", paintCost);
    // Players see this only when the admin has opened the generator.
    if (!admin) window.CGFApp.api("/my-models").then((answer) => { fresh.label.hidden = !answer.enabled; }, () => {});

    function count() {
      note.textContent = !mine.input.checked && !fresh.input.checked ? "Agent użyje modeli z oficjalnych gier."
        : (!mine.input.checked ? "" : picked.size ? "Wybrane: " + picked.size + ". " : "Wybierz modele, których agent może użyć. ") + "Przed budową mapy pokaże, co dostanie który budynek, i będzie można to zmienić. Zmienia się tylko wygląd.";
    }

    async function load() {
      loaded = true;
      grid.replaceChildren(el("p", "muted", "Wczytuję modele…"));
      const [made, sent] = await Promise.allSettled([window.CGFApp.api(admin ? "/admin/models" : "/my-models"), window.CGFApp.api("/resources")]);
      const models = [
        ...((made.value && made.value.models) || []).filter((model) => model.status === "ready" && model.kind !== "unit").map((model) => ({ id: model.id, name: model.name, note: MODEL_KIND[model.kind] || "inny model", picture: model.previewUrl })),
        ...((sent.value && sent.value.resources) || []).filter((item) => item.kind === "3d").map((item) => ({ id: item.id, name: item.name, note: "wgrany plik", upload: true })),
      ];
      const link = el("a", "", "Dodaj model w zasobach");
      link.href = "/resources";
      if (!models.length) {
        const empty = el("p", "muted", made.status === "rejected" && sent.status === "rejected" ? "Nie udało się wczytać modeli. " : "Nie masz jeszcze modelu budynku ani wieży. ");
        empty.append(link);
        grid.replaceChildren(empty);
        return;
      }
      grid.replaceChildren(...models.map((model) => {
        const label = el("label", "start");
        const input = document.createElement("input");
        input.type = "checkbox";
        input.value = model.id;
        input.addEventListener("change", () => {
          if (input.checked) picked.add(model.id);
          else picked.delete(model.id);
          count();
        });
        const picture = el("span", "start-picture");
        if (model.picture) picture.style.backgroundImage = "url(" + JSON.stringify(model.picture) + ")";
        if (model.upload) drawUpload(picture, model.id);
        label.append(input, picture, el("strong", "", model.name), el("span", "muted", model.note));
        return label;
      }));
    }

    function paint() {
      grid.hidden = !mine.input.checked;
      numberField.hidden = cost.hidden = !fresh.input.checked;
      if (fresh.input.checked && (!purse || purse.error)) readPurse();
      if (mine.input.checked && !loaded) load();
      count();
    }
    official.input.addEventListener("change", paint);
    mine.input.addEventListener("change", paint);
    fresh.input.addEventListener("change", paint);
    box.append(sources, grid, numberField, cost, note);
    paint();
    return {
      box,
      value() {
        const own = mine.input.checked ? [...picked] : [];
        if (!official.input.checked && !own.length && !wanted()) throw new Error("Wybierz choć jeden własny model albo zaznacz oficjalne lub nowe.");
        if (fresh.input.checked && (badNumber() || !purse || purse.error || lacking())) throw new Error(badNumber() ? "Podaj, ile nowych modeli zrobić." : !purse ? "Poczekaj, sprawdzam stan kredytów." : purse.error || "Kredytów nie starczy na tyle nowych modeli.");
        return own.length || wanted() ? { official: official.input.checked, own, fresh: wanted() } : undefined;
      },
    };
  }

  // Uploaded pictures that a board game may use on its pieces and its board. value() is what the API takes.
  function pictureChooser() {
    const box = el("fieldset", "looks");
    box.append(el("legend", "", "Twoje obrazki"));
    const grid = el("div", "starts");
    const note = el("p", "muted");
    const picked = new Set();
    let loaded = false;

    function count() {
      note.textContent = picked.size > MAX_PICTURES ? "Gra może mieć najwyżej " + MAX_PICTURES + " obrazków." : picked.size
        ? "Wybrane: " + picked.size + ". W opisie napisz, co jest na którym, bo agent widzi tylko ich nazwy."
        : "Bez obrazków agent narysuje grę z gotowych kształtów, kolorów i znaków.";
      note.classList.toggle("error", picked.size > MAX_PICTURES);
    }

    async function load() {
      if (loaded) return;
      loaded = true;
      grid.replaceChildren(el("p", "muted", "Wczytuję obrazki…"));
      const link = el("a", "", "Dodaj obrazek w zasobach");
      link.href = "/resources";
      try {
        const items = (await window.CGFApp.api("/resources")).resources.filter((item) => item.kind === "2d");
        const last = el("p", "muted");
        last.append(link);
        grid.replaceChildren(...items.map((item) => {
          const label = el("label", "start");
          const input = document.createElement("input");
          input.type = "checkbox";
          input.value = item.id;
          input.addEventListener("change", () => {
            if (input.checked) picked.add(item.id);
            else picked.delete(item.id);
            count();
          });
          const picture = el("span", "start-picture");
          window.CGFApp.file("/resources/" + encodeURIComponent(item.id) + "/file").then((file) => { picture.style.backgroundImage = "url(" + URL.createObjectURL(file) + ")"; }).catch(() => {});
          const name = el("strong", "", item.name);
          name.translate = false;
          label.append(input, picture, name);
          return label;
        }), last);
      } catch (error) {
        loaded = false;
        grid.replaceChildren(el("p", "error", error.message));
      }
    }
    box.append(grid, note);
    count();
    return {
      box,
      load,
      value() {
        if (picked.size > MAX_PICTURES) throw new Error("Gra może mieć najwyżej " + MAX_PICTURES + " obrazków.");
        return [...picked];
      },
    };
  }

  // `from` is the official game the player has chosen on its own page.
  function composer(admin, key, from) {
    const form = el("form", "side-block composer");
    const text = writing(EXAMPLE.td, 4);
    const difficulty = select(DIFFICULTY);
    difficulty.value = "medium";
    const model = select(MODEL);
    const size = select(SIZES);
    const sizeField = field("map-size", "Gracze", size);
    const seats = select(SEATS);
    const seatsField = field("map-seats", "Ile osób", seats);
    const difficultyField = field("map-difficulty", "Trudność", difficulty);
    const submit = button("Zbuduj mapę", "primary");
    submit.type = "submit";
    const status = el("p", "error");
    status.setAttribute("role", "alert");
    const price = el("p", "muted");
    const offered = STARTS.filter((start) => admin || start.kind !== "board");
    let chosen = offered.find((start) => start.id === from) || offered[0];

    const starts = el("fieldset", "starts");
    starts.append(el("legend", "", "Zacznij od"));
    offered.forEach((start) => {
      const label = el("label", "start");
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "map-start";
      radio.value = start.id;
      radio.checked = start === chosen;
      radio.addEventListener("change", () => {
        chosen = start;
        paint();
      });
      const picture = el("span", "start-picture");
      if (start.art) picture.style.backgroundImage = "url(/art/card-" + start.art + ".jpg)";
      label.append(radio, picture, el("strong", "", start.name), el("span", "muted", start.text));
      starts.append(label);
    });

    function paint() {
      const script = chosen.kind === "script";
      const board = chosen.kind === "board";
      text.placeholder = EXAMPLE[chosen.id] || EXAMPLE[chosen.kind];
      sizeField.hidden = !script;
      seatsField.hidden = pictures.box.hidden = !board;
      difficultyField.hidden = board;
      submit.textContent = board ? "Zrób planszówkę" : "Zbuduj mapę";
      if (board) pictures.load();
      looks.box.hidden = !WITH_LOOKS.has(chosen.id);
      price.textContent = board
        ? "Agent szuka zasad w sieci, pokazuje plan i czeka na twoją zgodę. Potem pisze grę i rozgrywa próbne partie. Zatrzymuje się po 3 USD na jedną wiadomość. Każde wyszukanie kosztuje około 1 centa."
        : script
        ? "Gra z własnymi zasadami to więcej pracy. Agent zatrzymuje się po 3 USD na jedną wiadomość i pyta, czy pracować dalej."
        : "Taka mapa kosztuje zwykle kilka do kilkunastu centów z twojego klucza.";
    }

    const looks = lookChooser(admin);
    const pictures = pictureChooser();
    const choices = el("div", "my-maps-row");
    choices.append(sizeField, seatsField, difficultyField, field("map-model", "Model agenta", model), submit);
    form.append(starts, field("map-text", "Opisz grę własnymi słowami", text), looks.box, pictures.box, choices, price, status);
    form.addEventListener("input", () => { status.textContent = ""; });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      submit.disabled = true;
      status.textContent = "";
      const more = [];
      if (chosen.say) more.push("Punkt wyjścia: " + chosen.say + ".");
      if (chosen.id === "own") more.push("Punkt wyjścia: własny teren od zera.");
      if (chosen.kind === "script" && size.value) more.push("Gracze: " + size.value + ".");
      if (chosen.kind === "board" && seats.value) more.push("Liczba osób: " + seats.value + ".");
      try {
        const answer = await window.CGFApp.api("/my-maps", {
          method: "POST",
          body: { text: [text.value.trim(), more.join(" ")].filter(Boolean).join("\n\n"), kind: chosen.kind, difficulty: difficulty.value, model: model.value, looks: WITH_LOOKS.has(chosen.id) ? looks.value() : undefined, pictures: chosen.kind === "board" ? pictures.value() : undefined },
        });
        window.location.assign(pageUrl(answer.map.id));
      } catch (error) {
        status.textContent = error.message;
        submit.disabled = false;
      }
    });
    paint();
    const keyed = (now) => { submit.disabled = !now.set; };
    keyed(key);
    return { form, keyed };
  }

  async function renderList(root, user, from) {
    const main = window.CGFStudio.shell(root, "maps");
    main.append(el("h1", "", "Edytor map"), el("p", "muted", "Wczytuję…"));
    const [{ key }, { maps }] = await Promise.all([window.CGFApp.api("/agent/key"), window.CGFApp.api("/my-maps")]);
    const { form, keyed } = composer(Boolean(user.groups && user.groups.includes("admin")), key, from);
    const wrap = el("div", "my-maps side-stack");
    // The key matters here only until it is there. Later it is changed in the account.
    if (!key.set) wrap.append(keyPanel(key, keyed));
    else {
      const note = el("p", "muted", "Agent pracuje na twoim kluczu …" + key.last4 + ". ");
      const change = el("a", "", "Zmień klucz");
      change.href = "/account#klucz";
      note.append(change);
      wrap.append(note);
    }
    const mine = el("section", "side-block");
    mine.append(el("h2", "", "Moje mapy"), maps.length ? cards(maps) : el("p", "muted", "Nie masz jeszcze żadnej mapy."));
    wrap.append(form, mine);
    main.replaceChildren(el("h1", "", "Edytor map"), wrap);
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

  // The same groups as on the shelf in /resources.
  const BUILDING = new Set(["start", "supply", "producer", "production", "nexus", "portal", "resource"]);
  function unitTables(units) {
    const groupOf = (unit) => (unit.role === "tower" ? "Wieże" : BUILDING.has(unit.role) ? "Budynki" : "Postacie");
    return ["Postacie", "Budynki", "Wieże"].map((caption) => [caption, units.filter((unit) => groupOf(unit) === caption)]).filter(([, group]) => group.length)
      .map(([caption, group]) => table(caption, ["Nazwa", "Rodzaj", "Życie", "Obrażenia", "Zasięg"], group.map((unit) => [unit.name, ROLE[unit.role] || unit.role, unit.hp, unit.damage + " co " + String(unit.attackMs / 1000).replace(".", ",") + " s", String(unit.range).replace(".", ",")])));
  }

  function previewGame(shown) {
    const canvas = el("canvas", "my-maps-canvas");
    drawGame(canvas, shown);
    const rules = el("details");
    const code = el("pre", "my-maps-scroll", shown.script);
    rules.append(el("summary", "", "Skrypt zasad"), code);
    canvas.dataset.tile = 10;
    return [
      canvas,
      el("p", "muted", "Niebieskie koła to budynki graczy, białe to start, pomarańczowe to kopalnie albo miejsca używane przez skrypt, linie to drogi."),
      el("p", "", "Gracze: " + shown.players + " · złoto na start: " + shown.gold),
      ...unitTables(shown.units),
      rules,
    ];
  }

  function previewBoard(shown) {
    const picture = el("img", "my-maps-canvas");
    picture.src = shown.picture;
    picture.alt = "Stół gry " + shown.name + " na początku partii";
    const rules = el("details");
    const code = el("pre", "my-maps-scroll", shown.script);
    code.translate = false;
    rules.append(el("summary", "", "Skrypt zasad"), code);
    const people = shown.maxPlayers === 1 ? "1" : shown.minPlayers === shown.maxPlayers ? String(shown.maxPlayers) : shown.minPlayers + "–" + shown.maxPlayers;
    const about = el("p", "", shown.about);
    about.translate = false;
    return [picture, about, el("p", "muted", "Gracze: " + people + " · wolne miejsca zajmuje komputer"), rules];
  }

  function previewParts(shown) {
    if (shown.kind === "board") return previewBoard(shown);
    if (shown.kind === "script") return previewGame(shown);
    const canvas = el("canvas", "my-maps-canvas");
    drawField(canvas, shown);
    const names = {};
    shown.monsters.forEach((monster) => { names[monster.id] = monster.label; });
    const legend = el("p", "muted", "Pole jednego gracza, drugi ma takie samo. Niebieski kwadrat to portal, pomarańczowe koło to wejście potworów, linia to ich droga bez wież.");
    canvas.dataset.tile = 16;
    return [
      canvas,
      legend,
      el("p", "", "Życia: " + shown.lives + " · złoto na start: " + shown.gold + " · fale: " + shown.waves.length),
      table("Wieże", ["Nazwa", "Koszt", "Obrażenia", "Zasięg", "Atak"], shown.towers.map((tower) => ["↳ ".repeat(tower.stage || 0) + tower.label, tower.cost, tower.damage + " co " + String(tower.attackPeriod).replace(".", ",") + " s", tower.range, tower.attackType])),
      ...(shown.towers.some((tower) => tower.stage) ? [el("p", "muted", "↳ to ulepszenie wieży powyżej. Koszt to dopłata.")] : []),
      table("Potwory", ["Nazwa", "Zdrowie", "Złoto", "Pancerz"], shown.monsters.map((monster) => [monster.label, monster.hp, monster.bounty, monster.armorType])),
      table("Fale", ["Nr", "Zdrowie", "Potwory"], shown.waves.map((wave, index) => [index + 1, "×" + String(wave.hpScale).replace(".", ","), wave.units.map((unit) => unit.count + " × " + names[unit.id]).join(", ")])),
    ];
  }

  // The way of a ready version to the public shelf. The server checks the same order.
  function publishParts(map, act, write) {
    const live = map.published === map.version;
    const played = live || map.played === map.version;
    const board = map.kind === "board";
    const steps = el("ol");
    const step = (done, text) => steps.append(el("li", done ? "is-done" : "", (done ? "✓ " : "") + text));
    step(true, "Wersja " + map.version + " jest zapisana. Każda poprawka od agenta zapisuje się sama jako nowa wersja.");
    step(Boolean(map.how), map.how ? "Instrukcja „Jak grać” jest gotowa. Zobaczą ją gracze na stronie i w grze." : "Agent musi napisać krótką instrukcję „Jak grać”. To kilka centów z twojego klucza.");
    step(played, board ? "Zagraj tę wersję w CGFClient. Wybierz w menu Mapy graczy, a przy tej grze Testuj. Wystarczy zacząć partię z komputerem." : "Zagraj tę wersję w CGFClient. Wybierz w menu Mapy graczy, a przy tej mapie Testuj. Wystarczy wejść do meczu.");
    step(live, live ? "Wszyscy widzą nazwę, autora i pracę agenta: " + bill(map) + "." : (board ? "Opublikuj grę." : "Opublikuj mapę.") + " Wszyscy zobaczą nazwę, autora i pracę agenta: " + bill(map) + ".");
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
    const parts = [el("h2", "", live ? board ? "Gra jest opublikowana" : "Mapa jest opublikowana" : "Publikacja"), steps];
    if (map.published && !live) parts.push(el("p", "muted", "Gracze widzą teraz wersję " + map.published + "."));
    return [...parts, row];
  }

  // What each building will look like, as the agent proposes it. Before the answer every row can be changed.
  function lookRows(line, open, accept, looks) {
    const box = el("div", "look-rows");
    const rows = line.looks.map((look, index) => {
      const choice = document.createElement("select");
      line.models.forEach((model) => {
        const option = el("option", "", model.name + (model.own ? " (moje)" : model.fresh ? " (nowy)" : ""));
        option.value = model.id;
        choice.append(option);
      });
      choice.value = look.model;
      choice.disabled = !open;
      const row = field("look-" + index, look.what, choice);
      const order = (line.orders || []).find((one) => one.id === look.model);
      if (order) row.append(el("p", "muted look-order", "Opis dla generatora: " + order.prompt));
      box.append(row);
      return { look, choice };
    });
    const say = (list) => (list.length ? "Modele: " + list.map(({ look, choice }) => look.what + ": " + choice.value + " (" + line.models.find((model) => model.id === choice.value).name + ")").join("; ") + "." : "");
    // Only the new models that still stand in some row are ordered.
    const ordered = () => (line.orders || []).map((order) => order.id).filter((id) => rows.some(({ choice }) => choice.value === id));
    if (open) {
      const agree = button("", "primary", () => {
        const order = ordered();
        accept({ text: "Zgadzam się na ten plan. " + say(rows) + (order.length ? " Zamawiam nowe modele: " + order.join(", ") + "." : ""), order, price: order.length * ((looks && looks.price) || 0) });
      });
      const name = () => {
        const count = ordered().length;
        agree.textContent = count ? "Zatwierdź i zamów nowe modele: " + count + " (" + (looks.tripo ? "około " : "") + count * looks.price + (looks.tripo ? " kredytów Tripo)" : " kredytów)") : "Zatwierdź plan i modele";
      };
      box.addEventListener("change", name);
      name();
      box.append(agree);
    }
    return { box, changed: () => say(rows.filter(({ look, choice }) => choice.value !== look.model)) };
  }

  async function renderMap(root, id, here) {
    const wrap = el("div", "my-maps my-maps-open side-stack");
    const back = el("a", "", "Wszystkie mapy");
    back.href = "/editor";
    const heading = el("h1", "", "Wczytuję…");
    const facts = el("p", "muted");
    const log = el("div", "my-maps-log");
    log.setAttribute("role", "log");
    log.setAttribute("aria-label", "Rozmowa z agentem");
    const progress = el("p", "my-maps-progress");
    const orders = el("p", "my-maps-progress");
    const status = el("p", "error");
    status.setAttribute("role", "alert");
    const text = writing("Na przykład: daj trudniejsze fale albo zmień nazwę na Bagno", 3);
    const send = button("Wyślij", "primary");
    send.type = "submit";
    const again = button("Ponów", "", () => post({ retry: true }));
    const form = document.createElement("form");
    const actions = el("div", "my-maps-row");
    actions.append(send, again);
    const remark = field("map-remark", "Napisz, co zmienić, albo zapytaj. Kliknij mapę, żeby wskazać miejsce.", text);
    form.append(remark, actions);
    const talk = el("section", "side-block my-maps-talk");
    talk.append(el("h2", "", "Rozmowa z agentem"), log, progress, orders, status, form);
    const preview = el("section", "side-block my-maps-preview");
    // A click on the ground writes its place into the message, in the same tiles the agent counts in.
    preview.addEventListener("click", (event) => {
      const tile = Number(event.target.dataset && event.target.dataset.tile);
      if (!tile) return;
      const box = event.target.getBoundingClientRect();
      const at = (from, size, pixels) => Math.max(0, Math.floor(((from / size) * pixels) / tile));
      const place = "(x " + at(event.clientX - box.left, box.width, event.target.width) + ", y " + at(event.clientY - box.top, box.height, event.target.height) + ")";
      text.value = (text.value + (text.value && !/\s$/.test(text.value) ? " " : "") + "w miejscu " + place + " ").slice(0, text.maxLength);
      text.focus();
    });
    const publishing = el("section", "side-block my-maps-publish");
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
        window.location.assign("/editor");
      } catch (error) {
        status.textContent = error.message;
      }
    });
    const columns = el("div", "my-maps-columns");
    const side = el("div", "side-stack");
    const howPlace = el("div");
    side.append(preview, howPlace, publishing);
    columns.append(talk, side);
    wrap.append(back, heading, facts, columns, remove);
    window.CGFStudio.shell(root, "maps").append(wrap);

    let version = -1;
    let entries = -1;
    let looks = null;
    // How many more times to look for the version with the new models.
    let watching = 0;
    let timer = 0;

    async function refresh() {
      window.clearTimeout(timer);
      if (here !== visit) return;
      let working = true;
      try {
        const { map, log: lines } = await window.CGFApp.api(mapUrl(id));
        working = map.status === "working";
        heading.textContent = title(map);
        if (map.kind === "board") {
          remark.firstChild.textContent = "Napisz, co zmienić w zasadach albo w wyglądzie, albo zapytaj.";
          text.placeholder = "Na przykład: niech gra kończy się po dziesięciu punktach";
          remove.textContent = "Usuń grę";
        }
        facts.textContent = state(map) + (map.version ? " · wersja " + map.version : "") + " · " + (map.kind === "board" ? KIND.board : "trudność na start: " + DIFFICULTY[map.difficulty].toLowerCase()) + (map.seconds ? " · razem " + bill(map) : "");
        progress.textContent = map.writing ? "Agent pisze instrukcję „Jak grać”. To trwa do minuty." : map.dressing ? "Wstawiam nowe modele do mapy." : working ? "Agent pracuje, próba " + Math.min(map.attempt + 1, map.attempts || 5) + " z najwyżej " + (map.attempts || 5) + ". Jedna trwa od pół minuty do kilku minut. Możesz zamknąć stronę." : "";
        const made = map.orders || [];
        const making = made.some((order) => order.status === "working");
        orders.textContent = made.length ? "Nowe modele: " + made.map((order) => order.name + ": " + (order.status === "ready" ? "gotowy" : order.status === "working" ? (order.progress ? order.progress + "%" : "czeka") : "nie powstał, zostaje zwykły budynek (ponowisz w zasobach)")).join(" · ") + "."
          + (making ? " Gdy skończą się robić, mapa sama dostanie nową wersję." : "") : "";
        // Afterwards the map still has to get its new version.
        watching = making ? 20 : Math.max(0, watching - 1);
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
          looks = null;
          log.replaceChildren(...lines.map((line, index) => {
            const row = el("div", "my-maps-line is-" + line.who);
            row.append(el("strong", "", WHO[line.who] || line.who), el("p", "", line.who === "bot" ? line.text.replace(/ Życia na początku[^.]*\./, "") : line.text.replace(/\*\*(.+?)\*\*/g, "$1")));
            // The words of the player are not a text of the page.
            if (line.who === "player") row.lastChild.translate = false;
            if (line.looks && line.models) {
              const open = map.asking && !working && index === lines.length - 1;
              const made = lookRows(line, open, post, map.looks);
              if (open) looks = made;
              row.append(made.box);
            }
            if (line.seconds) row.append(el("p", "muted", "Ta wersja: " + bill(line)));
            return row;
          }));
          log.scrollTop = log.scrollHeight;
        }
        const how = window.CGFMapList.howTo(map.how);
        howPlace.replaceChildren(...(how ? [how] : []));
        if (map.version !== version) {
          preview.replaceChildren(el("h2", "", map.version ? "Podgląd, wersja " + map.version : "Podgląd"), ...(map.version
            ? previewParts(await window.CGFApp.api(mapUrl(id, "/preview"))) : [el("p", "muted", map.kind === "board" ? "Gra pojawi się tu, gdy agent skończy." : "Mapa pojawi się tu, gdy agent skończy.")]));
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
      if ((working || watching) && here === visit) timer = window.setTimeout(refresh, POLL_MS);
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
      // Models changed in the rows go with the message.
      post({ text: [text.value.trim(), looks ? looks.changed() : ""].filter(Boolean).join("\n") });
    });
    // The author comes back here from a match in the client.
    window.addEventListener("focus", () => {
      if (here === visit) refresh();
    });
    await refresh();
  }

  async function render(root, user, id) {
    visit += 1;
    try {
      if (id) await renderMap(root, decodeURIComponent(id), visit);
      else await renderList(root, user, new URLSearchParams(window.location.search).get("start"));
    } catch (error) {
      window.CGFStudio.shell(root, "maps").append(el("h1", "", "Edytor map"), el("p", "error", error.message));
    }
  }

  window.CGFMyMaps = { cards, keyPanel, render, starts: STARTS };
})();
