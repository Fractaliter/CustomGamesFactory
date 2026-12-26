# Zasoby

Ustalone 19 grudnia 2026, Europe/Warsaw. Sprite'y mapy Dwa obozy i prywatny upload gracza: 20 grudnia 2026. Filtry, paginacja i pełna półka sprite'ów Dwa obozy: 20 grudnia 2026. Animacje arkuszy na `/resources`: 20 grudnia 2026. Kopanie Chłopa na `/resources`: 20 grudnia 2026. Poprawione arkusze chodu, bezczynności i pracy: 20 grudnia 2026. Wieże Tower Defense na `/resources`: 20 grudnia 2026. Nowe arkusze z CGFClient `main` `1801bb8183d701b8b6c53246b0f3ec682541ecd3`, Budowniczy, wieże Tower Defense i sprite'y RTS: 20 grudnia 2026.

Adresy strony są zawsze po angielsku. Zakładka zasobów ma adres `/resources`. Etykieta w menu zostaje po polsku: **Zasoby**. Nie ma adresu `/zasoby`.

Ta sama zasada dotyczy pozostałych ścieżek: `/lobby`, `/account`, `/admin`, `/callback`, `/play/{id}`, `/maps`, `/games`. Stare zapisy `/mapy` i `/gry` nie są adresami.

## Kto wchodzi

Po zalogowaniu. Bez sesji `/resources` prosi o logowanie, tak jak `/lobby`. Landing nadal nie wymaga konta. Lista sprite'ów, modele, mapy, filtry i formularz uploadu nie pokazują się bez sesji.

## Filtry i strony

Po zalogowaniu każdy rodzaj ma swoją sekcję: **Mapy**, potem **Postacie**, **Budynki**, **Wieże** i **Przedmioty**, osobno 3D i 2D, a na dole **Moje zasoby**. Pusta sekcja się nie pokazuje. Sekcja pokazuje 10 kart i ma własne przyciski **Poprzednia** i **Następna**. Filtr **Typ** wybiera mapy, 3D albo 2D, a **Rodzaj** postacie, budynki, wieże albo przedmioty. Pole **Szukaj** porównuje nazwę, plik i opis, bez rozróżniania wielkości liter i polskich znaków, i chowa sekcje bez wyników. Stan zostaje w adresie: `/resources?type=sprite&kind=building&page-sprite-building=2`. Parametry są po angielsku, etykiety na stronie po polsku.

## Miniatury modeli

Miniatury modeli fabryki to gotowe obrazki `apps/web/models/thumbs/{id}.jpg`. Robi je `tools/make-model-thumbs.mjs`, uruchom go po dodaniu albo zmianie modelu (brak obrazka łapie test). Model fabryki z Tripo ma obrazek od Tripo. Własny model gracza rysuje przeglądarka, gdy karta zbliża się do ekranu, po jednym naraz.

## Mapy

Lista oficjalnych map pochodzi z `GET /api/maps`. Dziś API zwraca tylko `two-camps` / Dwa obozy. Karta i strona mapy rysują izometryczny podgląd Dwa obozy z układu `/map-preview/two-camps.json`: trawa, ścieżki, woda, drzewa po bokach, ratusze, koszary, kopalnie na żółtych polach i chłopi. `previewUrl` z API zostaje zapasem. Układ `/map-preview/two-camps-side-lanes.json` ma dwie boczne ścieżki po 3 pola i nie ma środkowego pasa — podgląd przełącza się na niego przez zmianę pliku w `map-preview.js`. Adres podglądu mapy: `/resources/maps/{id}`.

## Sprite'y 2D mapy Dwa obozy

Oficjalne sprite'y fabryki leżą w `apps/web/sprites/two-camps/`, pod adresami `/sprites/two-camps/builder.png` i dalej. Karta otwiera `/resources/sprites/{id}`. Półka pokazuje budynki, jednostki, drzewo i różdżkę.

| Plik | Nazwa | Rola |
|------|--------|------|
| `castle.png` | Ratusz | zamek startu |
| `farm.png` | Farma | budynek |
| `barracks.png` | Koszary | budynek |
| `archery-range.png` | Strzelnica | budynek |
| `gold-mine.png` | Kopalnia | budynek |
| `krag-magow.png` | Krąg Magów | budynek |
| `sanktuarium.png` | Sanktuarium | budynek |
| `gniazdo.png` | Gniazdo | budynek |
| `warsztat.png` | Warsztat | budynek |
| `baszta.png` | Baszta | budynek |
| `builder.png` | Chłop | budowniczy |
| `budowniczy.png` | Budowniczy | budowniczy startu |
| `warrior.png` | Piechur | wojownik |
| `archer.png` | Łucznik | strzelec |
| `miotacz.png` | Miotacz | jednostka |
| `swietlisty.png` | Świetlisty | jednostka |
| `skrzydlak.png` | Skrzydlak | jednostka |
| `zaklinacz.png` | Zaklinacz | jednostka |
| `tree.png` | Drzewo | dekoracja mapy |
| `wand.png` | Różdżka | broń budowniczego |

Ratusz, Chłop, Piechur, Łucznik, Kopalnia i Drzewo są w tym samym izometrycznym stylu co wcześniejsze budynki. To oryginalna grafika fabryki. Oficjalna paczka `two-camps` na dystrybucji paczek i manifest klienta w `/download/client.json` zostają bez zmian.

Arkusze animacji leżą obok klatek: `/sprites/two-camps/builder-walk.png` i dalej. Jednostki mają chód (8 klatek) i atak (6 klatek): Chłop, Budowniczy, Piechur, Łucznik, Zaklinacz, Świetlisty, Skrzydlak, Miotacz. Chłop ma też kopanie (6 klatek, `/sprites/two-camps/builder-mine.png`). Budynki mają bezczynność i pracę (po 4 klatki): Ratusz, Farma, Koszary, Strzelnica, Krąg Magów, Sanktuarium, Gniazdo, Warsztat, Baszta, Kopalnia. Drzewo i Różdżka zostają klatką. Na karcie półki jednostka idzie, budynek stoi w bezczynności. Strona `/resources/sprites/{id}` pokazuje wszystkie klipy tej postaci. Obrazki, arkusze i modele MOBA kopiuje z paczek gry `python tools/sync-web-sprites.py`, więc półka pokazuje to samo co gra. Obrazy na kartach trybów i tło składa z tych samych obrazków `python tools/make-web-art.py`. Uruchom oba po każdej zmianie grafiki w `packages/official-maps/`. Klatki chodu trzymają nogi przy tułowiu. Klatki budynków trzymają podstawę w tym samym rzędzie. Odtwarzacz ustawia arkusz w pełnych pikselach klatki, bez przesuwania kadru o ułamek piksela. Ramka 1 px zostaje na zewnątrz, więc widać całą klatkę, łącznie ze stopami, kilofem i podstawą budynku. Etykiety typów zostają zwykłe, na przykład Budynek i Budowniczy.

## Sprite'y 2D wież Tower Defense

Półka oficjalna fabryki `packages/official-maps/tower-defense/` niesie paczkę labiryntu 42×34 z CGFClient `main` `843df5218f542d0c2437a1316d00e82a7ef0fb51`. Lista wież na `/resources` pochodzi z katalogu tej paczki. Klatki wież są te same. Arkusze bezczynności i pracy pochodzą z klienta.

Oficjalne sprite'y wież leżą w `apps/web/sprites/tower-defense/`, pod adresami `/sprites/tower-defense/straznica.png` i dalej. Karta otwiera `/resources/sprites/{id}`. Etykieta typu to **Wieża**. Wieże mają bezczynność i pracę (po 4 klatki, 96×96).

| Plik | Nazwa | Rola |
|------|--------|------|
| `straznica.png` | Strażnica | wieża |
| `lucznicza.png` | Łucznicza | wieża |
| `magiczna.png` | Magiczna | wieża |
| `lodowa.png` | Lodowa | wieża |
| `ogniowa.png` | Ogniowa | wieża |
| `kamienna.png` | Kamienna | wieża |
| `gromowa.png` | Gromowa | wieża |
| `jadowa.png` | Jadowa | wieża |
| `obleznicza.png` | Oblężnicza | wieża |
| `swieta.png` | Święta | wieża |

## Sprite'y 2D mapy RTS

Półka pokazuje sprite'y RTS, które nie są kopią kart Dwa obozy. Anioły i Demony mają własne jednostki i budynki startu, koszar oraz strzelnicy. Ludzie wyglądają w RTS tak samo jak w Dwóch obozach, więc mają karty tylko tam. Osobne karty RTS leżą w `apps/web/sprites/rts/`.

| Plik | Nazwa | Klipy |
|------|--------|------|
| `aniol-budowniczy.png` | Budowniczy Aniołów | chód, atak, kopanie |
| `demon-budowniczy.png` | Budowniczy Demonów | chód, atak, kopanie |
| `aniol-straznik.png` | Strażnik Aniołów | chód, atak |
| `demon-wojownik.png` | Wojownik Demonów | chód, atak |
| `aniol-lucznik.png` | Łucznik Aniołów | chód, atak |
| `demon-lucznik.png` | Łucznik Demonów | chód, atak |
| `aniol-ratusz.png` | Ratusz Aniołów | bezczynność, praca |
| `demon-ratusz.png` | Ratusz Demonów | bezczynność, praca |
| `aniol-koszary.png` | Koszary Aniołów | bezczynność, praca |
| `demon-koszary.png` | Koszary Demonów | bezczynność, praca |
| `aniol-strzelnica.png` | Strzelnica Aniołów | bezczynność, praca |
| `demon-strzelnica.png` | Strzelnica Demonów | bezczynność, praca |
| `dom.png` | Dom | bezczynność, praca |
| `gold-mine.png` | Kopalnia RTS | bezczynność, praca |

Karta Kopalnia RTS ma identyfikator `rts-gold-mine`, żeby nie zderzyć się z Kopalnią Dwa obozy. Źródło: CGFClient `main` `1801bb8183d701b8b6c53246b0f3ec682541ecd3`.

## Co jest na półce modeli

Pięć modeli fabryki z HeavenFall, przygotowanych do przeglądarki jako GLB:

| Plik | Nazwa |
|------|--------|
| `bonebeast.glb` | Bonebeast |
| `noctis.glb` | Noctis |
| `aurelion.glb` | Aurelion |
| `cyclops.glb` | Cyklop |
| `seraphine.glb` | Seraphine |

Pliki leżą w `apps/web/models/`, pod adresami `/models/bonebeast.glb` i dalej. Katalog `apps/web/resources/` nie powstaje, bo wtedy `/resources` byłoby listingiem plików zamiast ekranu. Skrypt składania: `tools/prepare_factory_models.py`. Źródłem jest klon HeavenFall, nie kopia `Seraphine.glb.bytes` — ten plik jest tym samym zapasem co Aurelion.

Podgląd czyta GLB z tej samej domeny, więc nie potrzebuje CORS dystrybucji paczek. Pobranie oddaje ten sam plik, który widać w podglądzie. Podgląd 3D korzysta z Three.js na licencji MIT, pliki są w `apps/web/vendor/three/`.

## Co robi podgląd

Lista, karta modelu, obrót myszą albo palcem, przybliżenie, przycisk **Pobierz**. Modele 3D nie mają klipów chodu. Sprite'y 2D Dwa obozy odtwarzają arkusze animacji. Wieże Tower Defense zostają klatką.

## Własne zasoby gracza

Zalogowany może wgrać obraz 2D (PNG, JPEG, WebP, GIF) albo model 3D (GLB, glTF), najwyżej 4 MB i 30 plików. API: `GET/POST /api/resources`, `POST /api/resources/{id}/complete`, `GET /api/resources/{id}`, `GET /api/resources/{id}/file`. Każde wywołanie wymaga tokenu. Lista i plik wychodzą tylko dla `sub` właściciela. Cudzy identyfikator dostaje 404.

Bajty lądują w prywatnym buckecie `customgamesfactory-uploads-000475613569` pod `resources/{sub}/{id}`. Bucket nie ma CloudFront. Plik nie trafia na półkę publiczną, na dystrybucję paczek ani do `GET /api/maps`. Podgląd na `/resources/uploads/{id}` czyta plik przez API z tokenem, nie przez publiczny URL.

Push na `main` wgrywa kod Lambdy. Nowe trasy HTTP API i prawo S3 do `resources/*` powstają przy `python infra/aws/provision-lobby.py`.

## Czego tu nie ma

Publicznego katalogu uploadów, edycji, FBX w przeglądarce, generatora modeli dla graczy, wgrywania map przez gracza. Modele z generatora administratora trafiają na półkę po publikacji (`docs/modele-3d.md`).
