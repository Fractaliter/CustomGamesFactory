# Umiejętności agenta, który robi gry

Plan z 23 grudnia 2026. Dotyczy agenta dla administratora, który z opisu robi mapę z własnymi zasadami w Luau i z zasobów fabryki. Silnik skryptów jest opisany w [`skrypty-map.md`](skrypty-map.md).

## Po co osobne umiejętności

Agent musi wiedzieć dużo: jakie funkcje ma skrypt, jakie jednostki leżą na półce, jak ułożyć drogi, jak czytać wynik meczu botów. Gdyby dostał wszystko naraz, płacilibyśmy za to w każdym zapytaniu, a ważne zasady ginęłyby w tłumie.

Umiejętność to folder z plikiem `SKILL.md`: krótki opis, kiedy jej użyć, a pod nim instrukcja i przykłady. Agent zawsze widzi tylko listę opisów. Treść otwiera narzędziem `open_skill`, gdy jej potrzebuje.

Trzymamy je u siebie, w `tools/sim/MapAgent/skills/` w repo klienta, obok programu `cgf-sim`. Dzięki temu:

- działają z każdym dostawcą modelu, nie tylko z jednym,
- wersja umiejętności zgadza się z wersją silnika, bo jadą w tej samej paczce,
- zmianę umiejętności widać w PR jak zmianę kodu.

## Zestaw

### Zawsze w pamięci

Krótka instrukcja główna, bez otwierania. Kolejność pracy, zakaz zgadywania nazw funkcji i jednostek, język rozmowy (język gracza) i lista umiejętności.

### Podstawowe

| Umiejętność | Kiedy | Co zawiera |
|-------------|-------|------------|
| `plan-gry` | Pierwsze polecenie albo duża zmiana | Jak z opisu zrobić zasady na jedną stronę: cel, przebieg minuty gry, ekonomia, koniec. Co silnik umie, a czego nie. O co zapytać (najwyżej 3 pytania), a co wybrać samemu |
| `zasoby` | Przed wyborem jednostek i po każdej zmianie obsady | Jak czytać półkę fabryki, dobrać jednostki do ról, pokazać propozycję i **zapytać, których użyć**. Limity: 32 MB na paczkę, 20 000 trójkątów na model. Co zrobić, gdy brakuje modelu |
| `teren` | Układanie mapy | Rozmiar, drogi, miejsca startu, punkty z nazwami dla skryptu. Zasady: droga nie wchodzi w ścianę, start ma miejsce dookoła, walka mieści się na ekranie |
| `jednostki` | Liczby jednostek, bohaterów i przedmiotów | Znaczenie pól, dobre zakresy, rodzaje umiejętności, przeliczanie obrażeń i życia na czas walki |
| `skrypt-luau` | Pisanie i zmiana skryptu | Wszystkie funkcje `cgf`, zdarzenia, limity, wzorce i typowe błędy. Czego w skrypcie nie ma i czym to zastąpić |
| `ekran` | Teksty, menu, cel | Kiedy komunikat, kiedy linia, kiedy menu. Długości tekstów, które mieszczą się na telefonie |
| `proba-i-poprawki` | Po każdej próbie | Jak czytać raport: błąd z numerem linii, czas meczu, kto wygrał, złoto bez użycia. Co zmienić przy zbyt łatwej, zbyt trudnej i nudnej mapie |
| `wlasny-pomysl` | Gdy opis wskazuje znaną grę | Bierzemy sam pomysł na zasady. Nie bierzemy nazw, postaci, tekstów, układu mapy ani grafiki innej gry. Jak nazwać własną wersję |

### Wzorce gier

Każdy wzorzec to działająca mała mapa: zasady, skrypt i liczby, od których można zacząć. Agent bierze jeden i go zmienia, zamiast pisać od zera.

| Umiejętność | Jaka gra | Stan |
|-------------|----------|------|
| `wzor-legion` | Bez bohaterów, 1 na 1 albo 2 na 2: własne tory, złoto i drewno, wysyłka potworów, król | Mapa i skrypt działają: `tools/maps/tory.*`, od klienta 0.9.9 |
| `wzor-wieze` | Bez bohaterów: wieże przy krętej drodze, życia, wysyłka potworów | Mapa i skrypt działają: `tools/maps/wieze.*`, od klienta 0.9.9 |
| `wzor-wojownicy` | Z bohaterami, wszyscy razem: stawiasz wojowników, co falę walczą sami | Skrypt działa: `tools/maps/legion.luau` |
| `wzor-przetrwanie` | Arena, fale z każdej strony, wybór ulepszeń między falami | Skrypt działa: `tools/maps/noc.luau` |
| `wzor-pojedynek` | Dwie drużyny graczy, każda broni swojej drogi i wysyła potwory rywalowi | Skrypt działa: `tools/maps/pojedynek.luau`, od klienta 0.9.6 |
| `wzor-rts`, `wzor-tower-defense`, `wzor-dwa-obozy` | Nowe wersje oficjalnych map z góry, przez narzędzie `write_variant`: liczby, nazwy, kopie jednostek i skrypt. Teren zostaje | Mapy i skrypty działają: `tools/maps/rts.luau`, `tower-defense.luau`, `dwa-obozy.luau`, od klienta 1.0. Osobna tabela `cgf` jest w `skrypt-z-gory` |
| `wzor-trzy-sciezki` | MOBA z trzema drogami, wieżami na każdej i przejściami przez dżunglę, do 4 na 4 | Mapa i skrypt działają: `tools/maps/trzy-sciezki.*`, od klienta 1.1 |
| `teren-z-gory` | Nowy teren RTS od zera na 2–8 graczy, przez narzędzie `write_top_ground` | Przykłady działają: `tools/maps/brod.json`, `doliny.json`, od klienta 1.1 |
| `wzor-wyprawa` | Bohaterowie idą przez mapę: pokoje, zadania, bossowie | Do zrobienia |
| `wzor-bossowie` | Seria bossów z fazami i ostrzeżeniami | Do zrobienia |

Pojedynek sędzia sprawdza inaczej niż grę wspólną. Boty grają 12 meczów, połowę z zamienionymi bohaterami. Każda strona musi wygrać co najmniej dwa, a strona, która nic nie robi, musi przegrać. Zwykłe strategie z budowaniem bazy przyjdą później.

### Na później

| Umiejętność | Warunek |
|-------------|---------|
| `nowy-model` | Kredyty i prawdziwy generator Tripo. Agent proponuje brakujący model z ceną i czeka na zgodę |
| `gra-samodzielna` | Ostatni krok planu: projekt Unity albo Unreal z gotowej mapy |

## Jak agent z nich korzysta

```text
opis gracza
   v  plan-gry, wlasny-pomysl, jeden wzór
plan zasad na jedną stronę
   v  zasoby
PYTANIE: plan gry, czego nie da się zrobić, obsada  <- agent czeka na odpowiedź
   v  teren, jednostki, skrypt-luau, ekran
paczka
   v  walidator, próba skryptu, mecze botów
raport -> proba-i-poprawki -> poprawka (najwyżej 5 prób na polecenie)
   v
SZKIC -> test autora w kliencie -> publikacja
```

Narzędzia agenta: `open_skill`, `list_resources`, `ask_player`, `write_ground`, `write_map`, `write_units`, `write_script`, `try_map`. Przed zgodą gracza na plan program nie przyjmuje żadnego zapisu. `write_ground` robi własny teren z prostych kształtów, a bez niego gra stoi w dolinie Oblężenia. Teren, jednostki i skrypt to osobne narzędzia, więc zmiana jednej liczby nie wymaga pisania całej mapy od nowa.

## Żeby umiejętności nie kłamały

Największe ryzyko to opis, który rozjedzie się z silnikiem. Agent pisze wtedy skrypty, które nie działają, a my płacimy za poprawki.

1. Listę funkcji w `skrypt-luau` i zakresy w `jednostki` program składa z kodu silnika. Nikt nie przepisuje ich ręcznie.
2. Każdy przykład w umiejętności jest uruchamiany w teście. Przykład z błędem zatrzymuje wydanie.
3. Każdy wzorzec gry rozgrywają boty przy każdej zmianie silnika. Aktywne boty mają wygrać, bezczynne przegrać.
4. Test sprawdza, że każda nazwa `cgf.*` użyta w umiejętnościach istnieje.

## Skąd wiadomo, że pomagają

Stały zestaw 10 opisów, na przykład „moja wersja obrony legionu”, „przetrwajcie noc w lesie”, „trzej bossowie po kolei”, „zrób mi Warcrafta”. Przy każdej większej zmianie sprawdzamy:

| Miara | Cel na start |
|-------|--------------|
| Mapa przechodzi walidator i próbę | 9 z 10 |
| Bez błędu skryptu w pierwszej próbie | 7 z 10 |
| Boty wygrywają, bezczynni gracze przegrywają | 8 z 10 |
| Agent zapytał o zasoby przed budową | 10 z 10 |
| Koszt jednej mapy | Najpierw mierzymy, potem ustalamy limit |

Te mecze kosztują tokeny na kluczu administratora, więc cały zestaw uruchamiamy tylko na polecenie. Testy przykładów i wzorców nie używają modelu i są darmowe.

## Stan, 24 grudnia 2026

Gotowe są wszystkie umiejętności podstawowe, wzorce `wzor-legion` i `wzor-przetrwanie` oraz wszystkie narzędzia. W AWS działa jeszcze wersja z pierwszymi pięcioma umiejętnościami; druga część czeka w PR klienta i na podmianę agenta. Agent działa z udawanym modelem. Próby z prawdziwym modelem jeszcze nie było, więc nie znamy kosztu jednej gry ani jakości skryptów.

Półka ma na razie jednostki 3D z Oblężenia i MOBA. Modeli zrobionych w generatorze nie da się jeszcze użyć, bo nie mają animacji. Teren to jedna dolina, w której agent zmienia drogi, wieże, start i punkty.

## Kolejność

1. `skrypt-luau`, `plan-gry`, `zasoby`, `proba-i-poprawki` i `wzor-legion`. To najmniejszy zestaw, z którym agent zrobi pełną grę na mapie Oblężenia.
2. `teren`, `jednostki`, `ekran`, `wlasny-pomysl`. Agent układa własną mapę i obsadę.
3. Pozostałe wzorce, po jednym. Każdy pokaże, jakich funkcji brakuje w silniku.
4. Zestaw 10 opisów i pierwszy pomiar kosztu.

Po kroku 1 warto zagrać w kilka map i dopiero wtedy pisać dalej: błędy agenta najlepiej pokażą, czego umiejętności nie mówią.
