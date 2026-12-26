// Making 3D models from a description. The same screen for the admin (/admin#models) and for players (/resources).
(function () {
  const KINDS = { admin: "Od administratora", model: "Model", refund: "Zwrot za model", payment: "Doładowanie", payback: "Zwrot wpłaty" };

  const TYPES = [["unit", "Postać"], ["building", "Budynek"], ["tower", "Wieża"], ["other", "Przedmiot"]];
  const EXAMPLES = {
    unit: "Opisz postać, np. kamienny golem z mchem na ramionach",
    building: "Opisz budynek, np. chata zielarki kryta strzechą, z suszonymi ziołami na ścianach",
    tower: "Opisz wieżę, np. lodowa wieża z kryształem na szczycie",
    other: "Opisz przedmiot, np. stara skrzynia okuta żelazem",
  };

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

  function kindSelect(value) {
    const select = document.createElement("select");
    select.setAttribute("aria-label", "Rodzaj modelu");
    (value ? TYPES : [["", "Wybierz rodzaj"], ...TYPES]).forEach(([id, label]) => {
      const option = document.createElement("option");
      option.value = id;
      option.textContent = label;
      select.append(option);
    });
    select.value = value;
    return select;
  }

  function history(entries) {
    if (!entries.length) return el("p", "muted", "Nie ma jeszcze wpisów.");
    const table = el("table", "admin-table");
    entries.forEach((entry) => {
      const row = table.insertRow();
      [new Date(entry.at).toLocaleString("pl-PL"), (entry.amount > 0 ? "+" : "") + entry.amount, KINDS[entry.kind] || entry.kind, entry.note]
        .forEach((text) => { row.insertCell().textContent = text; });
    });
    return table;
  }

  function duration(seconds) {
    return seconds < 60 ? seconds + " s" : Math.floor(seconds / 60) + " min " + (seconds % 60) + " s";
  }

  // options: api(path, settings), path, admin, first (the first answer). The list is painted again while something
  // is being made, so the form stays apart from it and keeps its text.
  function mount(box, options) {
    const { api, path, admin, first } = options;
    let viewer = null;
    let timer = 0;
    let price;
    const cost = el("p", "muted", "Według cennika Tripo z grudnia 2026 jeden model kosztuje około 40 kredytów Tripo.");
    const retryLabel = (model) => (!model.paidRetry ? "Ponów bez opłaty" : model.price ? "Ponów za " + model.price : "Ponów (nowe zlecenie)");

    const connection = el("div", "admin-key");
    const state = el("span", "muted", "");
    const check = button("Sprawdź połączenie z Tripo", () => act(async () => {
      paintCheck((await api(path + "/check", { method: "POST", body: {} })).check);
      schedule(2000);
    }));
    connection.append(check, state);

    const form = el("form", "admin-model-form");
    const prompt = document.createElement("textarea");
    const kind = kindSelect("unit");
    const example = () => { prompt.placeholder = EXAMPLES[kind.value]; };
    kind.addEventListener("change", example);
    example();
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
    form.append(kind, prompt, name, faces, send, cost);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      send.disabled = true;
      act(async () => {
        await api(path, { method: "POST", body: { prompt: prompt.value, name: name.value, faces: Number(faces.value), kind: kind.value, price } });
        prompt.value = "";
        name.value = "";
      }).finally(() => {
        send.disabled = false;
        refresh().catch((error) => { problem.textContent = error.message; });
      });
    });

    const purse = el("p", "", "");
    const past = document.createElement("details");
    const problem = el("p", "error", "");
    const detail = el("div", "admin-model-detail");
    const list = el("div", "admin-models");
    if (admin) box.append(connection);
    else box.append(purse, past);
    box.append(form, problem, detail, list);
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
        if (!box.contains(list)) return;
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
      const data = await api(path);
      if (box.contains(list)) paint(data);
    }

    function paint(data) {
      if (admin) paintCheck(data.check);
      else {
        price = data.price;
        purse.textContent = "Twoje kredyty: " + data.balance;
        cost.textContent = "Model kosztuje " + data.price + " kredytów. Jeśli się nie uda, kredyty wracają.";
        send.disabled = data.balance < data.price;
        past.replaceChildren(el("summary", "", "Historia kredytów"), history(data.entries));
      }
      const ids = new Set(data.models.map((model) => model.id));
      Array.from(cards.keys()).filter((id) => !ids.has(id)).forEach((id) => {
        cards.get(id).node.remove();
        cards.delete(id);
      });
      data.models.forEach((model, index) => {
        // Links to pictures change with every answer, so only a real change paints a card again.
        const mark = JSON.stringify({ ...model, previewUrl: "", seconds: model.status === "working" ? 0 : model.seconds });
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

    // Between the answers of the server the time runs on by itself.
    const clock = setInterval(() => {
      list.querySelectorAll("[data-since]").forEach((node) => {
        node.textContent = duration(Math.max(0, Math.round((Date.now() - Number(node.dataset.since)) / 1000)));
      });
    }, 1000);

    function costOf(model) {
      if (!admin) return model.refunded ? "0 kredytów (zwrot)" : model.price ? model.price + " kredytów" : "na koszt fabryki";
      const tripo = model.credits || (model.status === "working" ? 40 : 0);
      if (!tripo) return "bez opłaty";
      return (model.credits ? "" : "ok. ") + tripo + " kredytów Tripo, ok. " + (tripo / 100).toFixed(2).replace(".", ",") + " USD";
    }

    function facts(model) {
      const row = el("p", "admin-model-facts");
      const time = el("strong", "", duration(model.seconds));
      if (model.status === "working") time.dataset.since = Date.now() - model.seconds * 1000;
      row.append("Czas: ", time, " · Koszt: ", el("strong", "", costOf(model)));
      return row;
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
        await api(path + "/" + encodeURIComponent(model.id) + "/" + action, { method: "POST", body: {} });
        await refresh();
      });
      if (model.status === "working") {
        const bar = document.createElement("progress");
        bar.max = 100;
        bar.value = model.progress;
        card.append(bar, el("span", "muted", "Powstaje w tle… " + model.progress + "%. Możesz zamknąć stronę i wrócić później."), facts(model));
        return card;
      }
      const actions = el("div", "admin-model-actions");
      if (model.status === "error") {
        card.append(el("span", "error", model.error + (model.refunded ? " Kredyty wróciły na konto." : "")));
        actions.append(button(retryLabel(model), () => post("retry"), true));
      } else {
        card.append(el("span", "muted", (model.bytes / 1048576).toFixed(1).replace(".", ",") + " MB" + (model.listed ? " · na półce" : "")));
        const type = kindSelect(model.kind);
        type.addEventListener("change", () => act(async () => {
          await api(path + "/" + encodeURIComponent(model.id) + "/kind", { method: "POST", body: { kind: type.value } });
          await refresh();
        }));
        card.append(type);
        actions.append(button("Obejrzyj", () => act(() => show(model.id))));
        if (admin) actions.append(button(model.listed ? "Zdejmij z półki" : "Na półkę fabryki", () => post(model.listed ? "unpublish" : "publish"), !model.listed));
      }
      if (!model.listed) {
        actions.append(button("Usuń", () => {
          if (!window.confirm("Usunąć model „" + model.name + "”? Pliku nie da się odzyskać." + (model.status === "error" && model.price && !model.refunded ? " Ponowienie jest bezpłatne, a usunięcie nie zwraca kredytów." : ""))) return;
          if (opened === model.id) closeDetail();
          post("delete");
        }));
      }
      card.append(facts(model), actions);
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
      const { model } = await api(path + "/" + encodeURIComponent(id));
      const module = await import("/resources-viewer.js");
      if (opened !== id || !box.contains(detail)) return;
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
    return {
      stop() {
        clearTimeout(timer);
        clearInterval(clock);
        closeDetail();
      },
    };
  }

  window.CGFModels = { history, mount };
})();
