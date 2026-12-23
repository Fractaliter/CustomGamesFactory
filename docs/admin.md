# Panel admina

Pierwsza wersja warsztatu na `https://customgamesfactory.com/admin`. To nie jest drugi kanał Battle.net.

## Kto wchodzi

Tylko konto z grupy Cognito `admin` w puli `eu-central-1_NorRzV51K`. MFA TOTP jest obowiązkowe dla tej grupy. Pula zostawia MFA jako opcję dla graczy. API sprawdza grupę i MFA przy każdym wywołaniu `/api/admin/*`.

Pierwszego admina dopisuje się w Cognito, nie przez rejestrację na stronie. Konto bez MFA widzi konfigurację aplikacji, potem musi zalogować się ponownie.

## Co jest w środku

Menu: Przegląd, Użytkownicy, Mapy, Modele, Kredyty, Pokoje, Klucze, Dziennik.

- Użytkownicy: lista, blokada, grupy, wymuszenie MFA.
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
3. Jeśli MFA nie jest jeszcze włączone, dodaj sekret do aplikacji TOTP i potwierdź kod.
4. Wyloguj się i zaloguj ponownie, żeby sesja przeszła przez MFA.
