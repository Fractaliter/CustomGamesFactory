# Płatności za kredyty (Stripe)

Ustalone 26 grudnia 2026. Kod jest gotowy, sprzedaż domyślnie wyłączona.

## Jak to działa

1. Gracz wybiera pakiet w `/credits`. Cena zawsze pochodzi z serwera.
2. API zapisuje zamówienie i tworzy płatność w Stripe Checkout. Gracz płaci na stronie Stripe, więc nie widzimy karty.
3. Stripe wysyła podpisaną wiadomość na `/api/stripe/webhook`. Dopiero ona dodaje kredyty, dokładnie raz na zamówienie.
4. Powrót gracza na stronę niczego nie dolicza. Strona tylko czeka, aż wiadomość dojdzie.

Zwrot robi się w panelu Stripe. Kredyty znikają wtedy same, przy zwrocie części kwoty proporcjonalnie. Saldo może zejść poniżej zera, jeśli gracz już je wydał. Reklamacja w banku i wpłata z niezgodną kwotą pokazują się w `/admin` w „Do zrobienia”.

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

Potem w `/admin` → Klucze i usługi: tajny klucz `sk_test_…`, webhook z adresem `https://customgamesfactory.com/api/stripe/webhook` i jego sekret `whsec_…`. Zdarzenia: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed`. Na końcu Wpłaty i pakiety → „Tylko admin” i zakup kartą `4242 4242 4242 4242`.

Lokalnie: `node tools/local-agent/server.js --pretend` ma udawaną stronę Stripe.

## Przed sprzedażą na żywo

- osobne konto Stripe dla fabryki, dane sprzedawcy i VAT,
- regulamin i zgoda przy zakupie są (`docs/regulaminy.md`). Brakuje adresu firmy i sprawdzenia przez prawnika,
- e-mail z potwierdzeniem zakupu i treścią umowy (trwały nośnik),
- ostateczne ceny pakietów. Obecne (100 za 10 zł, 300 za 27 zł, 1000 za 80 zł) to propozycja,
- rachunki albo faktury dla graczy.
