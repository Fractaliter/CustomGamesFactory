# Mapy graczy z agentem w chmurze

Decyzja właściciela z 23 grudnia 2026. Mapy graczy działają jak custom maps w Warcraft III, z jedną różnicą: mapę robi agent w naszej chmurze, na kluczu API gracza.

Stan: kroki 1–3 działają lokalnie. Silnik agenta, rozmowa i ocena botem są w repo CGFClient (`tools/sim`), API w `apps/api/my-maps.js`, worker w `apps/agent/worker.js`, ekran w `apps/web/my-maps.js`. W AWS stoi klucz KMS, kolejka i funkcja `customgamesfactory-agent`. Koszty: `docs/koszty-aws.md`.

## Uruchomienie w AWS

```text
python infra/aws/provision-agent.py            agent, bez połączenia ze stroną
python infra/aws/provision-agent.py --connect  łączy API strony, tylko dla grupy admin
python infra/aws/provision-agent.py --open     dla wszystkich
```

Na czas testów wpuszcza tylko grupa `admin`: `AGENT_GROUPS` w API i `mapAgent: "admin"` w `apps/web/config.js`. Otwarcie dla wszystkich wymaga obu zmian. Push na `main` nie wgrywa funkcji agenta, więc po zmianie w `tools/sim` albo `apps/agent` trzeba uruchomić pierwszą komendę.

## Uruchomienie lokalne

```text
cd apps/api && npm install && cd ../..
node tools/local-agent/server.js --pretend
node tools/local-agent/server.js
```

Potem `http://localhost:8090/my-maps`. Pierwsza wersja ma udawany model i nic nie kosztuje, wystarczy klucz w stylu `sk-ant-test-test-test-test-test`. Druga pyta prawdziwy model na podanym kluczu. Logowanie jest udawane: konta alicja i bartek. Mapy zostają w `tools/local-agent/data*`, klucz znika z końcem programu.

## Gry z własnymi zasadami

Administrator wybiera na `/my-maps` rodzaj „Gra z własnymi zasadami”. Droga jest ta sama: szkic, test w kliencie, publikacja. Różnice:

- Pracuje inny agent: `cgf-sim game`. Pyta gracza, których jednostek z półki użyć, i czeka na odpowiedź. Dopiero potem pisze jednostki i skrypt.
- Boty grają trzy mecze, a czwarty jest bez ruchu graczy. Bezczynni gracze muszą przegrać.
- Jedna wiadomość to najwyżej 3 USD, 40 zapytań do modelu i 5 prób mapy.
- `POST /api/my-maps` przyjmuje `kind: "script"` tylko od grupy `admin`, także po otwarciu map dla wszystkich.
- Mapę testową otwiera klient od wersji 0.9.5: ma silnik skryptów i pobiera mapę w pokoju.

Skrypt: `docs/skrypty-map.md`. Umiejętności agenta: `docs/umiejetnosci-agenta.md`.

## Własne modele budynków i wież

W grach składanych z części (Od zera, MOBA, Oblężenie) formularz pyta, których modeli może użyć agent: oficjalnych, własnych albo obu. Własne to gotowe modele z generatora i pliki GLB wgrane w zasobach, bez limitu liczby. Granicą jest tylko waga gotowej mapy (32 MB): gdy użyte modele się nie mieszczą, agent dostaje o tym wiadomość i bierze ich mniej. Postaci nie można dodać.

- `POST /api/my-maps` przyjmuje `looks: { official, own: [id] }`. Rekord mapy trzyma listę `moj-1`, `moj-2`….
- Worker raz robi z każdego modelu kopię dla gry (`apps/agent/model`): jedna siatka, jedna tekstura do 1024 px, najwyżej 15 000 trójkątów, stopy na zerze. Kopie leżą w `drafts/{konto}/{mapa}/own/`, więc usunięcie modelu z zasobów nie psuje mapy.
- Model, którego nie da się użyć (szkielet, kilka tekstur, uszkodzony plik), nie przerywa pracy. Agent dostaje powód i mówi o nim graczowi.
- Agent pokazuje w pytaniu o plan, który budynek dostanie który model. Gracz zmienia to w wierszach pod pytaniem.
- Zmienia się tylko wygląd. Życie, zasięg i promień zostają, więc wynik meczu botów jest ten sam. Szeroki model jest niższy, żeby nie zasłaniał drogi.

### Nowe modele

Przy „Nowe” gracz podaje, ile modeli zrobić. Widzi koszt i to, czy starczy kredytów. Administrator płaci kredytami Tripo, gracz swoimi, a pole widzi tylko przy włączonym generatorze.

1. Serwer sprawdza kredyty przed startem agenta i drugi raz przy zgodzie na plan.
2. Agent opisuje nowe modele w pytaniu o plan (`new_models`). Zamówione zostają tylko te, które po zmianach gracza stoją w jakimś wierszu.
3. Zgoda (`POST /my-maps/{id}/messages` z `order` i `price`) pobiera całą kwotę i zleca modele. Podwójne kliknięcie nie płaci dwa razy.
4. Mapa powstaje od razu na modelach oficjalnych. Gdy wszystkie zlecenia się skończą, funkcja modeli wysyła zadanie `dress` do kolejki agenta, a `cgf-sim game --dress` zapisuje nową wersję bez pytania Claude.
5. Za nieudany model gracz dostaje kredyty z powrotem, a w mapie zostaje zwykły budynek.

Po zmianie trzeba wgrać obie funkcje: `provision-agent.py` i `provision-models.py --connect`.

Plan dalszych etapów: `docs/plan-modele-agenta.md`.

## Planszówki

Rodzaj `board`, na razie tylko dla administratora. W Studiu to kafelek „Nowa planszówka” i punkt wyjścia „Planszówka” w edytorze.

- Autor podaje opis, liczbę osób (1–4) i do 30 swoich obrazków 2D z zasobów. Worker zamienia je na PNG do 1024 px. Agent zna tylko ich nazwy, więc w opisie trzeba powiedzieć, co na nich jest.
- Agent szuka zasad w sieci narzędziem Claude API `web_search`, pokazuje plan i czeka na zgodę. Wyszukanie kosztuje około 1 centa i wlicza się do rachunku. Jeśli konto autora ma wyszukiwanie wyłączone, agent pracuje bez niego.
- Każda wersja ma od razu „Jak grać”: to zasady z `board.json`. Nie powstaje osobny tekst.
- Test w kliencie to rozpoczęta partia z komputerem. Klient zgłasza ją przez `POST /my-maps/:id/played` z hashem wersji. Bez tego nie można opublikować.
- Gry z ludźmi liczy osobny serwer z rekordu `SERVERS / player-tables`. Dopóki go nie ma, pokoju takiej gry nie da się uruchomić, a gra solo działa.
- Starszy klient nie widzi tych gier: lista map podaje je tylko przy `?boards=1`.

Wdrożenie, każdy krok po zgodzie właściciela: `infra/aws/provision-tables.py --connect-players`, agent (`provision-agent.py`), strona z API, na końcu klient.

## Koszt i czas

Każda mapa pokazuje koszt i czas generacji: osobno dla każdej wersji i łącznie dla całej rozmowy. Liczą się też nieudane próby, bo gracz za nie płaci. Suma obejmuje również odpowiedzi samym tekstem. Czas to praca agenta (model, składanie paczki, mecze bota), bez czekania na gracza i bez czekania w kolejce. Koszt pochodzi z cennika dostawcy i liczby tokenów, więc rachunek dostawcy może się trochę różnić.

Te dane są w rekordzie mapy, nie w paczce. Publikacja przenosi je na kartę mapy. Opublikowane mapy z autorem, kosztem i czasem widać na stronie głównej, na kanale, na stronie mapy i w kliencie. Formularz nowej mapy podaje koszt trzech ostatnich.

## Instrukcja „Jak grać”

Każda wersja mapy ma krótką instrukcję: cel, co robisz, sterowanie, koniec i rada. Agent pisze ją zaraz po wersji, jednym zapytaniem na kluczu autora (`cgf-sim howto`, około 0,03 USD). Bez niej mapy nie da się opublikować. Koszt jest w sumie mapy. Gdy tekst nie powstanie, „Ponów” pisze tylko jego, bez robienia mapy od nowa.

Szkic sprzed instrukcji ma przycisk „Napisz instrukcję”. Instrukcje oficjalnych map powstają w `/admin`, zakładka Mapy: agent pisze na kluczu administratora, administrator czyta, poprawia i zapisuje. Dopiero wtedy widzą je gracze. Tekst leży w rekordzie mapy (`how`, `howHash`), a `publish-official-maps.py` go zachowuje.

Wdrożenie: najpierw funkcja agenta, potem strona. Nowa ścieżka API: `POST /api/admin/maps/{id}/how`.

## Publikacja ze strony

Ekran mapy na `/my-maps` pokazuje cztery kroki: zapisana wersja, instrukcja, mecz próbny w CGFClient (Mapy graczy w menu, potem Testuj), publikacja. Przycisk publikacji włącza się po meczu próbnym tej wersji. Stamtąd można też zdjąć mapę z półki. Mapę zmienia się wiadomością do agenta, a każda poprawka to nowa wersja.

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

- Osobna funkcja Lambda, w której `apps/agent/worker.js` uruchamia `cgf-sim talk --step` z `tools/sim`. To ten sam kod, który działa lokalnie. Program jest spakowany razem z funkcją, bez kontenera.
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
| `GET /api/my-maps/{id}` | Stan, rozmowa, postęp, koszt i czas |
| `GET /api/my-maps/{id}/preview` | Pole gracza, wieże, potwory i fale obecnej wersji, do podglądu na stronie |
| `POST /api/my-maps/{id}/delete` | Usunięcie mapy z rozmową |
| `POST /api/my-maps/{id}/messages` | Uwaga do agenta, na przykład „daj trudniejsze fale”, albo ponowienie po błędzie |
| `POST /api/my-maps/{id}/test` | Prywatna mapa `{id}-test` z obecnej wersji. Pokój zakłada na niej tylko autor |
| `POST /api/my-maps/{id}/publish`, `/unpublish` | Publikacja i zdjęcie |
| `GET /api/maps?source=players` | Publiczna półka map graczy |
| `POST /api/maps/{id}/report` | Zgłoszenie mapy |

Z tej listy nie ma jeszcze `report`. Wejdzie w kroku 6.

Cudza mapa odpowiada 404, tak jak dziś `/api/resources`. Stare wersje klienta dalej widzą w `GET /api/maps` tylko mapy oficjalne.

Serwer zapisuje test sam, gdy autor zacznie mecz w pokoju na mapie `{id}-test`. Paczka testu leży w buckecie `packs` pod hashem, bo stamtąd pobiera ją klient. Adresu nie dostaje nikt poza autorem.

## Publikacja

Serwer sprawdza, czy autor zagrał obecną wersję, kopiuje paczkę do `packs` i dodaje rekord mapy z kosztem i czasem generacji. Walidator i mecz bota przeszły przy tworzeniu wersji, a szkicu w prywatnym buckecie nikt poza agentem nie zmienia. Hash liczy każdy klient po pobraniu. Nazwa ma do 40 znaków i jest podpisana nickiem autora. Najwyżej 3 publikacje dziennie na konto. Admin może zdjąć mapę w `/admin`.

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

Następny klient wychodzi raz, z trybem MOBA (gotowy na `main`), mapami graczy i połączeniem z serwerem meczu (`docs/serwer-meczu.md` w PR #66). MOBA 1v1 bez tego serwera ma około 0,4 s opóźnienia rozkazów.

## Ryzyka

| Ryzyko | Co robimy |
|--------|-----------|
| Wyciek klucza gracza | Zasady wyżej. Test, który szuka klucza w logach, odpowiedziach, kolejce i paczce |
| Gracz wyda więcej, niż chciał | Limit prób, widoczny koszt, rada o limicie u dostawcy |
| Obraźliwe nazwy i cudze marki | Zgłoszenia i zdejmowanie. Grafika tylko nasza, więc zostają nazwy |
| Mapa psuje mecz 1v1 | Paczka to dane w sztywnych granicach. Hash sprawdza każdy klient |
| Agent zajmuje limit Lambdy | Limit dwóch prób naraz, wniosek o większy limit konta |
