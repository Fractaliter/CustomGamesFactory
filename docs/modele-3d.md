# Modele 3D z opisu i kredyty

Decyzja właściciela z 23 grudnia 2026. Opis → model 3D z Tripo → zasoby właściciela → publikacja w fabryce. Najpierw dla administratora, na kluczu fabryki. Potem dla graczy, za kredyty.

Stan: generator jest wdrożony, a pierwsza prawdziwa postać z ruchami powstała 31 grudnia 2026 (105 kredytów Tripo). Tripo zrobiło w niej dwie postacie obok siebie, stąd zasada „Jedna postać” niżej.

## Krok 1. Administrator

```text
/admin → Klucze      klucz Tripo fabryki, zapis do Secrets Manager
/admin → Modele      opis, nazwa, szczegółowość
        v
kolejka SQS          funkcja customgamesfactory-models zleca zadanie i co 10 s pyta o postęp
        v
nasz prywatny bucket models/{sub}/{id}/model.glb i podgląd
        v
„Na półkę fabryki”   model widać w /resources u każdego zalogowanego. Można go zdjąć
```

| Zasada | Jak |
|--------|-----|
| Klucz | Panel tylko zapisuje. Odczytać może tylko funkcja modeli. Nie trafia do logów, kolejki ani bazy |
| Bez podwójnej opłaty | Zlecenie idzie raz, także gdy kolejka powtórzy zadanie. Ponowienie pyta o to samo zadanie, jeśli Tripo je przyjęło |
| Plik zostaje u nas | Tripo kasuje wyniki po 7 dniach |
| Rozmiar | Do 20 000 trójkątów (decyzja 7). Wybór: 5, 10 albo 20 tysięcy |
| Pobieranie | Podpisany link do bucketa, ważny 15 minut. Bucket nie jest publiczny |
| Limit | Najwyżej 3 modele naraz |
| Praca w tle | Model powstaje na serwerze, także po zamknięciu strony. Karta pokazuje postęp, czas i koszt, w trakcie i po zakończeniu |

API: `GET`, `POST /api/admin/models`, `POST /api/admin/models/check`, `GET /api/admin/models/{id}`, `POST /api/admin/models/{id}/retry|delete|publish|unpublish`, oraz `GET /api/models` z półką dla zalogowanych.

Rodzaj modelu (`kind`): postać, budynek, wieża albo przedmiot. Wybiera się go przed opisem, dopisuje się do zlecenia dla Tripo i decyduje o sekcji w `/resources`. Gotowemu modelowi można go zmienić na karcie, bez opłaty (`POST .../{id}/kind`). Modele sprzed rodzajów trafiają do przedmiotów, dopóki ktoś im go nie nada.

### Uruchomienie

Lokalnie, bez .NET i repo klienta. Adminem jest alicja, klucz wpisuje się w `/admin#keys`:

```text
node tools/local-agent/server.js --models --pretend   udawane Tripo, dowolny klucz
node tools/local-agent/server.js --models             prawdziwe Tripo, kosztuje kredyty
```

W AWS, w tej kolejności:

```text
python infra/aws/allow-account-scope.py          bez tego panel nie ustawi MFA, a gracz nie usunie konta
python infra/aws/provision-models.py --connect   kolejka, funkcja, prawa, trasy
merge do main                                    API i strona
```

Push na `main` nie wgrywa funkcji modeli. Po zmianie w `apps/models` albo `apps/api/models.js` trzeba uruchomić drugą komendę.

### Postacie z ruchami, tylko administrator

```text
opis → model → sprawdzenie → szkielet → stanie, chód, atak, śmierć → plik do gry
       40 kr.  bez opłat     25 kr.     10 kr. za ruch              u nas
```

Ruchy wybiera się przy zamówieniu postaci albo później przyciskiem na karcie gotowego modelu (`POST .../{id}/animate`, `attack`: `melee` albo `ranged`). Gracze tego nie widzą.

| Zasada | Jak |
|--------|-----|
| Bez podwójnej opłaty | Jedno zadanie w kolejce zleca jedną rzecz i zapisuje jej numer. Ponowienie zamawia tylko to, czego brakuje |
| Model nie przepada | Gdy coś pójdzie źle ze szkieletem albo ruchem, zwykły model zostaje gotowy, a karta mówi, co się stało |
| Tylko dwunożne | Tripo sprawdza to za darmo przed szkieletem. Do opisu dopisujemy: cała postać, ręce od ciała, bez broni |
| Każdy ruch osobno | Tripo przyjmuje też listę ruchów, ale nie opisuje, jak nazywa je w pliku. Cena jest ta sama |
| Jedna postać | Tripo dostaje też listę tego, czego nie chcemy: drugiej postaci, kopii, widoków z kilku stron. To zmniejsza ryzyko, ale go nie usuwa, więc przed zamówieniem ruchów warto obejrzeć model |
| Zgubiony krok | Krok, którego funkcja nie zaczęła przez minutę, strona wysyła jeszcze raz przy pytaniu o postęp, najwyżej 3 razy. Krok rozpoczęty nie jest powtarzany |
| Tripo zajęte | Zlecenie, którego nie przyjęło, idzie jeszcze raz po 10 s |

Plik do gry robi `apps/agent/model/figure.js`: jedna siatka do 15 000 trójkątów, jedna tekstura do 1024 px, bez kompresji, stopy na ziemi, przód w stronę +Z, ruchy `idle`, `run`, `attack`, `death`. Palce i kości pomocnicze znikają, a ich punkty przechodzą na dłoń. Z gotowych ruchów Tripo wycinamy ten sam kawałek co `tools/make-moba-models.py` w CGFClient. Gdy ruch ma inną długość niż zmierzony, zostaje cały.

Postaci nie da się jeszcze użyć w mapie. To etap 2 w `docs/plan-sprzedaz-i-postacie.md`.

## Krok 2. Kredyty

Portfel przedpłacony, tak jak w Tripo: gracz doładowuje, generowanie zdejmuje kredyty.

- **Księga, nie samo saldo.** Każdy ruch to osobny, niezmienny wpis: doładowanie, rezerwacja, pobranie, zwrot, korekta administratora. Saldo zmienia się w tej samej transakcji co wpis.
- **Opłata przy zleceniu.** Nieudany model oddaje kredyty. Gdy Tripo model zrobiło, a zawiodło pobranie pliku, ponowienie jest bezpłatne. Dwa kliknięcia naraz nie zejdą poniżej zera.
- **Doładowanie zapisuje tylko webhook operatora**, z podpisem i jednym wpisem na płatność. Powrót gracza na stronę niczego nie dolicza.
- **Operator:** propozycja to Stripe Checkout, płatność jednorazowa w PLN, z BLIK i kartą. Danych karty nie widzimy.
- **Cena:** z cennika Tripo model H3.5 ze zwykłą teksturą to 40 kredytów Tripo. Blog Tripo podaje 1 USD za 100 kredytów API, czyli około 0,40 USD za model, przed marżą, podatkiem i prowizją operatora. Panel zapisuje prawdziwy koszt każdego modelu, więc cenę ustalamy na liczbach.
- **Administrator** dodaje kredyty testowe i widzi księgę.

Gotowe w kodzie: historia, saldo, kredyty dodawane przez administratora (`/admin` → Kredyty), cena modelu i generowanie dla graczy w `/resources` za wyłącznikiem. Wyłącznik ma trzy położenia: wyłączone (domyślnie), tylko admin, wszyscy.

API: `GET`, `POST /api/admin/credits` (ustawienia), `GET`, `POST /api/admin/credits/{username}`, `GET`, `POST /api/my-models`, `GET /api/my-models/{id}`, `POST /api/my-models/{id}/retry|delete`.

Płatności są w kodzie i czekają na klucze: `docs/platnosci-stripe.md`. Właściciel ma już Stripe dla zrobpostep.pl. CGF dostaje osobne konto Stripe pod tym samym loginem: osobna nazwa na wyciągu, osobne klucze i webhooki, więc zdarzenia jednego projektu nie trafiają do drugiego. Przy prawdziwych płatnościach usunięcie konta gracza musi zostawiać dane potrzebne do księgowości.

### Do rozstrzygnięcia przed sprzedażą

| Sprawa | Dlaczego |
|--------|----------|
| Zgoda Tripo na odsprzedaż generowania | Według pomocy Tripo wyników nie wolno używać do usług konkurujących z ich produktami. Warunków API nie potwierdziliśmy. Potrzebna odpowiedź na piśmie |
| Sprzedawca, VAT, regulamin, zwroty niewykorzystanych kredytów | Pytanie do księgowego i prawnika. Zwłaszcza prawo odstąpienia przy treściach cyfrowych |
| Kto płaci za agenta map | Decyzja 19 mówi o kluczu gracza. Mapy za kredyty oznaczają nasz klucz i naszą marżę. Klucz gracza może zostać drugą opcją |
| Zgłoszenia i moderacja | Gracze będą publikować modele dla innych |

## Krok 3. Gracze

Generowanie dla graczy ma wyłącznik w `/admin`, domyślnie wyłączony. Dopóki administrator go nie włączy, na stronie nie ma po nim śladu, a API odmawia także przy wywołaniu z pominięciem strony. Do tego czasu generować może tylko administrator.

Zabezpieczenia kosztów: dzienny limit kredytów Tripo na wszystkich graczy razem (`/admin` → Kredyty graczy, domyślnie 1000), najwyżej 3 modele gracza naraz, zwrot za nieudany model i ostrzeżenie w przeglądzie panelu, gdy na koncie Tripo zabraknie kredytów. Opis z wulgarnym słowem nie przechodzi.

Ten sam ekran w `/resources`: opis, cena w kredytach, model w „Moje zasoby”, publikacja dla innych. Półka oficjalna i półka graczy są osobne. Publikujący zgadza się, że inni użyją modelu w swoich mapach.
