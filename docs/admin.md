# Panel admina

Pierwsza wersja warsztatu na `https://customgamesfactory.com/admin`. To nie jest drugi kanał Battle.net.

## Kto wchodzi

Tylko konto z grupy Cognito `admin` w puli `eu-central-1_NorRzV51K`. MFA TOTP jest obowiązkowe dla tej grupy. Pula zostawia MFA jako opcję dla graczy. API sprawdza grupę i MFA przy każdym wywołaniu `/api/admin/*`.

Admina dopisuje się tylko w konsoli Cognito. Panel i API nie nadają tej grupy, mogą ją tylko zdjąć. Teraz admin jest jeden i tak ma zostać. Konto bez MFA widzi zamiast panelu jego konfigurację.

## Co jest w środku

Menu: Przegląd, Użytkownicy, Mapy, Modele, Kredyty, Pokoje, Klucze, Dziennik.

- Użytkownicy: lista, blokada, zdjęcie grupy admin, wymuszenie MFA.
- Mapy: półka oficjalna. Zdjęcie z półki nie kasuje obiektu pod hashem.
- Modele: generowanie modelu 3D z opisu przez Tripo, podgląd, oficjalna półka. Zob. `docs/modele-3d.md`.
- Kredyty: saldo i historia gracza, dodawanie kredytów testowych, cena modelu, wyłącznik generowania dla graczy.
- Pokoje: lista i zamknięcie.
- Klucze: Tripo i agenci AI. Zapis idzie do Secrets Manager (`customgamesfactory/tripo`, `customgamesfactory/ai-agent`). Przeglądarka widzi tylko, czy klucz jest ustawiony, i może go zastąpić. Wartości nie wracają do strony, repo, `config.js`, logów ani DynamoDB.
- Dziennik: zapisy administratora.

## Czego nie ma w tej wersji

Płatności, kolejka akceptacji map społeczności, upload gracza, odczyt zapisanego klucza, edytor map, CGFClient, osobne hasło admina, drugi serwer, analityka.

## Logowanie administratora

1. Wejdź na `/admin`.
2. Zaloguj się kontem z grupy `admin`.
3. Jeśli MFA nie jest jeszcze włączone, zeskanuj kod QR aplikacją (na telefonie wystarczy link) i wpisz 6 cyfr. Panel otwiera się od razu.
4. Od następnego logowania Cognito pyta o kod z aplikacji.

Kod QR rysuje przeglądarka (`apps/web/vendor/qrcode`), a sekret nie wychodzi poza Cognito i tę stronę. Zgubiony telefon: w konsoli AWS wyłącz MFA dla konta, potem ustaw je tu od nowa.
