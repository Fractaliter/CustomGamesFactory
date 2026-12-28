# Mapy z własnymi zasadami

Mapa może mieć własne zasady w pliku `script.luau`. Nowa mapa to nowa paczka, bez nowej wersji klienta. Klient pobiera ją po hashu po wejściu do pokoju i zostawia na dysku, więc następnym razem startuje od razu.

Jedna zmiana klienta jest potrzebna: wersja z silnikiem skryptów. Starszy klient powie, że wymaga aktualizacji albo że nie zna trybu.

## Podział pracy

| Silnik (C#) | Skrypt (Luau) |
|-------------|---------------|
| Ruch, drogi, walka, umiejętności, złoto i doświadczenie za pokonanych | Kto i kiedy przychodzi |
| Bohaterowie, przedmioty, odradzanie | Co można kupić z menu i co to daje |
| Obraz, dźwięk, panel | Cel, komunikaty, linie z wynikiem |
| Boty | Kto wygrywa i kiedy |

Gra ma 2, 4, 6 albo 8 graczy (najwyżej 4 na 4), bohaterów (Aurelion, Noctis, Seraphine i Ignar są w każdej paczce, od klienta 1.3 może dojść Vesper; pokój pokazuje tych, których ma paczka) i jednostki z paczki. Są dwa rodzaje:

| Rodzaj | Drużyny | Koniec |
|--------|---------|--------|
| Razem | 1 to gracze, 2 to wrogowie | Utrata nexusa to przegrana graczy |
| Pojedynek, od klienta 0.9.6 | 1 i 2 to gracze, 1 na 1 albo 2 na 2, 3 to potwory wrogie obu | Utrata nexusa to wygrana drugiej drużyny |

Brakujących graczy zastępują boty, także w drużynie rywala.

## Paczka

Jak w Oblężeniu, z różnicami: `mode` i `win` to `script`, w `logic.json` są `script: "script.luau"` i `scriptApi`, a nie ma fal. Mapa może mieć `roads` (0–8), `points` (nazwane miejsca) i najwyżej jeden nexus.

O pojedynku decydują starty: połowa ma `team` 1, połowa `team` 2. Nexus mają wtedy obie drużyny albo żadna. `scriptApi: 1` działa od klienta 0.9.5, `scriptApi: 2` od 0.9.6, `scriptApi: 3` od 0.9.9, `scriptApi: 4` od 1.0, `scriptApi: 5` od 1.1, `scriptApi: 6` od 1.2. Starsze mapy działają dalej, a nowsza na starym kliencie nie ruszy. Dlatego agenta podmieniamy w AWS dopiero po wydaniu klienta.

## Gra bez bohaterów i własny teren (`scriptApi: 3`)

- `overseer: true` w `logic.json`: nikt nie prowadzi bohatera, gracz patrzy z góry i wybiera z karty na dole ekranu. Komputerem gra skrypt.
- `fields` w `map.json`: pola budowy, `{team, player, x, y, w, h}` w kafelkach. Działa na nich `place` w `cgf.menu`.
- `startWood`: druga waluta, `cgf.wood`, `cgf.add_wood` i `wood` jako cena w menu.
- `theme` (`las`, `popiol`, `snieg`, `pustynia`) w miejsce `ground`, `groundColumns` i `groundParts`: obraz ziemi maluje klient, więc paczka jest mała.

## Panel i zasady jednej drogi (`scriptApi: 4`)

- `panel` w `logic.json`: `wave` pokazuje numer fali, życie nexusa i wrogów, `score` punkty i wieże dwóch drużyn. Bez tego pola na górze jest czas i cel.
- `laneRules: true`: jedna droga między dwiema bazami. Wieże i nexus padają w kolejności z `structures`, stwory biją najpierw stwory, boty idą pierwszą drogą. Wymaga pojedynku z bohaterami.
- `cgf.wave(numer, ile_fal, wrogowie)` podaje liczby do panelu, a `cgf.unit` zwraca też `radius` i `road`.

## Kilka ścieżek (`scriptApi: 5`)

- `road` przy wieży w `structures`: numer drogi z `roads` (od 1), której pilnuje wieża. Wieże jednej drogi padają po kolei, każda droga osobno. Wieża bez `road` stoi w bazie i broni nexusa.
- Nexus można bić, gdy padną wszystkie wieże choć jednej drogi i wieże bazy. Boty dzielą się między drogi.
- Mapa bez `road` działa jak dotąd, z jedną ścieżką.

## Przedmioty z części (`scriptApi: 6`)

- `parts` przedmiotu w `logic.json`: najwyżej 4 id przedmiotów, które stoją na liście wcześniej. Mogą się powtarzać, a ich ceny razem nie mogą być większe niż `cost`.
- `cost` to cała cena. Kto ma już części, dopłaca resztę, a części znikają z ekwipunku.
- `haste` skraca czas odnowienia umiejętności w procentach (razem najwyżej 40), `manaRegen` to dziesiąte części many na sekundę.
- Przedmiot można sprzedać w bazie za 60% całej ceny. Mapa ze starszą wersją działa jak dotąd, bez sprzedaży.

Tak działają oficjalne Oblężenie i MOBA: ich zasady są w `script.luau`, więc nowa wersja takiej mapy nie wymaga nowego klienta.

## Funkcje

Odległości i miejsca są w kafelkach, czas w milisekundach, gracze i drogi liczą się od 1. Jednostka to numer.

| Grupa | Funkcje |
|-------|---------|
| Zdarzenia | `cgf.on("start")`, `"unit_died"` (jednostka, typ, drużyna, gracz), `"building_lost"` (tak samo), `"hero_died"` (gracz, kto), `"hero_respawned"` (gracz), `"choice"` (gracz, menu, opcja), `"road_end"` (jednostka, droga) |
| Czas | `cgf.after(ms, f)`, `cgf.every(ms, f)`, `cgf.cancel(id)`, `cgf.now()` |
| Jednostki | `cgf.spawn(typ, {team, road \| x, y, count, hp, damage, stance, back})` zwraca listę, `cgf.unit(id)`, `cgf.units({team, type, role, x, y, range})`, `cgf.alive`, `cgf.kill`, `cgf.remove`, `cgf.damage`, `cgf.heal`, `cgf.stun`, `cgf.teleport`, `cgf.order(id, "move" \| "march" \| "hold" \| "normal", x, y)`, `cgf.set(id, "damage" \| "armor" \| "speed" \| "max_hp", liczba)` |
| Gracze | `cgf.players()`, `cgf.hero(gracz)`, `cgf.human`, `cgf.gold`, `cgf.add_gold`, `cgf.add_xp`, `cgf.level`, `cgf.team(gracz)`, `cgf.bot_goal(gracz, x, y)` |
| Mapa | `cgf.point(nazwa)` daje x, y, `cgf.roads()` |
| Ekran | `cgf.message(tekst, gracz?)`, `cgf.goal(tekst)`, `cgf.line(id, tekst)`, `cgf.menu(gracz, {id, title, options = {{id, text, cost}}, keep})`, `cgf.close_menu(gracz)`, `cgf.wave(numer, ile_fal, wrogowie)` |
| Koniec i przypadek | `cgf.win(drużyna?)`, `cgf.lose(drużyna?)`, `cgf.random(od, do)` |

`hp` i `damage` w `spawn` to procent wartości z katalogu. Złoto za opcję z menu pobiera silnik, a boty też wybierają z menu. `back = true` prowadzi jednostkę drogą od końca do początku. W pojedynku `cgf.win` i `cgf.lose` wymagają numeru drużyny, a `cgf.spawn` bez `team` stawia potwora drużyny 3.

## Mapy widziane z góry (RTS, Tower Defense, Dwa obozy)

Od klienta 1.0. `mode`, `win`, katalog i mapa zostają bez zmian, a w `logic.json` dochodzą `script: "script.luau"` i `scriptApi: 1` (osobna numeracja). W Tower Defense znikają `waves` i `lives`. Silnik liczy ruch, walkę, budowę, szkolenie, zbieranie i złoto za pokonanych. Skrypt decyduje o falach, życiach, dochodzie, komputerze i końcu meczu. Paczka bez skryptu działa dalej według zasad wbudowanych w klienta.

| Grupa | Funkcje |
|-------|---------|
| Zdarzenia | `cgf.on("start")`, `"unit_died"` i `"building_lost"` (jednostka, typ, drużyna, gracz), `"leak"` (potwór, typ, drużyna, portal), `"built"` i `"trained"` (jednostka, typ, gracz) |
| Czas i przypadek | jak wyżej |
| Jednostki | `cgf.spawn(typ, {player, x, y, hp, damage, wave})`, `cgf.unit(id)`, `cgf.units({team, player, type, role, bots, mobile, building, main, worker, builder, wave, ready, x, y, range})`, `cgf.alive`, `cgf.kill`, `cgf.remove`, `cgf.damage`, `cgf.heal`, `cgf.set(id, "damage" \| "range" \| "max_hp", liczba)` |
| Katalog | `cgf.kind(typ)`, `cgf.trains(typ)`, `cgf.builds(gracz)` |
| Gracze | `cgf.players()`, `cgf.human`, `cgf.plays`, `cgf.team`, `cgf.race`, `cgf.start`, `cgf.gold`, `cgf.add_gold`, `cgf.wood`, `cgf.add_wood` |
| Komputer | `cgf.build`, `cgf.build_spot`, `cgf.tower_spots`, `cgf.upgrades(budynek)` i `cgf.upgrade(budynek, typ)` (`scriptApi: 2`, od klienta 1.3), `cgf.resume`, `cgf.leave_site`, `cgf.train`, `cgf.can_train`, `cgf.recruit`, `cgf.recruit_cost`, `cgf.free_mine`, `cgf.mining`, `cgf.gather(id, "gold" \| "wood")`, `cgf.attack`, `cgf.move`; tylko jednostki, którymi nie kieruje gracz |
| Ekran | `cgf.message`, `cgf.goal`, `cgf.line`, `cgf.gate(drużyna, numer)`, `cgf.wave(numer, ile_fal, {next, hp, units, coming})`, `cgf.lives(drużyna, zostało, wszystkie)`, `cgf.income(gracz, liczba)` |
| Koniec | `cgf.win(drużyna)`, `cgf.lose(drużyna)`; każda drużyna kończy osobno |

Zasady oficjalnych trybów leżą w `tools/maps` w repo klienta: `rts.luau`, `tower-defense.luau`, `dwa-obozy.luau`, `oblezenie.luau`, `moba.luau`. `python tools/scripted_modes.py <paczka>` wkłada je do paczki, a `tools/test-scripted-modes.py` sprawdza krok po kroku, że mecz jest taki sam jak w zasadach wbudowanych w klienta. Po celowej zmianie zasad ten test trzeba zmienić razem ze skryptem.

Oficjalne mapy mają od klienta 1.3 własne wersje, inne niż paczki wbudowane w klienta: `dwa-obozy-oficjalne.luau`, `tower-defense-oficjalne.luau` i `dwie-sciezki.luau` (MOBA na dwóch drogach). Składa je `python tools/make-official-maps.py --out <packages/official-maps>` w repo klienta. Paczki wbudowane zostają przy starych zasadach, bo opierają się na nich starsze mapy graczy i testy.

Paczki ze skryptami publikujemy dopiero po wydaniu klienta 1.0, bo klient 0.9.9 ich nie otworzy.

## Bezpieczeństwo

Skrypt innego gracza działa na naszych komputerach, więc:

- nie ma plików, sieci, zegara, procesów ani danych konta; dostaje tylko tabelę `cgf`, podstawowe funkcje tekstu, tablic, bitów i prostej matematyki,
- paczka niesie sam tekst skryptu, najwyżej 256 KB; skompilowany kod jest odrzucany,
- ma limit 200 000 kroków na jeden takt meczu i 32 MB pamięci, a na mapie może być 400 jednostek,
- błąd albo przekroczenie limitu kończy mecz u wszystkich tak samo, z numerem linii.

Limit pamięci może wypaść na telefonie w innym kroku niż na komputerze. Sprawdziliśmy to na emulatorze Androida, reszta wyników była identyczna. Dlatego agent odrzuca mapy, które zajmują ponad 16 MB.

Liczymy kroki, nie czas, więc wolny telefon i szybki komputer przerwą skrypt w tym samym miejscu.

## Ten sam mecz u wszystkich

- Nie ma `math.random`, sinusów ani logarytmów: ich wynik zależy od systemu. Potęgi liczymy mnożeniem.
- Skrypt nie zobaczy adresu w pamięci, bo `tostring` tabeli daje samo słowo `table`.
- Suma kontrolna meczu obejmuje liczbę kroków skryptu i każde jego polecenie.
- Zostaje jedna pułapka: `for k in tabela`, gdy kluczem jest inna tabela albo funkcja. Kolejność może się różnić. Kluczem powinien być numer albo tekst.

## Silnik

Oficjalny Luau 0.751 z małą nakładką w C++: `tools/luau` w repo klienta. `python tools/luau/build.py` buduje biblioteki dla Windows, Linuksa i Androida z jednego, sprawdzonego commitu.

## Próba mapy bez Unity

```text
python tools/make-script-pack.py <paczka Oblężenia> tools/maps/legion.luau <folder> --id legion --name "Legion Świtu"
dotnet run -c Release --project tools/sim -- script <folder> 40 7
dotnet run -c Release --project tools/sim -- script <folder> 40 7 --idle --quiet
dotnet run -c Release --project tools/sim -- script-safety
```

Pojedynek składa się z `tools/maps/pojedynek.luau` i opcją `--versus`.

Trzecia komenda gra bez ruchu graczy: dobra mapa kończy się wtedy przegraną. Czwarta próbuje wyjść z piaskownicy i zawiesić silnik.
