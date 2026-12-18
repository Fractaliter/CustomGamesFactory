# Architektura Custom Games Factory

Cel: serwer hostuje **paczki** map i modeli. Klient gry pobiera paczkę po hashu i uruchamia ją bez rebuildu. Modele 3D powstają w Tripo, potem przechodzą gate i lądują w magazynie plików.

AWS jest docelowym hostingiem. Buckety i CloudFront powstaną dopiero przy wdrożeniu. Domena `customgamesfactory.com` zostanie przepięta później. Do tego czasu landing może stać na dotychczasowym hostingu.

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
| `cgf-web` | `apps/web` | publiczny przez CloudFront |
| `cgf-uploads` | surowy upload i wynik Tripo przed gate | prywatny |
| `cgf-packs` | zwalidowane paczki, klucz = hash | CloudFront, opcjonalnie signed URL |
| baza API | id, autor, hash, view, rozmiar, status | tylko API |

Lista lobby niesie hash, rozmiar i `view` (`action3d` albo `isometric`). Same bajty GLB nie jadą w sesji multiplayer.

## Paczka

Jeden plik `.gpack` (zip):

- `manifest.json` — schema, id, autor, view, hash, budżety, licencja
- `map.json`
- `logic.json` — na start zamknięty graf czasowników
- `models/*.glb`
- `preview.png`

Limity startowe: postać do 20 000 tris, paczka community ostro budżetowana, runtime ładuje GLB, nie FBX.

## AWS, gdy padnie decyzja o wdrożeniu

Region jak reszta konta: `eu-central-1`. Certyfikat CloudFront w `us-east-1`.

1. Bucket `cgf-web` + CloudFront na landing.
2. Bucket `cgf-packs` + CloudFront na pliki.
3. API i worker później, osobno od statycznego landingu.
4. DNS domeny przepinasz na alias CloudFront. Do tego momentu nie ruszamy rejestratora.

Klucz Tripo i klucze AWS zostają poza repo.

## Czego ta architektura nie robi

- Nie hostuje projektu Unity jako mapy.
- Nie przyjmuje nowego C# od gracza.
- Nie woła Tripo z kluczem w kliencie.
- Nie miesza bucketów ZróbPostęp z paczkami Custom Games Factory.
