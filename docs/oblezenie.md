# Oblężenie (`siege`)

Wspólna obrona dla 1–4 graczy, w stylu map typu hero siege z Warcrafta 3. Brakujących bohaterów prowadzi komputer.

## Zasady

- Mapa „Oblężenie Świtu”, 74 × 46 pól. Nexus stoi na zachodzie, demony idą z trzech bram na wschodzie.
- 15 fal. Fala 8 to boss Herszt, fala 15 to Kościany Kolos z Hersztem. Atakujący dostają 4% siły więcej z każdą falą.
- Następna fala rusza po 50 s, a gdy wszyscy wrogowie padną, już po 8 s.
- Wygrana: ostatnia fala pokonana. Przegrana: nexus zburzony.
- Bohaterowie: Aurelion, Noctis, Seraphine (leczy drużynę), Ignar (walczy wręcz i ogłusza) i Vesper (asasyn: mało życia, szybkie skoki, mocny cios na koniec). Dwóch graczy może wziąć tego samego.
- Za zabitego wroga bohater dostaje pełne złoto, a reszta drużyny 45%.
- Gdy gracz wyjdzie, jego bohatera przejmuje komputer i mecz trwa.

## Paczka

Pola są takie jak w `moba`, z tymi różnicami:

| Plik | Różnica |
|---|---|
| `map.json` | `roads` (id, nazwa, punkty od bramy do nexusa) zamiast `lane`. Wszystkie starty i budynki należą do drużyny 1. Nexus jest ostatni na liście budynków |
| `logic.json` | `win` = `survive-siege`. `waves` to lista fal, a grupa bez `road` idzie każdą drogą. Nowe liczby: `breakMs`, `shareGoldPercent`. Nie ma `meleePerWave`, `rangedPerWave` i `growEveryWaves` |
| `catalog.json` | rola `boss` i rodzaj umiejętności `heal` |

## Zmiana liczb albo wyglądu

Wszystko poniżej jest w repo klienta.

1. Liczby, fale i teksty: `tools/siege_rules.py`.
2. Paczka: `python tools/make-siege-pack.py <folder z modelami>`. Trzeba potem zapieczętować ją na nowo i skopiować do obu repo.
3. Sprawdzenie trudności bez Unity: `cgf-sim moba-bots Assets/StreamingAssets/Packs/siege 25 1`. Czterech botów bez człowieka powinno przegrać dopiero na ostatniej fali.
4. Test sieci na 4 graczy: `node tools/test-moba-net.js <repo strony> 70 --siege`.
