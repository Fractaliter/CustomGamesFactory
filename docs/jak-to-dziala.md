# Jak to ma działać

Propozycja do wspólnego przemyślenia. 18 grudnia 2026, Europe/Warsaw.

To nie jest opis zbudowanego produktu. Landing i magazyny plików już stoją. API, worker i klient gry są jeszcze kontraktem. Research podobnych platform jest w `docs/research-similar.md`. Ten dokument mówi, jak te części mają się ze sobą łączyć.

## Jedno zdanie

Klient gry już ma runtime. Paczka to dane: mapa, modele i zamknięta logika. Serwer trzyma niezmienną paczkę pod hashem. Lobby niesie hash, nie plik. Gość dociąga paczkę i gra bez przebudowy klienta.

Pierwszy widok to strategia izometryczna, jak Warcraft III. Akcja 3D jest następnym szablonem, nie tym, od którego zaczynamy. To dwa tryby kamery i sterowania. Nie da się ich przełączać w środku jednego meczu.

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
  na start: my, oficjalne mapy strategii
  później: edytor albo upload paczki — jeszcze otwarte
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

## Co znaczy „odtworzyć starą mapę”

Gracz ma dostać tryby, które ludzie już znają ze strategicznych custom gier: potyczka, obrona wież, bohaterowie na linii, wyścig. Układ, jednostki i zasady powstają u nas od nowa, w naszym formacie.

Plik `.w3x` / `.w3m` nie wchodzi do klienta. To archiwum Blizzarda z terenem, danymi obiektów i skryptem JASS albo Lua. Nie mamy prawa wozić ich modeli i nie budujemy importera jako pierwszego kroku. Odtworzenie mapy znaczy: ten sam pomysł gry, nasz teren, nasz katalog jednostek, nasza logika.

## Pętla autora

Ta pętla jest jeszcze otwarta. Ustalony jest tylko jej koniec: paczka po hashu, lobby, download. Nieustalony jest początek, czyli czym autor w ogóle rusza.

Trzy kształty, do wyboru:

1. **Najpierw oficjalne mapy.** My składamy jedną albo dwie mapy strategii i wstawiamy je na listę. Gracz hostuje i dołącza. Edytora jeszcze nie ma. To najkrótsza droga do lobby, które da się zagrać.
2. **Autor wgrywa gotową paczkę.** Narzędzie poza grą pisze `map.json` i `logic.json`. Gra tylko hostuje plik, który przeszedł gate. Edytor w kliencie czeka.
3. **Najpierw edytor w kliencie**, w duchu World Editora: teren, stawianie jednostek, proste zasady, zapis paczki. Lobby rusza dopiero, gdy da się w nim złożyć mapę.

Rekomendacja: kształt 1, żeby pętla host → download → gra istniała, a zaraz potem kształt 3 albo wąski wycinek 3 (teren i jednostki, bez dowolnego skryptu). Sam upload pliku bez edytora nie da graczom odtwarzać map. Sam edytor bez lobby powtórzy lekcję StarCraft II Arcade.

Niezależnie od kształtu, gdy pojawi się generator albo cudzy plik, techniczny ogon jest ten sam:

1. API zapisuje zlecenie. Surowy plik ląduje w buckecie uploads, presigned URL, nie przez dysk API.
2. Worker, jeśli to Tripo, woła API v3: `POST /v3/generation/text-to-model`, dostaje `task_id`, odpytuje `GET /v3/tasks/{task_id}` co 1–2 s, aż `success`, `failed` albo `cancelled`. Typowy czas generacji to 10–120 s. Timeout joba: 5 minut, potem job zostaje do wznowienia.
3. Wynik Tripo to domyślnie GLB pod `output.model_url`. Worker ściąga go od razu do uploads. `quad: true` wymusza FBX — tego nie zamawiamy i takiego pliku nie przyjmujemy.
4. Gate. Paczka, która nie przejdzie, zostaje w uploads ze statusem odrzucenia. Nie dostaje publicznego URL.
5. Po gate worker składa `.gpack`, liczy SHA-256 i kopiuje pod `packs/{sha256}/`. Hash jest adresem. Ten sam plik drugi raz nie tworzy drugiej kopii.
6. API publikuje metadane: nazwa, autor, `view`, rozmiar, hash. Dopiero wtedy paczka jest na półce certified.

Tripo nie jest potrzebne do pierwszych map strategii. Katalog jednostek może być nasz.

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

`manifest.hash` jest hashem kanonicznej treści, nie hashem losowego zipa z innym porządkiem plików. Do skrótu wchodzą posortowane ścieżki i bajty, razem z `preview.png`. Zmiana obrazka to nowa paczka.

Logika v1 to `logic.json`: zamknięty graf czasowników, jak w HeavenFall (`set_mode`, `set_score_limit`, `start_match`, `spawn_catalog`, `announce`). Bez Lua i bez C#. glTFast ładuje geometrię, nie skrypt.

## Gate

Kolejność, zanim cokolwiek dostanie publiczny URL:

1. Schema i brak ścieżek `..`, brak plików wykonywalnych.
2. GLB: trójkąty, węzły, rozmiar tekstury po zdekodowaniu, nie tylko bajty pliku. Start: 20 000 tris na model, jak `CharacterGate.MaxPolys` w HeavenFall i rząd wielkości limitu mesha w Roblox.
3. Odrzucić kamery, światła i skrypty w GLB. glTFast umie je wczytać. W paczce community nie mają sterować sceną.
4. Skala: stopy przy Y=0, wzrost postaci w widełkach, przód opisany w manifeście.
5. Licencja i oświadczenie autora. Klucz API nie może wystąpić w JSON.
6. Grywalność szablonu: są spawny, da się wystartować mecz, każde id w logice istnieje w katalogu albo w `models/`.
7. Rozmiar. Limit startowy: 32 MB na paczkę i 20 000 tris na model. Powyżej — odrzucenie. To budżet na start, nie wieczny sufit.

Zip jest rozpakowywany z limitem liczby plików i limitem rozmiaru po dekompresji, zanim liczymy trójkąty.

## Klient

Unity 6, URP, glTFast. Dokumentacja 6.22: GLB ładuje się w runtime z URI, pliku albo tablicy bajtów, także pod IL2CPP. IL2CPP nie załaduje nowego C# z paczki. Dlatego paczka nie jest projektem Unity i nie jest AssetBundle od gracza — bundle jest per platforma, a autor nie ma naszego SDK Androida.

Ładowanie:

1. Lista lobby daje hash, rozmiar, `view`, nazwę.
2. Lokalny cache ma ten hash — start.
3. Nie ma — `GET` z CloudFront paczek, zapis, ponowny hash, start.
4. `GltfImport.Load` z bajtów, potem scena. Sukces funkcji nie znaczy, że tekstura doszła. Log importu jest częścią gate’u po stronie klienta: brak tekstury = paczka zepsuta, nie cicha gra.

Jednostka w strategii rusza się animacją, która jest w grze: stoi, idzie, atakuje, umiera. Autor mapy wybiera jednostkę z katalogu. Nie wkłada do paczki własnego filmu ruchu. Plik GLB potrafi mieć w środku własne klipy, ale silnik nie umie ich jeszcze pewnie podpiąć pod sterowanie. Dlatego pierwsza wersja ich nie bierze. Gdy dojdzie akcja 3D albo własne modele, wracamy do pytania, czy klip z pliku autora ma być odtwarzany.

Dwa widoki nie dzielą kamery:

| | `isometric` | `action3d` |
|--|-------------|------------|
| Kamera | Punkt na mapie, stały kąt | Za postacią |
| Input | Zaznaczenie, rozkaz | Ruch, skille |
| Mapa | Pathing, starty, zasoby | Arena, spawny, cover |
| Kolejność | Pierwszy szablon | Drugi, na tym samym formacie paczki |

Manifest mówi, który runtime wstać. Mapa strategii nie startuje w kamerze zza pleców.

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
- Importera plików Warcraft III.
- Lua, JASS-a, C# od gracza, FBX, DLL.
- Akcji 3D, zanim strategia przejdzie pętlę host → download → gra.
- Edytora, dopóki nie wybierzemy jego kształtu. Patrz „Pętla autora”.
- Wołania Tripo z przeglądarki.
- Trzymania URL-a Tripo jako adresu modelu.
- P2P jako jedynego CDN. LAN może być zrzutką pliku między znajomymi, nie publiczną listą.

## Kolejność

1. Jedna oficjalna mapa strategii: teren, starty, katalog jednostek, `view: isometric`, hash, URL na dystrybucji paczek.
2. Klient: ściągnij po hashu, sprawdź hash, pokaż mapę z góry, daj zaznaczyć jednostkę i wydać rozkaz.
3. Lista lobby. Join ściąga paczkę, jeśli jej nie ma.
4. Drugi oficjalny tryb na tym samym silniku strategii, żeby sprawdzić, że szablon nie jest jedną mapą.
5. Dopiero tu wraca dyskusja edytora albo uploadu.
6. Worker, gate i Tripo, gdy autor ma dokładać własne modele.
7. Szablon `action3d`.

## Ustalenia z 18 grudnia 2026

1. Pierwszy tryb to strategia jak Warcraft III. Akcja 3D jest następnym krokiem. Powód: gracze mają odtwarzać sprawdzone rodzaje map, nie czekać na trzecią osobę.
2. Flow autora zostaje otwarty. Koniec pętli (hash, lobby, download) stoi. Początek (edytor, upload, oficjalne mapy) jeszcze nie.
3. Limit startowy: 32 MB na paczkę i 20 000 tris na model.
4. Podgląd wchodzi do hasha. Zmiana obrazka to nowa paczka.
5. W strategii jednostka korzysta z animacji wbudowanych w grę. Plik autora nie przynosi własnych klipów. To nie jest wyłączenie animacji na ekranie. Jednostka nadal stoi, idzie i atakuje.
