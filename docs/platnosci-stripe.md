# Płatności za kredyty (Stripe)

Ustalone 26 grudnia 2026. Kod jest gotowy, sprzedaż domyślnie wyłączona.

## Jak to działa

1. Gracz wybiera pakiet w `/credits`. Cena zawsze pochodzi z serwera.
2. API zapisuje zamówienie i tworzy płatność w Stripe Checkout. Gracz płaci na stronie Stripe, więc nie widzimy karty.
3. Stripe wysyła podpisaną wiadomość na `/api/stripe/webhook`. Dopiero ona dodaje kredyty, dokładnie raz na zamówienie.
4. Powrót gracza na stronę niczego nie dolicza. Strona tylko czeka, aż wiadomość dojdzie.

Zwrot robi się w panelu Stripe. Kredyty znikają wtedy same, przy zwrocie części kwoty proporcjonalnie. Saldo może zejść poniżej zera, jeśli gracz już je wydał. Gdy bank odrzuci zwrot, kredyty wracają, a pieniądze trzeba oddać inną drogą. Przegrana reklamacja zabiera kredyty tak jak zwrot. Kwotę zwrotów API czyta wprost ze Stripe, więc kolejność wiadomości nie ma znaczenia. Otwarta reklamacja i wpłata niezgodna z zamówieniem pokazują się w `/admin` w „Do zrobienia”.

## Podatek

Przełącznik „Naliczaj VAT przez Stripe Tax” w `/admin` → Wpłaty i pakiety, domyślnie wyłączony. Cena pakietu zawiera VAT, więc gracz płaci tyle samo, a kwota podatku zapisuje się przy wpłacie. Stripe nalicza podatek tylko w krajach z rejestracją dodaną w jego panelu (Tax → Registrations). Kategorię podatkową bierze z ustawień konta, domyślnie `txcd_10000000`, czyli usługi elektroniczne. Kategorię i rejestracje potwierdza księgowa. Stripe nalicza podatek, ale deklaracje składa sprzedawca.

## Bezpieczniki

- Trzy ustawienia: wyłączone, tylko admin, wszyscy gracze.
- Z kluczem testowym kupuje tylko admin. Inaczej każdy dostałby kredyty za kartę testową.
- Klucze leżą w Secrets Manager (`customgamesfactory/stripe`, `customgamesfactory/stripe-webhook`), wpisuje się je w `/admin`. Do Stripe nie wysyłamy e-maila ani nicku.
- Zapis wpłaty (`PAYMENT#`) zostaje po usunięciu konta. Zamówienie bez wpłaty znika po 30 dniach.
- Odmowa webhooka to 400, a „wyślij ponownie” to 500. CloudFront zamienia 403 i 404 na stronę główną z kodem 200, więc Stripe uznałby je za sukces.

## Podłączenie

```text
python infra/aws/provision-payments.py     prawa do kluczy i trasy, przed scaleniem albo po nim
```

Potem w `/admin` → Klucze i usługi: tajny klucz `sk_test_…`, webhook z adresem `https://customgamesfactory.com/api/stripe/webhook` i jego sekret `whsec_…`. Klucz z ograniczeniami (`rk_…`) musi mieć zapis Checkout Sessions oraz odczyt Refunds i PaymentIntents. Zdarzenia: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`, `refund.updated`, `refund.failed`, `charge.dispute.created`, `charge.dispute.closed`. Na końcu Wpłaty i pakiety → „Tylko admin” i zakup kartą `4242 4242 4242 4242`.

Lokalnie: `node tools/local-agent/server.js --pretend` ma udawaną stronę Stripe.

## Przed sprzedażą na żywo

- osobne konto Stripe dla fabryki, dane sprzedawcy i VAT,
- regulamin i zgoda przy zakupie są (`docs/regulaminy.md`). Brakuje sprawdzenia przez prawnika,
- e-mail z potwierdzeniem zakupu i treścią umowy (trwały nośnik),
- ostateczne ceny pakietów. Obecne (100 za 10 zł, 300 za 27 zł, 1000 za 80 zł) to propozycja,
- rachunki albo faktury dla graczy.
