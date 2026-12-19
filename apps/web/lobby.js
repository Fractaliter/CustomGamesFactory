(function () {
  const RACES = ["Losowa", "Człowiek", "Ork", "Nieumarły", "Nocny elf"];
  const API = ((window.CGF_AUTH && window.CGF_AUTH.apiBase) || "/api").replace(/\/+$/, "");

  window.CGFLobby = {
    render(root, user) {
      const state = {
        maps: [],
        games: [],
        chat: [],
        room: null,
        selectedId: null,
        view: "list",
        roomId: null,
        dialog: null,
        pickedMapId: null,
        notice: "",
        busy: false,
        nickname: playerName(user),
      };
      let pollTimer = null;
      let beatTimer = null;
      let countTimer = null;
      let stopped = false;

      function token() {
        return user.tokens && (user.tokens.id_token || user.tokens.access_token);
      }

      async function api(path, options) {
        const settings = options || {};
        const headers = { "content-type": "application/json" };
        if (settings.auth !== false) {
          const access = token();
          if (!access) throw new Error("Brak sesji.");
          headers.authorization = "Bearer " + access;
        }
        const response = await fetch(API + path, {
          method: settings.method || "GET",
          headers,
          body: settings.body ? JSON.stringify(settings.body) : undefined,
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || data.message || ("Serwer odrzucił żądanie (" + response.status + ")."));
        return data;
      }

      function stopTimers() {
        stopped = true;
        clearInterval(pollTimer);
        clearInterval(beatTimer);
        clearInterval(countTimer);
      }

      function paint() {
        const draft = root.querySelector(".bnet-say input");
        const draftValue = draft ? draft.value : "";
        const draftFocused = draft && document.activeElement === draft;
        root.replaceChildren();
        const shell = el("section", "bnet");
        shell.append(titleBar(), state.view === "room" ? roomPane() : listPane());
        if (state.view !== "room") shell.append(commandBar());
        root.append(shell);
        root.querySelectorAll(".bnet-log").forEach((log) => {
          log.scrollTop = log.scrollHeight;
        });
        const nextDraft = root.querySelector(".bnet-say input");
        if (nextDraft && draftValue) nextDraft.value = draftValue;
        if (nextDraft && draftFocused) nextDraft.focus();
      }

      function titleBar() {
        const bar = el("div", "bnet-title");
        const channel = el("div", "bnet-channel");
        channel.textContent = state.room ? "Gra: " + state.room.name : "Kanał: Custom Games";
        const who = el("div", "bnet-who");
        who.textContent = state.nickname || playerName(user);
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
        if (!state.games.length) {
          list.append(el("p", "bnet-notice", "Brak otwartych gier. Utwórz pierwszą."));
        }
        state.games.forEach((game) => {
          const row = el("button", "bnet-row");
          row.type = "button";
          row.setAttribute("role", "option");
          if (game.id === state.selectedId) row.classList.add("is-selected");
          row.append(
            el("span", "bnet-col", game.name),
            el("span", "bnet-col", game.mapName || mapName(game.mapId)),
            el("span", "bnet-col", game.hostName),
            el("span", "bnet-col", game.players + "/" + game.slots),
          );
          row.addEventListener("click", () => {
            state.selectedId = game.id;
            state.notice = "";
            paint();
          });
          row.addEventListener("dblclick", () => joinGame(game.id));
          list.append(row);
        });
        board.append(mapShelf(), head, list);
        wrap.append(board, chatPane("Kanał", state.chat, sendChannel, "Napisz na kanale"));
        return wrap;
      }

      function chatPane(labelText, lines, onSend, placeholder) {
        const side = el("aside", "bnet-chat");
        const label = el("div", "bnet-chat-label", labelText);
        const log = el("div", "bnet-log");
        visibleChat(lines).forEach((line) => {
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
          input.value = "";
          onSend(text);
        });
        side.append(label, log, form);
        return side;
      }

      function visibleChat(lines) {
        const copy = (lines || []).slice();
        if (state.room && state.room.status === "counting") {
          const left = Math.max(1, Math.ceil((state.room.countdownEndsAt - Date.now()) / 1000));
          const text = "Start za " + left + ".";
          if (!copy.some((line) => line.text === text)) copy.push({ from: "Gra", text });
        }
        if (state.room && state.room.status === "started" && !copy.some((line) => line.text === "Start.")) {
          copy.push({ from: "Gra", text: "Start." });
        }
        return copy;
      }

      function roomPane() {
        const game = state.room;
        const pane = el("div", "bnet-room");
        if (!game) {
          pane.append(el("p", "bnet-notice", "Tej gry już nie ma na liście."));
          return pane;
        }
        const me = user.sub;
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
          const name = el("span", "bnet-slot-name", player.name + (player.sub === game.hostSub ? "  gospodarz" : ""));
          const race = el("span", "bnet-race", player.race);
          if (player.sub === me && game.status === "open") {
            race.title = "Zmień rasę";
            race.addEventListener("click", () => cycleRace(player.race));
          }
          const ready = el("span", "bnet-ready" + (player.ready ? " is-on" : ""), player.ready ? "GOTÓW" : "—");
          slot.append(swatch, name, race, el("span", "", String(player.team)), ready);
          slots.append(slot);
        }
        const mapCard = el("aside", "bnet-mapcard");
        mapCard.append(previewImage(game.mapPreview || mapPreview(game.mapId), game.mapName || mapName(game.mapId)));
        mapCard.append(el("h2", "bnet-room-title", game.name));
        mapCard.append(el("p", "bnet-meta", "Mapa: " + (game.mapName || mapName(game.mapId))));
        mapCard.append(el("p", "bnet-meta", "Widok: " + (game.mapView || "isometric")));
        mapCard.append(el("p", "bnet-hash", "Hash: " + shortHash(game.mapHash || mapHash(game.mapId))));
        const readyCount = game.players.filter((player) => player.ready).length;
        mapCard.append(el("p", "bnet-meta", "Gotowi: " + readyCount + "/" + game.players.length));
        const mePlayer = game.players.find((player) => player.sub === me);
        const actions = el("div", "bnet-dialog-actions");
        if (mePlayer) {
          const readyButton = button(mePlayer.ready ? "Cofnij gotowość" : "Gotów", () => setReady(!mePlayer.ready));
          readyButton.disabled = game.status !== "open" || state.busy;
          actions.append(readyButton);
        }
        const start = button("Rozpocznij grę", startGame);
        start.disabled = game.hostSub !== me || game.status !== "open" || state.busy;
        actions.append(start);
        if (mePlayer && game.status === "started") {
          actions.append(button("Wejdź do gry", () => {
            window.location.href = "/play/" + encodeURIComponent(game.id);
          }));
          actions.append(button("Uruchom CGFClient", () => {
            if (window.CGFClient) window.CGFClient.launch(game.id);
          }));
        }
        actions.append(button("Opuść grę", leaveGame));
        mapCard.append(actions);
        if (state.notice) mapCard.append(el("p", "bnet-notice", state.notice));
        stage.append(slots, mapCard);
        pane.append(stage, chatPane("Czat", game.chat, sendRoom, "Napisz w pokoju"));
        return pane;
      }

      function commandBar() {
        const bar = el("div", "bnet-commands");
        bar.append(
          button("Utwórz grę", openCreate),
          button("Dołącz", () => joinGame(state.selectedId)),
          button("Odśwież", () => refreshList()),
          button("Uruchom CGFClient", () => {
            if (window.CGFClient) window.CGFClient.launch();
          }),
        );
        const note = el("p", "bnet-status", state.notice || statusLine());
        const dock = el("div", "bnet-dock");
        dock.append(bar, note);
        if (state.dialog) dock.append(createDialog());
        return dock;
      }

      function statusLine() {
        return "Gier na kanale: " + state.games.length + "  ·  map oficjalnych: " + state.maps.length;
      }

      function mapShelf() {
        const shelf = el("div", "bnet-shelf");
        shelf.append(el("p", "bnet-meta", "Oficjalne mapy strategii"));
        const row = el("div", "bnet-maps");
        if (!state.maps.length) row.append(el("p", "bnet-notice", "Nie ma jeszcze oficjalnej mapy z hashem."));
        state.maps.forEach((item) => {
          const card = document.createElement("button");
          card.type = "button";
          card.className = "bnet-map";
          card.append(previewImage(item.previewUrl, item.name));
          card.append(el("span", "bnet-map-name", item.name));
          card.append(el("span", "bnet-meta", item.players + " graczy · " + (item.view || "isometric")));
          card.append(el("span", "bnet-hash", shortHash(item.hash)));
          card.addEventListener("click", () => {
            state.pickedMapId = item.id;
            state.dialog = "create";
            state.notice = "";
            paint();
          });
          row.append(card);
        });
        shelf.append(row);
        return shelf;
      }

      function previewImage(url, alt) {
        if (!url) return el("div", "bnet-preview", "");
        const img = document.createElement("img");
        img.className = "bnet-preview";
        img.src = url;
        img.alt = alt || "Podgląd mapy";
        return img;
      }

      function openCreate() {
        state.dialog = state.dialog === "create" ? null : "create";
        paint();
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
          option.textContent = item.name + " · " + item.players + " graczy";
          if (item.id === state.pickedMapId) option.selected = true;
          map.append(option);
        });
        const slots = document.createElement("select");
        slots.setAttribute("aria-label", "Liczba miejsc");
        function fillSlots() {
          const chosen = state.maps.find((item) => item.id === map.value) || state.maps[0];
          slots.innerHTML = "";
          const count = chosen ? chosen.players : 2;
          const option = document.createElement("option");
          option.value = String(count);
          option.textContent = count + " miejsca";
          slots.append(option);
        }
        map.addEventListener("change", fillSlots);
        fillSlots();
        const row = el("div", "bnet-dialog-actions");
        row.append(button("Anuluj", () => {
          state.dialog = null;
          paint();
        }, "button"), button("Utwórz", null, "submit"));
        box.append(name, map, slots, row);
        box.addEventListener("submit", (event) => {
          event.preventDefault();
          createGame(name.value.trim(), map.value, Number(slots.value));
        });
        return box;
      }

      async function refreshList() {
        try {
          const [maps, lobbies, channel, account] = await Promise.all([
            api("/maps", { auth: false }),
            api("/lobbies", { auth: false }),
            api("/channel", { auth: false }),
            api("/account").catch(() => null),
          ]);
          state.maps = (maps.maps || []).filter((item) => item.id === "two-camps");
          state.games = (lobbies.lobbies || []).filter((game) => game.mapId === "two-camps");
          state.chat = channel.chat || [];
          if (account && account.account && account.account.nickname) {
            state.nickname = account.account.nickname;
          }
          if (state.view === "list" && !state.dialog) paint();
        } catch (error) {
          state.notice = error.message;
          if (state.view === "list" && !state.dialog) paint();
        }
      }

      async function refreshRoom() {
        if (!state.roomId || state.view !== "room") return;
        try {
          const data = await api("/lobbies/" + encodeURIComponent(state.roomId));
          state.room = data.lobby;
          state.notice = state.room.status === "started" ? "Odliczanie skończone. Wejdź do gry." : "";
          paint();
        } catch (error) {
          state.notice = error.message;
          state.view = "list";
          state.room = null;
          state.roomId = null;
          await refreshList();
        }
      }

      async function createGame(name, mapId, slots) {
        if (mapId !== "two-camps") {
          state.notice = "Ta mapa jest teraz nieaktywna.";
          paint();
          return;
        }
        try {
          const data = await api("/lobbies", { method: "POST", body: { name, mapId, slots } });
          state.dialog = null;
          enterRoom(data.lobby);
        } catch (error) {
          state.notice = error.message;
          paint();
        }
      }

      async function joinGame(id) {
        if (!id) {
          state.notice = "Najpierw wybierz grę z listy.";
          paint();
          return;
        }
        try {
          const data = await api("/lobbies/" + encodeURIComponent(id) + "/join", { method: "POST", body: {} });
          enterRoom(data.lobby);
        } catch (error) {
          state.notice = error.message;
          paint();
        }
      }

      function enterRoom(lobby) {
        state.room = lobby;
        state.roomId = lobby.id;
        state.selectedId = lobby.id;
        state.view = "room";
        state.dialog = null;
        state.notice = "";
        paint();
        armCountdown();
      }

      async function leaveGame() {
        if (state.roomId) {
          try {
            await api("/lobbies/" + encodeURIComponent(state.roomId) + "/leave", { method: "POST", body: {} });
          } catch (error) {
            state.notice = error.message;
          }
        }
        state.view = "list";
        state.room = null;
        state.roomId = null;
        clearInterval(countTimer);
        await refreshList();
      }

      async function setReady(ready) {
        try {
          const data = await api("/lobbies/" + encodeURIComponent(state.roomId) + "/ready", {
            method: "POST",
            body: { ready },
          });
          state.room = data.lobby;
          paint();
        } catch (error) {
          state.notice = error.message;
          paint();
        }
      }

      async function cycleRace(current) {
        const next = RACES[(RACES.indexOf(current) + 1) % RACES.length];
        try {
          const data = await api("/lobbies/" + encodeURIComponent(state.roomId) + "/race", {
            method: "POST",
            body: { race: next },
          });
          state.room = data.lobby;
          paint();
        } catch (error) {
          state.notice = error.message;
          paint();
        }
      }

      async function startGame() {
        if (state.room && state.room.mapId !== "two-camps") {
          state.notice = "Ta mapa jest teraz nieaktywna.";
          paint();
          return;
        }
        try {
          const data = await api("/lobbies/" + encodeURIComponent(state.roomId) + "/start", { method: "POST", body: {} });
          state.room = data.lobby;
          paint();
          armCountdown();
        } catch (error) {
          state.notice = error.message;
          paint();
        }
      }

      async function sendChannel(text) {
        try {
          const data = await api("/channel", { method: "POST", body: { text } });
          state.chat = data.chat || [];
          paint();
        } catch (error) {
          state.notice = error.message;
          paint();
        }
      }

      async function sendRoom(text) {
        try {
          const data = await api("/lobbies/" + encodeURIComponent(state.roomId) + "/chat", {
            method: "POST",
            body: { text },
          });
          state.room = data.lobby;
          paint();
        } catch (error) {
          state.notice = error.message;
          paint();
        }
      }

      function armCountdown() {
        clearInterval(countTimer);
        if (!state.room || state.room.status !== "counting") return;
        countTimer = setInterval(() => {
          if (!state.room || state.view !== "room") return;
          if (state.room.status === "counting" && Date.now() >= state.room.countdownEndsAt) {
            refreshRoom();
            return;
          }
          paint();
        }, 500);
      }

      function mapName(id) {
        const found = state.maps.find((map) => map.id === id);
        return found ? found.name : "Nieznana mapa";
      }

      function mapPreview(id) {
        const found = state.maps.find((map) => map.id === id);
        return found ? found.previewUrl : "";
      }

      function mapHash(id) {
        const found = state.maps.find((map) => map.id === id);
        return found ? found.hash : "";
      }

      function shortHash(hash) {
        return hash ? hash.slice(0, 12) : "brak";
      }

      paint();
      refreshList();
      pollTimer = setInterval(() => {
        if (stopped) return;
        if (state.view === "room") refreshRoom().then(armCountdown);
        else refreshList();
      }, 2000);
      beatTimer = setInterval(() => {
        if (stopped || state.view !== "room" || !state.roomId) return;
        api("/lobbies/" + encodeURIComponent(state.roomId) + "/heartbeat", { method: "POST", body: {} }).catch(() => {});
      }, 30000);
      window.addEventListener("pagehide", stopTimers, { once: true });
    },
  };

  function playerName(user) {
    const email = user.email || "gracz";
    const name = email.split("@")[0];
    return name.slice(0, 16) || "gracz";
  }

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
