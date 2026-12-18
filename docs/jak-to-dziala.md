# Jak to ma działać

Propozycja do wspólnego przemyślenia. 18 grudnia 2026, Europe/Warsaw.

To nie jest opis zbudowanego produktu. Landing i magazyny plików już stoją. API, worker i klient gry są jeszcze kontraktem. Research podobnych platform jest w `docs/research-similar.md`. Ten dokument mówi, jak te części mają się ze sobą łączyć.

## Jedno zdanie

Klient gry już ma runtime. Paczka to dane: mapa, modele i zamknięta logika. Serwer trzyma niezmienną paczkę pod hashem. Lobby niesie hash, nie plik. Gość dociąga paczkę i gra bez przebudowy klienta.

Widok główny to akcja 3D. Izometria jest osobnym szablonem trybu, nie przełącznikiem w tym samym meczu.

## Co już stoi

| Część | Stan |
|-------|------|
| Marka i domena | `https://customgamesfactory.com` i `https://www.customgamesfactory.com` serwują landing. Certyfikat z `us-east-1`, CloudFront `E3J785N4DLVDWF`. |
| Landing | Jedna grafika: `logo-rock.jpg`. Kod na `main`. |
| Magazyn surowy | Bucket `customgamesfactory-uploads-000475613569`, prywatny, bez CloudFront. |
| Magazyn paczek | Bucket `customgamesfactory-packs-000475613569`, CloudFront `EZTTEB8J8AFUI` (`https://dcebka9tigz8y.cloudfront.net`). Pusty produktowo: nie ma jeszcze opublikowanej paczki. |
| Kontrakt paczki | `packages/pack-schema/manifest.schema.json`: schema, id, nazwa, autor, `view`, licencja, hash SHA-256, modele GLB do 20 000 tris. |
| API i worker | Tylko README. Nie ma procesu. |
| HeavenFall | Osobna gra. Paczka `.hfmap.json` bez meshy. Host odrzuca import spoza katalogu. Szkic w sesji ma limit 8 KB. Postać: do 20 000 tris, klucz generatora nie wchodzi do klienta. |

HeavenFall zostaje grą. Custom Games Factory jest fabryką i runtime’em custom games. Wspólny może być język danych i gate mesha, nie scena `GrayboxArena`.

## Pięć ról

```text
autor
  przeglądarka albo później edytor w kliencie
  wysyła prompt albo gotowy GLB
        |
        v
API
  konto, metadane, kolejka jobów, lista lobby
  nie serwuje bajtów modelu
        |
        v
worker
  jedyne miejsce z kluczem Tripo
  pobiera GLB, liczy hash, odpala gate
        |
        v
S3 + CloudFront
  uploads = śmietnik roboczy, prywatny
  packs/{sha256}/ = półka, niezmienna
        |
        v
klient gry
  cache po hashu, glTFast, kamera z manifestu
```

Przeglądarka i klient gry nie dostają klucza Tripo ani klucza AWS.

## Pętla autora

1. Autor wybiera szablon trybu (`action3d` na start) i opisuje jednostkę albo wgrywa GLB.
2. API zapisuje zlecenie i zwraca id joba. Surowy plik ląduje w buckecie uploads, presigned URL, nie przez dysk API.
3. Worker, jeśli to Tripo, woła API v3: `POST /v3/generation/text-to-model`, dostaje `task_id`, odpytuje `GET /v3/tasks/{task_id}` co 1–2 s, aż `success`, `failed` albo `cancelled`. Typowy czas generacji to 10–120 s. Timeout joba: 5 minut, potem job zostaje do wznowienia, nie kręci się w nieskończoność.
4. Wynik Tripo to domyślnie GLB pod `output.model_url`. Worker ściąga go od razu do uploads. `quad: true` wymusza FBX — tego nie zamawiamy i takiego pliku nie przyjmujemy.
5. Gate. Paczka, która nie przejdzie, zostaje w uploads ze statusem odrzucenia. Nie dostaje publicznego URL.
6. Po gate worker składa `.gpack`, liczy SHA-256 i kopiuje pod `packs/{sha256}/`. Hash jest adresem. Ten sam plik drugi raz nie tworzy drugiej kopii.
7. API publikuje metadane: nazwa, autor, `view`, rozmiar, hash. Dopiero wtedy paczka jest na półce certified.

### Dlaczego worker musi ściągnąć model od razu

Od 1 grudnia 2026 Tripo kasuje wygenerowane pliki po 7 dniach. Link w odpowiedzi jest krótkotrwały. Po wygaśnięciu `GET /v3/tasks/{task_id}` nadal zwraca status i billing, ale `files_expired` jest `true` i nie ma `output`. Nie da się odzyskać modelu z Tripo. Nasz bucket jest kopią, nie skrótem do ich URL.

Kredyty Tripo są zamrażane przy starcie zadania i ściągane tylko przy sukcesie. Porażka i anulowanie zwracają zamrożenie. To nie zwalnia nas z limitu jobów na autora.

Źródło: [Task Lifecycle](https://developers.tripo3d.com/en/docs/task-lifecycle), [Quick Start](https://developers.tripo3d.com/en/docs/quick-start). Sprawdzone 18 grudnia 2026.

## Paczka

Jeden plik `.gpack` (zip) dla człowieka. Na półce leży rozpakowany katalog pod hashem, żeby CloudFront serwował manifest i GLB osobno, bez ściągania całości do podglądu.

```text
packs/{sha256}/manifest.json
packs/{sha256}/map.json
packs/{sha256}/logic.json
packs/{sha256}/models/*.glb
packs/{sha256}/preview.png
```

`manifest.hash` jest hashem kanonicznej treści, nie hashem losowego zipa z innym porządkiem plików. W `packages/pack-schema` pole `hash` już jest wymagane. Trzeba dopisać, co dokładnie wchodzi do skrótu: posortowane ścieżki i bajty, bez `preview.png` jeśli podgląd ma móc się zmienić bez nowej paczki. Rekomendacja: preview wchodzi do hasha. Zmiana obrazka to nowa paczka. Prościej niż dwa identyfikatory.

Logika v1 to `logic.json`: zamknięty graf czasowników, jak w HeavenFall (`set_mode`, `set_score_limit`, `start_match`, `spawn_catalog`, `announce`). Bez Lua i bez C#. glTFast ładuje geometrię, nie skrypt.

## Gate

Kolejność, zanim cokolwiek dostanie publiczny URL:

1. Schema i brak ścieżek `..`, brak plików wykonywalnych.
2. GLB: trójkąty, węzły, rozmiar tekstury po zdekodowaniu, nie tylko bajty pliku. Start: 20 000 tris na model, jak `CharacterGate.MaxPolys` w HeavenFall i rząd wielkości limitu mesha w Roblox.
3. Odrzucić kamery, światła i skrypty w GLB. glTFast umie je wczytać. W paczce community nie mają sterować sceną.
4. Skala: stopy przy Y=0, wzrost postaci w widełkach, przód opisany w manifeście.
5. Licencja i oświadczenie autora. Klucz API nie może wystąpić w JSON.
6. Grywalność szablonu: są spawny, da się wystartować mecz, każde id w logice istnieje w katalogu albo w `models/`.
7. Rozmiar. Rekomendacja startowa: 32 MB na paczkę community. Powyżej — odrzucenie, nie „lite później”. Lite jest osobnym slice’em, kiedy pierwszy szablon już chodzi.

Zip jest rozpakowywany z limitem liczby plików i limitem rozmiaru po dekompresji, zanim liczymy trójkąty.

## Klient

Unity 6, URP, glTFast. Dokumentacja 6.22: GLB ładuje się w runtime z URI, pliku albo tablicy bajtów, także pod IL2CPP. IL2CPP nie załaduje nowego C# z paczki. Dlatego paczka nie jest projektem Unity i nie jest AssetBundle od gracza — bundle jest per platforma, a autor nie ma naszego SDK Androida.

Ładowanie:

1. Lista lobby daje hash, rozmiar, `view`, nazwę.
2. Lokalny cache ma ten hash — start.
3. Nie ma — `GET` z CloudFront paczek, zapis, ponowny hash, start.
4. `GltfImport.Load` z bajtów, potem scena. Sukces funkcji nie znaczy, że tekstura doszła. Log importu jest częścią gate’u po stronie klienta: brak tekstury = paczka zepsuta, nie cicha gra.

Animacja z GLB przez glTFast nie jest jeszcze ścieżką Mecanim, na której można oprzeć combat. v1 używa wspólnych klipów runtime’u (idle, walk, attack) na szkielecie, który gate zna, albo wcale nie obiecuje animacji z paczki. Własne klipy autora to później.

Dwa widoki nie dzielą kamery:

| | `action3d` | `isometric` |
|--|------------|-------------|
| Kamera | Za postacią | Punkt na mapie, stały kąt |
| Input | Ruch, skille | Zaznaczenie, rozkaz |
| Mapa | Arena, spawny, cover | Pathing, starty, zasoby |
| Kolejność | Pierwszy szablon | Drugi, na tym samym formacie paczki |

Manifest mówi, który runtime wstać. Mapa akcji nie startuje w kamerze RTS.

## Lobby

Lista jest mała i częsta. Bajty są duże i rzadkie. Nie wkładamy GLB w sesję multiplayer. HeavenFall już ucina szkic na 8 KB (`MapPackPayload.MaxBytes`) i `MapHostGate` nie puszcza importu mesha do pokoju. To jest właściwy podział, tylko transfer musi iść z CDN, nie z właściwości sesji.

Minimalna lista:

- nazwa pokoju, szablon, nazwa paczki, `view`
- hash i rozmiar
- liczba miejsc, publiczny albo hasło
- ping, jeśli host jest graczem

Join: hash się zgadza albo download, potem ten sam hash u wszystkich. Inny hash to inny mecz, nie „dograj różnicę”.

Trzy półki:

| Półka | Kto publikuje | Publiczna lista |
|-------|----------------|-----------------|
| Official | My, znany hash | Tak, id wystarczy |
| Certified | Przeszła gate | Tak, pełna paczka po hashu |
| Local | Autor u siebie | Nie. Solo albo znajomi po pliku |

## Hosting

Region `eu-central-1`. Buckety prywatne. CloudFront czyta je przez Origin Access Control.

| Ruch | Skąd |
|------|------|
| Strona | `customgamesfactory.com` → dystrybucja landingu |
| Paczka | `https://dcebka9tigz8y.cloudfront.net/{sha256}/...` |
| Upload | presigned PUT do uploads, krótki czas życia |
| Lista lobby i status joba | API, jeszcze bez hosta |

Paczka pod hashem dostaje długi cache (`immutable`). Unieważnianie nie jest potrzebne: nowa treść to nowy hash. Landing zostaje na `no-cache`, bo HTML się zmienia.

`packs.customgamesfactory.com` warto dopiąć, kiedy pierwsza paczka naprawdę wychodzi. Do tego czasu wystarczy istniejąca dystrybucja. Nie mieszamy bucketu landingu z bucketem paczek i nie mieszamy tego konta z bucketami ZróbPostęp.

API i worker stoją osobno od statycznego landingu. Klucz Tripo jest sekretem workera.

## Czego nie budujemy w pierwszym obiegu

- Własnego silnika.
- Edytora terenu w przeglądarce.
- Lua, JASS-a, C# od gracza, FBX, DLL.
- Izometrii, zanim arena 3D przejdzie pętlę host → download → gra.
- Wołania Tripo z przeglądarki.
- Trzymania URL-a Tripo jako adresu modelu.
- P2P jako jedynego CDN. LAN może być zrzutką pliku między znajomymi, nie publiczną listą.

## Kolejność

1. Jedna oficjalna paczka `action3d` bez Tripo: manifest, mapa, jeden GLB, hash, URL na dystrybucji paczek.
2. Klient: ściągnij po hashu, sprawdź hash, pokaż model w scenie.
3. Worker i gate na uploadzie GLB, bez generatora.
4. Tripo za workerem, z natychmiastowym zapisem do uploads.
5. Lista lobby z hashem. Join ściąga paczkę, jeśli jej nie ma.
6. Półka certified.
7. Szablon `isometric`.

## Do ustalenia

Rekomendacja jest wpisana wyżej. Jeśli któraś ma być inna, reszta dokumentu się dopasuje.

1. Pierwszy szablon to arena 3D, nie strategia.
2. Autor na start wgrywa GLB albo prompt. Edytor mapy w kliencie jest później.
3. Limit community to 32 MB i 20 000 tris na model.
4. Podgląd wchodzi do hasha.
5. Animacje autora nie są w v1.
