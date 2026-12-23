# API lobby

Jedno HTTP API, jedna Lambda `customgamesfactory-lobby`, jedna tabela DynamoDB `customgamesfactory-lobby` w `eu-central-1`.

CloudFront `E3J785N4DLVDWF` kieruje `/api/*` na to API. Zapisy wymagają access tokena Cognito. Listy map, gier i czat kanału są publiczne.

Wdrożenie zasobów: `python infra/aws/provision-lobby.py`. Push na `main` wgrywa kod Lambdy. Nowe trasy HTTP API, w tym `/api/account` i `/api/resources`, powstają przy ponownym uruchomieniu tego skryptu.

Ścieżki:

- `GET /api/maps`, `GET /api/maps/{id}` — dostępne są oficjalne mapy `two-camps` (Dwa obozy), `tower-defense`, `rts` i `moba`, gdy są na półce; `ash-valley` jest nieaktywna
- `POST /api/maps` odrzuca upload gracza, dopóki półka ma tylko dwie oficjalne paczki
- `GET /api/lobbies`, `POST /api/lobbies` — nowy pokój wymaga wolnej nazwy wśród otwartych pokoi
- `GET /api/lobbies/{id}` oraz `POST` `join`, `leave`, `ready`, `race`, `chat`, `start`, `heartbeat`
- `GET /api/channel`, `POST /api/channel`
- `GET /api/account`, `GET /api/account/nickname`, `POST /api/account/nickname`, `POST /api/account/release`
- `GET /api/resources`, `POST /api/resources`, `GET /api/resources/{id}`, `GET /api/resources/{id}/file`, `POST /api/resources/{id}/complete` — prywatne zasoby 2D i 3D zalogowanego właściciela
- `/api/agent/key`, `/api/my-maps` — mapy graczy robione przez agenta, na razie tylko lokalnie; opis w `docs/mapy-graczy.md`
- `/api/admin/*` tylko dla grupy `admin` z MFA: użytkownicy, półka map, pokoje, klucze write-only, dziennik

Pokój wygasa po 120 sekundach bez heartbeat. Lista sama odrzuca wygasłe rekordy. TTL tylko sprząta.

Czat pokoju i kanału zapisuje `at` (czas wysłania w milisekundach). Przy `status=counting` serwer dopisuje `Start za 5.` … `Start za 1.` jako osobne linie.

Linie meczu `~m~` i rasy RTS `~r~` nadal trafiają na czat pokoju, żeby starszy CGFClient je widział. API zapisuje je też w `lobby.wire`: `~m~go` zostaje do końca pokoju, potwierdzenie taktu zostaje jako ostatni ack danego miejsca, a rozkazy i ostatnia rasa każdego gracza nie giną przy limicie 40 linii czatu. `GET /api/lobbies/{id}` zwraca `wire` obok `chat`.
