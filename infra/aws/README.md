# AWS

Konto i region roboczy: `eu-central-1`. Wdrożenie landingu i paczek jest opisane w `docs/architecture.md`.

Nie twórz bucketów z tego folderu, dopóki nie ma decyzji o deployu. Nie wkładaj kluczy do repo.

Planowane zasoby, osobne od ZróbPostęp:

- S3 `cgf-web`
- S3 `cgf-uploads`
- S3 `cgf-packs`
- CloudFront na web i na packs
- później API i worker

Domena zostanie przepięta na CloudFront po tym wdrożeniu.
