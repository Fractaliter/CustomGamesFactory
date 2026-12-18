(function () {
  const KEY = "cgf.lobby";

  const COLORS = ["#c23b3b", "#2f62d6", "#1aa3a3", "#7a3cc4", "#d6c23a", "#d67a22", "#3aaa45", "#d45b9a"];
  const RACES = ["Losowa", "Człowiek", "Ork", "Nieumarły", "Nocny elf"];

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
        counting: false,
      };
      let ticker = null;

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
        shell.append(titleBar(), state.view === "room" ? roomPane() : listPane());
        if (state.view !== "room") shell.append(commandBar());
        root.append(shell);
        root.querySelectorAll(".bnet-log").forEach((log) => {
          log.scrollTop = log.scrollHeight;
        });
      }

      function seated(game) {
        normalizeGame(game);
        return game.players;
      }

      function normalizeGame(game) {
        game.players = game.players.map((entry, index) => {
          if (typeof entry === "string") {
            return {
              name: entry,
              ready: entry !== game.host,
              race: index % 2 ? "Ork" : "Człowiek",
              color: COLORS[index % COLORS.length],
              team: (index % 2) + 1,
            };
          }
          return entry;
        });
        if (!Array.isArray(game.roomChat)) {
          game.roomChat = [{ from: "Gra", text: "Pokój otwarty. Każdy gracz ustawia gotowość, potem gospodarz rozpoczyna." }];
        }
        return game;
      }

      function stopCountdown() {
        if (ticker) clearInterval(ticker);
        ticker = null;
        state.counting = false;
      }

      function titleBar() {
        const bar = el("div", "bnet-title");
        const channel = el("div", "bnet-channel");
        const game = state.view === "room" ? state.games.find((item) => item.id === state.roomId) : null;
        channel.textContent = game ? "Gra: " + game.name : "Kanał: Custom Games";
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
            el("span", "bnet-col", seated(game).length + "/" + game.slots),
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
        wrap.append(board, chatPane("Kanał", state.chat, (text) => {
          say(playerName(user), text);
          paint();
        }, "Napisz na kanale"));
        return wrap;
      }

      function chatPane(labelText, lines, onSend, placeholder) {
        const side = el("aside", "bnet-chat");
        const label = el("div", "bnet-chat-label", labelText);
        const log = el("div", "bnet-log");
        lines.forEach((line) => {
          const row = el("p", "bnet-line");
          const from = el("span", "bnet-from", line.from + ":");
          row.append(from, document.createTextNode(" " + line.text));
          log.append(row);
        });
        const form = el("form", "bnet-say");
        const input = document.createElement("input");
        input.type = "text";
        input.maxLength = 120;
        input.placeholder = placeholder;
        input.setAttribute("aria-label", placeholder);
        form.append(input);
        form.addEventListener("submit", (event) => {
          event.preventDefault();
          const text = input.value.trim();
          if (!text) return;
          onSend(text);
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
        normalizeGame(game);
        const me = playerName(user);
        const stage = el("div", "bnet-stage");
        const slots = el("ol", "bnet-slots");
        const head = el("li", "bnet-slot bnet-slot-head");
        ["", "Gracz", "Rasa", "Drużyna", "Gotów"].forEach((label) => head.append(el("span", "", label)));
        slots.append(head);
        for (let index = 0; index < game.slots; index += 1) {
          const player = game.players[index];
          const slot = el("li", "bnet-slot");
          const swatch = el("span", "bnet-swatch");
          if (player) swatch.style.background = player.color;
          if (!player) {
            slot.append(swatch, el("span", "bnet-slot-name", "Otwarte"), el("span", "", "—"), el("span", "", "—"), el("span", "", "—"));
            slots.append(slot);
            continue;
          }
          const name = el("span", "bnet-slot-name", player.name + (player.name === game.host ? "  gospodarz" : ""));
          const race = el("span", "bnet-race", player.race);
          if (player.name === me && !state.counting) {
            race.title = "Zmień rasę";
            race.addEventListener("click", () => {
              const next = RACES[(RACES.indexOf(player.race) + 1) % RACES.length];
              player.race = next;
              game.roomChat.push({ from: "Gra", text: me + " zmienia rasę na " + next + "." });
              persist();
              paint();
            });
          }
          const ready = el("span", "bnet-ready" + (player.ready ? " is-on" : ""), player.ready ? "GOTÓW" : "—");
          slot.append(swatch, name, race, el("span", "", String(player.team)), ready);
          slots.append(slot);
        }
        const mapCard = el("aside", "bnet-mapcard");
        mapCard.append(el("div", "bnet-preview", ""));
        mapCard.append(el("h2", "bnet-room-title", game.name));
        mapCard.append(el("p", "bnet-meta", "Mapa: " + mapName(state.maps, game.mapId)));
        const readyCount = game.players.filter((player) => player.ready).length;
        mapCard.append(el("p", "bnet-meta", "Gotowi: " + readyCount + "/" + game.players.length));
        const mePlayer = game.players.find((player) => player.name === me);
        const actions = el("div", "bnet-dialog-actions");
        if (mePlayer) {
          const readyButton = button(mePlayer.ready ? "Cofnij gotowość" : "Gotów", () => {
            if (state.counting) return;
            mePlayer.ready = !mePlayer.ready;
            game.roomChat.push({
              from: "Gra",
              text: me + (mePlayer.ready ? " jest gotów." : " cofa gotowość."),
            });
            persist();
            paint();
          });
          readyButton.disabled = state.counting;
          actions.append(readyButton);
        }
        const start = button("Rozpocznij grę", () => beginGame(game));
        start.disabled = game.host !== me || state.counting;
        actions.append(start, button("Opuść grę", leaveGame));
        mapCard.append(actions);
        if (state.notice) mapCard.append(el("p", "bnet-notice", state.notice));
        stage.append(slots, mapCard);
        pane.append(stage, chatPane("Czat", game.roomChat, (text) => {
          game.roomChat.push({ from: me, text });
          persist();
          paint();
        }, "Napisz w pokoju"));
        return pane;
      }

      function beginGame(game) {
        if (state.counting || game.host !== playerName(user)) return;
        normalizeGame(game);
        if (!game.players.length || game.players.some((player) => !player.ready)) {
          game.roomChat.push({ from: "Gra", text: "Nie wszyscy są gotowi." });
          persist();
          paint();
          return;
        }
        state.counting = true;
        let left = 5;
        const tick = () => {
          const still = state.roomId === game.id && state.games.some((item) => item.id === game.id);
          if (!still) {
            stopCountdown();
            return;
          }
          game.roomChat.push({ from: "Gra", text: left > 0 ? "Start za " + left + "." : "Start." });
          if (left === 0) {
            stopCountdown();
            state.notice = "Odliczanie skończone. Klient meczu nie jest podłączony.";
          } else {
            left -= 1;
          }
          persist();
          paint();
        };
        tick();
        ticker = setInterval(tick, 1000);
      }

      function commandBar() {
        const bar = el("div", "bnet-commands");
        bar.append(
          button("Wgraj mapę", openUpload),
          button("Utwórz grę", openCreate),
          button("Dołącz", () => joinGame(state.selectedId)),
          button("Odśwież", () => {
            state.notice = "";
            paint();
          }),
        );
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
            players: [{ name: host, ready: false, race: "Losowa", color: COLORS[0], team: 1 }],
            roomChat: [{ from: "Gra", text: host + " utworzył grę. Ustaw gotowość." }],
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
        normalizeGame(game);
        if (!game.players.some((player) => player.name === name)) {
          if (game.players.length >= game.slots) {
            state.notice = "Brak wolnego miejsca.";
            state.selectedId = game.id;
            paint();
            return;
          }
          game.players.push({
            name,
            ready: false,
            race: "Losowa",
            color: COLORS[game.players.length % COLORS.length],
            team: (game.players.length % 2) + 1,
          });
          game.roomChat.push({ from: "Gra", text: name + " dołączył." });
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
        stopCountdown();
        if (game) {
          normalizeGame(game);
          if (game.players.some((player) => player.name === name)) {
            if (game.host === name) {
              state.games = state.games.filter((item) => item.id !== game.id);
              say("Kanał", name + " zamknął grę " + game.name + ".");
            } else {
              game.players = game.players.filter((player) => player.name !== name);
              say("Kanał", name + " opuścił " + game.name + ".");
            }
            persist();
          }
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
