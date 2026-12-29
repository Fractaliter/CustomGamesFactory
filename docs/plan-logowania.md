# Plan: logowanie Google i Apple oraz polski ekran logowania

26 grudnia 2026. Etap 1 działa od 2026-12-26, reszta to plan. Właściciel zgodził się na wszystkie cztery decyzje. Dzisiejsze logowanie: `docs/logowanie.md`.

## Cel

Gracz widzi polski ekran w stylu strony i wchodzi jednym kliknięciem przez Google albo Apple, albo e-mailem jak dziś. Konto jest jedno, na stronie i w grze.

## Co zobaczy gracz

Nowa strona `/logowanie`, po polsku, w naszym wyglądzie:

1. „Wejdź przez Google”
2. „Wejdź przez Apple”
3. „Wejdź e-mailem” i „Załóż konto e-mailem”

Dwa pierwsze przyciski prowadzą od razu do Google albo Apple, z pominięciem ekranu Amazonu. Pod nimi są odnośniki do regulaminu i polityki prywatności.

E-mail i hasło nadal wpisuje się na ekranie Amazon Cognito. Dostanie on nasze kolory, tło i logo, ale teksty zostaną po angielsku: Cognito nie ma polskiego i nie pozwala zmienić tekstów. Wiadomości z kodem możemy wysyłać po polsku.

Własny polski formularz hasła odradzam. Bez ekranu Cognito nie powstaje wspólna sesja, a dzięki niej gra uruchomiona ze strony loguje się sama. Trzeba by też samemu zrobić kody, odzyskiwanie hasła i MFA.

## Jedno konto na jeden e-mail

Cognito samo nie łączy kont, więc ktoś z kontem na e-mail dostałby przez Google drugie, puste. Łączy je mała funkcja uruchamiana przy pierwszym wejściu:

| Sytuacja | Co się dzieje |
|----------|---------------|
| Nowy e-mail | Powstaje konto |
| Jest potwierdzone konto na ten e-mail, a Google albo Apple też go potwierdza | Wejście dołącza do tego konta. Nick, mapy i kredyty zostają |
| Jest konto, ale niepotwierdzone | Nie łączymy. Inaczej ktoś mógłby wcześniej założyć konto na cudzy adres i dostać się do niego później |
| Konto powstało przez Google, a ktoś zakłada konto z hasłem na ten sam e-mail | Odmowa z podpowiedzią, żeby wejść przez Google |
| Konto administratora | Nigdy nie łączymy, patrz niżej |
| Apple z ukrytym e-mailem | Osobne konto, bo prawdziwego adresu nie znamy. Ekran o tym uprzedza |

**Administrator** loguje się tylko hasłem i kodem z aplikacji. Cognito nie pyta o drugi składnik przy wejściu przez Google albo Apple, a panel sprawdza tylko, czy MFA jest włączone na koncie. Połączone konto wchodziłoby więc do panelu bez kodu.

## Własny adres logowania

Strona i gra używają `auth.customgamesfactory.com`. Dawny adres `customgamesfactory.auth.eu-central-1.amazoncognito.com` działa dalej dla starszych wersji gry. Google sprawdza, czy domeny należą do nas, zanim pokaże naszą nazwę i logo. Domeny Amazonu nie potwierdzimy.

Stary adres może działać obok nowego, więc obecne wersje gry nadal się zalogują. Sesja jest jednak osobna dla każdego adresu: gra uruchomiona ze strony poprosi o ponowne logowanie, dopóki sama nie przejdzie na nowy. Dlatego strona przechodzi na nowy adres razem z nową wersją gry.

## Etapy

### 1. Wygląd i nowy adres

- Certyfikat, wpis DNS i nowy adres w Cognito, obok starego.
- Ekran Cognito w naszych kolorach, wiadomości z kodem po polsku.
- Strona `/logowanie`, na razie z samym e-mailem.

Ten etap nie wymaga niczego od właściciela. Strona nadal używa starego adresu.

Wdrożenie: `python infra/aws/provision-login.py` pokazuje, co się zmieni, i niczego nie rusza. `--look`, `--mail` i `--domain` robią po jednej rzeczy, a wcześniejsze ustawienia wyglądu i puli zapisują w `infra/aws/.tmp-login`. Kolory leżą w `infra/aws/login/look.json`, obrazki obok. Potem merge strony.

Powrót do dawnego wyglądu: `aws cognito-idp update-managed-login-branding --use-cognito-provided-values` z numerem stylu z zapisanego pliku.

### 2. Google

- Dostawca Google w puli i w obu klientach (`web`, `game`), funkcja łącząca konta, przycisk na stronie.
- Dopisanie Google do polityki prywatności w tej samej zmianie.
- Potwierdzenie marki w Google, żeby gracz widział naszą nazwę i logo.

**Stan 29 grudnia 2026:** włączone dla graczy, po próbie na testowej puli `customgamesfactory-login-trial`. Funkcja łącząca konta: `customgamesfactory-signup` (`apps/api/signup.js`). Domena potwierdzona wpisem TXT, weryfikacja marki w Google jeszcze trwa. Do sprawdzenia: wejście przez Google, gdy na ten sam e-mail jest niedokończona rejestracja.

Próba:

1. W Google dodać adres powrotu `https://cgf-login-trial.auth.eu-central-1.amazoncognito.com/oauth2/idpresponse`.
2. `python infra/aws/provision-google.py --trial --key`, potem wskazać plik JSON z Google. Klucz trafia prosto do Cognito, skrypt go nie wypisuje ani nie zapisuje.
3. Lokalna strona z testową pulą: `CGF_LOGIN=infra/aws/.tmp-login/trial.json PORT=8096 node tools/local-agent/server.js --pretend`, adres `http://localhost:8096/logowanie`.
4. Sprawdzić: nowe konto, konto z hasłem na ten sam e-mail, ponowne wejście, odzyskanie hasła po połączeniu, usunięcie konta.
5. Po próbach `python infra/aws/provision-google.py --trial --delete`.

Nowy klucz: `--live --key`. Wyłączenie przycisku: `google: false`. Po `--live` ekran Cognito sam pokazuje Google, także w obecnej wersji gry. Gra nie ponawia jednak wejścia po połączeniu kont, więc za pierwszym razem gracz musi kliknąć jeszcze raz.

### 3. Nowa wersja gry

- Gra używa nowego adresu, a przycisk w menu otwiera ten sam wybór: Google, Apple, e-mail.
- Strona przechodzi na nowy adres w dniu wydania. Najlepiej dołączyć to do najbliższej wersji klienta.

### 4. Apple

- To samo co przy Google. Wejście Apple nie jest dziś wymagane, bo nie mamy gry w App Store.

## Co przygotowuje właściciel

Kluczy nie wysyłamy na czacie. Skrypt zapyta o nie w oknie na komputerze właściciela, nie pokaże ich i przekaże prosto do Cognito.

**Google, bez opłat:**

1. Projekt w Google Cloud Console i ekran zgody: nazwa Custom Games Factory, e-mail kontaktowy, logo, strona główna, `/privacy`, `/terms`.
2. Zakresy tylko `openid`, `email` i `profile`.
3. Klient OAuth typu „aplikacja internetowa” z adresem powrotu `https://auth.customgamesfactory.com/oauth2/idpresponse`. Na czas przejścia także `https://customgamesfactory.auth.eu-central-1.amazoncognito.com/oauth2/idpresponse`.
4. Potwierdzenie domeny w Google Search Console. Wpis DNS dodamy my.
5. Przełączenie aplikacji z testowej na produkcyjną.

**Apple, 99 USD rocznie:**

1. Członkostwo w Apple Developer Program na prawdziwe imię i nazwisko, z włączonym logowaniem dwuskładnikowym i własną kartą.
2. App ID z „Sign in with Apple” i Services ID z tymi samymi adresami powrotu.
3. Klucz `.p8`. Da się go pobrać tylko raz. Do tego Team ID i Key ID.

## Koszty

Pierwsze 10 000 aktywnych osób w miesiącu jest bez opłat, razem z wejściami przez Google i Apple. Potem 0,015 USD za osobę. Dochodzi Apple, 99 USD rocznie.

## Ryzyka i co sprawdzić

| Ryzyko | Co robimy |
|--------|-----------|
| Pierwsze wejście po połączeniu kont może skończyć się błędem „Already found an entry”, drugie już działa | Strona ponawia raz sama. Gra dostaje to samo w etapie 3 |
| Zmiana ustawień puli albo klienta w AWS kasuje pola, których się nie poda | Skrypt najpierw czyta całość i odsyła ją z jedną zmianą. Kopia ustawień przed startem |
| Po wejściu przez Google e-mail na połączonym koncie może przestać być potwierdzony, a to psuje odzyskiwanie hasła | Przekazujemy też pole o potwierdzeniu e-maila, próba na koncie testowym |
| Uruchomienie gry ze strony i usunięcie konta u osoby z Google | Próba przed włączeniem dla wszystkich |
| Zwykła wysyłka Cognito ma limit 50 wiadomości dziennie | Wystarczy na start. Przed większą promocją własna wysyłka |
| Wiadomości do ukrytych adresów Apple giną, gdy domeny nadawcy nie ma u Apple | Zgłaszamy domenę w etapie 4 |

Próby robimy na osobnej, testowej puli, żeby nie ryzykować prawdziwych kont.

## Decyzje właściciela (26 grudnia 2026: zgoda na wszystkie)

1. **Ekran:** polski wybór na naszej stronie, a hasło na ekranie Cognito po angielsku.
2. **Kolejność:** najpierw Google, Apple po wykupieniu członkostwa.
3. **Ten sam e-mail:** łączymy automatycznie, poza administratorem.
4. **Adres:** `auth.customgamesfactory.com`.

## Źródła

Sprawdzone 26 grudnia 2026: [języki ekranu Cognito](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-managed-login.html), [łączenie kont](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-identity-federation-consolidate-users.html), [MFA](https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-settings-mfa.html), [własny adres](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-add-custom-domain.html), [Apple w Cognito](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-social-idp-apple.html), [cennik Cognito](https://aws.amazon.com/cognito/pricing), [marka w Google](https://developers.google.com/identity/verification/authentication-verification), [Apple Developer Program](https://developer.apple.com/programs/enroll/), [błąd pierwszego wejścia, zgłoszenie użytkownika](https://repost.aws/questions/QUgWVkIodQS1W3Yj8MYjInbA/cognito-auth-flow-fails-with-already-found-an-entry-for-username-username).
