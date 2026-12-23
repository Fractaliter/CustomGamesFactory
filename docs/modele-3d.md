# Modele 3D z opisu i kredyty

Decyzja właściciela z 23 grudnia 2026. Opis → model 3D z Tripo → zasoby właściciela → publikacja w fabryce. Najpierw dla administratora, na kluczu fabryki. Potem dla graczy, za kredyty.

Stan: krok 1 gotowy w kodzie, sprawdzony lokalnie na udawanym Tripo. Z prawdziwym Tripo jeszcze nie działał.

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

API: `GET`, `POST /api/admin/models`, `POST /api/admin/models/check`, `GET /api/admin/models/{id}`, `POST /api/admin/models/{id}/retry|delete|publish|unpublish`, oraz `GET /api/models` z półką dla zalogowanych.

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

### Czego jeszcze nie ma

Model jest nieruchomą figurą. Szkielet, animacje i użycie modelu w mapie to osobny krok.

## Krok 2. Kredyty

Portfel przedpłacony, tak jak w Tripo: gracz doładowuje, generowanie zdejmuje kredyty.

- **Księga, nie samo saldo.** Każdy ruch to osobny, niezmienny wpis: doładowanie, rezerwacja, pobranie, zwrot, korekta administratora. Saldo zmienia się w tej samej transakcji co wpis.
- **Rezerwacja przed zleceniem.** Udany model pobiera kredyty, nieudany je oddaje. Dwa kliknięcia naraz nie zejdą poniżej zera.
- **Doładowanie zapisuje tylko webhook operatora**, z podpisem i jednym wpisem na płatność. Powrót gracza na stronę niczego nie dolicza.
- **Operator:** propozycja to Stripe Checkout, płatność jednorazowa w PLN, z BLIK i kartą. Danych karty nie widzimy.
- **Cena:** z cennika Tripo model H3.5 ze zwykłą teksturą to 40 kredytów Tripo. Blog Tripo podaje 1 USD za 100 kredytów API, czyli około 0,40 USD za model, przed marżą, podatkiem i prowizją operatora. Panel zapisuje prawdziwy koszt każdego modelu, więc cenę ustalamy na liczbach.
- **Administrator** dodaje kredyty testowe i widzi księgę.

Kolejność: księga i kredyty od administratora → generowanie dla graczy → płatności w trybie testowym → płatności na żywo.

### Do rozstrzygnięcia przed sprzedażą

| Sprawa | Dlaczego |
|--------|----------|
| Zgoda Tripo na odsprzedaż generowania | Według pomocy Tripo wyników nie wolno używać do usług konkurujących z ich produktami. Warunków API nie potwierdziliśmy. Potrzebna odpowiedź na piśmie |
| Sprzedawca, VAT, regulamin, zwroty niewykorzystanych kredytów | Pytanie do księgowego i prawnika. Zwłaszcza prawo odstąpienia przy treściach cyfrowych |
| Kto płaci za agenta map | Decyzja 19 mówi o kluczu gracza. Mapy za kredyty oznaczają nasz klucz i naszą marżę. Klucz gracza może zostać drugą opcją |
| Zgłoszenia i moderacja | Gracze będą publikować modele dla innych |

## Krok 3. Gracze

Generowanie dla graczy ma wyłącznik w `/admin`, domyślnie wyłączony. Dopóki administrator go nie włączy, na stronie nie ma po nim śladu, a API odmawia także przy wywołaniu z pominięciem strony. Do tego czasu generować może tylko administrator.

Ten sam ekran w `/resources`: opis, cena w kredytach, model w „Moje zasoby”, publikacja dla innych. Półka oficjalna i półka graczy są osobne. Publikujący zgadza się, że inni użyją modelu w swoich mapach.
