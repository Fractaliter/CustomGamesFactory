# Plan: sprzedaż kredytów i postacie z animacjami

29 grudnia 2026. To plan. Niczego nie włącza. Szczegóły płatności są w `platnosci-stripe.md`, generatora w `modele-3d.md`.

## Cel

Gracz kupuje kredyty na stronie i zamawia w Studiu postać, która chodzi, atakuje i ginie. Postaci używa we własnej mapie.

## Kolejność

Dwie ścieżki idą obok siebie. Spotykają się w etapie 5, bo dopiero wtedy gracz płaci za postać.

| Etap | Sprzedaż (Stripe) | Postacie |
|------|-------------------|----------|
| 1 | Próby do końca w piaskownicy | Postać dla administratora |
| 2 | Formalności | Postać w mapie |
| 3 | Konto na żywo, tylko admin | Własne postacie w mapach agenta |
| 4 | Sprzedaż dla wszystkich | |
| 5 | Generowanie modeli i postaci dla graczy, za kredyty | |

Sprzedaż dla wszystkich (4) włączamy razem z generowaniem (5). Kredyty, których nie ma na co wydać, to tylko zwroty.

## Sprzedaż

**Co jest:** zakup, webhook z podpisem, księga kredytów, zwroty, reklamacje, VAT przez Stripe Tax, regulamin ze zgodą. Test zakupu i zwrotu w piaskownicy przeszedł. Kupować może tylko administrator.

### 1. Próby do końca

- Scalić PR #108: e-mail z potwierdzeniem i lista gotowości. Ma konflikty z `main` w 3 plikach, trzeba je najpierw rozwiązać.
- Mailjet: własny klucz fabryki w `/admin`, `provision-mail.py` przed kluczem i po nim.
- Próby: BLIK, karta z 3-D Secure, zwrot częściowy, zwrot odrzucony przez bank, reklamacja.
- Kopie zapasowe bazy. Księgi kredytów nie da się odtworzyć z niczego innego.

**Koniec etapu:** każda próba zostawia dobre saldo i dobry wpis w `/admin`.

### 2. Formalności (właściciel)

- Księgowa: kategoria podatkowa kredytów, kasa fiskalna albo zwolnienie, faktury i KSeF, sprzedaż do innych krajów UE (OSS).
- Prawnik: regulamin, polityka prywatności, e-mail z potwierdzeniem, prawo odstąpienia przy wykorzystanej części kredytów, zakupy osób niepełnoletnich.
- Przycisk „odstąp od umowy”: dyrektywa 2023/2673 obowiązuje w UE od 19 czerwca 2026, a polska ustawa jest według branżowych opisów nadal projektem. Aktualny stan sprawdza prawnik. Proponujemy zrobić przycisk od razu, bo to mała praca, a po ogłoszeniu ustawy czasu może być mało.
- Tripo: pisemna zgoda (niżej).

### 3. Konto na żywo, tylko administrator

Lista kroków jest w `platnosci-stripe.md` na gałęzi PR #108. W skrócie: aktywacja osobnego konta fabryki, karta i BLIK, rejestracja VAT, webhook, klucz z ograniczeniami. Potem jeden prawdziwy zakup za 10 zł i jego zwrot.

Zostajemy przy zwykłym Stripe Checkout. Managed Payments, w którym Stripe jest sprzedawcą, nie obsługuje BLIK-a.

### 4. Wszyscy gracze

Przełącznik w `/admin`. Cofnąć można w każdej chwili tym samym przełącznikiem, a zwroty działają dalej. Pierwszy tydzień: codziennie „Do zrobienia” w `/admin`.

## Postacie

**Co jest:** opis → nieruchomy model 3D → zasoby. Gra umie już odtwarzać model ze szkieletem w grach 3D (MOBA i mapy ze skryptem): `idle`, `run`, `attack`, `death`. Brakuje środka, czyli zrobienia takiego pliku na stronie.

### 1. Postać dla administratora

Funkcja modeli dostaje trzy nowe kroki:

```text
opis → model → sprawdzenie, czy da się dodać szkielet → szkielet → ruchy → plik do gry → podgląd
        40 kr.        bez opłat                           25 kr.    10 kr. za ruch
```

- Ruchy z gotowych ustawień Tripo: stanie, chód, atak bronią albo strzał, upadek jako śmierć. Własnych ruchów z opisu na razie nie ma.
- Na początek tylko postacie dwunożne. Dla czworonogów Tripo ma sam chód, bez ataku i śmierci.
- Do opisu dopisujemy sami: cała postać, ręce odsunięte od ciała, bez broni w ręku i bez podstawki. Broń utrudnia szkielet, więc na razie postać walczy bez niej albo z bronią dodaną później z naszej półki.
- Plik do gry: jedna siatka, jedna tekstura do 1024 px, nazwy ruchów jak w grze, bez kompresji, której gra nie czyta. Do 15 000 trójkątów i 3 MB.
- Każdy krok zapisuje się osobno. Gdy padnie szkielet, nie płacimy drugi raz za model.
- Podgląd na stronie z wyborem ruchu.

**Koniec etapu:** 5 prawdziwych postaci. Znamy prawdziwy koszt, czas i to, ile się nie udało. Od tego zależy cena.

### 2. Postać w mapie

Próba w kliencie na Windows i na telefonie: 40 takich postaci naraz, płynność i pamięć. Jeśli obecny klient je czyta bez zmian, nowa wersja gry nie jest potrzebna. Limity paczki i walidator dostają szkielet i ruchy.

### 3. Mapy agenta

Pole „Skąd modele” obejmuje też postacie. Agent dobiera własną postać gracza do jednostki tak jak dziś wieżę. Liczby (życie, obrażenia, zasięg) nie zależą od wyglądu.

Mapy widziane z góry (RTS, Tower Defense, Dwa obozy) używają płaskich obrazków. Postać trzeba do nich wyrenderować klatka po klatce. To osobna praca na później.

### 5. Gracze

- Ten sam przełącznik co przy modelach: wyłączone, tylko admin, wszyscy. Do tego czasu nie ma po tym śladu na stronie.
- Cena widoczna przed zamówieniem. Za nieudany krok kredyty wracają.
- Najwyżej 3 zlecenia gracza naraz i wspólna kolejka. Tripo robi domyślnie 10 zadań każdego rodzaju naraz na całe konto.
- Dzienny limit wydatków fabryki w Tripo i alarm w `/admin`, gdy kończą się tam kredyty. Bez tego gracz płaci, a my nie mamy z czego zrobić modelu.
- Filtr opisów i nazw przed wysłaniem. Modele innych graczy widać dopiero po akceptacji administratora.

## Koszty i ceny

Cennik Tripo z 29 grudnia 2026: model 0,40 USD, szkielet 0,25 USD, każdy ruch 0,10 USD. Kurs przyjęty do rachunku: 4 zł za dolara, do sprawdzenia przed ustaleniem cen.

| | Koszt u Tripo | Proponowana cena | Gracz płaci | Zostaje po VAT, przed prowizją Stripe |
|---|---|---|---|---|
| Model bez ruchu | 0,40 USD, ok. 1,60 zł | 50 kredytów | 4,00–5,00 zł | ok. 1,65–2,45 zł |
| Postać z 4 ruchami | 1,05 USD, ok. 4,20 zł | 150 kredytów | 12,00–15,00 zł | ok. 5,55–8,00 zł |

Niższa kwota dotyczy największego pakietu (1000 kredytów za 80 zł), wyższa najmniejszego (100 za 10 zł). Liczba nie obejmuje nieudanych prób. Ostateczna cena po etapie 1.

## Ryzyka

| Ryzyko | Co robimy |
|--------|-----------|
| Zasady Tripo zabraniają odsprzedaży dostępu do usługi bez pisemnej zgody | Zapytać przed etapem 5. Bez zgody generowanie zostaje dla administratora |
| Szkielet źle zgadnie ręce albo nogi | Darmowe sprawdzenie przed szkieletem, podgląd, jedno bezpłatne ponowienie |
| 40 postaci zwalnia telefon | Próba w etapie 2, zanim powstanie cokolwiek dla graczy |
| Ktoś zamawia postać prawdziwej osoby albo z cudzej gry | Zakaz w regulaminie, filtr, akceptacja przed publikacją |
| Skradziona karta i reklamacja po wydaniu kredytów | Saldo schodzi poniżej zera i blokuje zamówienia. Na start limit zakupów na konto na dobę |

## Decyzje właściciela

Ustalone 29 grudnia 2026:

1. Sprzedaż dla wszystkich rusza razem z generowaniem dla graczy, nie wcześniej.
2. Na start tylko postacie dwunożne, bez broni w ręku.

Do ustalenia:

3. Cena postaci: 150 kredytów to propozycja, potwierdzimy po 5 próbach.
4. Dzienny limit wydatków w Tripo.

## Co robi właściciel

- Klucz Mailjet i domena. Klucze tylko w `/admin`.
- Księgowa, prawnik, aktywacja konta Stripe fabryki.
- Pytanie do Tripo o sprzedaż generowania graczom.
- Próbne zamówienia postaci w `/admin`: 5 sztuk to około 525 kredytów Tripo.
