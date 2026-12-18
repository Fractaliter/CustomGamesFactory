# Decyzje i funkcje

Review [pull requestu 2](https://github.com/Fractaliter/CustomGamesFactory/pull/2), 18 grudnia 2026, Europe/Warsaw.

PR jest czysto dokumentacyjny. Nie zmienia strony, AWS ani paczek. Da się go scalić jako zapis ustaleń, po poprawkach z tego review: README nie może dalej mówić, że główny widok to trzecia osoba, a kolejność w `jak-to-dziala.md` nie może stawiać klienta gry przed katalogiem.

## Review

Architektura trzyma się jednego podziału i on jest dobry. Strona kataloguje i zakłada pokój. Plik mapy leży pod hashem. Mecz liczy inny program.

Trzy miejsca były sprzeczne albo dziurawe. Są poprawione w tym samym PR albo nazwane jako świadomie otwarte.

| Miejsce | Problem | Co z tym |
|---------|---------|----------|
| `README.md` | Nadal pisał, że główny widok to 3D, a izometria jest osobna. | Zdanie produktu ustawione na strategię i na stronę jako katalog. |
| `jak-to-dziala.md`, kolejność | Krok 2 kazał budować klienta gry, zanim powstanie lista. To przeczy `strona.md` i temu, że gra jest osobnym repo. | Kolejność na teraz to strona. Klient gry jest osobną linią, po adresie `/play/{id}`. |
| `strona.md`, ekran pokoju | „Kto siedzi” bez wywołania, które by to zapisało. API ma założenie i zamknięcie pokoju, nie ma dołączenia. | W pierwszej wersji pokój zna gospodarza i mapę. Liczbę graczy w meczu poda klient gry, gdy powstanie. |
| Hasło pokoju i ping | Wymienione raz przy lobby, nie ma ich w API. | Nie są decyzją. Nie wchodzą do pierwszej listy. |
| Czasowniki logiki | Przykład skopiowany z HeavenFall (`set_score_limit`, `spawn_catalog`) jest z areny, nie ze strategii. | Zestaw czasowników strategii nie jest jeszcze ustalony. Nie kopiujemy tamtego grafu. |
| `docs/publish-domena-pl.md` | Opisuje hosting w domena.pl. Domena jest już na CloudFront. | Nieaktualne. Nie rusza produktu. Do wyrzucenia przy porządkach, nie teraz. |

Jedna rzecz zostaje otwarta i nie da się jej zgadnąć: jakimi czasownikami mapa strategii opisuje zasady. To robimy przy pierwszej oficjalnej mapie, nie w tym PR.

## Decyzje

| # | Decyzja |
|---|---------|
| 1 | Pierwszy tryb to strategia izometryczna, w duchu Warcraft III. Akcja 3D jest następnym szablonem, nie startem. |
| 2 | Starej mapy nie wczytujemy z `.w3x`. Odtwarzamy rodzaj gry naszym terenem, katalogiem i logiką. |
| 3 | Pierwsze mapy są oficjalne i robimy je my. Dwie. Gracz je hostuje. Edytor i upload community czekają, aż lista i pokój działają. |
| 4 | `customgamesfactory.com` jest interfejsem i serwerem przeglądania. Nie liczy tury ani ruchu. |
| 5 | Klient, który odpala mapę i multiplayer, powstanie w osobnym repozytorium, prawdopodobnie Unity. |
| 6 | Paczka jest danymi (`.gpack`). Adresem jest SHA-256. Podgląd wchodzi do hasha. |
| 7 | Limit startowy: 32 MB na paczkę, 20 000 trójkątów na model. |
| 8 | Animacja jednostki strategii jest w grze: stoi, idzie, atakuje, umiera. Plik autora nie wnosi własnych klipów. |
| 9 | Logowanie to Cognito User Pool w `eu-central-1`. Authorization code z PKCE. Hasła nie trzymamy. Jedna pula dla strony i przyszłej gry. |
| 10 | Lista map i lista gier są publiczne. Założenie pokoju wymaga konta. Oglądanie landingu konta nie wymaga. |
| 11 | Bajty mapy idą z CloudFront paczek. API niesie hash, nie plik. |
| 12 | Tripo woła tylko worker i od razu kopiuje GLB do naszego bucketa. Nie jest potrzebne do pierwszych map. |
| 13 | Znak towarowy i patent formatu są na później. |

## Funkcje

### Już jest

- Domena `customgamesfactory.com` i `www`, certyfikat, landing z jedną grafiką.
- Prywatne buckety: strona, uploady, paczki. Osobna dystrybucja paczek, jeszcze bez opublikowanej paczki.
- Szkic schematu manifestu.

### Pierwsza wersja strony

- Start, lista map, karta mapy, lista otwartych gier, pokój, konto.
- „Zaloguj” i „Wyloguj” przez Cognito. Widać e-mail.
- `GET /api/maps`, `GET /api/maps/{id}`.
- `GET /api/lobbies`, `GET /api/lobbies/{id}`, `POST /api/lobbies`, `DELETE /api/lobbies/{id}` dla gospodarza.
- Puste stany, zanim powstaną dwie mapy.
- Adres `/play/{lobbyId}` bez uruchamiania gry. Mówi, że klient nie jest jeszcze podłączony.

### Pierwsza wersja gry, osobne repo

- Pobranie paczki po hashu, sprawdzenie hasha, mapa z góry.
- Zaznaczenie jednostki i rozkaz.
- Multiplayer meczu. Ta strona go nie przenosi.
- Ten sam człowiek co na stronie, klient aplikacji Cognito `game`.

### Później

- Druga oficjalna mapa, żeby szablon nie był jedną mapą.
- Edytor albo upload community.
- Worker, gate, Tripo.
- Grupy `author` i `admin`, MFA wymagane dla admina, logowanie Google albo Apple.
- Identity Pool, gdy autor wgrywa plik prosto do S3.
- WebSocket do czekania w pokoju.
- Wynik meczu wracający do API.
- Widok `action3d`.
- Własna nazwa DNS dla dystrybucji paczek.
- Znak towarowy.

### Poza zakresem

- Importer Warcraft III.
- Lua, JASS, C# od gracza, FBX, DLL.
- Własny silnik.
- Hasła w naszej bazie i użytkownicy IAM dla graczy.
- Symulacja meczu na stronie.
- Patent formatu pliku.
