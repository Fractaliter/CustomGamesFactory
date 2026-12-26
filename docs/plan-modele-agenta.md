# Plan: agent map i modele budynków i wież

26 grudnia 2026. Etap 1 działa na stronie. Etap 2 jest zrobiony lokalnie i czeka na publikację oraz pierwszą prawdziwą mapę. Reszta to plan. Postacie z animacjami są na potem (na końcu).

## Cel

Agent robi mapę, a budynki i wieże wyglądają tak, jak chce gracz. Gracz wybiera, skąd biorą się modele: nowe, własne, oficjalne albo razem.

## Jak wybiera gracz

W trzech miejscach, od ogólnego do dokładnego:

1. **Przed startem**, przy opisie mapy, pole „Skąd modele budynków i wież”. Można zaznaczyć kilka:
   - **Oficjalne**: półka fabryki, bez opłat. Zaznaczone domyślnie.
   - **Moje**: modele z generatora i własne pliki GLB z „Moich zasobów”. Można wskazać konkretne.
   - **Nowe**: agent opisuje, Tripo robi. Gracz wpisuje, ile nowych modeli zrobić. Obok widzi cenę razem i swoje kredyty.
2. **W planie gry**, zanim agent zacznie. Każdy budynek i wieża ma wiersz: nazwa, model, źródło, cena. Każdy wiersz można zmienić. Zgoda na plan jest też zgodą na podany koszt.
3. **W gotowej mapie**, przycisk „Zmień model” przy budynku. Nie używa agenta. Powstaje nowa wersja mapy, więc przed publikacją trzeba ją znów przetestować.

## Co jest dziś

- Każdy budynek w paczce ma w `catalog.json` ścieżkę modelu, wysokość i promień. Program składa paczkę i kopiuje modele z półki (`GameDraft.Build`).
- Wieże i nexus agenta to zawsze `aniol-wieza` i `aniol-nexus` (w pojedynku także demonów). Agent nie ma jak wybrać innych.
- Generator zna rodzaje „budynek” i „wieża”, a jego modele leżą w prywatnym buckecie autora. Agent ich nie widzi.
- Gra czyta z pliku GLB jedną siatkę i jedną teksturę koloru. Nie czyta plików skompresowanych. Paczka ma limit 32 MB, model 40 000 trójkątów.

## Etapy

### 1. Wybór z tego, co już jest

Oficjalne i własne modele, bez nowych i bez opłat.

- **Przygotowanie pliku.** Program sprawdza GLB i robi z niego wersję do gry: jedna siatka, tekstura do 1024 px, środek i spód w zerze, przód w dobrą stronę, najwyżej 15 000 trójkątów i około 1,5 MB. Oryginał zostaje. Plik, którego nie da się przygotować, dostaje jasny powód.
- **Agent.** `list_resources` pokazuje też modele autora z nazwą i rodzajem. `write_map` i `write_units` przyjmują model budynku i wieży. Liczby (życie, zasięg, promień) zostają z półki, więc wygląd nie psuje rozgrywki.
- **Strona.** Pole wyboru źródła i wiersze w planie.
- **Prawa.** Funkcja agenta dostaje odczyt tylko plików modeli. Program podaje jej wyłącznie modele autora mapy.
- **Koniec etapu:** mapa z własną wieżą działa w kliencie na Windows i Androidzie, a mecz botów daje ten sam wynik co z oficjalną.

Nowa wersja klienta raczej nie jest potrzebna. Trzeba to potwierdzić pierwszą mapą próbną.

### 2. Nowe modele od agenta

- Agent dopisuje do planu opis każdego nowego modelu. Zlecenie idzie do obecnego generatora dopiero po zgodzie.
- Mapa nie czeka: powstaje od razu na modelach oficjalnych. Gdy nowe są gotowe, program podmienia je i zapisuje nową wersję. Czekanie nie kosztuje tokenów.
- **Liczba.** Gracz podaje, ile nowych modeli chce. Agent planuje najwyżej tyle. Granicą są kredyty i miejsce w zasobach (100 modeli na konto).
- **Kredyty.** Formularz od razu liczy: liczba × cena, stan konta i ile zabraknie. Serwer sprawdza to samo przed startem agenta i drugi raz przy zgodzie na plan, bo stan mógł się zmienić. Gdy brakuje, nic się nie zleca, a gracz widzi, na ile modeli mu starczy, i odnośnik do kredytów.
- Cała kwota schodzi z konta przy zgodzie na plan, więc praca nie urywa się w połowie. Za model, który się nie udał, kredyty wracają.
- Administrator płaci kredytami Tripo, więc dla niego sprawdzamy stan konta Tripo.
- Generator robi naraz najwyżej 3 modele, reszta czeka w kolejce.
- Nieudany model zostawia oficjalny, a kredyty wracają. Ponowienie dotyczy jednego modelu.
- Nowy model trafia do zasobów autora i można go użyć w kolejnych mapach.
- Wspólny styl: do każdego opisu dochodzi to samo zdanie o stylu mapy.
- **Koszt:** około 40 kredytów Tripo, czyli około 0,40 USD za model.
- **Koniec etapu:** jedna prawdziwa mapa z 2 nowymi modelami, zrobiona przez właściciela.

### 3. Zmiana modelu w gotowej mapie

Przycisk przy budynku, podgląd 3D, źródła jak wyżej.

### 4. Mapy widziane z góry

RTS, Tower Defense i Dwa obozy rysują budynki z płaskich obrazków 96 × 96. Program musi zrobić z modelu obrazek i klatki pracy oraz budowy. Do tego czasu pole wyboru przy tych mapach pokazuje tylko oficjalne.

### Na potem: postacie z animacjami

Szkielet, chód, atak i śmierć, dopasowanie do silnika i ręczna kontrola. Osobny plan po etapie 2. Do tego czasu postacie są z półki.

## Zasady

- Nowe modele robi tylko ten, komu wolno używać generatora (dziś administrator).
- Publikacja mapy pokazuje jej modele wszystkim. Autor potwierdza, że ma do nich prawa.
- Modele innych graczy dojdą dopiero z moderacją.
- Usunięcie modelu z zasobów nie psuje map, które już go mają, bo paczka ma własną kopię.
- Tripo zostaje tam, gdzie jest: agent nie widzi klucza.

## Ryzyka

| Ryzyko | Co robimy |
|--------|-----------|
| Plik z Tripo ma inną budowę niż nasze modele | Etap 1 zaczyna się od prawdziwego modelu z generatora |
| Model przodem w złą stronę albo w złej skali | Podgląd w planie i obrót co 90 stopni |
| Za ciężka mapa na telefonie | Limit na model i na całą paczkę, próba na telefonie |
| Zgoda Tripo na sprzedaż generowania | Nadal bez odpowiedzi. Blokuje otwarcie dla graczy, nie dla administratora |

## Decyzje właściciela

1. Limit modeli: brak. Własnych można wybrać dowolnie wiele, a liczbę nowych podaje gracz i sprawdzamy, czy starczy kredytów (26 grudnia 2026).
2. Domyślne źródło: tylko oficjalne, żeby nic nie kosztowało bez wiedzy gracza.
