# Jak zbudować i opublikować klienta

Komendy wpisuj w PowerShell, po jednej linii. Opis dotyczy komputera, na którym są oba repozytoria.

| Repozytorium | Folder |
|---|---|
| Klient (Unity) | `C:\Projects\CGFClient\headless-sim` |
| Strona i API | `C:\Projects\CustomGamesFactory` |

## Zanim zaczniesz

- Zamknij w Unity projekt z folderu klienta. Unity nie zbuduje projektu, który jest otwarty.
- Sprawdź dostęp do AWS: `aws sts get-caller-identity`. Ma się pokazać konto `000475613569`.
- Potrzebne są Unity 6000.6.9f1 z modułem Android i Inno Setup 6.

## Kolejność przy 1.0

1. Strona i API (scalenie PR), a w API Gateway nowa trasa `POST /api/errors` z `infra/aws/provision-lobby.py`.
2. Klient według kroków niżej.
3. Oficjalne mapy ze skryptami: `python infra/aws/publish-official-maps.py --only two-camps two-camps-2v2 tower-defense tower-defense-2v2 rts rts-2v2 moba moba-2v2 siege`. Bez `--only` ta komenda pomija te mapy i czyści kanał. Klient 0.9.9 ich nie otworzy, więc nigdy przed krokiem 2.
4. Na końcu agent (`infra/aws/provision-agent.py`), bo jego nowe mapy wymagają klienta 1.0.

Przy 1.3 kolejność jest ta sama: strona, klient, mapy (`two-camps`, `two-camps-2v2`, `tower-defense`, `tower-defense-2v2`, `moba`, `moba-2v2`, `siege`), na końcu agent. Te mapy mają piątą bohaterkę i ulepszenia budynków, więc starszy klient ich nie otworzy.

Przy 1.4: serwery stołów (`provision-tables.py --connect-players`), strona razem z klientem, na końcu agent (`provision-agent.py --connect`, dodaje też trasę `POST /my-maps/{id}/played`). Map nie trzeba publikować.

Od 1.0 zasady wszystkich oficjalnych trybów są w skryptach. Zmiana zasad to krok 3 bez nowego klienta. Numer ma zawsze trzy części, więc 1.0 to `1.0.0`.

## Krok 1. Podnieś numer wersji

W repo klienta wpisz ten sam nowy numer, na przykład `0.9.1`, w czterech miejscach:

1. `VERSION.txt`
2. `ProjectSettings/ProjectSettings.asset`, pole `bundleVersion`
3. `tools/installer/CGFClient.iss`, `MyAppVersion`
4. `Assets/Scripts/Cgf/ClientVersion.cs`, `Fallback`

## Krok 2. Zbuduj

Windows:

```powershell
powershell -ExecutionPolicy Bypass -File C:\Projects\CGFClient\headless-sim\tools\make-installer.ps1
```

Wynik: `C:\Projects\CGFClient\headless-sim\Builds\CGFClient-Setup.exe`

Android:

```powershell
powershell -ExecutionPolicy Bypass -File C:\Projects\CGFClient\headless-sim\tools\make-apk.ps1
```

Wynik: `C:\Projects\CGFClient\headless-sim\Builds\CGF-Android.apk`

Skrypt dla Windows sam uruchamia grę na 20 sekund i przerywa, gdy gra zgłasza błąd albo brakuje ustawień grafiki PC. Nie zamykaj wtedy okna gry.

Buduj jedno po drugim, nie naraz. Zainstaluj plik u siebie i sprawdź, czy gra się uruchamia, zanim pójdziesz dalej.

## Krok 3. Przygotuj stronę

W repo strony utwórz gałąź i wpisz nowy numer:

```powershell
cd C:\Projects\CustomGamesFactory
git checkout main
git pull
git checkout -b cursor/client-0.9.1
```

1. `downloads/client.json`: `required` i numer w `installer`
2. `apps/api/index.js`: `CLIENT_REQUIRED_FALLBACK` i `INSTALLER_URL`

## Krok 4. Wgraj pliki

**Uwaga:** komenda dla Windows od razu publikuje nową wersję. Od tej chwili stary klient na Windows prosi o aktualizację.

Android (najpierw, bo sam plik niczego jeszcze nie zmienia u graczy):

```powershell
.\infra\aws\publish-android.ps1 -Apk C:\Projects\CGFClient\headless-sim\Builds\CGF-Android.apk -Version 0.9.1
```

Windows:

```powershell
.\infra\aws\publish-client.ps1 -Installer C:\Projects\CGFClient\headless-sim\Builds\CGFClient-Setup.exe
```

Na końcu komenda dla Windows wypisze `published 0.9.1 <sha256> <rozmiar>`. Przepisz te dwie wartości do `sha256` i `size` na górze `downloads/client.json`. Wpis `android` uzupełnia się sam.

Jeśli PowerShell blokuje skrypty, wpisz wcześniej w tym samym oknie: `Set-ExecutionPolicy -Scope Process Bypass`

## Krok 5. Scal zmiany strony

```powershell
git add downloads/client.json apps/api/index.js
git commit -m "Release client 0.9.1."
git push -u origin cursor/client-0.9.1
gh pr create --fill
gh pr checks --watch
gh pr merge --merge
```

Wdrożenie trwa około 3 minut. Dopiero po nim strona daje nowy APK, a telefony proszą o aktualizację.

## Krok 5a. Apple

iPhone, iPad i Mac mają w `downloads/client.json` własny numer: `apple.version`. Zmień go dopiero wtedy, gdy nowa wersja jest już do pobrania w App Store na iPhone'a **i** na Maca. Wcześniej gracze nie mieliby skąd jej wziąć. Skrypty wydania dla Windows i Androida nie ruszają tego wpisu.

Dopóki `apple.version` jest niższe niż `required`, gracz ze starszą wersją z App Store wchodzi tylko do pokoi założonych w tej samej wersji. Inne odrzuca API, bo mecz liczony przez różne wersje by się rozjechał.

Ta różnica nie pomaga, gdy razem z klientem zmieniają się oficjalne mapy, których stara wersja nie umie otworzyć albo pokazać. Wtedy najpierw poczekaj na zgodę Apple, a potem wydaj wszystko naraz.

## Krok 6. Sprawdź

- `https://customgamesfactory.com/download/client.json` pokazuje nowe numery w `required` i `android.version`.
- `https://customgamesfactory.com/download` pobiera nowy plik na komputerze i na telefonie.

## O czym pamiętać

- **Wydawaj Windows i Androida razem.** API sprawdza jeden numer (`required`) dla obu. Apple ma swój, zob. krok 5a. Jeśli podniesiesz go tylko dla Windows, telefony nie wejdą do pokoi.
- **APK buduj zawsze na tym samym komputerze.** Podpis pliku pochodzi z tego komputera. APK z innym podpisem nie zainstaluje się na starej grze, trzeba ją najpierw odinstalować.
- **Mapy, serwer meczów i agent mają osobne komendy.** Zob. `docs/serwer-meczu.md` i `docs/mapy-graczy.md`.

## Gdy coś nie działa

| Objaw | Co zrobić |
|---|---|
| „Budowa Unity nie powiodła się” | Zamknij projekt w Unity i spróbuj ponownie. Szczegóły są w `Builds\windows-build.log` albo `Builds\android-build.log` |
| „bundleVersion musi być…” | Numery z kroku 1 się różnią |
| Błąd wgrywania do AWS | Sprawdź `aws sts get-caller-identity` |
| Nowa wersja jest zepsuta | Przywróć stary numer, `installer`, `sha256` i `size` w `downloads/client.json` oraz stare wartości w `apps/api/index.js` i scal. Stare pliki zostają na serwerze. Kto ma już nową wersję, zostaje przy niej, więc docelowo wydaj poprawkę z wyższym numerem |
