# Edytor map

Ustalone 20 grudnia 2026, Europe/Warsaw.

Adres zakładki jest po angielsku: `/editor`. Etykieta w menu: **Edytor**. Nie ma adresu `/edytor`.

## Zakres

Edytor składa paczkę tylko dla trybu Castle Fight na mapie **Dwa obozy** (`two-camps`). Gracz wybiera sprite każdego budynku i moba, potem pobiera plik `two-camps.gpack`. Paczka nie trafia na półkę oficjalną i nie zmienia `GET /api/maps`. Manifest klienta w `/download/client.json` zostaje bez zmian.

Budynki i moby, nazwy z katalogu klienta:

| Rola | Nazwy |
|------|--------|
| Budynki | Ratusz, Farma, Koszary, Strzelnica, Kopalnia, Krąg Magów, Sanktuarium, Gniazdo, Warsztat, Baszta |
| Moby | Chłop, Piechur, Łucznik, Miotacz, Świetlisty, Skrzydlak, Zaklinacz |

## Sprite'y

Wybór pochodzi z oficjalnych sprite'ów Dwa obozy w `apps/web/sprites/two-camps/`. Po zalogowaniu dochodzą własne obrazy 2D z `GET /api/resources`. Lista i plik wymagają tokenu właściciela. Cudzy identyfikator dostaje 404, więc edytor nie pokazuje uploadów innego konta.

Bez sesji edytor działa na oficjalnych sprite'ach. Prywatne uploady wtedy nie są wczytywane.

## Paczka

Paczka niesie `manifest.json`, `map.json`, `logic.json`, `preview.png`, `catalog.json`, `paths.json` oraz `textures/*.png`. Katalog wskazuje `textures/{id}.png` dla wybranego sprite'a. Hash SHA-256 obejmuje te pliki. Oficjalna paczka `two-camps` na dystrybucji paczek zostaje nietknięta.
