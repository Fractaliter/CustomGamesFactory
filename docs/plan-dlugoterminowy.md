# Plan długoterminowy

22 grudnia 2026, Europe/Warsaw. Kierunek fabryki po pierwszej rozgrywce. Bieżące zadania: `docs/plan.md`. Ustalenia: `docs/decyzje.md`.

To kolejność i bramy, nie kalendarz. Następny etap nie zaczyna się, dopóki brama poprzedniego nie jest spełniona.

## Cel

Jedna platforma, wiele rodzajów gier. Gracz opisuje mapę albo tryb, agent go składa, inni gracze wchodzą do pokoju i grają. Tryb może mieć własny skrypt, więc gracze tworzą też gry, których my nie przewidzieliśmy.

| Wspólne dla wszystkich gier | Osobne dla szablonu |
|-----------------------------|---------------------|
| Konto, znajomi, pokoje, czat | Zasady bazowe i kamera |
| Paczki pod hashem, walidator, publikacja | Model sieci |
| Wyniki, ranking, launcher | Silnik: Unity albo Unreal |
| Agent i język skryptów | Część API skryptów właściwa dla szablonu |

**Szablon** to gra bazowa, którą robimy my: strategia, pojedynek, wyścig, RPG. **Tryb** to to, co gracz albo agent buduje na szablonie: dane, wyzwalacze i skrypt.

## Punkt wyjścia

Działa: konto, pokoje, czat, trzy tryby strategii, solo i 1v1, instalator, `cgfclient://`, paczki pod SHA-256 z walidatorem.

Brakuje: workera, agenta, publikacji map graczy, znajomych, wyników i rankingu. Zasady trzech trybów są wpisane w klienta, a `logic.json` tylko je stroi. Nowego trybu nie da się dziś dodać bez nowej wersji klienta.

## Etapy

| # | Etap | Co powstaje | Brama do następnego |
|---|------|-------------|---------------------|
| 1 | MVP: battle.net i agent | Generator map do trzech obecnych trybów, publikacja map graczy, znajomi, wyniki, ranking | Obca osoba opisuje mapę, dostaje ją i rozgrywa na niej mecz bez naszej pomocy |
| 2 | Skrypty i tryby graczy | Luau w kliencie Unity, API skryptów, wyzwalacze, agent piszący tryby | Tryb gracza, którego nie ma w kliencie, działa w 1v1 bez aktualizacji klienta i bez rozjazdu |
| 3 | Próba Unreal | Jedna arena, dwie postacie, start z launchera, logowanie, paczka po hashu, ten sam rdzeń skryptów | Dwie osoby walczą przez internet, prosty skrypt działa w obu klientach. Decyzja: Unreal czy Unity dla 3D |
| 4 | Pojedynki 3D PvP | Serwer meczu, 3–4 postacie, generator aren, tryby aren ze skryptu | Gracze wracają na kolejne pojedynki, a koszt meczu jest znany |
| 5 | Wyścigi | Pojazdy, generator tras, czasówki, duchy, potem wyścig na żywo | Każda opublikowana trasa jest przejechana przez bota |
| 6 | RPG 3D | Zapis postaci, ekwipunek, zadania, lochy, solo i co-op do 4 osób | Gracze kończą kampanię i chcą więcej |
| 7 | MMORPG 3D | Miasto, strefy, gildie, handel, instancje z RPG | Najpierw jedna strefa na około 50 osób, dopiero potem świat |

Próba Unreal jest przed pojedynkami, żeby nie pisać walki dwa razy. Skrypty są przed Unreal, żeby drugi klient od początku powstawał pod gotowe API.

## Etap 1. MVP: battle.net i agent

1. **Symulacja bez Unity.** Oddana: `tools/sim` w repo CGFClient liczy mecz z paczki tym samym kodem co gra.
2. **Agent w chmurze, na kluczu API gracza.** Opis → paczka → walidator → mecz bota → poprawki → podgląd i dalsza rozmowa. Projekt: `docs/mapy-graczy.md`.
3. **Publikacja.** Prywatny szkic, test autora w kliencie, potem półka „Mapy graczy”. Zgłaszanie map, moderacja, dzienny limit publikacji.
4. **Powrót graczy.** Wynik meczu w API, znajomi, historia, ranking.
5. **Transport meczu.** `lobby.wire` wystarcza na 1v1. Przed trzecim graczem potrzebny jest WebSocket albo relay (decyzja 15).

Kolejność generatora: Tower Defense, Dwa obozy, RTS. Tower Defense jest pierwszy, bo najłatwiej go ocenić: bot przechodzi fale albo nie.

## Od modelu do własnej gry

Kierunek właściciela z 23 grudnia 2026. Fabryka zarabia na kredytach: najpierw za modele 3D, potem za gry z opisu.

| Krok | Co powstaje | Brama do następnego |
|------|-------------|---------------------|
| A. Modele administratora | Klucz Tripo fabryki, opis → model → nasza chmura → oficjalna półka | Administrator zrobił model i jest on na półce |
| B. Kredyty | Księga, kredyty testowe, potem płatności | Doładowanie i zwrot za nieudany model zgadzają się co do kredytu |
| C. Modele graczy | Generowanie za kredyty, własne zasoby, publikacja dla innych | Obca osoba płaci, dostaje model i publikuje go |
| D. Gra z opisu, administrator | Agent pyta o zasady i zasoby z półki, pisze skrypt, składa i testuje paczkę | Nowy tryb z opisu działa w 1v1 bez zmiany klienta |
| E. Gra z opisu, gracze | To samo za kredyty | Koszt gry i marża są znane |
| F. Gra samodzielna | Agent wydziela gotową mapę jako projekt z kodem do pobrania, Unity albo Unreal | Pobrany projekt buduje się i działa bez fabryki |

Projekt kroków A–C: `docs/modele-3d.md`. Krok D wymaga skryptów z etapu 2, a modele z Tripo szkieletu i animacji.

**Przykład kroku D:** „stwórz moją wersję mapy Legion TD”. Agent odtwarza rodzaj gry (kupujesz jednostki, walczą z falami, wysyłasz potwory przeciwnikowi), pokazuje plan zasad, pyta, których modeli z półki użyć, i składa grę. Nazwa, postacie i grafika są własne. Cudzych plików i znaków nie kopiujemy.

**Krok F, założenia:** eksport jest przewidywalny, gdy zasady gry są w danych i skrypcie, a nie w kliencie. Eksport do Unity to szablon projektu z naszym silnikiem gry i paczką mapy. Do Unreal wymaga drugiego klienta, więc czeka na etap 3. Przed startem trzeba ustalić licencję na nasz kod w pobranym projekcie, prawa do użytych modeli innych graczy oraz to, czy projekt ma multiplayer bez naszych serwerów.

**Baza skryptów:** silnik Oblężenia zamiast Tower Defense. Liczy na liczbach całkowitych, więc łatwiej o zgodny mecz na dwóch komputerach. Pierwsza wersja: `docs/skrypty-map.md`. Umiejętności agenta: `docs/umiejetnosci-agenta.md`.

## Fortiba: nasza gra MMORPG

Kierunek właściciela z 23 grudnia 2026. Zapisany plan, prace jeszcze się nie zaczęły.

Fortiba to gra w stylu Tibii: świat z góry, prosta grafika, chodzenie po kafelkach, potwory, łupy i rozwój postaci. Grafiki, nazwy, mapa i teksty są nasze. Na start jest jedna duża mapa z jednym miastem i respawnami potworów w okolicy. Mapę rozwijamy potem agentem.

Powstają przy tym dwie rzeczy, które przydadzą się innym grom: **zapis postaci w chmurze** i **uniwersalny serwer świata**.

### Zapis postaci

- Postęp trzymamy na koncie w naszej chmurze: poziom, umiejętności, ekwipunek, złoto, zadania, miejsce w świecie. Postać jest ta sama na komputerze i na telefonie.
- Zapisuje tylko serwer. Klient nie przysyła poziomu ani złota, bo mógłby je zmyślić.
- Zapis jest co pewien czas, przy wyjściu i od razu po ważnych zdarzeniach, takich jak handel. Przedmiot nie może się podwoić ani zniknąć po awarii.
- Zapis ma wersję, żeby stara postać działała po zmianie gry.
- Mechanizm jest wspólny: każda gra dostaje własne miejsce na postęp gracza. Mapy ze skryptem, które liczą mecz na komputerach graczy, nie mogą zapisywać niczego wartościowego, dopóki wyniku nie potwierdza serwer.

### Uniwersalny serwer

Obecny serwer meczu tylko przekazuje rozkazy, a mecz liczą klienci. Świat MMO działa bez przerwy i musi go liczyć serwer, więc to nowy program. Można w nim wykorzystać bilety z logowania i sposób połączenia z serwera meczu.

| Część wspólna | Część gry (dane i skrypt) |
|---------------|---------------------------|
| Logowanie, połączenia, powrót po zerwaniu | Mapa, miasto, respawny |
| Ruch po kafelkach i to, co gracz widzi w pobliżu | Potwory, przedmioty, czary |
| Walka, przedmioty, łupy, czat, zapis | Zadania, postacie niezależne, liczby |
| Limity, dziennik zdarzeń, kopie zapasowe | Zasady szczególne w Luau |

Dzięki temu podziałowi agent dostosowuje serwer do innej gry przez dane i skrypt, bez zmiany kodu serwera. Kandydatem na język zasad jest Luau, bo silnik już mamy.

### Kolejność

| Krok | Co powstaje | Brama do następnego |
|------|-------------|---------------------|
| 1. Świat | Serwer, kawałek mapy, chodzenie, czat | Dwie osoby widzą się i chodzą razem przez internet |
| 2. Postać | Walka, jeden potwór, łup, poziom, zapis w chmurze | Po restarcie serwera i zmianie urządzenia postać jest taka sama |
| 3. Miasto | Miasto, sklepy, bank, kilka respawnów, śmierć i powrót | Kilka osób gra przez tydzień bez utraty postaci i bez podwojonych przedmiotów |
| 4. Mapa z agentem | Agent dodaje okolice, respawny i zadania. Zmianę ogląda administrator, potem trafia ona do świata | Nowa okolica z opisu działa bez zmiany kodu |
| 5. Druga gra | Inna gra na tym samym serwerze | Powstaje z danych i skryptu |

### Do ustalenia przed startem

- **Miejsce w kolejności etapów.** Etap 7 to MMORPG 3D po RPG. Fortiba jest prostsza i może iść osobno, wcześniej. Propozycja: zacząć po agencie gier dla administratora (krok D), bo agent będzie rozwijał jej mapę.
- **Klient.** Propozycja: Unity z widokiem z góry i prostymi grafikami, żeby działał też na telefonie.
- **Koszt.** Świat działa całą dobę, więc serwer jest stałym kosztem. Kwotę policzymy po kroku 1, na podstawie zużycia na gracza.
- **Zasady PvP, utrata przedmiotów po śmierci i sposób zarabiania.** Od nich zależy ekonomia.
- **Nazwa.** Fortiba brzmi podobnie do Tibii. Przed publicznym startem trzeba sprawdzić znaki towarowe. Z Tibii bierzemy tylko rodzaj gry, bez jej plików, nazw, mapy i tekstów.

## Etap 2. Skrypty i tryby graczy

### Trzy poziomy tworzenia

| Poziom | Dla kogo | Co daje |
|--------|----------|---------|
| 1. Dane | Każdy | Teren, jednostki, liczby, fale. Tak jak dziś |
| 2. Wyzwalacze | Twórca bez programowania | Zdarzenie → warunek → akcja, jak w edytorze Warcraft III. Pod spodem powstaje skrypt |
| 3. Skrypt Luau | Programista i agent | Własne zasady, tryby, umiejętności, warunki wygranej, elementy HUD |

Agent umie tworzyć na każdym poziomie i wybiera najniższy, który wystarcza.

### Dlaczego Luau

- Język z rodziny Lua, używany w Robloksie, otwarty i zaprojektowany do osadzania w grach.
- Ma wbudowane wsparcie dla piaskownicy: bez dostępu do plików i procesów, z przerywaniem zawieszonych skryptów. Limit pamięci ustawia program, który go osadza.
- Unity: istnieje wiązanie `luau-dotnet`, według jego dokumentacji także dla Windows x64 i Android arm64. Do sprawdzenia u nas z IL2CPP.
- Unreal: nie znaleźliśmy gotowej wtyczki Luau. Zakładamy własne wiązanie w C++.
- C# i Blueprint od graczy odpadają. Każdy działa tylko w jednym silniku, a obcy C# miałby dostęp do komputera gracza.

### Jak to działa w dwóch silnikach

```text
paczka .gpack
  manifest.json    szablon, wersja API skryptów
  map / catalog    dane
  scripts/*.luau   zasady trybu, wchodzą do hasha
        |
        v
  API skryptów CGF (jedna specyfikacja)
     |                    |
  klient Unity       klient Unreal
```

- Skrypt nigdy nie woła Unity ani Unreal. Zna tylko API CGF.
- **Rdzeń API** jest ten sam wszędzie: zdarzenia, liczniki czasu, gracze, drużyny, jednostki, punkty, wygrana, komunikaty, HUD.
- **Moduły szablonu** są osobne: budowanie i fale w strategii, ciosy i uniki w pojedynku, okrążenia w wyścigu.
- Paczka deklaruje szablon i wersję API. Launcher otwiera klienta, który ten szablon obsługuje.
- Ten sam skrypt działa w obu silnikach, gdy używa samego rdzenia. Tryb strategii nie stanie się sam grą 3D w Unreal.
- API jest wersjonowane. Stara mapa ma działać po aktualizacji klienta.

### Zasady bezpieczeństwa i zgodności

| Zasada | Po co |
|--------|-------|
| Brak plików, sieci, procesów i logowania. Skrypt nie widzi tokenu ani e-maila | Obca mapa nie szkodzi graczowi |
| Limit pamięci oraz limit pracy na takt, liczony w krokach, nie w milisekundach | Limit czasu przerwałby skrypt w innym miejscu na każdym komputerze |
| Losowość, czas i matematyka tylko z API CGF. Bez zegara systemowego i zwykłego `math.random` | W lockstep oba komputery muszą policzyć to samo |
| Stała kolejność przeglądania obiektów | Jak wyżej |
| Suma kontrolna stanu co kilka taktów | Rozjazd wychodzi od razu, nie po meczu |
| W grach 3D zasady liczy serwer, klient tylko pokazuje | Ochrona przed oszustami |
| Test na workerze przed publikacją: kompilacja, limity, mecze botów, dwa przebiegi z tym samym wynikiem | Zepsuty tryb nie trafia do katalogu |

### Kolejność prac

1. Próba techniczna: Luau w kliencie na Windows i Androidzie, limity, ten sam wynik na obu.
2. API rdzenia i moduł strategii, wersja 1.
3. Tower Defense przepisany na skrypt jako test API. Jeśli nie da się w nim wyrazić naszego trybu, gracz też nie wyrazi swojego.
4. Skrypty w schemacie paczki, w walidatorze i na workerze.
5. Agent piszący skrypty na podstawie dokumentacji API i przykładów.
6. Wyzwalacze w edytorze na stronie.
7. Dwa nowe tryby od testerów, na przykład obrona bohaterem albo „ostatni żywy”.

## Etapy 3–7. Najważniejsze ustalenia

- **Unreal to drugi klient,** nie przeróbka obecnego. Strategie zostają w Unity. Wspólne są launcher, konto, pokój, paczka i API skryptów. Kodu C# nie przenosimy.
- **Pojedynki wymagają serwera, który liczy mecz.** Lockstep przez API się do nich nie nadaje. To pierwszy stały koszt serwerów.
- **Wyścigi** mało dają RPG. Są dodatkiem po pojedynkach: można je przesunąć albo pominąć, jeśli opóźniałyby RPG.
- **RPG** buduje to, czego potrzebuje MMO: trwałą postać, ekwipunek, zadania, instancje. Zapis postaci od początku jest na serwerze.
- **MMORPG** ma wspólny świat robiony przez nas. Gracze i agent tworzą instancje, lochy i zadania, bo obcy skrypt nie może psuć wspólnej ekonomii.

## Ryzyka

| Ryzyko | Co z tym robimy |
|--------|-----------------|
| Rozjazd meczu przez skrypt | Matematyka z API, suma kontrolna, dwa przebiegi na workerze |
| API skryptów zamrożone za wcześnie | Najpierw piszemy w nim własny Tower Defense |
| Dwa silniki to podwójna robota | Małe wspólne API i wspólny zestaw testów dla obu klientów |
| Treści naruszające prawa albo obraźliwe | Zgłoszenia, moderacja, zdejmowanie mapy z katalogu |
| Sklepy z aplikacjami ograniczają pobierany kod | Sprawdzić zasady przed wejściem do sklepu |
| Koszt agenta | Płaci gracz swoim kluczem. Limit prób na mapę i podany koszt |
| Wyciek klucza gracza | Szyfrowanie KMS przypisane do konta, odczyt tylko przez funkcję agenta, brak klucza w logach i odpowiedziach |
| Mało graczy | Bramy mówią o ludziach, nie o liczbie funkcji |
| MMORPG to serwery całą dobę, ekonomia i oszuści | Traktujemy je jako rozrost udanego RPG |

## Decyzje właściciela

Potwierdzone 22 grudnia 2026. Zapis: `docs/decyzje.md`, decyzje 16–19.

| # | Pytanie | Decyzja |
|---|---------|---------|
| 1 | Czy próba Unreal idzie przed pojedynkami? | Tak |
| 2 | Czy językiem skryptów jest Luau? | Tak, jeśli przejdzie próbę techniczną |
| 3 | Czy wyścigi są celem, czy dodatkiem? | Dodatek po pojedynkach |
| 4 | Kto płaci za generowanie map? | Gracz, własnym kluczem API. Zmiana z 23 grudnia 2026 |
