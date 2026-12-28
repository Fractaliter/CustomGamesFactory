(function () {
  // Board games come with CGFClient. The same names and rules are in its StreamingAssets/Boards.
  const GAMES = [
    {
      id: "poker",
      name: "Texas Hold'em",
      text: "Zbierz najlepszy układ z dwóch swoich kart i pięciu wspólnych. Wygrywa ostatni gracz z żetonami.",
      goal: "Zdobądź żetony wszystkich przy stole.",
      steps: [
        "Dostajesz dwie własne karty. Na stół trafia pięć wspólnych: najpierw trzy, potem po jednej.",
        "Po rozdaniu i po każdym odkryciu jest licytacja: pas, czekam, sprawdzam, podbijam albo wszystko.",
        "Wygrywa najlepszy układ pięciu kart albo ten, kto zostanie sam, gdy inni spasują.",
        "Ciemne rosną co sześć rozdań. Kto straci żetony, odpada.",
      ],
      more: ["Układy od najsłabszego", "wysoka karta, para, dwie pary, trójka, strit, kolor, ful, kareta, poker"],
      facts: ["Karty innych poznasz dopiero, gdy trzeba je pokazać.", "Żetony istnieją tylko w tej grze. Nie można ich kupić ani wymienić."],
    },
    {
      id: "rumi",
      name: "Rumi",
      text: "Wykładaj serie i grupy kości. Wygrywa ten, kto pierwszy opróżni swój stojak.",
      goal: "Pozbądź się wszystkich kości ze stojaka.",
      steps: [
        "Grupa to 3 lub 4 kości z tą samą liczbą w różnych kolorach. Seria to co najmniej 3 kolejne liczby w jednym kolorze.",
        "Pierwsze wyłożenie musi mieć co najmniej 30 punktów z własnych kości.",
        "Potem możesz dokładać do stołu i przestawiać to, co na nim leży. Na koniec tury każdy układ musi być poprawny.",
        "Nie masz ruchu? Dobierz kość.",
      ],
      more: ["Gwiazda", "zastępuje dowolną kość, a na końcu gry kosztuje 30 punktów, jeśli zostanie na stojaku"],
      facts: ["Między układami zostaw puste pole.", "Błędny układ gra zaznacza na czerwono."],
    },
    {
      id: "slowolejka",
      name: "Słowolejka",
      text: "Układaj słowa z liter na wspólnej planszy. Rzadkie litery i kolorowe pola dają więcej punktów.",
      goal: "Zbierz najwięcej punktów za słowa.",
      steps: [
        "Masz siedem liter. Pierwsze słowo musi przejść przez środek planszy.",
        "Każde następne słowo musi się łączyć z tym, co już leży.",
        "Pola L×2 i L×3 mnożą literę, a S×2 i S×3 całe słowo.",
        "Litery możesz wymienić zamiast układać słowo, dopóki w worku jest ich co najmniej siedem.",
      ],
      more: ["Premia", "siedem liter w jednym ruchu to 50 punktów więcej"],
      facts: ["Pusta płytka zastępuje dowolną literę.", "Możesz użyć każdego z 3,2 mln słów słownika. Komputer układa tylko te powszechnie znane."],
      credit: true,
    },
    {
      id: "warcaby",
      name: "Warcaby",
      players: "2 graczy, drugie miejsce może zająć komputer",
      text: "Zbij wszystkie pionki przeciwnika albo zablokuj mu ruch. Bicie jest obowiązkowe.",
      goal: "Zostaw przeciwnika bez pionków albo bez ruchu.",
      steps: [
        "Pionek idzie o jedno pole po skosie do przodu, a bije w każdą stronę.",
        "Gdy możesz bić, musisz, i wybierasz drogę z największą liczbą bić.",
        "Pionek, który kończy ruch w ostatnim rzędzie, zostaje damką. Damka chodzi i bije na dowolną odległość.",
        "Zbite pionki znikają po całym ruchu.",
      ],
      more: ["Remis", "trzy razy ta sama pozycja albo po 15 ruchów każdej strony samymi damkami, bez bicia"],
      facts: ["Zielone pola pokazują, czym możesz ruszyć.", "Plansza ma 8 × 8 pól, a zasady są międzynarodowe."],
    },
    {
      id: "wyscig",
      name: "Wyścig pionków",
      players: "2–4 graczy, resztę miejsc bierze komputer",
      text: "Obejdź planszę czterema pionkami i wprowadź je do domu, zanim zrobią to inni.",
      goal: "Ustaw wszystkie cztery pionki w domu.",
      steps: [
        "Szóstka wyprowadza pionek z bazy na start i daje jeszcze jeden rzut.",
        "Gdy cały komplet czeka w bazie, rzucasz do trzech razy.",
        "Pionek, który staje na polu z cudzym pionkiem, odsyła go do bazy. Na swoim stanąć nie można.",
        "Po pełnym okrążeniu pionek wchodzi na pola swojego koloru.",
      ],
      more: ["Ruch", "po rzucie wskaż podświetlony pionek, a gdy jest tylko jeden, ruszy sam"],
      facts: ["Kostkę rzuca serwer, więc nikt nie zna wyniku wcześniej."],
    },
    {
      id: "ostatnia",
      name: "Ostatnia karta",
      players: "2–4 graczy, resztę miejsc bierze komputer",
      text: "Dokładaj karty w tym samym kolorze albo z tym samym znakiem. Wygrywa ten, kto pierwszy pozbędzie się wszystkich.",
      goal: "Zostań bez kart jako pierwszy.",
      steps: [
        "Każdy dostaje siedem kart. Karta, którą zagrywasz, musi zgadzać się kolorem, liczbą albo znakiem z kartą na stosie.",
        "Nie masz ruchu? Dobierz kartę. Jeśli pasuje, możesz ją od razu zagrać.",
        "STOP zabiera następnemu kolejkę, a ZWROT odwraca kierunek gry. We dwoje ZWROT działa jak STOP.",
        "Po +2 następny gracz dobiera dwie karty, a po +4 cztery. Traci przy tym kolejkę.",
      ],
      more: ["Karty bez koloru", "po nich wybierasz kolor, ale +4 zagrasz tylko wtedy, gdy nie masz kart w kolorze stosu"],
      facts: ["Karty, które możesz zagrać, są podświetlone.", "Gdy komuś zostaje jedna karta, gra sama to ogłasza."],
    },
    {
      id: "brzegi",
      name: "Nowe Brzegi",
      players: "2–4 graczy, resztę miejsc bierze komputer",
      text: "Zasiedl wyspę: zbieraj towary, buduj drogi, osady i miasta, i handluj. Wygrywa pierwszy z 10 punktami.",
      goal: "Zdobądź 10 punktów w swojej turze.",
      steps: [
        "Na początku każdy stawia po kolei dwie osady z drogą.",
        "W swojej turze rzucasz kostkami. Pola z wyrzuconą liczbą dają towar każdemu, kto ma przy nich osadę, a za miasto dwa.",
        "Za towary budujesz drogi, osady i miasta albo kupujesz kartę. Osady dzielą co najmniej dwie drogi.",
        "Towary wymieniasz z bankiem, w portach albo z innymi graczami.",
        "Gdy wypadnie 7, kto ma ponad 7 towarów, oddaje połowę, a ty przesuwasz burzę i zabierasz towar sąsiadowi.",
      ],
      more: ["Punkty", "osada 1, miasto 2, najdłuższa droga od 5 odcinków 2, najwięcej strażników od trzech 2"],
      facts: ["Wyspa jest za każdym razem inna.", "Pole z burzą nic nie daje, dopóki ktoś jej nie przesunie."],
    },
  ];
  const NOTE = "1–4 graczy, resztę miejsc bierze komputer";

  function card(game) {
    return window.CGFLobby.modeCard({ id: game.id, name: game.name, text: game.text, note: game.players || NOTE, image: "/art/card-board-" + game.id + ".jpg", href: "/boards/" + game.id });
  }

  function cards() {
    return GAMES.map(card);
  }

  function section(titleId) {
    const part = el("section", "modes modes-boards");
    part.setAttribute("aria-labelledby", titleId);
    const title = el("h2", "home-made", "Planszówki");
    title.id = titleId;
    part.append(title, ...cards());
    return part;
  }

  function playButtons() {
    const row = el("div", "board-actions");
    if (window.CGFClient && window.CGFClient.isAndroid()) {
      window.CGFClient.androidActions().then((items) => row.append(...items)).catch(() => {
        row.append(el("p", "", "Nie można teraz sprawdzić wersji na Androida. Odśwież stronę."));
      });
      return row;
    }
    const launch = el("button", "primary", "Uruchom CGFClient");
    launch.type = "button";
    launch.addEventListener("click", () => {
      if (window.CGFClient) window.CGFClient.launch();
    });
    const download = el("a", "button", "Pobierz CGFClient");
    download.href = "/download";
    row.append(launch, download);
    return row;
  }

  function page(game) {
    const root = el("article", "board-page");
    const hero = el("section", "panel seam board-hero");
    const text = el("div", "board-intro");
    text.append(el("p", "mode-note", "Planszówka · " + (game.players || NOTE)), el("h1", "", game.name), el("p", "", game.text), playButtons(), el("p", "muted", "W kliencie wybierz Planszówki, potem " + game.name + ". Zagrasz od razu z komputerem albo założysz pokój dla innych."));
    const image = el("img", "board-shot");
    image.src = "/art/board-" + game.id + ".jpg";
    image.alt = game.name + ": stół w trakcie gry";
    image.width = 1600;
    image.height = 900;
    hero.append(text, image);

    const how = el("section", "plate board-how");
    how.append(el("h2", "", "Jak grać"), el("p", "board-goal", game.goal));
    const steps = el("ol", "board-steps");
    game.steps.forEach((step) => steps.append(el("li", "", step)));
    how.append(steps);
    const side = el("section", "plate board-side");
    side.append(el("h2", "", "Warto wiedzieć"));
    const more = el("p");
    more.append(el("strong", "", game.more[0] + ": "), document.createTextNode(game.more[1] + "."));
    side.append(more, ...game.facts.map((fact) => el("p", "", fact)));
    if (game.credit) {
      const credit = el("p", "muted", "Lista słów: ");
      credit.append(link("https://sjp.pl/sl/growy/", "SJP.PL"), document.createTextNode(", licencja "), link("https://creativecommons.org/licenses/by/4.0/deed.pl", "CC BY 4.0"), document.createTextNode(". Zostały słowa od 2 do 15 liter bez q, v i x. Znane słowa: także "), link("https://github.com/hermitdave/FrequencyWords", "FrequencyWords"), document.createTextNode(", licencja "), link("https://creativecommons.org/licenses/by-sa/4.0/deed.pl", "CC BY-SA 4.0"), document.createTextNode("."));
      side.append(credit);
    }
    const rules = el("div", "board-rules");
    rules.append(how, side);

    const others = el("section", "modes modes-boards");
    others.setAttribute("aria-labelledby", "board-others");
    const title = el("h2", "home-made", "Inne planszówki");
    title.id = "board-others";
    others.append(title, ...GAMES.filter((other) => other !== game).map(card));
    root.append(hero, rules, others);
    return root;
  }

  function render(root, id) {
    const game = GAMES.find((item) => item.id === id);
    if (game) {
      root.replaceChildren(page(game));
      return;
    }
    const list = el("div", "board-page");
    list.append(section("boards-title"));
    root.replaceChildren(list);
  }

  function link(href, text) {
    const node = el("a", "", text);
    node.href = href;
    return node;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  window.CGFBoards = { games: GAMES, cards, section, render };
})();
