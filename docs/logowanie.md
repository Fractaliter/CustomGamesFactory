# Logowanie

Wdrożone 18 grudnia 2026, Europe/Warsaw. Pula, klient `web` i przyciski na stronie są. Stan: `infra/aws/auth-state.json`.

Konto gracza jest jedno dla strony i dla CGFClient. Hasła nie trzymamy u siebie. Logowanie robi Amazon Cognito w `eu-central-1`, w tym samym koncie co landing i paczki.

## Dlaczego Cognito

Strona jest statyczna: S3 i CloudFront, bez serwera, który mógłby schować sekret. Gracz jest klientem publicznym. Do tego pasuje Cognito User Pool i przepływ OAuth **authorization code z PKCE**.

Inne usługi AWS są do czego innego:

| Usługa | Do czego | U nas |
|--------|----------|--------|
| Cognito User Pool | Kim jest człowiek, hasło, mail, token | Tak, to jest logowanie |
| Cognito Identity Pool | Krótkotrwałe klucze AWS dla zalogowanego | Później, dopiero przy wgrywaniu pliku prosto do S3 |
| IAM Identity Center | Pracownicy firmy | Nie. To nie są gracze |
| Własna tabela haseł | — | Nie |

Źródła AWS, sprawdzone 18 grudnia 2026: [PKCE w Cognito](https://docs.aws.amazon.com/cognito/latest/developerguide/using-pkce-in-authorization-code.html), [endpoint authorize](https://docs.aws.amazon.com/cognito/latest/developerguide/authorization-endpoint.html).

## Co widzi gracz

Na landingu są „Zaloguj” i „Zarejestruj”. Oba prowadzą na polską stronę `/logowanie`, a z niej do Cognito. Logowanie otwiera `/oauth2/authorize`, rejestracja otwiera `/signup`. Obie ścieżki to managed login Cognito, nie formularz hasła w naszym HTML. Cognito pyta o e-mail i hasło, potwierdza adres, daje odzyskanie hasła. Po sukcesie wraca na `https://customgamesfactory.com/callback`. Strona pokazuje adres e-mail, nick gracza, „Wyloguj” i „Usuń konto”. Nick zapisuje API w tabeli lobby. Zajęty nick dostaje odmowę. `www` przekierowuje na apex, żeby sesja miała jeden host.

Hasło nie przechodzi przez `index.html`. Nasz JavaScript nie ma client secret. To jest klient publiczny: przeglądarka nie umie sekretu schować.

## Przepływ

```text
landing
  losuje code_verifier, liczy code_challenge = SHA-256
  zapamiętuje verifier i state w sessionStorage
  otwiera
  https://<domena-cognito>/oauth2/authorize
    ?response_type=code
    &client_id=...
    &redirect_uri=https://customgamesfactory.com/callback
    &scope=openid email profile aws.cognito.signin.user.admin
    &code_challenge=...
    &code_challenge_method=S256
    &state=...
        |
        v
Cognito managed login
        |
        v
https://customgamesfactory.com/callback?code=...&state=...
  sprawdza state
  wymienia code + code_verifier na tokeny
  POST /oauth2/token
        |
        v
id token, access token, refresh token
```

`state` jest losowy i wraca z Cognito. Inny `state` niż ten, który wysłaliśmy, znaczy że powrót jest obcy. Wtedy tokenów nie bierzemy.

PKCE: kto podsłucha sam `code` z adresu, nie wymieni go na tokeny, bo nie ma `code_verifier`.

Token dostępu jest krótki. Odświeżenie jest osobnym tokenem. Na start trzymamy je w `sessionStorage`: znikają z zamknięciem karty. `localStorage` zostawiamy, dopóki nie ma powodu trzymać sesji tygodniami. Implicit flow (`response_type=token`) odrzucamy. Token nie może leżeć w hashu adresu.

Wylogowanie to przekierowanie na endpoint logout Cognito i skasowanie schowka. Adres powrotu po wylogowaniu też musi być wpisany w kliencie aplikacji.

## Jedna pula, dwa klienty

Pula użytkowników jest jedna. Klienci aplikacji są osobni, oba publiczne, oba z PKCE:

| Klient | Kto | Callback |
|--------|-----|----------|
| `web` | landing | `https://customgamesfactory.com/callback`, plus `http://localhost:8088/callback` do testu w Dockerze |
| `game` | CGFClient | `http://127.0.0.1:17890/callback`, `http://localhost:17890/callback`, `http://127.0.0.1:8088/callback` i `http://localhost:8088/callback` |

Ten sam człowiek, ten sam `sub` w tokenie. Strona i gra nie mają osobnych kont. Po zalogowaniu na stronie przycisk uruchamia CGFClient. Klient nie dostaje tokenów strony: robi własne PKCE klientem `game` z `prompt=none`, korzystając z sesji managed login. Token nie wchodzi do `cgfclient://`.

Kolejność startu: telefon dostaje komunikat i nie startuje gry. Na Windows brak klienta pokazuje pobranie z `/download`. Starsza wersja klienta musi się zaktualizować przed pokojem. Strona pokazuje podgląd listy gier, map i czatu. Utworzenie, dołączenie, gotowość i start są w CGFClient.

Access token przyda się, gdy powstanie API. API Gateway sprawdzi go jako JWT wystawione przez tę pulę. Do tego czasu token tylko mówi stronie, jakiego e-maila pokazać.

Identity Pool nie jest częścią przycisku „Zaloguj”. Dojdzie, gdy zalogowany autor ma dostać krótki dostęp do wrzucenia pliku na S3, bez stałych kluczy AWS w grze.

## Zasady puli na start

- Region: `eu-central-1`.
- Login: e-mail. Adres trzeba potwierdzić, zanim konto jest aktywne.
- Hasło: polityka Cognito, nie własny regulator.
- MFA: włączone jako opcja (aplikacja TOTP), nie jako obowiązek dla każdego gracza. Grupa `admin` wymaga MFA.
- Grupy: gracze nie dostają grupy przy rejestracji. `admin` otwiera `/admin`. `author` jest na później.
- Google: kod gotowy, jeszcze niewłączony dla graczy. Apple później. Oba jako dostawca w tej samej puli, nie jako osobny system kont.
- Ochrona adaptacyjna Cognito (nietypowe logowania): warta włączenia, gdy pojawią się prawdziwi użytkownicy. Nie blokuje postawienia przycisku.

## Czego strona nie robi

- Nie zakłada konta IAM dla gracza.
- Nie trzyma haseł i nie wysyła ich do naszego API.
- Nie wymaga logowania, żeby obejrzeć landing.
- Nie wpuszcza do lobby samym faktem, że ktoś jest zalogowany. Lobby i paczki mają własny kontrakt. Konto jest tożsamością, nie biletem do meczu.

## Co już stoi

1. Pula `customgamesfactory`, klient `web` i klient `game` w `eu-central-1`, oba bez client secret. Authorizer HTTP API `xapjwarex1` przyjmuje token obu klientów.
2. Domena managed login `https://customgamesfactory.auth.eu-central-1.amazoncognito.com`.
3. Przyciski na landingu, `/callback`, `/account`, `/resources`, `/editor`, uruchomienie CGFClient, wylogowanie i usunięcie konta.
4. Lokalny test: `docker compose up --build`, potem `http://localhost:8088`.
5. Push na `main` wgrywa `apps/web` na S3, zostawia prefiksy `download/` i `pobierz/`, pobiera instalator z `pobierz/` i wgrywa go do `download/`, publikuje `/download/client.json` oraz stare nazwy `klient.json`, i czyści cache CloudFront. Instalator wgrywa `infra/aws/publish-client.ps1` pod `/download/`. Stare adresy `/pobierz/` i `klient.json` przekierowują na `/download/` i `/download/client.json`.
6. Klient `game` wraca na lokalne porty CGFClient: 17890, a gdy ten jest zajęty, 8088.

## Co zostaje

1. Identity Pool przy uploadzie pliku prosto do S3.
2. Panel `/admin` jest opisany w `docs/admin.md`.
3. Logowanie przez Google i Apple, na stronie i w grze, w tej samej puli Cognito. Google czeka na próbę i włączenie, Apple na członkostwo. Konta na ten sam e-mail łączy `apps/api/signup.js`.
4. Wygląd ekranu logowania i rejestracji. Dziś to domyślny, jasny ekran Cognito po angielsku. Ma pasować do strony i być po polsku, o ile Cognito na to pozwala.

Plan punktów 3 i 4: `docs/plan-logowania.md`.
