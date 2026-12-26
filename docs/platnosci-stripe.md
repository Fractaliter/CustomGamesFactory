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

## Potwierdzenie zakupu

Po opłaceniu API wysyła e-mail z `zakupy@customgamesfactory.com` przez Mailjet: zamówienie, kwota z VAT, sprzedawca, prawo odstąpienia i cały regulamin (`apps/api/mail.js`). Adres pochodzi z płatności w Stripe i nie trafia do naszej bazy. Kredyty dochodzą także wtedy, gdy e-mail nie wyjdzie. Taka wpłata pokazuje się w „Do zrobienia”, a w Wpłaty i pakiety jest przycisk „Wyślij potwierdzenie”.

Fabryka ma własne konto albo osobny klucz Mailjet, oddzielny od innych projektów. Podłączenie:

1. `python infra/aws/provision-mail.py` daje API prawo do zapisania klucza.
2. W Mailjet dodaj domenę `customgamesfactory.com` jako nadawcę. Klucz wpisz w `/admin` → Klucze i usługi, w postaci `API key:Secret key`.
3. Ten sam skrypt drugi raz przepisuje rekordy DNS z Mailjet do Route 53 i prosi o sprawdzenie domeny.

Dopóki domena nie jest potwierdzona, panel nie pozwala włączyć sprzedaży dla wszystkich.

## Przejście na sprzedaż na żywo

Najpierw, poza kodem:

- [ ] księgowa potwierdza: czynny VAT, kategorię podatkową kredytów, sprzedaż konsumentom z innych krajów UE (OSS), kasę fiskalną albo zwolnienie, faktury na żądanie i dla firm (KSeF)
- [ ] prawnik czyta `/regulamin`, `/prywatnosc` i e-mail z potwierdzeniem. Przycisk „odstąp od umowy” z dyrektywy 2023/2673: polski projekt wycofano w czerwcu 2026, trzeba sprawdzić aktualny stan
- [ ] ostateczne ceny pakietów

Potem w Stripe, na koncie live:

- [ ] aktywacja konta: dane firmy zgodne z regulaminem, konto bankowe, 2FA
- [ ] nazwa na wyciągu, np. `CUSTOMGAMESFACTORY`, ikona i kolory strony płatności
- [ ] Tax → Registrations: Polska, a w Tax → Settings adres firmy i kategoria od księgowej
- [ ] metody płatności: karta, BLIK, Apple Pay i Google Pay. Klarna (płatność na raty) dla małych kwot i młodych graczy raczej wyłączona
- [ ] webhook z tym samym adresem, format Snapshot, te same 7 zdarzeń. Testowy trzeba potem wyłączyć, bo strona zna tylko jeden sekret
- [ ] klucz z ograniczeniami `rk_live_…`: zapis Checkout Sessions, odczyt Refunds i PaymentIntents. Ten sam zestaw najpierw sprawdzić kluczem `rk_test_…`

Na końcu w `/admin`:

- [ ] sprzedaż „Wyłączone”, wpisane oba klucze live, „Tylko admin”
- [ ] prawdziwy zakup najtańszego pakietu: kredyty, VAT i e-mail. Potem zwrot w Stripe i sprawdzenie, że kredyty zniknęły
- [ ] „Wszyscy gracze”. Zawrócić można w każdej chwili, ustawiając „Wyłączone”. Zwroty i reklamacje działają dalej
