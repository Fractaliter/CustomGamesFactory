(function () {
  const API = ((window.CGF_AUTH && window.CGF_AUTH.apiBase) || "/api").replace(/\/+$/, "");

  const MODES = [
    { id: "rts", name: "RTS", text: "Anioły i Demony. Zbuduj bazę, wydobywaj złoto i drewno, zburz ratusz przeciwnika." },
    { id: "moba", name: "MOBA", text: "Anioły i Demony. Jeden z pięciu bohaterów, dwie drogi i dżungla. Zburz nexus przeciwnika." },
    { id: "siege", name: "Oblężenie", text: "Od 1 do 4 graczy razem. Brońcie nexusa przed 15 falami demonów z trzech dróg." },
    { id: "tower-defense", name: "Tower Defense", text: "Stawiaj wieże, ulepszaj je i zatrzymaj 15 fal, zanim dojdą do portalu." },
    { id: "two-camps", name: "Dwa obozy", text: "Stawiaj i ulepszaj budynki, a wojsko samo ruszy na ratusz przeciwnika." },
  ];

  window.CGFLobby = {
    // A mode marked soon waits for its client release and stays off the home page.
    modes: MODES.filter((mode) => !mode.soon),
    modeCard,
    render(root, user) {
      const state = { maps: [], playerMaps: [], games: [], chat: [], notice: "", loaded: false };
      let shown = "";

      async function api(path) {
        const response = await fetch(API + path, { headers: { "content-type": "application/json" } });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || data.message || ("Serwer odrzucił żądanie (" + response.status + ")."));
        return data;
      }

      function paint() {
        // The channel is polled every two seconds. An unchanged page keeps its scroll and focus.
        const next = JSON.stringify(state);
        if (next === shown) return;
        shown = next;
        const old = root.querySelector(".bnet-log");
        const keep = old && old.scrollTop + old.clientHeight < old.scrollHeight - 8 ? old.scrollTop : null;
        const shell = el("div", "lobby");
        const main = el("div", "lobby-main");
        main.append(playPlate(), gamesPlate(), mapsPlate());
        if (window.CGFBoards) main.append(boardsPlate());
        if (state.playerMaps.length) main.append(playerMapsPlate());
        shell.append(main, channelPlate());
        root.replaceChildren(shell);
        const log = root.querySelector(".bnet-log");
        log.scrollTop = keep === null ? log.scrollHeight : keep;
      }

      function playPlate() {
        const plate = el("section", "panel seam lobby-play");
        const text = el("div");
        text.append(el("h1", "", "Kanał Custom Games"), el("p", "muted", "Podgląd. Pokoje zakłada i prowadzi CGFClient."));
        const actions = el("div", "lobby-actions");
        const launch = el("button", "primary", "Uruchom CGFClient");
        launch.type = "button";
        launch.addEventListener("click", () => {
          if (window.CGFClient) window.CGFClient.launch();
        });
        const download = el("a", "button", "Pobierz CGFClient");
        download.href = "/download";
        actions.append(launch, download);
        plate.append(text, actions);
        return plate;
      }

      function gamesPlate() {
        const plate = el("section", "plate");
        plate.append(plateHead("Otwarte gry", state.games.length ? "na liście: " + state.games.length : ""));
        if (state.notice) plate.append(el("p", "error", state.notice));
        if (!state.games.length) {
          plate.append(el("p", "muted", state.loaded ? "Brak otwartych gier. Załóż pokój w CGFClient, a pojawi się tutaj." : "Wczytuję listę…"));
          return plate;
        }
        const list = el("ul", "games");
        state.games.forEach((game) => {
          const row = el("li", game.players >= game.slots ? "game is-full" : "game");
          const text = el("div");
          text.append(el("span", "game-name", game.name), el("span", "muted", (game.mapName || mapName(game.mapId)) + " · " + game.hostName));
          row.append(text, el("span", "game-seats", game.players + "/" + game.slots));
          list.append(row);
        });
        plate.append(list);
        return plate;
      }

      function mapsPlate() {
        const plate = el("section", "plate");
        plate.append(plateHead("Oficjalne mapy", ""));
        const row = el("div", "modes");
        window.CGFMapList.group(state.maps).forEach((map) => {
          const mode = MODES.find((item) => item.id === map.base);
          const note = window.CGFMapList.note(map);
          row.append(modeCard(mode ? { ...mode, id: map.id, art: mode.id, note } : { id: map.id, name: map.name, text: note, image: map.previewUrl }));
        });
        plate.append(state.maps.length || !state.loaded ? row : el("p", "muted", "Nie ma jeszcze oficjalnej mapy."));
        return plate;
      }

      function boardsPlate() {
        const plate = el("section", "plate");
        plate.append(plateHead("Planszówki", "z komputerem albo z ludźmi"));
        const row = el("div", "modes modes-boards");
        row.append(...window.CGFBoards.cards());
        plate.append(row);
        return plate;
      }

      function playerMapsPlate() {
        const plate = el("section", "plate");
        plate.append(plateHead("Mapy graczy", "zrobione z agentem"));
        const row = el("div", "modes");
        state.playerMaps.slice(0, 6).forEach((map) => row.append(modeCard(window.CGFMapList.playerCard(map))));
        plate.append(row);
        return plate;
      }

      function channelPlate() {
        const side = el("aside", "plate channel");
        side.append(plateHead("Kanał", state.nickname));
        const log = el("div", "bnet-log");
        log.tabIndex = 0;
        log.setAttribute("aria-label", "Wiadomości kanału");
        if (!state.chat.length) log.append(el("p", "muted", "Brak wiadomości."));
        state.chat.forEach((line) => {
          const row = el("p", "bnet-line");
          row.title = formatChatTime(line.at);
          const system = line.from === "Kanał" || line.from === "Gra";
          row.append(el("span", system ? "bnet-from is-system" : "bnet-from", line.from), document.createTextNode(line.text));
          row.setAttribute("translate", "no");
          log.append(row);
        });
        side.append(log, el("p", "muted channel-note", "Pisać na kanale możesz w CGFClient."));
        return side;
      }

      function plateHead(title, side) {
        const head = el("div", "plate-head");
        head.append(el("h2", "", title), el("span", "muted", side));
        return head;
      }

      async function refreshList() {
        try {
          const [maps, lobbies, channel] = await Promise.all([api("/maps"), api("/lobbies"), api("/channel")]);
          state.maps = maps.maps || [];
          state.games = lobbies.lobbies || [];
          state.chat = channel.chat || [];
          state.notice = "";
          state.loaded = true;
        } catch (error) {
          state.notice = error.message;
        }
        paint();
      }

      function mapName(id) {
        const found = state.maps.find((map) => map.id === id);
        return found ? found.name : "Nieznana mapa";
      }

      state.nickname = playerName(user);
      paint();
      refreshList();
      window.CGFMapList.loadPlayerMaps().then((maps) => {
        state.playerMaps = maps;
        paint();
      }).catch(() => {});
      const pollTimer = setInterval(refreshList, 2000);
      window.addEventListener("pagehide", () => clearInterval(pollTimer), { once: true });
    },
  };

  function modeCard(mode) {
    const card = el("a", "mode");
    card.href = mode.href || "/resources/maps/" + encodeURIComponent(mode.id);
    const art = mode.art || (MODES.some((item) => item.id === mode.id) ? mode.id : "");
    if (art || mode.image) {
      const image = el("img");
      image.src = art ? "/art/card-" + art + ".jpg" : mode.image;
      image.alt = "";
      card.append(image);
    }
    const text = el("span", "mode-text");
    text.append(el("span", "mode-name", mode.name), el("span", "muted", mode.text));
    if (mode.note) text.append(el("span", "mode-note", mode.note));
    card.append(text);
    return card;
  }

  function formatChatTime(at) {
    const date = new Date(Number(at) || NaN);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  }

  function playerName(user) {
    // The same as defaultName in apps/api/account.js: nothing of the e-mail address.
    const mark = String(user.sub || "").replace(/[^a-z0-9]/gi, "").slice(0, 4);
    return mark ? "Gracz-" + mark : "Gracz";
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
})();
