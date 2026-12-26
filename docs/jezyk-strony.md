# Język strony

Strona jest po polsku i po angielsku. Język zmienia przycisk w górnym pasku.

- Bez wyboru decyduje przeglądarka: polski, gdy jest na jej liście języków, inaczej angielski.
- Wybór zostaje w przeglądarce, w `localStorage` pod `cgf.language`.

## Jak to działa

Teksty w kodzie są po polsku. `apps/web/language.js` podmienia je na gotowej stronie według słownika `apps/web/language-en.js`. Tekst, którego nie ma w słowniku, zostaje po polsku.

## Jak dodać tekst

1. Napisz go w kodzie po polsku.
2. Dopisz parę w `language-en.js`. Zmienne części to `{}` po polsku oraz `{1}`, `{2}` po angielsku.
3. Uruchom `node --test apps/web/language.test.js`. Test wypisze teksty, których brakuje.

Tekst napisany przez gracza oznacz `translate="no"`, żeby słownik go nie zmienił.

## Co zostaje po polsku

- panel admina,
- regulamin i polityka prywatności (wiąże wersja polska),
- odpowiedzi agenta, nazwy map i opisy „Jak grać”,
- mail z kodem,
- gra na Windows i Androida.

Ekran z hasłem prowadzi Cognito i jest zawsze po angielsku.
