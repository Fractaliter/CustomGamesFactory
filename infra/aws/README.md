# AWS

Region: `eu-central-1`.

| Zasób | Nazwa |
|-------|--------|
| Landing S3 | `customgamesfactory-web-000475613569` |
| Upload S3 | `customgamesfactory-uploads-000475613569` |
| Packs S3 | `customgamesfactory-packs-000475613569` |
| Landing CloudFront | `E3J785N4DLVDWF` → `https://d3kx4hhrk7gu0z.cloudfront.net` |
| Packs CloudFront | `EZTTEB8J8AFUI` → `https://dcebka9tigz8y.cloudfront.net` |
| Cognito pool | `customgamesfactory` / `eu-central-1_NorRzV51K` |
| Cognito web client | `57849qaieocpv5h984nuh6qc84` |
| Cognito game client | `pg5rlljpurihvkqkbsoe6don0` |
| Managed login | `https://customgamesfactory.auth.eu-central-1.amazoncognito.com` |
| GitHub deploy role | `customgamesfactory-github-deploy` |

Buckety nie są publiczne. Bezpośredni URL S3 zwraca 403.

| Skrypt | Co robi |
|--------|---------|
| `deploy-static.ps1` | Buckety, dystrybucje, wgranie `apps/web`, manifest `/download/client.json` |
| `publish-client.ps1` | Instalator CGFClient i manifest pod `/download/` |
| `publish-android.ps1` | Plik APK pod `/download/` i wpis `android` w `downloads/client.json` |
| `provision-auth.ps1` | Pula Cognito, klient `web`, domena logowania |
| `update-cloudfront.py` | Funkcja SPA i przekierowanie `www`, strony `/callback` |
| `provision-github-oidc.ps1` | Rola OIDC dla GitHub Actions na `main` |
| `provision-models.py` | Generator modeli 3D: kolejka, funkcja, prawa, trasy |
| `allow-account-scope.py` | Uprawnienie logowania potrzebne do MFA i usunięcia konta |
| `provision-lobby.py` | Tabela lobby, Lambda, HTTP API, `/api/*` na CloudFront |

Stan: `deploy-state.json`, `auth-state.json`.
