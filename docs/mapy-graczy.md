# Mapy graczy z agentem w chmurze

Decyzja właściciela z 23 grudnia 2026. Mapy graczy działają jak custom maps w Warcraft III, z jedną różnicą: mapę robi agent w naszej chmurze, na kluczu API gracza.

Stan: projekt. Silnik agenta i ocena botem są w repo CGFClient (`tools/sim`). W AWS nic z tego jeszcze nie stoi.

## Droga mapy

```text
gracz podaje klucz API        szyfrowany, od tej chwili nikt go nie odczyta przez stronę
        v
opisuje mapę                  rozmowa z agentem
        v
agent składa paczkę           walidator + mecz bota, poprawki
        v
SZKIC                         widzi go tylko autor: podgląd, dalsza rozmowa, nowe wersje
        v
test w kliencie               autor pobiera szkic i gra solo
        v
PUBLIKACJA                    serwer sprawdza paczkę jeszcze raz
        v
półka „Mapy graczy”           wszyscy widzą, pobierają po hashu, zakładają pokoje
```

| Stan mapy | Kto widzi | Gdzie leży paczka |
|-----------|-----------|-------------------|
| Szkic | Autor | Prywatny bucket `uploads`, `drafts/{sub}/{mapa}/{wersja}/` |
| Przetestowana | Autor | Jak wyżej. Test dotyczy jednego hasha: nowa wersja wymaga nowego testu |
| Opublikowana | Wszyscy | Bucket `packs`, pod hashem, przez CloudFront |
| Zdjęta | Autor i admin | Znika z listy i nie da się założyć nowego pokoju |

Opublikowana wersja się nie zmienia. Poprawka to nowa wersja z nowym hashem, a trwające pokoje zostają przy starej.

## Klucz API gracza

| Zasada | Jak |
|--------|-----|
| Szyfrowanie | AWS KMS, z identyfikatorem konta (`sub`) w kontekście szyfrowania. Szyfrogram jednego gracza nie da się odszyfrować jako klucz innego |
| Zapis i odczyt rozdzielone | API strony może tylko szyfrować. Odszyfrować może tylko funkcja agenta, na czas zapytania |
| Brak podglądu | Strona i klient widzą „klucz ustawiony” i 4 ostatnie znaki. Klucz można podmienić albo usunąć, nie odczytać. Dotyczy to też autora i panelu `/admin` |
| Brak śladów | Klucz nie trafia do logów, kolejki, historii rozmowy, paczki ani komunikatów błędów |
| Koniec konta | Usunięcie konta kasuje klucz, szkice i rozmowy |

Granica tej ochrony: agent w chmurze musi na chwilę odszyfrować klucz, żeby go użyć. Nie jest to więc szyfrowanie, przy którym nawet właściciel serwera nie ma technicznej możliwości odczytu. Każde odszyfrowanie zostaje w dzienniku AWS CloudTrail. Gracz powinien o tym przeczytać przy polu na klucz, razem z radą, żeby założyć osobny klucz z limitem wydatków.

## Agent w chmurze

- Osobna funkcja Lambda z kontenerem .NET: ten sam kod `tools/sim`, który sprawdza mapy lokalnie.
- Jedno zadanie w kolejce SQS to jedna próba: zapytanie do modelu, złożenie paczki, mecz bota. Po próbie funkcja zapisuje stan i dokłada następną. Dzięki temu długa rozmowa nie przekracza limitu 15 minut.
- Zapytanie do modelu nie powtarza się samo po błędzie, bo gracz zapłaciłby dwa razy.
- Najwyżej dwie próby naraz na całe konto AWS na początek. Limit Lambdy wynosi dziś 10 równoczesnych wywołań razem z API strony i drugim projektem, więc agent bez tego ograniczenia mógłby zatrzymać stronę.
- Jedno generowanie naraz na gracza, najwyżej 5 prób na polecenie. Po każdej próbie widać zużycie i przybliżony koszt.
- Rozmowa leży w prywatnym buckecie obok szkicu. Agent może odpowiedzieć tekstem albo oddać nową wersję mapy.

## API

| Wywołanie | Co robi |
|-----------|---------|
| `GET`, `POST /api/agent/key`, `POST /api/agent/key/delete` | Czy klucz jest ustawiony, zapis, usunięcie |
| `GET /api/my-maps`, `POST /api/my-maps` | Moje mapy, nowa mapa z opisu |
| `GET /api/my-maps/{id}` | Stan, wersje, rozmowa, postęp |
| `POST /api/my-maps/{id}/messages` | Uwaga do agenta, na przykład „daj trudniejsze fale” |
| `GET /api/my-maps/{id}/files` | Krótkotrwałe adresy plików szkicu, tylko dla autora |
| `POST /api/my-maps/{id}/tested` | Autor zagrał wersję o tym hashu |
| `POST /api/my-maps/{id}/publish`, `/unpublish` | Publikacja i zdjęcie |
| `GET /api/maps?source=players` | Publiczna półka map graczy |
| `POST /api/maps/{id}/report` | Zgłoszenie mapy |

Cudza mapa odpowiada 404, tak jak dziś `/api/resources`. Stare wersje klienta dalej widzą w `GET /api/maps` tylko mapy oficjalne.

`tested` wysyła klient autora, więc nie jest to zabezpieczenie, tylko przypomnienie dla autora. O dopuszczeniu decyduje sprawdzenie na serwerze.

## Publikacja

Serwer bierze szkic, liczy hash od nowa, uruchamia walidator i mecz bota, dopiero potem kopiuje paczkę do `packs` i dodaje rekord mapy. Nazwa ma do 40 znaków i jest podpisana nickiem autora. Najwyżej 3 publikacje dziennie na konto. Admin może zdjąć mapę w `/admin`.

## Kolejność prac

| Krok | Co | Brama |
|------|----|-------|
| 1 | Próba agenta na prawdziwym API, lokalnie | Znamy jakość map i koszt jednej. Mapa otwiera się w kliencie |
| 2 | Rozmowa: uwagi do gotowej mapy, odpowiedzi tekstem, zapis i wznowienie | Uwaga „trudniej” daje trudniejszą wersję tej samej mapy |
| 3 | API i ekran na stronie: klucz, moje mapy, rozmowa, podgląd. Lokalnie, z udawanym AWS | Cudze konto nie widzi klucza, szkicu ani rozmowy |
| 4 | Uruchomienie w AWS: KMS, kolejka, funkcja agenta | Zgoda właściciela. Mapa powstaje na produkcji |
| 5 | Klient: moje mapy, test szkicu, publikacja, półka „Mapy graczy”, pokój na mapie gracza | Druga osoba pobiera opublikowaną mapę i gra na niej 1v1 z autorem |
| 6 | Zgłoszenia, zdejmowanie map, wyszukiwanie, liczba rozegranych gier | Admin zdejmuje mapę i nie da się założyć na niej pokoju |

Na początek tylko Tower Defense i tylko klucz Claude. Dwa obozy, RTS, następni dostawcy i skrypty graczy wchodzą tą samą drogą.

## Ryzyka

| Ryzyko | Co robimy |
|--------|-----------|
| Wyciek klucza gracza | Zasady wyżej. Test, który szuka klucza w logach, odpowiedziach, kolejce i paczce |
| Gracz wyda więcej, niż chciał | Limit prób, widoczny koszt, rada o limicie u dostawcy |
| Obraźliwe nazwy i cudze marki | Zgłoszenia i zdejmowanie. Grafika tylko nasza, więc zostają nazwy |
| Mapa psuje mecz 1v1 | Paczka to dane w sztywnych granicach. Hash sprawdza każdy klient |
| Agent zajmuje limit Lambdy | Limit dwóch prób naraz, wniosek o większy limit konta |
