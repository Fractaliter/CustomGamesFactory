# Dostęp do AWS z lokalnej maszyny

Stan na 22 grudnia 2026, Europe/Warsaw. Konto `000475613569`, region `eu-central-1`.

## Dwie drogi do AWS

| Kto | Jak się loguje | Co robi |
|-----|----------------|---------|
| GitHub Actions (`.github/workflows/deploy.yml`) | Rola `customgamesfactory-github-deploy` przez OIDC. Bez kluczy w repo i w sekretach GitHub | Push na `main`: wgrywa `apps/web` do S3, manifest klienta, unieważnia CloudFront, podmienia kod Lambdy `customgamesfactory-lobby` |
| Człowiek albo agent na tym komputerze | AWS CLI v2 (`aws`), profil `default` z `~/.aws/credentials` | Skrypty z `infra/aws/`: stawianie zasobów, publikacja paczek map i instalatora, odczyt stanu |

Strona i API działają bez serwerów: S3, CloudFront, Lambda, DynamoDB, Cognito. **Nie ma maszyny, na którą trzeba wchodzić przez SSH.** Klucz `~/.ssh/zrobpostep-prod.pem` należy do serwera EC2 innego projektu (zrobpostep). AWS CLI nie używa SSH ani tego klucza.

## Jak to działa dziś

- `aws` jest w `C:\Program Files\Amazon\AWSCLIV2`.
- `~/.aws/config` ma `[default]` z `region = eu-central-1`.
- `~/.aws/credentials` ma stały klucz dostępu użytkownika IAM `zrobpostep-cli`, aktywny od 9 lutego 2026.
- `zrobpostep-cli` ma politykę `AdministratorAccess` i nie ma MFA. Tego samego użytkownika używa projekt zrobpostep.
- Skrypty w `infra/aws/` wołają `aws` bez `--profile`, więc biorą profil `default`.

Sprawdzenie, kim jesteś:

```text
aws sts get-caller-identity
```

Wynik powinien pokazać konto `000475613569`.

## Ryzyko obecnego ustawienia

Jeden stały klucz z pełnym dostępem do konta leży w pliku na dysku. Kto go skopiuje, ma całe konto: obie strony, Cognito z kontami graczy, rachunek. Klucz nie wygasa, a do jego użycia nie potrzeba MFA. Każdy agent uruchomiony na tej maszynie ma ten sam dostęp co Ty.

## Docelowo

Logowanie krótkotrwałymi poświadczeniami przez IAM Identity Center (SSO), z MFA, na osobnym profilu `cgf`. Stały klucz wyłączony.

### Jednorazowo, w konsoli AWS

1. Włącz IAM Identity Center w `eu-central-1`. Źródło tożsamości: katalog Identity Center.
2. Dodaj siebie jako użytkownika i włącz MFA (aplikacja TOTP albo klucz sprzętowy).
3. Utwórz dwa zestawy uprawnień:
   - `CGFReadOnly`: `ReadOnlyAccess`. Do codziennego podglądu stanu i do pracy agentów.
   - `CGFAdmin`: `AdministratorAccess`, sesja do 1 godziny. Do publikacji i zmian w infrastrukturze.
4. Przypisz siebie do konta `000475613569` z oboma zestawami.

### Na tym komputerze

```text
aws configure sso --profile cgf
```

Podaj adres startowy portalu Identity Center, region `eu-central-1`, wybierz konto i `CGFReadOnly`. Powtórz dla `cgf-admin` z `CGFAdmin`.

Codziennie:

```text
aws sso login --profile cgf
aws sts get-caller-identity --profile cgf
```

Przeglądarka pyta o hasło i MFA. Sesja wygasa sama.

Skrypty `infra/aws/` biorą profil ze zmiennej środowiskowej, bez zmian w kodzie:

```text
$env:AWS_PROFILE = "cgf-admin"     # PowerShell
export AWS_PROFILE=cgf-admin       # Git Bash
```

### Po przejściu

1. Sprawdź, że `aws sts get-caller-identity --profile cgf-admin` działa i skrypt publikacji przechodzi na tym profilu.
2. Wyłącz klucz `zrobpostep-cli` w IAM (Deactivate, nie Delete). Po tygodniu bez problemów usuń go.
3. Usuń sekcję `[default]` z `~/.aws/credentials`.
4. Jeśli projekt zrobpostep potrzebuje własnego dostępu, daje mu się osobny profil i osobny zestaw uprawnień, nie wspólny klucz.

Na czas przejścia, jeśli stały klucz ma jeszcze zostać: dodaj użytkownikowi `zrobpostep-cli` MFA i zmień klucz na nowy.

## Zasady dla agentów (Claude, Cursor)

- Odczyt bez pytania: `sts get-caller-identity`, `describe-*`, `list-*`, `get-*`, `s3 ls`, `dynamodb query/get-item` na tabeli lobby, `curl` na publiczne adresy.
- Zapis tylko na wyraźną prośbę, z nazwaną akcją: `publish-official-maps.py`, `publish-client.ps1`, `publish-android.ps1`, `provision-*.ps1`, `provision-lobby.py`, `deploy-static.ps1`, każde `s3 cp/sync/rm`, `dynamodb put-item/delete-item`, `lambda update-*`, `cloudfront create-invalidation`.
- Nigdy: odczyt i wypisywanie `~/.aws/credentials`, wartości sekretów z Secrets Manager (`customgamesfactory/tripo`, `customgamesfactory/ai-agent`), tworzenie kluczy IAM.
- Po przejściu na SSO agent pracuje na profilu `cgf` (tylko odczyt). Do publikacji człowiek loguje `cgf-admin` i daje zgodę na konkretną komendę.

## Co robi który skrypt

| Skrypt | Dotyka |
|--------|--------|
| `deploy-static.ps1` | Tworzy prywatne buckety (strona, uploady, paczki) i dystrybucje CloudFront |
| `deploy-web.sh` | `s3 sync` strony i unieważnienie CloudFront. To samo robi CI po pushu na `main` |
| `provision-edge.ps1`, `update-cloudfront.py`, `edge/viewer-request.js` | Funkcja CloudFront: `www` na apex, ścieżki aplikacji na `index.html` |
| `provision-auth.ps1` | Pula Cognito, klienci `web` i `game`, domena logowania |
| `provision-lobby.py` | HTTP API z authorizerem JWT, Lambda `customgamesfactory-lobby`, tabela `customgamesfactory-lobby`, trasa `/api/*` w CloudFront |
| `provision-github-oidc.ps1` | Dostawca OIDC GitHub i rola deploy |
| `publish-official-maps.py` | Bucket paczek pod hashem, rekordy map w DynamoDB |
| `publish-client.ps1` | Instalator CGFClient w S3 strony |
| `publish-android.ps1` | Plik APK w S3 strony |

Stan zasobów zapisany przez skrypty: `infra/aws/*-state.json`. To identyfikatory, nie sekrety.
