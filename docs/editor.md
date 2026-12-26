# Edytor map i Studio

Ustalone 20 grudnia 2026. Od 26 grudnia 2026 edytor jest miejscem pracy z agentem, a nie samym podglądem.

## Studio

Jedno menu boczne dla zalogowanego gracza (`apps/web/studio.js`): Start `/studio`, Edytor map `/editor`, Postacie i modele `/studio/models`, Kredyty `/credits`, Konto `/account`. Panel admina ma tę samą ramę.

## Edytor

- `/editor`: punkt wyjścia (nowe Tower Defense, od zera albo oficjalna gra), opis, liczba graczy, trudność i model. Pod spodem mapy gracza.
- `/editor/{id}`: rozmowa z agentem i podgląd. Kliknięcie w mapę wpisuje miejsce do wiadomości.
- `/editor/maps/{id}`: podgląd oficjalnej mapy i „Zrób własną wersję”.
- `/my-maps` przekierowuje tutaj.

Agent pracuje na kluczu Claude zapisanym na koncie gracza (`/account`). To jeden klucz dla wszystkiego. Bez niego edytor prosi o klucz.

Kto widzi agenta, mówi `mapAgent` w `config.js`, a pilnuje tego API (`AGENT_GROUPS`). Pozostali widzą oficjalne mapy i informację, że tworzenie jest w testach. Gry z własnymi zasadami robi na razie tylko administrator.
