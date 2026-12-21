# Edytor map

Ustalone 20 grudnia 2026, Europe/Warsaw. Podgląd i przeglądanie map zamiast edycji: 21 grudnia 2026.

Adres zakładki jest po angielsku: `/editor`. Etykieta w menu: **Edytor**. Nie ma adresu `/edytor`. Podgląd jednej mapy: `/editor/maps/{id}`.

## Kto wchodzi

Po zalogowaniu. Bez sesji `/editor` prosi o logowanie, tak jak `/resources`. Zakładka **Edytor** w menu pojawia się po zalogowaniu. Landing nadal nie wymaga konta.

## Zakres

Na razie edytor tylko przegląda i podgląda oficjalne mapy z `GET /api/maps`. Narzędzia edycji, wybór sprite'ów i składanie paczki są schowane. Na stronie jest polski komunikat **Wkrótce**: edycja map pojawi się później.

Lista map jest pod `/editor`. Karta otwiera `/editor/maps/{id}` z większym podglądem. Dwa obozy rysuje układ `/map-preview/two-camps.json`. Pozostałe mapy biorą `previewUrl` z API, tak jak półka zasobów.

Paczka oficjalna i manifest klienta w `/download/client.json` zostają bez zmian. `GET /api/maps` się nie zmienia.
