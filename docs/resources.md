# Zasoby

Ustalone 19 grudnia 2026, Europe/Warsaw. Sprite'y mapy Dwa obozy i prywatny upload gracza: 20 grudnia 2026.

Adresy strony są zawsze po angielsku. Zakładka zasobów ma adres `/resources`. Etykieta w menu zostaje po polsku: **Zasoby**. Nie ma adresu `/zasoby`.

Ta sama zasada dotyczy pozostałych ścieżek: `/lobby`, `/account`, `/admin`, `/callback`, `/play/{id}`, `/maps`, `/games`. Stare zapisy `/mapy` i `/gry` nie są adresami.

## Kto wchodzi

Po zalogowaniu. Bez sesji `/resources` prosi o logowanie, tak jak `/lobby`. Landing nadal nie wymaga konta. Lista sprite'ów, modele, mapy i formularz uploadu nie pokazują się bez sesji.

## Mapy

Lista oficjalnych map pochodzi z `GET /api/maps`. Dziś API zwraca tylko `two-camps` / Dwa obozy. Karta pokazuje `previewUrl` z tej odpowiedzi. Adres podglądu mapy: `/resources/maps/{id}`.

## Sprite'y 2D mapy Dwa obozy

Oficjalna paczka `two-camps` nie niesie katalogu. CGFClient po zgodnym hashu dokłada `StreamingAssets/Packs/castle-fight/`. Mecz rysuje cztery sprite'y z tej paczki:

| Plik | Nazwa | Rola |
|------|--------|------|
| `builder.png` | Chłop | budowniczy |
| `warrior.png` | Piechur | wojownik |
| `archer.png` | Łucznik | strzelec |
| `castle.png` | Ratusz | zamek startu |

Kopie leżą w `apps/web/sprites/two-camps/`, pod adresami `/sprites/two-camps/builder.png` i dalej. Karta otwiera `/resources/sprites/{id}`. Półka zasobów nadal pokazuje te cztery karty. Pełniejszy katalog sprite'ów Dwa obozy, w tym Farma, Koszary, Strzelnica, Kopalnia i nowe budynki oraz moby, jest w edytorze pod `/editor` po zalogowaniu.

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

Lista, karta modelu, obrót myszą albo palcem, przybliżenie, przycisk **Pobierz**. Animacji chodu w tej wersji nie ma.

## Własne zasoby gracza

Zalogowany może wgrać obraz 2D (PNG, JPEG, WebP, GIF) albo model 3D (GLB, glTF), najwyżej 4 MB i 30 plików. API: `GET/POST /api/resources`, `POST /api/resources/{id}/complete`, `GET /api/resources/{id}`, `GET /api/resources/{id}/file`. Każde wywołanie wymaga tokenu. Lista i plik wychodzą tylko dla `sub` właściciela. Cudzy identyfikator dostaje 404.

Bajty lądują w prywatnym buckecie `customgamesfactory-uploads-000475613569` pod `resources/{sub}/{id}`. Bucket nie ma CloudFront. Plik nie trafia na półkę publiczną, na dystrybucję paczek ani do `GET /api/maps`. Podgląd na `/resources/uploads/{id}` czyta plik przez API z tokenem, nie przez publiczny URL.

Push na `main` wgrywa kod Lambdy. Nowe trasy HTTP API i prawo S3 do `resources/*` powstają przy `python infra/aws/provision-lobby.py`.

## Czego tu nie ma

Publicznego katalogu uploadów, edycji, FBX w przeglądarce, generatora Tripo, wgrywania map przez gracza.
