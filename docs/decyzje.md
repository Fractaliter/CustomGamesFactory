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
| `docs/publish-domena-pl.md` | Opisuje hosting w domena.pl. Domena jest już na CloudFront. | Nieaktualne. Usunięte 22 grudnia 2026. |

## Problemy, które zostały

To nie są sprzeczności w tekście. To dziury w projekcie.

1. **Pokój jest duchem.** Nazwany ulotnym, ale nic go nie wygasa. Gospodarz zamyka kartę i pokój zostaje na liście. Pole „zajęte” jest w odpowiedzi API, a żadne wywołanie go nie zapisuje.
2. **Dwóch gospodarzy.** Ten, kto klika „Hostuj” na stronie, nie jest automatycznie tym, kto liczy mecz w Unity. Odejście jednego nie mówi, co dzieje się z drugim.
3. **Nie da się jeszcze złożyć mapy strategii.** Schemat manifestu nie opisuje terenu, ścieżek, startów ani jednostek. Czasowniki logiki są świadomie puste. Dwie oficjalne mapy nie mają z czego powstać. Gate „da się wystartować mecz” wymaga klienta, którego nie ma.
4. **Ścieżki strony na S3.** `/callback`, `/play/{id}` i `/maps` zwrócą 404, dopóki CloudFront nie przepisze ich na `index.html`. Apex i `www` to dwa hosty: `sessionStorage` i powrót z logowania nie przechodzą między nimi. Potrzebny jest jeden adres kanoniczny.
5. **Publikacja oficjalnej paczki nie ma drogi.** Worker jest później. Nikt nie jest opisany jako ten, kto liczy hash, wgrywa pliki i wstawia rekord do DynamoDB. Reguła „rekord dopiero, gdy plik leży na CloudFront” nie ma sprawdzenia.
6. **Lista gier da się zalać.** Każdy zalogowany może zakładać pokoje bez limitu.
7. **Pięć dokumentów mówi to samo.** README, `architecture.md`, `jak-to-dziala.md`, `strona.md`, `logowanie.md` i ten plik. Raz już się rozjechały w tym PR. Kolejna zmiana decyzji znowu zostanie w jednym z nich.
8. **Konto bez usunięcia.** Cognito trzyma e-mail w `eu-central-1`. Zanim przycisk wejdzie na żywą stronę, brakuje usunięcia konta. To nie blokuje rysunku architektury. Blokuje włączenie logowania ludziom.
9. **Adres „Graj” nie otwiera programu.** `https://customgamesfactory.com/play/{id}` w przeglądarce nie uruchamia Unity. Brakuje protokołu albo pętli lokalnej. Zostało na „gdy gra wstanie”.

Kształt serwera, który te dziury adresuje na tyle, na ile da się to zrobić bez klienta gry: `docs/serwer.md`.

### Stan dziur, 22 grudnia 2026

| # | Dziura | Stan |
|---|--------|------|
| 1 | Pokój-duch | Zamknięta. Pokój żyje 120 s od ostatniego odświeżenia, lista filtruje `expiresAt` |
| 2 | Dwóch gospodarzy | Zamknięta inaczej niż w planie: nie ma hosta symulacji. Obaj klienci liczą ten sam mecz w lockstep. Wyjście jednego kończy mecz. Zob. decyzja 15 |
| 3 | Mapa strategii nie ma z czego powstać | Zamknięta. Schema 2: teren, starty, katalog, logika trybu |
| 4 | Ścieżki strony na S3, dwa hosty | Zamknięta. Funkcja CloudFront: `www` na apex, ścieżki aplikacji na `index.html` |
| 5 | Publikacja oficjalnej paczki | Częściowo. `infra/aws/publish-official-maps.py` pieczętuje i publikuje schema 1. Paczki schema 2 pieczętuje, ale ich nie publikuje (`UNPUBLISHED`). Na produkcji są hashe schema 2, więc publikacja poszła poza tym skryptem. Do uporządkowania przy następnej publikacji |
| 6 | Zalanie listy gier | Zamknięta. Najwyżej 5 otwartych pokoi na konto, nazwa otwartego pokoju unikalna |
| 7 | Kilka dokumentów mówi to samo | Otwarta z natury. Kolejność zmian: najpierw ten plik, potem `plan.md`, potem reszta |
| 8 | Konto bez usunięcia | Zamknięta. `/account` usuwa konto w Cognito |
| 9 | „Graj” nie otwiera programu | Zamknięta. `cgfclient://` rejestruje instalator CGFClient |

## Decyzje

| # | Decyzja |
|---|---------|
| 1 | Pierwszy tryb to strategia izometryczna, w duchu Warcraft III. Akcja 3D jest następnym szablonem, nie startem. |
| 2 | Starej mapy nie wczytujemy z `.w3x`. Odtwarzamy rodzaj gry naszym terenem, katalogiem i logiką. |
| 3 | Pierwsze mapy są oficjalne i robimy je my. Gracz je hostuje. Edytor i upload community czekają, aż lista i pokój działają. Zmiana z 20 grudnia: zamiast dwóch map są trzy tryby, każdy z własną paczką schema 2: Dwa obozy (`two-camps`), Tower Defense, RTS. Zmiana z 23 grudnia: czwarty tryb to MOBA (`moba`), jedna aleja, Anioły przeciw Demonom, gracz wybiera bohatera przed startem. |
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
| 14 | Adresy strony są zawsze po angielsku. Zakładka zasobów ma adres `/resources`. Pobranie klienta ma adres `/download`. Etykieta menu może zostać po polsku. Stare `/pobierz` przekierowuje na `/download`. |
| 15 | Mecz 1v1 idzie w lockstep, a rozkazy i potwierdzenia taktów przechodzą przez `lobby.wire` w API strony (Lambda i rekord pokoju w DynamoDB). To świadome odstępstwo od decyzji 4 („strona nie przenosi pakietów rozgrywki”), przyjęte, bo nie wymaga drugiego serwera. Koszt: w meczu każdy klient odpytuje API co 0,12 s, czyli ok. 8 wywołań Lambdy na sekundę na gracza. Każdy rozkaz i potwierdzenie to zapis rekordu pokoju, a `wire` trzyma ostatnie 400 linii w jednym rekordzie DynamoDB (limit 400 KB). Granica: 1v1 i mecze do kilkudziesięciu minut. Większa liczba graczy albo dłuższe mecze wymagają osobnego transportu, na przykład WebSocket przez API Gateway albo relay. Zmiana z 22 grudnia 2026: właściciel wybrał własny serwer meczu z WebSocketami. Do czasu przejścia klienta działa `lobby.wire`. Zob. `docs/serwer-meczu.md`. |
| 16 | Gracze mogą oskryptować mapę i tworzyć własne tryby, które odpala klient Unity, a później Unreal. Skrypt działa w piaskownicy i zna tylko API CGF, nie silnik. Językiem jest Luau, jeśli przejdzie próbę techniczną. Do tego czasu paczka nadal nie wnosi skryptu. Zob. `docs/plan-dlugoterminowy.md`. |
| 17 | Próba Unreal idzie przed pojedynkami 3D. Po niej zapada wybór silnika dla gier 3D. Strategie zostają w Unity. |
| 18 | Wyścigi są dodatkiem po pojedynkach, nie celem. Nie blokują RPG. |
| 19 | Gracz podłącza agenta własnym kluczem API i sam płaci dostawcy. Klucz leży u nas zaszyfrowany, przypisany do konta, i nikt nie odczyta go przez stronę. Agent działa w naszej chmurze i robi mapę jako prywatny szkic z podglądem i dalszą rozmową. Autor testuje szkic w kliencie i publikuje, wtedy inni widzą mapę, pobierają paczkę i na niej grają. Zmiana z 23 grudnia 2026: zastępuje kilka darmowych generowań dziennie na nasz koszt. Projekt: `docs/mapy-graczy.md`. |
| 20 | Fabryka zarabia na kredytach z przedpłatą: najpierw za modele 3D z opisu, potem za gry z opisu. Pierwszy krok to generator dla administratora na kluczu Tripo fabryki, z oficjalną półką. Zob. `docs/modele-3d.md`. |
| 21 | Docelowo gotową mapę można wydzielić jako samodzielną grę: agent przygotowuje projekt z kodem do pobrania, Unity albo Unreal. To ostatni krok, po skryptach i grach z opisu. Zob. `docs/plan-dlugoterminowy.md`. |
| 22 | Mapa może nieść własne zasady w pliku `script.luau`. Klient ma silnik Luau w piaskownicy, więc nowa mapa nie wymaga nowego klienta. Pobiera się po hashu w pokoju i zostaje na dysku. Pierwsza wersja robi mapy tylko dla administratora. Zob. `docs/skrypty-map.md` i `docs/umiejetnosci-agenta.md`. |
| 23 | Postęp postaci zapisujemy w naszej chmurze, na koncie gracza, a zapis robi tylko serwer. Na tej podstawie powstanie Fortiba: własna gra MMORPG w stylu Tibii, z naszymi grafikami, jednym miastem i okolicznymi respawnami, na uniwersalnym serwerze, który potem dostosujemy agentem do innych gier. Prace nie zaczęły się. Zob. `docs/plan-dlugoterminowy.md`. |

## Funkcje

### Już jest

Stan na 22 grudnia 2026. Szczegóły: `docs/plan.md`, sekcja „Stan”.

- Domena `customgamesfactory.com` i `www`, certyfikat, CloudFront, prywatne buckety strony, uploadów i paczek.
- Konto Cognito z nickiem i usunięciem konta. Panel `/admin` z MFA.
- API: mapy, pokoje, czat, `wire` meczu, zasoby.
- Strona jako podgląd gier, map i czatu. `/resources`, `/editor` (tylko przegląd), `/download`.
- Schema 2 i trzy oficjalne tryby na półce.
- CGFClient: logowanie, pokój, mecz solo i 1v1 we wszystkich trzech trybach.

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
- JASS, C# od gracza, FBX, DLL. Skrypty graczy w piaskownicy: decyzja 16.
- Własny silnik.
- Hasła w naszej bazie i użytkownicy IAM dla graczy.
- Symulacja meczu na stronie.
- Patent formatu pliku.
