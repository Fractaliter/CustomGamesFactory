# Plan wdrożenia

18 grudnia 2026, Europe/Warsaw. Kolejność prac, nie kalendarz. Źródło ustaleń: `docs/decyzje.md`. Dalszy kierunek: `docs/plan-dlugoterminowy.md`.

Dom software'owy nie zaczyna od silnika, edytora i generatora modeli naraz. Zaczyna od rzeczy, którą da się oddać i przestać: najpierw półka z mapami i pokój, potem jedna rozgrywka na jednej maszynie, dopiero potem sieć. Unity nie startuje, dopóki jedna paczka nie przechodzi walidatora. Edytor i Tripo nie startują, dopóki dwie oficjalne mapy nie wiszą w katalogu i da się na nich założyć pokój.

## Stan na 22 grudnia 2026

E0–E6 są oddane w cztery dni. Plan poniżej zostaje jako zapis kolejności i bram. Bieżąca robota to dopracowanie trzech trybów i porządki po szybkim tempie.

| Epic | Stan | Co stoi na produkcji |
|------|------|----------------------|
| E0 Fundament | oddany | Domena, CloudFront, Cognito, deploy z `main` przez rolę OIDC |
| E1 Katalog i pokoje | oddany | `/api/maps`, `/api/lobbies`, życie pokoju 120 s, limit 5 pokoi na konto, unikalna nazwa otwartego pokoju, czat kanału i pokoju. Strona tylko podgląda gry, mapy i czat. Pokój zakłada się w CGFClient |
| E2 Kontrakt mapy | oddany, schema 2 | Walidator `packages/pack-schema`, paczka z `map.json`, `logic.json`, `catalog.json`, `paths.json`, teksturami. Hash SHA-256 nad plikami |
| E3 Oficjalne mapy | oddany, ponad bramę | Pięć trybów zamiast dwóch map: Dwa obozy (`two-camps`), Tower Defense, RTS (Anioły i Demony), MOBA (`moba`, bohaterowie Aurelion i Noctis, postacie 3D; od 0.9.1 także na Androidzie). Od 0.9.4 także Oblężenie (`siege`, `docs/oblezenie.md`). `ash-valley` (schema 1) jest nieaktywna |
| E4 Mecz na jednej maszynie | oddany | CGFClient (Unity 6) liczy mecz z paczki. Gra solo z przeciwnikiem komputerowym |
| E5 Multiplayer | oddany, 1v1 | Lockstep krok 0,1 s, opóźnienie 4 kroki, rozkazy i potwierdzenia przez `lobby.wire` w API strony. Wyjście drugiego gracza kończy mecz. Odstępstwo od decyzji 4: `docs/decyzje.md`, decyzja 15 |
| E6 Most | oddany | `cgfclient://`, instalator `/download`, manifest `client.json` z wymaganą wersją (dziś 0.9.5), ciche PKCE klientem `game` |
| E7 Po pierwszej rozgrywce | zaczęty | Panel `/admin` z grupą `admin` i MFA. `/resources` z modelami i prywatnym uploadem. `/editor` tylko przegląda mapy. Worker i Tripo: brak |

### Następne kroki, w tej kolejności

Stan z 24 grudnia 2026, po wydaniu klienta 0.9.5. Wydany klient ma silnik skryptów, więc nowa gra ze skryptem nie wymaga już nowej wersji klienta.

| # | Krok | Co powstaje | Skąd wiemy, że gotowe | Czego potrzeba od właściciela |
|---|------|-------------|------------------------|-------------------------------|
| 1 | Pierwsza prawdziwa gra z opisu | Gra zrobiona na `/my-maps` prawdziwym modelem i rozegrana w kliencie, na komputerze i na telefonie | Znamy koszt, czas i błędy agenta | Jedna gra z opisu i kilka zdań wrażeń |
| 2 | Agent gier, część 2 | Umiejętności `jednostki`, `ekran`, `wlasny-pomysl` i `teren` oraz drugi wzorzec gry: przetrwanie na arenie | Boty wygrywają wzorzec, bezczynni gracze go przegrywają, a wynik jest ten sam na każdym komputerze | Zgoda na podmianę agenta w AWS |
| 3 | Pomiar agenta | Zestaw 10 opisów z `docs/umiejetnosci-agenta.md` | Mapa przechodzi próbę w 9 z 10 przypadków, znamy cenę jednej gry | Zgoda na koszt: najwyżej 3 USD na wiadomość |
| 4 | Modele z Tripo w grach | Szkielet i animacje dla modeli z generatora, żeby agent mógł ich użyć | Nowa postać chodzi i walczy w meczu | MFA i klucz Tripo w `/admin` |
| 5 | Kredyty i Stripe | Doładowanie, zwrot za nieudany model, historia | Kwoty zgadzają się co do kredytu w trybie testowym Stripe | Konto Stripe dla fabryki, regulamin, dane sprzedawcy, VAT |
| 6 | Mapy i modele dla wszystkich | Zgłoszenia, zdejmowanie map, limity, potem włączenie dla graczy | Obca osoba robi grę, a inna w nią gra | Decyzja o otwarciu |
| 7 | Fortiba, krok 1 | Serwer świata, kawałek mapy, chodzenie i czat | Dwie osoby chodzą razem przez internet | Odpowiedzi na pytania z planu długoterminowego |

Kroki 1 i 2 mogą iść obok siebie. Krok 2 nie używa płatnego modelu.

Drobne, przy okazji następnych wydań:

- Serwer meczu: limit 3 minut przerw na gracza jest w kodzie, ale serwer trzeba podmienić przez `infra/aws/provision-match.py`. To przerywa trwające mecze, więc robimy to, gdy nikt nie gra.
- Pokój mapy ze skryptem pokazuje „VS” i dwie drużyny, dopóki mapa się nie pobierze. Potem poprawnie „Razem”.
- Nieudane pobranie pliku pokazuje graczowi techniczny napis o „schema 2”, choć klient sam próbuje ponownie.
- Mecz na dwóch prawdziwych komputerach i na prawdziwym telefonie nadal czeka na test.

## Jak dzielimy robotę

| Poziom | Znaczenie |
|--------|-----------|
| Epic | Wynik, który można pokazać i na nim stanąć. Następny epic nie zaczyna się, dopóki brama tego nie jest spełniona. |
| Feature | Kawałek epica, który da się kliknąć albo odrzucić testem. |
| Task | Jedna zmiana w repo, w AWS albo w nowym repo gry. |

Dwa repozytoria. To repo zostaje stroną i serwerem przeglądania. Repo gry, prawdopodobnie Unity, liczy mecz. Wspólne są: pula Cognito, hash paczki, id pokoju.

## Kolejność

```text
E0 Fundament          oddane
E1 Katalog i pokoje   to repo, następne
E2 Kontrakt strategii to repo, brama przed grą
E3 Dwie mapy na półce to repo
        |
        +-- dopiero tu otwiera się repo gry
        v
E4 Mecz na jednej maszynie
E5 Multiplayer meczu
E6 Most: przycisk Graj otwiera klienta
E7 Po pierwszej rozgrywce: edytor, worker, Tripo, 3D, znak
```

E1 i E2 mogą iść obok siebie. E1 wolno skończyć na pustej liście. E3 wymaga obu. E4 wymaga E2 i jednej mapy z E3. E5 nie zaczyna się, dopóki E4 nie wygrywa meczu bez sieci.

## Epic 0. Fundament. Oddane

Strona, konto i droga z `main` na produkcję.

| Feature | Co jest |
|---------|---------|
| Domena i pliki | `customgamesfactory.com`, certyfikat, CloudFront, prywatne buckety strony, uploadów i paczek |
| Konto | Cognito, authorization code z PKCE, rejestracja, wylogowanie, usunięcie konta |
| Ścieżki | `www` schodzi na apex. Ścieżka bez pliku oddaje `index.html` |
| Dostawa | Push na `main` wgrywa `apps/web`. Lokalnie `docker compose` na porcie 8088 |

Brama spełniona: nieznajomy otwiera stronę, zakłada konto, widzi e-mail, kasuje konto.

## Epic 1. Katalog i pokoje

Cel: człowiek widzi mapy i otwarte gry, zalogowany zakłada pokój, pokój znika sam. Mapy mogą być jeszcze puste. Gra nie jest potrzebna.

Repo: to. Kształt serwera: `docs/serwer.md`.

### Feature 1.1. API

| Task | Zrobione, gdy |
|------|----------------|
| HTTP API, jedna Lambda, jedna tabela DynamoDB, `eu-central-1` | `GET /api/maps` zwraca JSON, także pustą listę |
| CloudFront puszcza `/api/*` na to API. Lista map może mieć cache 60 s. Lista pokoi nie | Wywołanie idzie na `customgamesfactory.com/api/...` |
| Authorizer JWT na `POST` i `DELETE`. `GET` publiczny | Brak tokenu na zapisie daje 401 |
| Skrypt albo workflow, który stawia API tak samo jak strona | Drugi przebieg nie dubluje tabeli |

### Feature 1.2. Ekrany

| Task | Zrobione, gdy |
|------|----------------|
| `/maps` i karta mapy | Pusta lista mówi, że oficjalnych map jeszcze nie ma |
| `/games` i widok pokoju | Widać gospodarza, mapę i hash. Nie widać „ile osób w meczu” |
| `/play/{id}` | Pokazuje pokój i zdanie, że klient gry nie jest podłączony |
| Konto zostaje jak jest | E-mail, wylogowanie, usunięcie |

### Feature 1.3. Życie pokoju

| Task | Zrobione, gdy |
|------|----------------|
| `POST /api/lobbies` na wybranej mapie | Rekord ma gospodarza (`sub`), mapę, hash, `expiresAt` |
| Heartbeat co kilkadziesiąt sekund, życie 2 minuty | Zamknięcie karty usuwa pokój z listy bez osobnego sprzątania |
| Lista filtruje `expiresAt`, TTL tylko kasuje wiersz po dniach | Wygasły pokój nie jest na liście od razu |
| Limit pięciu otwartych pokoi na konto | Szósty dostaje odmowę |
| `DELETE` tylko dla gospodarza | Obcy dostaje odmowę |

Brama E1: dwóch ludzi. Jeden zakłada pokój na mapie (albo na sztucznym rekordzie testowym, jeśli E3 jeszcze nie ma mapy). Drugi widzi go bez logowania. Po zamknięciu karty pokój znika w ciągu dwóch minut. Szósty pokój tego samego konta nie powstaje.

## Epic 2. Kontrakt mapy strategii

Cel: da się opisać mapę, na której kiedyś pójdzie mecz, i odrzucić plik, który mapą nie jest. Bez Unity.

To jest brama. Dopóki schemat nie jest zamrożony, repo gry nie powstaje. Inaczej gra i strona rozjadą się w pierwszym tygodniu.

### Feature 2.1. Co jest w paczce

Manifest dziś ma nazwę, widok, hash i limit trójkątów. Nie ma terenu. Dopisujemy wersję schematu i pola strategii, nic ponad to:

| Task | Zrobione, gdy |
|------|----------------|
| Siatka kafelków: co jest chodzone, co jest przeszkodą | Walidator przyjmuje małą mapę i odrzuca kafelek spoza słownika |
| Sloty startowe graczy | Mapa bez slotu nie przechodzi |
| Katalog jednostek po id z gry, nie po własnym klipie animacji | Plik nie wnosi FBX, klipów ani skryptu |
| Warunek wygranej: wytępienie. Nic więcej w wersji 1 | Inny warunek nie przechodzi schematu |

Czasowniki rozkazu (idź, atakuj) są w kliencie, nie w pliku mapy. Plik mówi, gdzie się zaczyna i kiedy mecz się kończy.

### Feature 2.2. Walidator i publikacja

| Task | Zrobione, gdy |
|------|----------------|
| Walidator: schemat, 32 MB, 20 000 trójkątów na model, hash SHA-256 | Zły plik kończy się komunikatem, nie cichym wrzutem |
| Skrypt publikacji: hash, wgranie na dystrybucję paczek, dopiero potem rekord w DynamoDB | `GET` paczki po hashu zwraca plik, a lista map nie obiecuje hasha, którego nie ma |
| Podgląd wchodzi do hasha | Zmiana obrazka zmienia adres |

Worker i Tripo tu nie wchodzą. Pierwsze mapy składa skrypt, nie generator.

Brama E2: jedna paczka przechodzi walidator, leży pod hashem, jest na `GET /api/maps`. Druga, świadomie zepsuta, nie wchodzi na półkę.

## Epic 3. Dwie oficjalne mapy

Cel: szablon nie jest jedną mapą.

| Feature | Task | Zrobione, gdy |
|---------|------|----------------|
| Mapa A | Dwa starty, mała siatka, jeden typ jednostki, wytępienie, widok `isometric` | Widać ją w katalogu i da się na niej założyć pokój |
| Mapa B | Inny rozmiar albo inna liczba startów. Ten sam schemat | Nie jest kopią pliku A z inną nazwą |
| Półka | Oba hashe na CloudFront paczek, oba rekordy w tabeli | Odświeżenie strony pokazuje obie |

Brama E3: nieznajomy otwiera katalog, widzi dwie mapy, zalogowany hostuje jedną. To jest moment, w którym wolno otworzyć repo gry.

## Epic 4. Mecz na jednej maszynie

Cel: ta sama paczka daje ten sam mecz bez sieci. Osobne repozytorium.

| Feature | Task | Zrobione, gdy |
|---------|------|----------------|
| Repo gry | Pusty projekt Unity, izometria, bez konta na start | Odpala się lokalnie na pliku `.gpack` |
| Wczytanie | Pobranie po hashu albo z dysku, sprawdzenie SHA-256 | Inny bajt przerywa start |
| Plansza | Kafelki, sloty, jednostki z manifestu | Mapa A i mapa B wyglądają inaczej |
| Rozkaz | Zaznaczenie, ruch, atak. Animacja: stoi, idzie, atakuje, umiera. Klipy są w grze | Jednostka dochodzi i ginie według warunku z paczki |
| Koniec | Wytępienie kończy mecz | Nie ma sieci i nie ma wyniku wysyłanego na stronę |

Brama E4: jedna maszyna, dwie mapy, wygrana bez drugiego gracza w sieci. Dopiero wtedy ruszamy multiplayer.

## Epic 5. Multiplayer meczu

Cel: dwóch ludzi gra tę samą mapę. Strona tego nie przenosi.

Zanim poleci pierwszy pakiet, zamykamy jedną decyzję, której dziś nie ma: gospodarz pokoju na stronie nie jest automatycznie procesem, który liczy mecz. W wersji 1 liczy ten, kto uruchomił klienta i kliknął Graj jako host symulacji. Gdy ten proces znika, mecz się kończy, a pokój na stronie jest zamykany. Nie ma cichego przejęcia.

| Feature | Task | Zrobione, gdy |
|---------|------|----------------|
| Host symulacji | Jeden proces liczy stan. Drugi przysyła rozkazy | Dwie maszyny widzą ten sam ruch |
| Spóźnienie | Rozkaz ma czas. Spóźniony nie cofa stanu w nieskończoność | Zasada jest zapisana w repo gry i da się ją złamać testem |
| Wejście w trakcie | W wersji 1 nie ma | Trzeci nie wchodzi do trwającego meczu |
| Konto w grze | Klient aplikacji Cognito `game`, ten sam `sub` | Gra wie, kto wydał rozkaz, strona nadal nie liczy tury |
| Koniec hosta | Mecz się kończy, `DELETE` pokoju | Lista gier nie trzyma ducha |

Brama E5: dwie maszyny, mapa A, rozkaz dochodzi, zamknięcie hosta kasuje pokój.

## Epic 6. Most

Cel: przycisk na stronie otwiera właściwą mapę w kliencie.

| Feature | Task | Zrobione, gdy |
|---------|------|----------------|
| Adres | `https://customgamesfactory.com/play/{id}` jest zrozumiały dla zainstalowanego klienta | Klik otwiera grę na hashu z tego pokoju |
| Brak klienta | Strona mówi, że klient nie jest podłączony | Przeglądarka bez gry nie udaje meczu |
| Pobranie | Klient bierze hash z API, plik z CloudFront paczek | Nie ciągnie GLB przez Lambdę |

Brama E6: z listy gier na stronie da się wejść w mecz, który E5 już umie policzyć.

## Epic 7. Po pierwszej rozgrywce

Nie zaczynamy tego, dopóki E6 nie stoi. Kolejność wewnątrz też jest kolejką, nie workiem.

| Feature | Po co | Czego nie ruszamy wcześniej |
|---------|--------|-----------------------------|
| WebSocket pokoju | Lista ma być natychmiastowa | Nie przenosi rozkazów meczu |
| Grupy `author` i `admin`, MFA dla admina | Jest co chronić | Zwykły gracz zostaje bez obowiązkowego MFA |
| Edytor albo upload community | Ktoś poza nami składa mapę | Ten sam walidator co w E2 |
| Worker i Tripo | Model spoza paczki oficjalnej | Klucz tylko na workerze, kopia GLB od razu do naszego bucketa |
| Identity Pool | Autor wrzuca plik prosto do S3 | Bez stałych kluczy AWS w grze |
| Wynik meczu w API | Katalog kiedyś pokaże, kto wygrał | Nie jest potrzebny do E6 |
| Widok `action3d` | Drugi szablon kamery | Nie w tym samym meczu co izometria |
| Własna domena paczek, znak towarowy | Porządek marki | Nie blokuje rozgrywki |

## Poza zakresem

Importer `.w3x`. JASS, C# od gracza. Skrypty graczy w piaskownicy są w `docs/plan-dlugoterminowy.md`, etap 2. FBX, DLL, własny silnik. Hasła w naszej bazie. Symulacja meczu na Lambdzie. Patent formatu pliku.

## Co świadomie zostaje dziurą do swojego epica

| Dziura | Gdzie się zamyka |
|--------|------------------|
| Pokój-duch i zalanie listy | E1 |
| Mapa strategii nie ma z czego powstać | E2, potem E3 |
| Rekord mapy bez pliku | E2, skrypt publikacji |
| Dwóch gospodarzy | E5, zanim poleci pakiet |
| Przycisk Graj nie otwiera programu | E6 |
| Pięć dokumentów mówi to samo | Przy zmianie decyzji najpierw `docs/decyzje.md`, potem ten plik. Nie odwrotnie |
