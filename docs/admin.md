# Panel admina

Pierwsza wersja warsztatu na `https://customgamesfactory.com/admin`. To nie jest drugi kanał Battle.net.

## Kto wchodzi

Tylko konto z grupy Cognito `admin` w puli `eu-central-1_NorRzV51K`. MFA TOTP jest obowiązkowe dla tej grupy. Pula zostawia MFA jako opcję dla graczy. API sprawdza grupę i MFA przy każdym wywołaniu `/api/admin/*`.

Admina dopisuje się tylko w konsoli Cognito. Panel i API nie nadają tej grupy, mogą ją tylko zdjąć. Teraz admin jest jeden i tak ma zostać. Konto bez MFA widzi zamiast panelu jego konfigurację.

## Co jest w środku

Zakładka **Admin** w menu strony pojawia się tylko grupie `admin`. To skrót, prawa sprawdza API.

- **Przegląd:** „Do zrobienia” (brakujące klucze, mapy bez instrukcji, reklamacje wpłat), liczby i ostatnie zmiany. Każda pozycja prowadzi do właściwej strony.
- **Gracze:** Konta (szukanie, blokada, zdjęcie grupy admin, wymuszenie MFA) i Pokoje.
- **Treści:** Oficjalne mapy, Instrukcje „Jak grać”, Modele 3D (`docs/modele-3d.md`). Zdjęcie mapy z półki nie kasuje jej plików.
- **Pieniądze:** Wpłaty i pakiety (`docs/platnosci-stripe.md`), Kredyty graczy.
- **System:** Klucze i usługi (Stripe, Tripo, agenci AI, Sentry), Zużycie AWS (`docs/koszty-aws.md`) i Dziennik. Klucz idzie do Secrets Manager i nie wraca do strony, repo, logów ani DynamoDB.

## Czego nie ma w tej wersji

Kolejka akceptacji map społeczności, upload gracza, osobne hasło admina.

## Logowanie administratora

1. Wejdź na `/admin`.
2. Zaloguj się kontem z grupy `admin`.
3. Jeśli MFA nie jest jeszcze włączone, zeskanuj kod QR aplikacją (na telefonie wystarczy link) i wpisz 6 cyfr. Panel otwiera się od razu.
4. Od następnego logowania Cognito pyta o kod z aplikacji.

Kod QR rysuje przeglądarka (`apps/web/vendor/qrcode`), a sekret nie wychodzi poza Cognito i tę stronę. Zgubiony telefon: w konsoli AWS wyłącz MFA dla konta, potem ustaw je tu od nowa.
