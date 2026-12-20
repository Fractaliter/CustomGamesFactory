# Architektura Custom Games Factory

Cel: serwer hostuje **paczki** map i modeli. Klient gry pobiera paczkę po hashu i uruchamia ją bez rebuildu. Modele 3D powstają w Tripo, potem przechodzą gate i lądują w magazynie plików.

AWS jest hostingiem. Landing stoi na CloudFront: `https://d3kx4hhrk7gu0z.cloudfront.net`, a od 18 grudnia 2026 także na `https://customgamesfactory.com` i `https://www.customgamesfactory.com`. Magazyn paczek: `https://dcebka9tigz8y.cloudfront.net`. Jak paczka, lobby i Tripo mają się łączyć: `docs/jak-to-dziala.md`. Strona jako katalog: `docs/strona.md`. Decyzje i funkcje: `docs/decyzje.md`.

## Monorepo

```text
apps/web        landing i później katalog paczek
apps/api        metadane, upload, hash, lobby
apps/worker     joby Tripo, normalizacja GLB, gate
packages/pack-schema
infra/aws       S3 + CloudFront, bez sekretów w repo
assets/brand    logo z podpisem provided by ZróbPostęp
```

## Przepływ pliku

```text
autor
  → apps/api  POST /jobs albo POST /uploads
  → apps/worker
       Tripo (klucz tylko na workerze)
       GLB + manifest
       gate: tris, waga, licencja, zakaz C#/FBX/DLL
  → S3 packs/{sha256}/...
  → CloudFront
  → klient gry albo gość lobby pobiera po hashu
```

Tripo nie jest wołane z przeglądarki ani z klienta Unity. Worker zapisuje wynik, liczy hash i dopiero wtedy paczka może wejść na półkę certified.

## Magazyny

| Magazyn | Zawartość | Dostęp |
|---------|-----------|--------|
| `customgamesfactory-web-000475613569` | `apps/web` oraz `/download/` z instalatorem CGFClient | CloudFront `E3J785N4DLVDWF` |
| `customgamesfactory-uploads-000475613569` | surowy upload i wynik Tripo przed gate | prywatny, bez CloudFront |
| `customgamesfactory-packs-000475613569` | zwalidowane paczki, klucz = hash | CloudFront `EZTTEB8J8AFUI` |
| baza API | id, autor, hash, view, rozmiar, status | tylko API |

Lista lobby niesie hash, rozmiar i `view` (`action3d` albo `isometric`). Same bajty GLB nie jadą w sesji multiplayer.

## Paczka

Jeden plik `.gpack` (zip):

- `manifest.json` — schema, id, autor, view, `mode` w schema 2, hash, budżety, licencja
- `map.json`
- `logic.json` — schema 1: czasowniki melee; schema 2: czasowniki trybu
- `catalog.json`, `paths.json`, `textures/*.png` — wymagane w schema 2
- `models/*.glb`
- `preview.png`

Limity startowe: postać do 20 000 tris, paczka community ostro budżetowana, runtime ładuje GLB, nie FBX.

## AWS

Region: `eu-central-1`. Buckety są prywatne. CloudFront czyta je przez Origin Access Control.

1. Landing: `https://d3kx4hhrk7gu0z.cloudfront.net`
2. Paczki: `https://dcebka9tigz8y.cloudfront.net`
3. Ponowne wgranie landingu: `infra/aws/deploy-static.ps1`
4. API i worker później, osobno od statycznego landingu.
5. Domena landingu jest już aliasem CloudFront. Certyfikat jest w `us-east-1`. Dystrybucja paczek nadal jest na domenie CloudFront, bez własnej nazwy.

Klucz Tripo i klucze AWS zostają poza repo.

## Czego ta architektura nie robi

- Nie hostuje projektu Unity jako mapy.
- Nie przyjmuje nowego C# od gracza.
- Nie woła Tripo z kluczem w kliencie.
- Nie miesza bucketów ZróbPostęp z paczkami Custom Games Factory.
