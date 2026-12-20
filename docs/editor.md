# Edytor map

Ustalone 20 grudnia 2026, Europe/Warsaw.

Adres zakładki jest po angielsku: `/editor`. Etykieta w menu: **Edytor**. Nie ma adresu `/edytor`.

## Kto wchodzi

Po zalogowaniu. Bez sesji `/editor` prosi o logowanie, tak jak `/resources`. Zakładka **Edytor** w menu pojawia się po zalogowaniu. Landing nadal nie wymaga konta.

## Zakres

Edytor składa paczkę tylko dla trybu Castle Fight na mapie **Dwa obozy** (`two-camps`). Gracz wybiera sprite każdego budynku i moba, potem pobiera plik `two-camps.gpack`. Paczka nie trafia na półkę oficjalną i nie zmienia `GET /api/maps`. Manifest klienta w `/download/client.json` zostaje bez zmian.

Budynki i moby, nazwy z katalogu klienta:

| Rola | Nazwy |
|------|--------|
| Budynki | Ratusz, Farma, Koszary, Strzelnica, Kopalnia, Krąg Magów, Sanktuarium, Gniazdo, Warsztat, Baszta |
| Moby | Chłop, Piechur, Łucznik, Miotacz, Świetlisty, Skrzydlak, Zaklinacz |

## Sprite'y

Po zalogowaniu wybór pochodzi z oficjalnych sprite'ów Dwa obozy w `apps/web/sprites/two-camps/` oraz z własnych obrazów 2D z `GET /api/resources`. Lista i plik wymagają tokenu właściciela. Cudzy identyfikator dostaje 404, więc edytor nie pokazuje uploadów innego konta.

## Paczka

Paczka niesie `manifest.json`, `map.json`, `logic.json`, `preview.png`, `catalog.json`, `paths.json` oraz `textures/*.png`. Katalog wskazuje `textures/{id}.png` dla wybranego sprite'a. Hash SHA-256 obejmuje te pliki. Oficjalna paczka `two-camps` na dystrybucji paczek zostaje nietknięta.
