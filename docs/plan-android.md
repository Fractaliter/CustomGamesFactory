# Plan: klient na Androida

Stan na 22 grudnia 2026. Decyzje właściciela są na końcu.

Od wersji 0.9.0 APK jest pełnym klientem: logowanie, pokoje, 1v1 przez serwer meczów i mapy graczy (A1 i część A3). Logowanie wraca na adres lokalny w telefonie, jak na komputerze, więc Cognito nie wymagało zmian. Od wersji 0.9.1 działa też MOBA: drążek pod lewym kciukiem, moce i atak pod prawym. RTS 1v1 telefon z komputerem jest sprawdzony na prawdziwym telefonie. Rozjazd symulacji wykryje serwer meczu i gra go pokaże.

Wcześniejsza wersja próbna (solo, bez konta) działała na Nothing Phone (3a). Na Androidzie strona daje ją do pobrania i uruchamia przez `cgfclient://`. Plik wgrywa `infra/aws/publish-android.ps1`. APK ma podpis testowy z komputera, na którym powstał: przed A4 potrzebny jest stały klucz, a jego zmiana wymaga ponownej instalacji gry.

## Cel

CGFClient na telefonie z Androidem: to samo konto, te same mapy, mecz solo i 1v1. Jeden projekt Unity dla Windows i Androida, bez osobnego repo.

Pierwsza wersja nie obejmuje: iOS, edytora map na telefonie, powiadomień, zakupów.

## Co już mamy

- Unity 6000.6.9f1 z zainstalowanym modułem Android (SDK, NDK, OpenJDK).
- W projekcie ustawione IL2CPP, ARM64 i minimum API 26. Jest osobny profil grafiki dla telefonów (`Mobile_RPAsset`).
- Paczki map pobierane z serwera po sumie SHA-256, więc mapy nie muszą być w pliku instalacyjnym.
- API pokoi i meczu przez HTTPS. Serwer nie wymaga zmian na start.

## Co dziś blokuje

| Miejsce | Problem | Rozwiązanie |
|---------|---------|-------------|
| `CognitoAuth.cs` | Logowanie wraca na lokalny serwer HTTP w kliencie | Powrót przez link `cgfclient://`, plus nowy adres powrotu w Cognito |
| `ProtocolHost.cs` | Mutex i argumenty wiersza poleceń, tylko Windows | Na Androidzie link odbiera system i przekazuje go Unity |
| `PackCatalog.cs`, `MenuArt.cs` | `File.*` na `StreamingAssets`, które na Androidzie siedzi w środku APK | Odczyt przez `UnityWebRequest` albo kopia do danych aplikacji przy pierwszym starcie |
| `IsoMapView.cs`, `LobbyApp.MatchInput.cs` | Sterowanie tylko myszą i klawiaturą | Osobna warstwa dotyku (niżej) |
| Menu i HUD | Plansza 1920×1080, małe przyciski, brak obsługi wcięć ekranu | Układ dla telefonu na tych samych klockach, `Screen.safeArea` |
| `client.json` | Jedna wymagana wersja i instalator Windows | Osobny wpis dla Androida |
| Strona, `client.js` | Telefon dostaje komunikat, że gra jest tylko na Windows | Link do wersji na Androida, gdy będzie gotowa |
| Pauza aplikacji | Mecz 1v1 czeka na oba klienty, a pokój bez gospodarza znika po 2 minutach | Powrót do meczu po krótkiej przerwie, jasny komunikat dla drugiego gracza |
| `applicationIdentifier` | Nazwa z szablonu Unity | Stały identyfikator. **Po pierwszej publikacji w sklepie nie da się go zmienić** |

## Największe ryzyko: zgodność symulacji

W 1v1 każdy klient liczy mecz sam i oba muszą dostać identyczny wynik. Symulacja używa liczb zmiennoprzecinkowych. Windows działa na x64 (Mono), a telefon na ARM64 (IL2CPP), więc wyniki mogą się rozjechać na ostatnich bitach, a po kilku minutach w całym meczu.

Dlatego sprawdzamy to najpierw: ten sam zapisany mecz na komputerze i na telefonie, z porównaniem `MatchSim.Checksum()` co krok. `Checksum` zaokrągla pozycje do 0,01 pola, więc na czas testu porównujemy też pełne wartości. Inaczej drobny rozjazd wyjdzie dopiero po czasie.

- Zgodne we wszystkich trybach: gra między telefonem a komputerem jest możliwa.
- Niezgodne: przepisujemy ruch i walkę na liczby stałoprzecinkowe albo dzielimy pokoje na „telefon” i „komputer”. Pierwsza droga jest droższa, ale naprawia też ryzyko między różnymi komputerami.

## Sterowanie dotykiem

| Akcja | Komputer | Telefon |
|-------|----------|---------|
| Zaznacz | Lewy przycisk | Stuknięcie |
| Rozkaz (idź, atakuj, zbieraj) | Prawy przycisk | Stuknięcie celu przy zaznaczonej jednostce |
| Zaznacz grupę | Ramka | Przytrzymaj i przeciągnij. Dodatkowo przycisk „całe wojsko” |
| Wszystkie tego typu | Dwuklik | Dwa stuknięcia |
| Kamera | Krawędź, strzałki | Przeciągnięcie jednym palcem, minimapa |
| Zbliżenie | Kółko | Dwa palce |
| Rozkazy jednostki | Q W E R… | Duże przyciski pod prawym kciukiem |
| Postaw budynek | Klik | Przeciągnij podgląd, potem „Postaw” albo „Anuluj” |
| Odznacz | Klik w puste miejsce | Przycisk „×”, bo stuknięcie w teren to rozkaz ruchu |

Telefon tylko poziomo. Przyciski mają co najmniej 48 dp.

## Etapy

Każdy etap kończy się bramką. Bez jej przejścia nie zaczynamy następnego.

### A0. Próba na telefonie

Budowa APK, start gry, mecz solo z wbudowanej paczki, test zgodności symulacji, pomiar klatek i pamięci na RTS.

**Bramka:** APK startuje na prawdziwym telefonie i znamy wynik testu zgodności.

### A1. Fundament

Logowanie linkiem, odczyt plików, pobieranie i pamięć paczek, identyfikator aplikacji, podpis, wersja Androida w `client.json`.

**Bramka:** gracz loguje się na telefonie, widzi kanał i pobiera mapę.

### A2. Dotyk i ekran

Sterowanie z tabeli, menu i HUD na telefon, wcięcia ekranu. Najpierw makiety w canvasie do akceptacji, tak jak przy HUD i menu.

**Bramka:** właściciel gra na telefonie pełny mecz solo w każdym z trzech trybów bez myszy i klawiatury.

### A3. Mecz 1v1

Powrót po przerwie w działaniu aplikacji i po zmianie Wi-Fi na sieć komórkową. Dziś klient pyta serwer co 0,12 s, więc mierzymy baterię i zużycie danych, a w razie potrzeby zmieniamy rytm albo transport. Wyszukiwanie drogi (`MatchPath.Find`) trzeba przyspieszyć, jeśli A0 pokaże spadki klatek.

**Bramka:** dziesięć meczów 1v1 bez rozjazdu, w tym na sieci komórkowej.

### A4. Wydanie

Plik AAB do Google Play albo podpisany APK na stronie, polityka prywatności, ikona i opis, zmiana strony dla telefonów.

**Bramka:** osoba spoza projektu instaluje grę i rozgrywa mecz bez pomocy.

## Zasady dystrybucji

- Google Play wymaga od nowych aplikacji i aktualizacji celowania w API 36 od 31 sierpnia 2026.
- Osobiste konto dewelopera założone po 13 listopada 2023 musi przejść zamknięty test: co najmniej 12 testerów przez 14 dni. Konto firmowe nie ma tego wymogu.
- Google wprowadza weryfikację dewelopera także dla aplikacji spoza sklepu. Pierwsze kraje to Brazylia, Indonezja, Singapur i Tajlandia (30 września 2026), reszta świata w 2027. Dokładną datę dla Polski trzeba sprawdzić przed A4. APK na stronie też będzie więc wymagał zweryfikowanego konta.

Źródła: [wymagany poziom API](https://support.google.com/googleplay/android-developer/answer/11926878), [testy dla nowych kont](https://support.google.com/googleplay/android-developer/answer/14151465), [weryfikacja dewelopera](https://developer.android.com/blog/posts/android-developer-verification-rolling-out-to-all-developers-on-play-console-and-android-developer-console).

## Zapisy w AWS

Wymagają osobnej zgody (`docs/aws-dostep.md`): adres powrotu `cgfclient://` w Cognito (A1), wpis Androida i ewentualny APK w S3 (A4).

## Decyzje właściciela

| Pytanie | Rekomendacja | Potrzebne przed |
|---------|--------------|-----------------|
| Na jakim telefonie testujemy? | Średni model z ostatnich 3–4 lat, nie najnowszy | A0 |
| Identyfikator aplikacji | `com.customgamesfactory.client` | A1 |
| Telefon czy też tablet? | Najpierw telefon. Tablet dostanie ten sam układ | A2 |
| Gra telefon kontra komputer? | Tak, jeśli A0 pokaże zgodność. Pokój oznaczony ikoną urządzenia, bo mysz daje przewagę | A3 |
| Google Play czy APK na stronie? | Play, a APK tylko dla testerów | A4 |
| Konto osobiste czy firmowe? | Firmowe, jeśli jest firma: odpada test z 12 osobami | A4 |
