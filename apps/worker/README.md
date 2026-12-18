# Worker

Jeszcze bez procesu. Kolejka:

1. Weź job Tripo albo upload.
2. Zapisz źródło w `cgf-uploads`.
3. Jeśli to Tripo, pobierz GLB kluczem z sekretu workera.
4. Policz tris, wagę i hash.
5. Odrzuć paczkę poza gate.
6. Skopiuj zwalidowaną paczkę do `cgf-packs/{sha256}/`.

Klient gry i przeglądarka nie dostają klucza Tripo.
