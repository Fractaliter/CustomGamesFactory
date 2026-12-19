# API lobby

Jedno HTTP API, jedna Lambda `customgamesfactory-lobby`, jedna tabela DynamoDB `customgamesfactory-lobby` w `eu-central-1`.

CloudFront `E3J785N4DLVDWF` kieruje `/api/*` na to API. Zapisy wymagają access tokena Cognito. Listy map, gier i czat kanału są publiczne.

Wdrożenie zasobów: `python infra/aws/provision-lobby.py`.

Ścieżki:

- `GET /api/maps`, `GET /api/maps/{id}`
- `POST /api/maps` odrzuca upload gracza, dopóki półka ma tylko dwie oficjalne paczki
- `GET /api/lobbies`, `POST /api/lobbies`
- `GET /api/lobbies/{id}` oraz `POST` `join`, `leave`, `ready`, `race`, `chat`, `start`, `heartbeat`
- `GET /api/channel`, `POST /api/channel`
- `/api/admin/*` tylko dla grupy `admin` z MFA: użytkownicy, półka map, pokoje, klucze write-only, dziennik

Pokój wygasa po 120 sekundach bez heartbeat. Lista sama odrzuca wygasłe rekordy. TTL tylko sprząta.
