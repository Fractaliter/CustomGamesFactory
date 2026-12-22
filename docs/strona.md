# Strona: interfejs i serwer przeglądania

Ustalone 18 grudnia 2026, Europe/Warsaw.

`customgamesfactory.com` jest miejscem, w którym człowiek przegląda mapy, otwarte gry i czat, loguje się oraz pobiera albo uruchamia CGFClient. Pokój zakłada, dołącza, ustawia gotowość i startuje w CGFClient. Strona nie liczy tury, strzału ani ruchu jednostki.

Dwa produkty, jeden kontrakt:

| | To repo, strona | Osobne repo, gra |
|--|-----------------|------------------|
| Co robi | Katalog, konto, podgląd map, gier i czatu | Pokój, odpalenie mapy i multiplayer meczu |
| Gdzie żyje | `customgamesfactory.com` | Klient na komputerze gracza |
| Czego nie robi | Nie symuluje meczu i nie przenosi pakietów rozgrywki | Nie jest katalogiem i nie trzyma haseł |
| Wspólne | Pula Cognito, hash paczki, id pokoju | To samo |

## Co już jest

Stan na 22 grudnia 2026. Strona na CloudFront `E3J785N4DLVDWF`: start, `/lobby`, `/resources`, `/editor`, `/download`, `/account`, `/admin`, `/play/{lobbyId}`. Paczki mają osobną dystrybucję `EZTTEB8J8AFUI`. API to jedna Lambda `customgamesfactory-lobby` za HTTP API i tabela `customgamesfactory-lobby`, pod `/api/*` tej samej domeny. Pula Cognito jest opisana w `docs/logowanie.md`. Lokalny podgląd: `docker compose up --build`, potem `http://localhost:8088`.

Wyjątek od zasady „strona nie przenosi pakietów rozgrywki”: mecz 1v1 w CGFClient wymienia rozkazy lockstep przez `lobby.wire` tego API. Granice i koszt: `docs/decyzje.md`, decyzja 15.

## Części strony

```text
przeglądarka
  aplikacja na CloudFront (S3 landingu)
        |
        +-- odczyt paczki i podglądu --> CloudFront paczek, po hashu
        |
        +-- konto --> Cognito, eu-central-1
        |
        +-- katalog i pokoje --> API
                DynamoDB: mapy, pokoje
                Lambda za API Gateway
```

Aplikacja i API wiszą na tej samej domenie. Kształt serwera: `docs/serwer.md`. CloudFront rozdziela ścieżki: pliki strony z S3, `/api/*` do HTTP API. Przeglądarka nie woła bucketa paczek przez API. Podgląd i manifest bierze wprost z dystrybucji paczek.

Region API i tabel: `eu-central-1`, to samo konto `000475613569`.

## Adresy

Ścieżka w URL jest zawsze po angielsku. Napis na przycisku może być po polsku. Przykład: menu **Zasoby** prowadzi na `/resources`, nie na `/zasoby`. Pobranie klienta jest pod `/download`. Stare `/pobierz` przekierowuje na `/download`.

| Adres | Ekran |
|-------|--------|
| `/` | Start |
| `/lobby` | Podgląd kanału: gry, mapy, czat |
| `/resources` | Zasoby, po zalogowaniu: mapy, sprite'y, modele, filtry i strony |
| `/editor` | Edytor map, po zalogowaniu: przegląd i podgląd oficjalnych map. Edycja: Wkrótce |
| `/download` | Instalator CGFClient |
| `/account` | Konto |
| `/admin` | Panel admina |
| `/callback` | Powrót z Cognito |
| `/play/{lobbyId}` | Podgląd pokoju i uruchomienie CGFClient |
| `/maps` | Lista map, gdy wejdzie osobny ekran |
| `/games` | Lista gier, gdy wejdzie osobny ekran |

## Ekrany

Kolejność, w jakiej mają zacząć działać:

1. **Start.** Znak, logowanie, pobranie i uruchomienie CGFClient. Logowanie nie jest bramką landingu.
2. **Kanał.** Po zalogowaniu podgląd listy gier, oficjalnych map i czatu. Adres `/lobby`. Tworzenie, dołączanie, gotowość i start zostają w CGFClient.
3. **Konto.** E-mail z Cognito, nick gracza, wylogowanie. Zapis nicku przechodzi tylko wtedy, gdy nick jest wolny. Adres `/account`.
4. **Zasoby.** Po zalogowaniu oficjalne mapy z `GET /api/maps` i podgląd każdej mapy, sprite'y 2D mapy Dwa obozy z animacjami jednostek, Budowniczego, kopania Chłopa i budynków, wieże Tower Defense z bezczynnością i pracą, osobne sprite'y RTS, półka modeli fabryki oraz prywatny upload własnych zasobów 2D i 3D. Lista ma filtr typu, wyszukiwanie i strony. Adres `/resources`. Opis: `docs/resources.md`.
5. **Pobranie.** Instalator CGFClient. Adres `/download`.
6. **Edytor.** Po zalogowaniu przegląda oficjalne mapy i ich podgląd. Edycja map: **Wkrótce**. Adres `/editor`. Opis: `docs/editor.md`.

## Serwer przeglądania

API nie serwuje bajtów mapy. Serwuje fakty o mapach i o pokojach.

| Wywołanie | Kto | Co zwraca |
|-----------|-----|-----------|
| `GET /api/maps` | każdy | oficjalne mapy: id, nazwa, `view`, hash, bajty, adres podglądu |
| `GET /api/maps/{id}` | każdy | jedna mapa |
| `GET /api/lobbies` | każdy | otwarte pokoje: id, nazwa, mapa, hash, miejsca, zajęte |
| `POST /api/lobbies` | zalogowany | zakłada pokój; pusta nazwa albo nazwa już użyta przez otwarty pokój jest odrzucana |
| `GET /api/lobbies/{id}` | każdy | stan pokoju |
| `DELETE /api/lobbies/{id}` | gospodarz | zamyka pokój |

`POST` wymaga access tokenu Cognito. API Gateway sprawdza JWT tej puli. `GET` listy są publiczne: gracz ma widzieć, w co ludzie grają, zanim założy konto.

Rekord mapy w DynamoDB powstaje dopiero, gdy paczka o tym hashu leży na dystrybucji paczek. Lista nie obiecuje pliku, którego nie ma.

Rekord pokoju trzyma hash, nie kopię mapy. Zamknięcie pokoju nie rusza paczki. Paczka jest niezmienna. Pokój jest ulotny.

Odświeżanie listy na start wystarczy odpytywaniem co kilka sekund. Gniazdo WebSocket dochodzi, gdy czekanie w pokoju ma być natychmiastowe. Pakiety meczu tym gniazdem nie pójdą.

## Granica z grą

Przycisk „Graj” buduje adres, który rozumie przyszły klient:

```text
https://customgamesfactory.com/play/{lobbyId}
```

Na stronie ten adres pokazuje podgląd pokoju i, gdy klient jest zainstalowany, prosi system o jego otwarcie przez `cgfclient://play/{lobbyId}`. W adresie jest id pokoju. Hash mapa bierze z API. Plik mapy bierze z CloudFront paczek po hashu. Token konta, jeśli gra ma wiedzieć kto gra, pochodzi z tej samej puli Cognito, z osobnego klienta aplikacji `game`. Opis logowania: `docs/logowanie.md`.

Multiplayer meczu — kto jest hostem symulacji, jak idą rozkazy, co się dzieje przy opóźnieniu — zostaje w repo gry. Ta strona pamięta tylko, że pokój istnieje i na jakiej mapie.

Koniec meczu może kiedyś wrócić do API jako wynik. Nie jest potrzebny, żeby katalog i lista gier działały.

## Czego tu nie ma

- Symulacji strategii i netcode Unity.
- Importera `.w3x`.
- Wgrywania gotowej paczki community na półkę oficjalną.
- Przepychania GLB przez Lambda.
- Drugiego konta, osobnego od Cognito.

## Kolejność na tej stronie

1. Aplikacja zamiast samej grafiki: start, lista map, lista gier, pusty stan.
2. Cognito i przycisk konta, jak w `docs/logowanie.md`.
3. Tabela map i dwie oficjalne pozycje, gdy pierwsza paczka ma hash.
4. Podgląd listy gier i czatu. Pokój powstaje w CGFClient.
5. Adres `/play/{lobbyId}` gotowy na klienta z drugiego repo.
