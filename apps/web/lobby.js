(function () {
  const KEY = "cgf.lobby";

  const SEED_MAPS = [
    { id: "ash-valley", name: "Dolina Popiołu", official: true },
    { id: "two-camps", name: "Dwa obozy", official: true },
    { id: "north-gorge", name: "Wąwóz północy", official: true },
  ];

  const SEED_GAMES = [
    { id: "g-mid", name: "2 na 2, środek", mapId: "ash-valley", host: "Grim", slots: 4, players: ["Grim", "Ash"] },
    { id: "g-ffa", name: "Szybkie FFA", mapId: "north-gorge", host: "Stone", slots: 8, players: ["Stone"] },
    { id: "g-train", name: "Trening", mapId: "two-camps", host: "Mira", slots: 2, players: ["Mira", "Vex"] },
  ];

  function loadExtra() {
    try {
      const raw = JSON.parse(sessionStorage.getItem(KEY) || "{}");
      return {
        maps: Array.isArray(raw.maps) ? raw.maps : [],
        games: Array.isArray(raw.games) ? raw.games : [],
        chat: Array.isArray(raw.chat) ? raw.chat : [],
      };
    } catch {
      return { maps: [], games: [], chat: [] };
    }
  }

  function saveExtra(extra) {
    sessionStorage.setItem(KEY, JSON.stringify(extra));
  }

  function playerName(user) {
    const email = user.email || "gracz";
    const name = email.split("@")[0];
    return name.slice(0, 16) || "gracz";
  }

  function mapName(maps, id) {
    const found = maps.find((map) => map.id === id);
    return found ? found.name : "Nieznana mapa";
  }

  window.CGFLobby = {
    render(root, user) {
      const extra = loadExtra();
      const state = {
        maps: SEED_MAPS.concat(extra.maps),
        games: SEED_GAMES.concat(extra.games),
        chat: extra.chat.length
          ? extra.chat
          : [{ from: "Kanał", text: "Custom Games. Wybierz grę albo wgraj mapę." }],
        selectedId: null,
        view: "list",
        roomId: null,
        dialog: null,
        notice: "",
      };

      function persist() {
        saveExtra({
          maps: state.maps.filter((map) => !map.official),
          games: state.games.filter((game) => !SEED_GAMES.some((seed) => seed.id === game.id)),
          chat: state.chat.slice(-40),
        });
      }

      function say(from, text) {
        state.chat.push({ from, text });
        persist();
      }

      function paint() {
        root.replaceChildren();
        const shell = el("section", "bnet");
        shell.append(titleBar(), state.view === "room" ? roomPane() : listPane(), commandBar());
        root.append(shell);
      }

      function titleBar() {
        const bar = el("div", "bnet-title");
        const channel = el("div", "bnet-channel");
        channel.textContent = "Kanał: Custom Games";
        const who = el("div", "bnet-who");
        who.textContent = playerName(user);
        bar.append(channel, who);
        return bar;
      }

      function listPane() {
        const wrap = el("div", "bnet-body");
        const board = el("div", "bnet-board");
        const head = el("div", "bnet-head");
        ["Gra", "Mapa", "Gospodarz", "Gracze"].forEach((label) => {
          head.append(el("span", "bnet-col", label));
        });
        const list = el("div", "bnet-list");
        list.setAttribute("role", "listbox");
        list.setAttribute("aria-label", "Otwarte gry");
        state.games.forEach((game) => {
          const row = el("button", "bnet-row");
          row.type = "button";
          row.setAttribute("role", "option");
          if (game.id === state.selectedId) row.classList.add("is-selected");
          row.append(
            el("span", "bnet-col", game.name),
            el("span", "bnet-col", mapName(state.maps, game.mapId)),
            el("span", "bnet-col", game.host),
            el("span", "bnet-col", game.players.length + "/" + game.slots),
          );
          row.addEventListener("click", () => {
            state.selectedId = game.id;
            state.notice = "";
            paint();
          });
          row.addEventListener("dblclick", () => joinGame(game.id));
          list.append(row);
        });
        board.append(head, list);
        wrap.append(board, chatPane());
        return wrap;
      }

      function chatPane() {
        const side = el("aside", "bnet-chat");
        const label = el("div", "bnet-chat-label", "Kanał");
        const log = el("div", "bnet-log");
        state.chat.forEach((line) => {
          const row = el("p", "bnet-line");
          const from = el("span", "bnet-from", line.from);
          row.append(from, document.createTextNode(" " + line.text));
          log.append(row);
        });
        const form = el("form", "bnet-say");
        const input = document.createElement("input");
        input.type = "text";
        input.maxLength = 120;
        input.placeholder = "Napisz na kanale";
        input.setAttribute("aria-label", "Wiadomość na kanale");
        form.append(input);
        form.addEventListener("submit", (event) => {
          event.preventDefault();
          const text = input.value.trim();
          if (!text) return;
          say(playerName(user), text);
          paint();
        });
        side.append(label, log, form);
        return side;
      }

      function roomPane() {
        const game = state.games.find((item) => item.id === state.roomId);
        const pane = el("div", "bnet-room");
        if (!game) {
          pane.append(el("p", "bnet-notice", "Tej gry już nie ma na liście."));
          return pane;
        }
        const heading = el("h2", "bnet-room-title", game.name);
        const meta = el("p", "bnet-meta");
        meta.textContent = "Mapa: " + mapName(state.maps, game.mapId) + "  ·  Gospodarz: " + game.host;
        const slots = el("ol", "bnet-slots");
        for (let index = 0; index < game.slots; index += 1) {
          const name = game.players[index];
          const slot = el("li", "bnet-slot");
          const tag = el("span", "bnet-slot-tag", name ? (name === game.host ? "Gospodarz" : "Gracz") : "Otwarte");
          const who = el("span", "bnet-slot-name", name || "—");
          slot.append(tag, who);
          slots.append(slot);
        }
        pane.append(heading, meta, slots);
        if (state.notice) pane.append(el("p", "bnet-notice", state.notice));
        return pane;
      }

      function commandBar() {
        const bar = el("div", "bnet-commands");
        if (state.view === "room") {
          const game = state.games.find((item) => item.id === state.roomId);
          const leave = button("Opuść grę", () => {
            leaveGame();
          });
          const start = button("Rozpocznij", () => {
            if (!game || game.host !== playerName(user)) {
              state.notice = "Rozpocząć może tylko gospodarz.";
              paint();
              return;
            }
            state.notice = "Klient meczu nie jest podłączony. Pokój zostaje na liście.";
            say("Kanał", game.name + ": gospodarz chce rozpocząć. Klienta meczu jeszcze nie ma.");
            paint();
          });
          if (!game || game.host !== playerName(user)) start.disabled = true;
          bar.append(leave, start);
        } else {
          bar.append(
            button("Wgraj mapę", openUpload),
            button("Utwórz grę", openCreate),
            button("Dołącz", () => joinGame(state.selectedId)),
            button("Odśwież", () => {
              state.notice = "";
              paint();
            }),
          );
        }
        const note = el("p", "bnet-status", state.notice || statusLine());
        const dock = el("div", "bnet-dock");
        dock.append(bar, note);
        if (state.dialog) dock.append(state.dialog === "upload" ? uploadDialog() : createDialog());
        return dock;
      }

      function statusLine() {
        return "Gier na kanale: " + state.games.length + "  ·  map lokalnych: " + state.maps.filter((map) => !map.official).length;
      }

      function openUpload() {
        state.dialog = state.dialog === "upload" ? null : "upload";
        paint();
      }

      function openCreate() {
        state.dialog = state.dialog === "create" ? null : "create";
        paint();
      }

      function uploadDialog() {
        const box = el("form", "bnet-dialog");
        box.append(el("h3", "bnet-dialog-title", "Wgraj mapę"));
        box.append(el("p", "bnet-meta", "Plik zostaje w tej karcie. Na półkę serwera jeszcze nie idzie."));
        const file = document.createElement("input");
        file.type = "file";
        file.accept = ".w3x,.w3m,.gpack,.zip,.json";
        file.required = true;
        file.setAttribute("aria-label", "Plik mapy");
        const row = el("div", "bnet-dialog-actions");
        row.append(button("Anuluj", () => {
          state.dialog = null;
          paint();
        }, "button"), button("Dodaj do listy", null, "submit"));
        box.append(file, row);
        box.addEventListener("submit", (event) => {
          event.preventDefault();
          const picked = file.files && file.files[0];
          if (!picked) return;
          const name = picked.name.replace(/\.[^.]+$/, "") || picked.name;
          state.maps.push({
            id: "local-" + Date.now().toString(36),
            name,
            official: false,
            fileName: picked.name,
            bytes: picked.size,
          });
          state.dialog = null;
          state.notice = "Mapa „" + name + "” jest na liście przy tworzeniu gry.";
          say(playerName(user), "wgrał mapę " + name + ".");
          persist();
          paint();
        });
        return box;
      }

      function createDialog() {
        const box = el("form", "bnet-dialog");
        box.append(el("h3", "bnet-dialog-title", "Utwórz grę"));
        const name = document.createElement("input");
        name.type = "text";
        name.required = true;
        name.maxLength = 32;
        name.placeholder = "Nazwa gry";
        name.setAttribute("aria-label", "Nazwa gry");
        const map = document.createElement("select");
        map.setAttribute("aria-label", "Mapa");
        state.maps.forEach((item) => {
          const option = document.createElement("option");
          option.value = item.id;
          option.textContent = item.name + (item.official ? "" : " (lokalna)");
          map.append(option);
        });
        const slots = document.createElement("select");
        slots.setAttribute("aria-label", "Liczba miejsc");
        [2, 4, 8].forEach((count) => {
          const option = document.createElement("option");
          option.value = String(count);
          option.textContent = count + " miejsca";
          if (count === 4) option.selected = true;
          slots.append(option);
        });
        const row = el("div", "bnet-dialog-actions");
        row.append(button("Anuluj", () => {
          state.dialog = null;
          paint();
        }, "button"), button("Utwórz", null, "submit"));
        box.append(name, map, slots, row);
        box.addEventListener("submit", (event) => {
          event.preventDefault();
          const host = playerName(user);
          const game = {
            id: "local-" + Date.now().toString(36),
            name: name.value.trim(),
            mapId: map.value,
            host,
            slots: Number(slots.value),
            players: [host],
          };
          state.games.unshift(game);
          state.selectedId = game.id;
          state.roomId = game.id;
          state.view = "room";
          state.dialog = null;
          state.notice = "Jesteś gospodarzem. Inni widzą tę grę na liście w tej karcie.";
          say("Kanał", host + " otworzył grę " + game.name + ".");
          persist();
          paint();
        });
        return box;
      }

      function joinGame(id) {
        const game = state.games.find((item) => item.id === id);
        if (!game) {
          state.notice = "Najpierw wybierz grę z listy.";
          paint();
          return;
        }
        const name = playerName(user);
        if (!game.players.includes(name)) {
          if (game.players.length >= game.slots) {
            state.notice = "Brak wolnego miejsca.";
            state.selectedId = game.id;
            paint();
            return;
          }
          game.players.push(name);
          persist();
          say("Kanał", name + " dołączył do " + game.name + ".");
        }
        state.selectedId = game.id;
        state.roomId = game.id;
        state.view = "room";
        state.dialog = null;
        state.notice = "";
        paint();
      }

      function leaveGame() {
        const game = state.games.find((item) => item.id === state.roomId);
        const name = playerName(user);
        if (game && game.players.includes(name)) {
          if (game.host === name) {
            state.games = state.games.filter((item) => item.id !== game.id);
            say("Kanał", name + " zamknął grę " + game.name + ".");
          } else {
            game.players = game.players.filter((player) => player !== name);
            say("Kanał", name + " opuścił " + game.name + ".");
          }
          persist();
        }
        state.view = "list";
        state.roomId = null;
        state.notice = "";
        paint();
      }

      paint();
    },
  };

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function button(label, onClick, type) {
    const node = document.createElement("button");
    node.type = type || "button";
    node.className = "bnet-btn";
    node.textContent = label;
    if (onClick) node.addEventListener("click", onClick);
    return node;
  }
})();
