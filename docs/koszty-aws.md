# Koszty AWS

Stan na 23 grudnia 2026, ceny z cennika AWS dla Frankfurtu, bez podatku (rachunek dolicza 23%). Miesiąc to 730 godzin.

## Panel „Zużycie AWS”

Strona w `/admin`, kod w `apps/api/usage.js`. Każda część czyta się osobno, więc awaria jednej nie zasłania reszty.

| Część | Skąd | Koszt odczytu |
|---|---|---|
| Koszt miesiąca, prognoza, limit | budżet `cgf-monthly-20-usd` (AWS Budgets) | bez opłat |
| Koszty według usług, 6 miesięcy | Cost Explorer, wynik leży dobę w DynamoDB (`USAGE/costs`) | 0,01 USD za pytanie, najwyżej około 0,30 USD miesięcznie |
| Procesor maszyny, wywołania i błędy funkcji | CloudWatch | poniżej 0,0001 USD za wejście |
| Gry, gracze, pamięć, dysk | serwery gier, `GET` pod ich zwykłym adresem z biletem `kind: "stats"` | bez opłat |

Koszty dotyczą całego konta, razem z projektem zrobpostep. Prawa i trasę dodaje `python infra/aws/provision-usage.py`. Po wymianie maszyny z serwerami gier trzeba wpisać jej id w `MACHINE` w `apps/api/usage.js`.

## Teraz

Listopad 2026 kosztował 8,00 USD z podatkiem, razem z projektem zrobpostep na tym samym koncie. Największe pozycje to publiczny adres IP i dysk serwera zrobpostep. Lambda, DynamoDB i CloudFront mieszczą się w darmowych limitach albo kosztują grosze.

Od stycznia może dojść około 14 USD miesięcznie za serwer `zrobpostep-backend` (t4g.small). Według [strony AWS o T4g](https://aws.amazon.com/ec2/instance-types/t4/) darmowe 750 godzin kończy się 31 grudnia 2026. Nie ma to związku z mapami graczy.

## Agent map

| Co | Cena | Miesięcznie |
|----|------|-------------|
| KMS, klucz szyfrujący | 1 USD za klucz | 1,00 USD |
| Lambda agenta, 1769 MB | 0,0000166667 USD za GB-s, 400 000 GB-s miesięcznie za darmo | 0 USD do około 1900 prób |
| SQS, dwie kolejki | milion wywołań miesięcznie za darmo | 0 USD |
| S3 i DynamoDB, szkice i rozmowy | około 1,5 MB na wersję | poniżej 0,10 USD przy 1000 wersji |

Razem około **1 USD miesięcznie**. Założenie: jedna próba trwa 2 minuty, czyli około 0,0035 USD ponad darmowym limitem. Model opłaca gracz własnym kluczem: w próbie właściciela mapa kosztowała około 0,10 USD.

## Generator modeli 3D

Sekret z kluczem Tripo to 0,40 USD miesięcznie. Kolejka i funkcja mieszczą się w darmowych limitach, pliki modeli to grosze. Tripo rozlicza osobno: około 40 kredytów za model (`docs/modele-3d.md`).

## Serwer meczu (rozważany, jeszcze nie stoi)

| Maszyna | Serwer | Adres IP | Dysk 8 GB | Razem |
|---------|--------|----------|-----------|-------|
| t4g.micro, 1 GB pamięci | 7,01 | 3,65 | 0,76 | **11,42 USD** |
| t4g.small, 2 GB pamięci | 14,02 | 3,65 | 0,76 | **18,43 USD** |

Zalecenie: osobna t4g.micro, uruchomiona dopiero wtedy, gdy klient umie się z nią połączyć. W próbie na komputerze 150 pokoi i 1200 graczy zajęło 40% jednego rdzenia i 97 MB pamięci. Małe serwery AWS mają słabszy procesor i limit stałego obciążenia, więc próbę trzeba powtórzyć na miejscu. Zmiana na większą maszynę to kilka minut przerwy.

- Nie na serwerze zrobpostep: restart albo włamanie w jednym projekcie dotknęłoby drugiego.
- Agent zostaje w Lambdzie. Serwer dostępny z internetu nie powinien mieć prawa do odszyfrowania kluczy graczy, a Lambda bez pracy nic nie kosztuje.

## Razem po zmianach

Obecny rachunek, około 1 USD za agenta i 11–18 USD za serwer meczu, gdy ruszy. Do tego podatek.
