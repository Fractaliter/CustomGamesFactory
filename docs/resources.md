# Zasoby

Ustalone 19 grudnia 2026, Europe/Warsaw.

Adresy strony są zawsze po angielsku. Zakładka zasobów ma adres `/resources`. Etykieta w menu zostaje po polsku: **Zasoby**. Nie ma adresu `/zasoby`.

Ta sama zasada dotyczy pozostałych ścieżek: `/lobby`, `/account`, `/admin`, `/callback`, `/play/{id}`, `/maps`, `/games`. Stare zapisy `/mapy` i `/gry` nie są adresami.

## Kto wchodzi

Po zalogowaniu. Bez sesji `/resources` prosi o logowanie, tak jak `/lobby`. Landing nadal nie wymaga konta.

## Mapy

Lista oficjalnych map pochodzi z `GET /api/maps`. Dziś API zwraca tylko `two-camps` / Dwa obozy. Karta pokazuje `previewUrl` z tej odpowiedzi. Adres podglądu mapy: `/resources/maps/{id}`.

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

## Czego tu nie ma

Wgrywania przez gracza, edycji, FBX w przeglądarce, generatora Tripo, prywatnego podpisanego URL.
