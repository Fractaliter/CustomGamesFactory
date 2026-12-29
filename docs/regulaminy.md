# Regulamin i polityka prywatności

Treść jest w `apps/web/legal.js`, strony to `/terms` i `/privacy` (stare `/regulamin` i `/prywatnosc` prowadzą do nich). Linki: stopka każdej strony, zakup kredytów i ekran rejestracji Cognito (`infra/aws/provision-terms.py`).

- Polityka opisuje to, co kod naprawdę robi. Nowy dostawca, nowe dane albo inny czas przechowywania wymagają zmiany `legal.js` w tym samym PR.
- Zmiana regulaminu: nowy numer i data w `VERSION` oraz ten sam numer w `TERMS_VERSION` w `apps/api/payments.js` (pilnuje tego test). Graczy uprzedzamy 14 dni wcześniej.
- Zakup bez zgody jest odrzucany przez API, a zamówienie zapamiętuje wersję regulaminu.
- Dzienniki API strony mają 30 dni, ustawia to `provision-terms.py`. Dzienniki agenta i modeli mają tyle samo z własnych skryptów.

Do zrobienia: sprawdzenie przez prawnika przed sprzedażą, funkcja odstąpienia od umowy na stronie, gdy polska ustawa ją wprowadzi.
