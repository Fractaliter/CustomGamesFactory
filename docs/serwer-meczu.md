# Serwer meczu

Decyzja właściciela z 22 grudnia 2026: mecze przechodzą z odpytywania API (`lobby.wire`) na własny serwer z WebSocketami. Kod: `apps/match`.

## Stan

| Krok | Co | Stan |
|---|---|---|
| 1 | Serwer i test obciążenia z botami | zrobione, tylko lokalnie |
| 2 | Bilet z API pokoju, klient na WebSocketach, powrót do meczu, sumy kontrolne | API zrobione, klient w wersji 0.9.0 |
| 3 | Uruchomienie na EC2 | działa od 23 grudnia 2026 |
| 4 | Mecze powyżej 2 graczy | 2 na 2 w RTS i MOBA działa od wersji 0.9.3. Od wersji 0.9.4 także 2 na 2 w Tower Defense i Dwóch obozach oraz Oblężenie dla 1–4 graczy |

## Podział pracy

```text
API strony (Lambda, DynamoDB)   konta, pokoje, start meczu
        | bilet na jedno miejsce, podpisany wspólnym kluczem
        v
serwer meczu                    kolejność rozkazów, tempo, powroty
        |
        v
klienci                         każdy liczy ten sam mecz
```

Serwer nie zna zasad gry i nie czyta rozkazów. Układa je w tury po 0,1 s i wysyła wszystkim to samo. Nie łączy się z bazą. Stan meczu jest w pamięci, więc restart serwera kończy trwające mecze.

## Bilet

`base64url(JSON).base64url(HMAC-SHA256)`. Pola: `v` = 1, `room`, `seat` (od 0), `seats` (1–16), `sub`, `name`, `exp` (sekundy). Klucz `MATCH_TICKET_KEY` ma co najmniej 32 znaki i znają go tylko API oraz serwer meczu. Bilet musi być ważny także przy powrocie, więc `exp` powinien obejmować cały mecz.

Panel admina pyta o liczby serwera: `GET /match` z nagłówkiem `Authorization: Bearer <bilet>`, gdzie bilet ma tylko `v`, `kind` = `stats` i `exp`. Bilet gracza ich nie otwiera, a ten nie wpuszcza do meczu. Serwery stołów odpowiadają tak samo pod `/table` i `/player-table`.

## Protokół

Adres `/match`, wiadomości tekstowe JSON, do 2 KB. Pierwsza wiadomość to `join`, najpóźniej po 5 s.

| Klient wysyła | Znaczenie |
|---|---|
| `{t:"join", ticket, have}` | `have` to ostatnia policzona tura, 0 na początku |
| `{t:"cmd", id, c}` | Rozkaz. `id` rośnie od 1. Powtórzony `id` liczy się raz |
| `{t:"ack", n}` | Policzona tura |
| `{t:"hash", n, h}` | Suma kontrolna stanu po turze `n`, zastępuje `ack` |
| `{t:"chat", text}`, `{t:"leave"}` | Czat, wyjście |

| Serwer wysyła | Znaczenie |
|---|---|
| `{t:"welcome", seat, names, turn, lastId, running, wait}` | Po wejściu. Klient ponawia rozkazy z `id` większym niż `lastId` |
| `{t:"log", to, turns}` | Zaległe tury. Tury, których nie ma na liście, są puste |
| `{t:"turn", n, c}` | Tura. `c` to lista `[miejsce, id, rozkaz]`, brak `c` to pusta tura |
| `{t:"wait", seats}` | Mecz czeka na te miejsca. Pusta lista: gra dalej |
| `{t:"desync", n, hashes}` | Stany graczy się różnią |
| `{t:"chat", seat, text}` | Czat |

Rozkaz `!left` z `id` 0 pochodzi od serwera: gracz odszedł. Przychodzi w turze, więc wszyscy widzą to w tej samej chwili meczu.

| Kod zamknięcia | Znaczenie |
|---|---|
| 4000 | Wyjście albo koniec meczu |
| 4001 | To samo konto połączyło się ponownie |
| 4002, 4003 | Brak `join` na czas, zły bilet |
| 4004 | Nie można wejść: `over`, `seat`, `left`, `lost` |
| 1008, 1009 | Błędna, zbyt częsta albo za duża wiadomość |
| 1012, 1013 | Restart serwera, brak miejsca |

## Zasady

- Start, gdy wszyscy wejdą. Po 60 s nieobecni odpadają.
- Zerwane połączenie: mecz czeka 45 s, potem gracz odpada.
- Gracz spóźniony o ponad 30 tur zatrzymuje mecz, a po 60 s odpada.
- Jeden gracz może wstrzymać mecz łącznie na 3 minuty, licząc wszystkie przerwy. Potem odpada.
- Mecz trwa najwyżej 3 godziny. Serwer przyjmuje 200 pokoi (`MATCH_MAX_ROOMS`).

## Testy

```bash
cd apps/match
npm ci
npm test
node load.js 50 8 25   # pokoje, gracze w pokoju, sekundy
```

Test obciążenia sprawdza, że wszystkie boty w pokoju mają tę samą historię, także po zerwaniu i powrocie. Wynik na serwerze t4g.micro (23 grudnia 2026, boty na tej samej maszynie): 50 pokoi, 400 graczy, 20,5% procesora, 91 MB pamięci, bez różnic w historii.

## Serwer w AWS

`match.customgamesfactory.com`, osobna maszyna t4g.micro, około 11,42 USD miesięcznie przed podatkiem. Certyfikat robi i odnawia Caddy. Nie ma SSH, dostęp jest przez AWS Systems Manager.

```text
python infra/aws/provision-match.py            maszyna, adres i najnowszy kod
python infra/aws/provision-match.py --connect  API zaczyna dawać graczom bilety
python infra/aws/provision-match.py --off      API przestaje, mecze wracają na lobby.wire
```

Na tej samej maszynie działa serwer stołów do planszówek (`/table`, usługa `cgf-tables`, `infra/aws/provision-tables.py`). Gry graczy liczy druga, osobna usługa z tym samym kodem (`/player-table`, `cgf-player-tables`, opcje `--connect-players` i `--off-players`). Opis obu jest w `docs/gry-planszowe.md` klienta. Nie zwiększa kosztu maszyny.

```text
CGF_CLIENT=<repozytorium klienta> python infra/aws/provision-tables.py --connect  nowy kod, API daje bilety do stołów
python infra/aws/provision-tables.py --off                                        bez nowych stołów, trwające grają do końca
```

Push na `main` nie wgrywa kodu serwera. Wgranie nowego kodu kończy trwające mecze. Klucz biletów leży w Parameter Store (`/customgamesfactory/match-ticket-key`).

Bilet jest w odpowiedzi pokoju jako `match: {url, ticket}`, tylko dla gracza, który siedzi w wystartowanym pokoju z przeciwnikiem. Obaj muszą mieć klienta 0.9.0 albo nowszego. Pokój ze starszym klientem gra przez `lobby.wire`.
