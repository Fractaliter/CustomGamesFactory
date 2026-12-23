# Serwer przeglądania

Rekomendacja po researchu, 18 grudnia 2026, Europe/Warsaw. Dotyczy serwera map i pokoi na `customgamesfactory.com`. Nie dotyczy procesu, który liczy mecz. Ten zostaje w repo gry.

## Polecenie

Jedno **HTTP API** (API Gateway), **jedna funkcja Lambda**, **jedna tabela DynamoDB**, w `eu-central-1`. CloudFront tej samej dystrybucji co strona rozdziela `/api/*` na to API. Reszta ścieżek to pliki z S3.

To jest ten sam kształt, który AWS opisuje dla małego API stron i aplikacji: HTTP API prowadzi do Lambdy, DynamoDB trzyma rekordy, JWT z Cogito puszcza tylko zapisy. Źródło: [Choosing an AWS serverless service](https://docs.aws.amazon.com/decision-guides/latest/decision-guides/choosing-aws-serverless-service.html), wrzesień 2026.

```text
przeglądarka
  customgamesfactory.com
        |
        CloudFront  E3J785N4DLVDWF
        |                         |
        |  /api/*                 |  cała reszta
        v                         v
   HTTP API                   S3 strony
   JWT na zapisach            funkcja CloudFront:
        |                     www -> apex, ścieżki bez pliku -> index.html
        v
     Lambda
        |
        v
   DynamoDB
   mapy i pokoje, on-demand
```

Cognito zostaje tylko bramką tożsamości. Serwer nie widzi hasła. Access token idzie w nagłówku `Authorization`. Authorizer JWT na trasach `POST` i `DELETE` sprawdza wystawcę puli i klienta aplikacji `web`. `GET` listy zostają publiczne.

## Dlaczego nie coś większego

Porównanie kosztów małego JSON-owego API, ceny katalogowe, koniec 2026. Liczby z us-east-1, Frankfurt jest w tym samym rzędzie. To widełki, nie wycena faktury.

| Kształt | Gdy nikt nie klika | Przy setkach tysięcy odczytów | Werdykt |
|---------|--------------------|-------------------------------|---------|
| Lambda + HTTP API + DynamoDB | grosze | kilka dolarów przy milionie requestów | ten serwer |
| API Gateway REST zamiast HTTP | to samo zero | około 3,5× drożej za bramkę | nie, dopóki nie potrzeba cech, których HTTP API nie ma |
| Fargate albo ECS Express | około 25–50 USD co miesiąc za zadanie i load balancer, także w nocy | nadal ta podłoga | serwer meczu, nie katalog |
| App Runner | podłoga za działającą instancję | — | od 30 kwietnia 2026 zamknięty dla nowych klientów |
| Jedna maszyna EC2 | opłata za godzinę i publiczny adres | płaska | łatanie systemu, jedna strefa, zła wymiana za katalog |

Źródła: [AWS Builder Center, listopad 2026](https://builder.aws.com/content/3MQGavtU8HUDSRFIabLUlvbHPQT/serverless-cost-optimization-face-off-api-gateway-lambda-dynamodb-vs-ec2-t3micro), [porównanie Lambda, App Runner i ECS Express, kwiecień 2026](https://www.dataa.dev/2026/04/04/ecs-express-mode-app-runner-or-lambda-for-a-small-api/).

Lambda stygnie, gdy nikt nie wchodzi. Pierwsze otwarcie listy może zająć kilkaset milisekund. Przy katalogu map to akceptowalne. Płatna gorąca Lambda wchodzi, gdy ten czas zacznie przeszkadzać, nie na starcie.

## Dane

Jedna tabela, tryb on-demand.

| Rekord | Klucz | Co trzyma |
|--------|-------|-----------|
| Mapa | `MAP#{id}` | nazwa, `view`, hash, bajty, adres podglądu |
| Pokój | `LOBBY#{id}` | gospodarz (`sub`), mapa, hash, `expiresAt` |

Lista otwartych pokoi to zapytanie po kluczu partycji `OPEN`, z warunkiem `expiresAt` większym niż teraz. Pokój żyje dwie minuty. Otwarta karta odświeża go wywołaniem `POST /api/lobbies/{id}/heartbeat`. Zamknięcie karty przestaje odświeżać i pokój znika z listy od razu.

DynamoDB TTL kasuje wygasłe rekordy dopiero po czasie, często po dniach, i za to kasowanie nie bierze zapisu. Nie wolno na nim opierać listy. Lista filtruje `expiresAt` sama. TTL jest tylko sprzątaniem. Źródło: [Using time to live (TTL) in DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TTL.html).

Limit: pięć otwartych pokoi na jedno `sub`. Brama ma limit requestów na etap, żeby lista nie była darmowym celem.

Mapa wchodzi do tabeli tylko razem z plikiem na dystrybucji paczek. Na start robi to skrypt wdrożenia, nie gracz i nie Tripo. Worker dojdzie później i użyje tej samej tabeli.

## Ścieżki na CloudFront

Dwa zachowania, w tej kolejności:

1. `/api/*` do HTTP API. Listy map można trzymać w cache 60 sekund. `/api/lobbies` bez cache.
2. Reszta do S3. Funkcja na żądaniu widza: `www` przekierowuje na apex, a ścieżka bez rozszerzenia (`/play/...`, `/callback`, `/resources`, `/klient`, `/maps`) idzie na `/index.html`. Inaczej S3 zwróci 404.
3. Instalator CGFClient leży poza `apps/web`, pod `https://customgamesfactory.com/download/`. Deploy strony nie kasuje prefiksów `download/` i `pobierz/`. Manifest: `/download/client.json`. Stare adresy `/download/klient.json` i `/pobierz/klient.json` zostają opublikowane i przekierowują na `/download/client.json`. Stare adresy `/pobierz/` przekierowują na `/download/`.

Logowanie zostaje na `https://customgamesfactory.com`. `www` nie trzyma sesji.

## Stan wdrożenia

18 grudnia 2026. Konto `000475613569`, region `eu-central-1`.

Sprawdzone limity przed budową:

- Lambda concurrent executions: **10**. Domyślnie bywa 1000. To nie blokuje katalogu, ale ogranicza równoległe żądania. Burst Lambdy to około 10× concurrency, czyli około 100 żądań na sekundę.
- API Gateway throttle: 10000 żądań/s, burst 5000. To nie jest wąskie gardło.
- DynamoDB: 2500 tabel, 40000 RCU/WCU na tabelę. Jedna tabela on-demand mieści się bez zapasu.
- HTTP API + JWT authorizer Cognito przyjmuje access token, bo gdy nie ma `aud`, sprawdza `client_id`. Ta pula ma nazwę użytkownika jako UUID, a e-mail jest tylko w ID tokenie, więc lobby wysyła ID token. Authorizer przyjmuje klienta `web` i klienta `game`.

Kształt zostaje: jedno HTTP API, jedna Lambda, jedna tabela. Czat, gotowość i odliczanie idą przez odpytywanie co 2 sekundy, bez WebSocket i bez drugiego serwera. Etap API ma limit 100 żądań/s i burst 100, wspólny dla wszystkich graczy. Limit 20 żądań/s z 18 grudnia przerywał mecz 1v1: dwóch graczy wysyłało więcej (22 grudnia 2026).

## Czego ten serwer nie robi

- Nie liczy meczu i nie trzyma połączenia z Unity.
- Nie serwuje GLB. To dystrybucja paczek.
- Nie otwiera gry z przeglądarki. Adres `/play/{id}` tylko opisuje pokój, dopóki klient z drugiego repo nie umie go podnieść.
- Nie zastępuje wygasania pokoju gniazdem WebSocket. Gniazdo może dojść później, gdy czekanie w pokoju ma być natychmiastowe. I tak nie przenosi rozkazów.
