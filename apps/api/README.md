# API

Jeszcze bez procesu. Kontrakt startowy:

- `POST /uploads` — surowy GLB albo `.gpack` do bucketa `cgf-uploads`
- `POST /jobs` — zlecenie Tripo; klucz zostaje na workerze
- `GET /packs/{hash}` — manifest i URL CloudFront
- `GET /lobby` — otwarte gry: hash, view, gracze, rozmiar

API nie serwuje bajtów modelu z dysku aplikacji. Bajty idą z S3 przez CloudFront.
