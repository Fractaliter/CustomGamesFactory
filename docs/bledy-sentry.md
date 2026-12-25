# Błędy w Sentry

Błędy ze strony, z gry, z agenta i z API trafiają do jednego projektu w Sentry (`cgf`, dane w Unii Europejskiej).

## Jak to działa

Strona, gra i agent wysyłają błąd na `POST /api/errors`. Dopiero nasze API przekazuje go do Sentry (`apps/api/errors.js`). Dzięki temu:

- Sentry nie widzi adresu IP gracza,
- adres projektu można zmienić bez nowego klienta,
- nie dokładamy pakietu Sentry do gry ani do strony.

Zbieramy same błędy. Nie ma pomiaru wydajności ani nagrań sesji.

## Włączanie i zmiana

`/admin` → Klucze → Sentry (błędy). Wklej adres DSN projektu, zapisz i wyślij próbny błąd. „Wyłącz” zatrzymuje wysyłanie. Bez adresu API przyjmuje zgłoszenia i nic z nimi nie robi.

## Co jest w zgłoszeniu

| Pole | Treść |
|------|-------|
| `from` | `web`, `client`, `api` albo `agent` |
| `place`, `system`, `device`, `map` | Strona albo trasa API, system, model urządzenia, oficjalna mapa |
| Wersja | Na przykład `cgf-client@1.0.0` |
| Błąd | Rodzaj, opis i ślad wywołań |

Przed wysłaniem usuwamy adresy e-mail, tokeny, klucze, nazwę użytkownika ze ścieżek i wszystko po `?` w linkach. Nie wysyłamy nazwy gracza ani numeru konta. Błąd w mapie gracza nie trafia do Sentry, bo to nie jest błąd gry.

## Limity

Na dobę: 60 błędów z gry, po 40 ze strony i z API, 20 od agenta. Jedna strona i jedno uruchomienie gry wysyłają najwyżej 5. Mieści się to w darmowym planie nawet wtedy, gdy jeden błąd powtarza się bez końca.
