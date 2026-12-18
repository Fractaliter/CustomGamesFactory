# Wrzucenie grafiki i strony na domenę z domena.pl

Sama domena nie pokazuje obrazka. Potrzebny jest hosting WWW. W domena.pl najprostsza ścieżka to darmowy pakiet przy domenie albo zwykły hosting.

Pliki do wgrania są w folderze `site/`:

- `index.html`
- `logo-rock.jpg`
- `banner-rock.jpg`

## 1. Aktywuj hosting

1. Zaloguj się na [domeny.domena.pl](https://domeny.domena.pl).
2. Jeśli nie masz płatnego hostingu, włącz darmowy pakiet: po lewej **Darmowe konto e-mail, wizytówka oraz zarządzanie strefą**.
3. Zapisz login, który nada system. Hasło przyjdzie w procesie aktywacji albo w mailu.
4. Zaloguj się na [hosting.domena.pl](https://hosting.domena.pl) tym loginem.

Dokumentacja DNS: [Jak zarządzać rekordami DNS?](https://www.domena.pl/pomoc/domeny/jak-zarzadzac-rekordami-dns)

## 2. Podepnij domenę do hostingu

Jeśli domena i hosting są w domena.pl, domena zwykle jest już na pakiecie. Sprawdź w panelu hostingu, czy widać katalog z nazwą domeny.

Jeśli DNS jest gdzie indziej, ustaw rekordy **A** dla domeny głównej i `www` na IP hostingu. W panelu domena.pl strefę DNS edytuje się w [hosting.domena.pl](https://hosting.domena.pl) → **Delegacje** → wybór strefy. Dla domeny głównej pole nazwy zostaw puste.

Propagacja DNS może potrwać do 24 godzin.

## 3. Wgraj pliki przez FTP

Instrukcja domena.pl: [Jak mogę wgrać dane na serwer korzystając z FTP?](https://www.domena.pl/pomoc/hosting/jak-moge-wgrac-dane-na-serwer-korzystajac-z-ftp)

1. Zainstaluj [FileZilla Client](https://filezilla-project.org/).
2. Host: `ftp.twojadomena.pl` (wstaw swoją domenę).
3. Użytkownik i hasło: dane pakietu hostingowego.
4. Typ logowania: Normalny.
5. Po połączeniu wejdź w katalog o nazwie domeny.
6. Na domena.pl pliki strony idą do **głównego katalogu domeny**. Nie trzeba tworzyć `public_html`. Źródło: [struktura katalogów FTP](https://www.domena.pl/pomoc/hosting/jaka-jest-struktura-katalogoacutew-na-serwerze-ftp).
7. Wgraj zawartość `site/`, nie cały folder `site`. Na serwerze ma leżeć `index.html` bezpośrednio w katalogu domeny, obok `logo-rock.jpg` i `banner-rock.jpg`.

Jeśli na serwerze jest stary `index.html` z wizytówki, nadpisz go.

## 4. Sprawdź

Otwórz `https://twojadomena.pl` oraz `https://www.twojadomena.pl`.

Jeśli widzisz katalog plików albo pustą stronę, `index.html` nie leży w katalogu domeny.

## Sama grafika, bez strony

Wgraj `logo-rock.jpg` do katalogu domeny. Adres będzie:

`https://twojadomena.pl/logo-rock.jpg`

Przeglądarka pokaże wtedy sam plik. Żeby grafika była stroną główną, zostaw `index.html`.
