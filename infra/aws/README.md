# AWS

Region: `eu-central-1`. Skrypt `deploy-static.ps1` tworzy albo odświeża zasoby i wgrywa `apps/web`.

| Zasób | Nazwa |
|-------|--------|
| Landing S3 | `customgamesfactory-web-000475613569` |
| Upload S3 | `customgamesfactory-uploads-000475613569` |
| Packs S3 | `customgamesfactory-packs-000475613569` |
| Landing CloudFront | `E3J785N4DLVDWF` → `https://d3kx4hhrk7gu0z.cloudfront.net` |
| Packs CloudFront | `EZTTEB8J8AFUI` → `https://dcebka9tigz8y.cloudfront.net` |

Buckety nie są publiczne. Bezpośredni URL S3 zwraca 403. DNS domeny nie jest tu zmieniany.

Stan ostatniego wdrożenia: `deploy-state.json`.
