(function () {
  const API = ((window.CGF_AUTH && window.CGF_AUTH.apiBase) || "/api").replace(/\/+$/, "");

  window.CGFLobby = {
    render(root, user) {
      const state = {
        maps: [],
        games: [],
        chat: [],
        selectedId: null,
        notice: "",
        nickname: playerName(user),
      };
      let pollTimer = null;
      let stopped = false;

      async function api(path) {
        const response = await fetch(API + path, { headers: { "content-type": "application/json" } });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || data.message || ("Serwer odrzucił żądanie (" + response.status + ")."));
        return data;
      }

      function stopTimers() {
        stopped = true;
        clearInterval(pollTimer);
      }

      function paint() {
        root.replaceChildren();
        const shell = el("section", "bnet");
        shell.append(titleBar(), listPane(), commandBar());
        root.append(shell);
        root.querySelectorAll(".bnet-log").forEach((log) => {
          log.scrollTop = log.scrollHeight;
        });
      }

      function titleBar() {
        const bar = el("div", "bnet-title");
        const channel = el("div", "bnet-channel");
        channel.textContent = "Kanał: Custom Games";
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
          list.append(el("p", "bnet-notice", "Brak otwartych gier."));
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
          list.append(row);
        });
        board.append(mapShelf(), head, list);
        wrap.append(board, chatPane());
        return wrap;
      }

      function chatPane() {
        const side = el("aside", "bnet-chat");
        const label = el("div", "bnet-chat-label", "Kanał");
        const log = el("div", "bnet-log");
        (state.chat || []).forEach((line) => {
          const row = el("p", "bnet-line");
          const stamp = formatChatTime(line.at);
          if (stamp) row.append(el("span", "bnet-time", stamp));
          const from = el("span", "bnet-from", line.from + ":");
          row.append(from, document.createTextNode(" " + line.text));
          log.append(row);
        });
        side.append(label, log);
        return side;
      }

      function formatChatTime(at) {
        const value = Number(at);
        if (!value) return "";
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return "";
        return date.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
      }

      function commandBar() {
        const bar = el("div", "bnet-commands");
        bar.append(
          button("Odśwież", () => refreshList()),
          button("Uruchom CGFClient", () => {
            if (window.CGFClient) window.CGFClient.launch();
          }),
        );
        const download = document.createElement("a");
        download.className = "bnet-btn";
        download.href = "/download";
        download.textContent = "Pobierz CGFClient";
        bar.append(download);
        const note = el("p", "bnet-status", state.notice || statusLine());
        const dock = el("div", "bnet-dock");
        dock.append(bar, note);
        return dock;
      }

      function statusLine() {
        return "Podgląd. Pokoje zakłada i prowadzi CGFClient. Gier na kanale: " + state.games.length + "  ·  map oficjalnych: " + state.maps.length;
      }

      function mapShelf() {
        const shelf = el("div", "bnet-shelf");
        shelf.append(el("p", "bnet-meta", "Oficjalne mapy strategii"));
        const row = el("div", "bnet-maps");
        if (!state.maps.length) row.append(el("p", "bnet-notice", "Nie ma jeszcze oficjalnej mapy z hashem."));
        state.maps.forEach((item) => {
          const card = document.createElement("a");
          card.className = "bnet-map";
          card.href = "/resources/maps/" + encodeURIComponent(item.id);
          card.append(mapPreview(item));
          card.append(el("span", "bnet-map-name", item.name));
          card.append(el("span", "bnet-meta", item.players + " graczy · " + (item.view || "isometric")));
          card.append(el("span", "bnet-hash", shortHash(item.hash)));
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

      function mapPreview(item) {
        if (window.CGFMapPreview && item && window.CGFMapPreview.canRender(item.id)) {
          return window.CGFMapPreview.create(item, "bnet-preview");
        }
        return previewImage(item.previewUrl, item.name);
      }

      async function refreshList() {
        try {
          const [maps, lobbies, channel] = await Promise.all([
            api("/maps"),
            api("/lobbies"),
            api("/channel"),
          ]);
          state.maps = maps.maps || [];
          state.games = lobbies.lobbies || [];
          state.chat = channel.chat || [];
          paint();
        } catch (error) {
          state.notice = error.message;
          paint();
        }
      }

      function mapName(id) {
        const found = state.maps.find((map) => map.id === id);
        return found ? found.name : "Nieznana mapa";
      }

      function shortHash(hash) {
        return hash ? hash.slice(0, 12) : "brak";
      }

      paint();
      refreshList();
      pollTimer = setInterval(() => {
        if (stopped) return;
        refreshList();
      }, 2000);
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

  function button(label, onClick) {
    const node = document.createElement("button");
    node.type = "button";
    node.className = "bnet-btn";
    node.textContent = label;
    if (onClick) node.addEventListener("click", onClick);
    return node;
  }
})();
