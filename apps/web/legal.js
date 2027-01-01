// The terms, the privacy policy and the footer with links to them. What the policy says about data has to stay true:
// change it together with the code that keeps the data. docs/regulaminy.md says what comes from where.
(function () {
  const MAIL = "obsluga@zrobpostep.pl";
  const VERSION = "Wersja 1.1, obowiązuje nowe konta od 1 stycznia 2027 r., a konta założone wcześniej od 16 stycznia 2027 r.";
  // Point 13 of the terms promises word of a change at least 14 days before it. The notice goes away by itself on that day.
  const CHANGE = {
    until: Date.parse("2027-01-16T00:00:00+01:00"),
    link: "Od 16 stycznia 2027 r. zmieniamy regulamin i politykę prywatności",
    parts: [
      "Jeśli masz konto założone przed 1 stycznia 2027 r., ta wersja obowiązuje Cię od 16 stycznia 2027 r. Do tego dnia obowiązuje poprzednia, czyli ten sam tekst bez zmian z listy:",
      ["gra jest też na Maca, iPhone'a i iPada (punkty 2 i 3 regulaminu),", "w App Store wydaje ją w imieniu Operatora appvinio sp. z o.o. (punkt 1 regulaminu),", "grę można pobierać także ze sklepów Apple i Google (punkt 3 regulaminu),", "do gry można wejść przez Apple, a polityka prywatności mówi, jakie dane wtedy dostajemy."],
      "Jeśli się nie zgadzasz, możesz przed tym dniem usunąć konto.",
    ],
  };
  const OWNER = "Krzysztof Wawrzkiewicz, ul. Raciborskiego 21, 44-240 Żory, NIP 6511735289";
  // The company whose account the game has in the App Store.
  const PUBLISHER = "appvinio sp. z o.o., ul. Stanisława Konarskiego 18C, 44-100 Gliwice, NIP 6312703105, KRS 0000956068";

  // A section is a title and its parts. A text is a paragraph, a list of texts is a list.
  const TERMS = {
    title: "Regulamin",
    lead: "Zasady korzystania ze strony customgamesfactory.com i gry CGFClient. Najważniejsze: graj uczciwie, publikuj tylko to, do czego masz prawa, i pisz do nas, gdy coś jest nie tak.",
    parts: [
      ["1. Kto prowadzi serwis", "Custom Games Factory („Serwis”) prowadzi " + OWNER + " („Operator”). Kontakt w każdej sprawie, także po angielsku: " + MAIL + ".",
        "W App Store grę wydaje w imieniu Operatora " + PUBLISHER + ".",
        "Ten regulamin określa zasady świadczenia usług drogą elektroniczną. Możesz go w każdej chwili przeczytać, zapisać i wydrukować z tej strony."],
      ["2. Co oferuje Serwis", ["konto gracza z nickiem,", "gry CGFClient na Windows, Maca, iPhone'a, iPada i Androida: solo, z innymi graczami i planszowe,", "pokoje gier i czat,", "Studio, w którym powstają mapy i modele, oraz ich publikowanie dla innych graczy,", "kredyty, którymi płaci się za wybrane funkcje, gdy ich sprzedaż jest włączona."],
        "Część funkcji jest w fazie testów i może być dostępna tylko dla wybranych kont. Granie i konto są bezpłatne."],
      ["3. Czego potrzebujesz", ["strona: aktualna przeglądarka z włączonym JavaScriptem i dostęp do internetu,", "gra: komputer z Windows, Mac, iPhone, iPad albo telefon z Androidem 8.0 lub nowszym,", "konto: działający adres e-mail."],
        "Gra w sieci wymaga aktualnej wersji CGFClient. Pobieraj ją tylko z naszej strony albo ze sklepu Apple lub Google. Jak przy każdej usłudze w internecie, zagrożeniem mogą być fałszywe strony i złośliwe programy, więc używaj silnego hasła i aktualnego systemu."],
      ["4. Konto", "Umowa o prowadzenie konta zaczyna się po rejestracji i potwierdzeniu adresu e-mail, a kończy z usunięciem konta. Zawierasz ją na czas nieokreślony.",
        "Konto może założyć osoba, która ma co najmniej 13 lat. Jeśli nie masz 18 lat, potrzebujesz zgody rodzica albo opiekuna na konto i na każdy zakup.",
        "Nie udostępniaj konta innym i chroń hasło. Nick nie może obrażać, podszywać się pod kogoś ani naruszać cudzych praw.",
        "Konto usuniesz w każdej chwili i bez podawania powodu: Studio → Konto → Usuń konto. Możesz też o to napisać do nas."],
      ["5. Czego nie wolno", ["wrzucać i pisać treści bezprawnych, nawołujących do nienawiści, pornograficznych, przedstawiających krzywdzenie dzieci ani cudzych danych osobowych,", "nękać innych i wysyłać spamu,", "oszukiwać w grze ani używać programów, które dają przewagę,", "włamywać się, przeciążać Serwisu ani obchodzić jego zabezpieczeń i limitów,", "używać cudzych znaków, postaci i grafik bez zgody uprawnionego."]],
      ["6. Twoje mapy, modele i wiadomości", "Prawa do tego, co tworzysz, zostają przy Tobie w takim zakresie, w jakim przysługują Ci z mocy prawa. Odpowiadasz za to, co publikujesz.",
        "Dajesz Operatorowi bezpłatną, niewyłączną i nieograniczoną terytorialnie licencję na przechowywanie, wyświetlanie, kopiowanie i techniczne dostosowanie tych treści, tylko po to, żeby Serwis działał i żeby inni mogli grać na mapach, które publikujesz. Licencja trwa, dopóki treść jest w Serwisie. Gracze, którzy pobrali mapę wcześniej, mogą mieć jej kopię na swoim urządzeniu.",
        "Mapę możesz cofnąć z publikacji albo usunąć w Studiu."],
      ["7. Agent i sztuczna inteligencja", "Mapy i modele w Studiu tworzy sztuczna inteligencja na podstawie Twojego opisu. Wynik może zawierać błędy albo przypominać istniejące prace, więc sprawdź go przed publikacją.",
        "Agent map działa na Twoim własnym kluczu API Claude. Koszty użycia klucza rozlicza z Tobą firma Anthropic na swoich zasadach. Agent pokazuje szacowany koszt, ale ostateczna jest kwota u dostawcy. Klucz możesz usunąć w każdej chwili."],
      ["8. Zgłaszanie treści i nasze decyzje", "Jeśli widzisz treść niezgodną z prawem albo z regulaminem, napisz na " + MAIL + " albo użyj przycisku „Zgłoś” w grze. W e-mailu podaj, gdzie ona jest (adres strony, nazwa mapy albo nick), dlaczego ją zgłaszasz oraz swoje imię i e-mail. Przy treściach dotyczących krzywdzenia dzieci nie musisz podawać swoich danych.",
        "Potwierdzimy zgłoszenie i bez zbędnej zwłoki damy znać, co postanowiliśmy. Zgłoszenia i decyzje rozpatruje człowiek.",
        "Gdy treść albo zachowanie łamie prawo lub regulamin, możemy ukryć albo usunąć treść, wyprosić gracza z pokoju, a przy poważnych lub powtarzających się naruszeniach zablokować konto. Podamy Ci powód i podstawę decyzji. Możesz odwołać się e-mailem w ciągu 6 miesięcy, a niezależnie od tego iść do sądu albo złożyć skargę do Prezesa Urzędu Komunikacji Elektronicznej.",
        "Organy państw i Komisja Europejska kontaktują się z nami pod tym samym adresem, po polsku albo po angielsku."],
      ["9. Kredyty i płatności", "Ten punkt stosuje się, gdy sprzedaż kredytów jest włączona. Kredyty służą tylko do płacenia za funkcje w Serwisie, na przykład za model 3D. Nie są pieniądzem, nie można ich przekazać innemu graczowi ani wymienić na gotówkę, poza zwrotami opisanymi niżej.",
        "Cenę w złotych, z podatkami, i liczbę kredytów widzisz przed zakupem. Płatność prowadzi Stripe. Umowa zostaje zawarta, gdy zapłacisz, a kredyty pojawiają się zwykle w ciągu kilku minut od potwierdzenia płatności. Koszt każdej funkcji w kredytach widzisz przed jej użyciem.",
        "Gdy model się nie uda z przyczyn technicznych, kredyty wracają na konto.",
        "Usunięcie konta usuwa też niewykorzystane kredyty. Jeśli chcesz zwrotu za kredyty kupione w ostatnich 14 dniach, napisz do nas przed usunięciem konta."],
      ["10. Odstąpienie od umowy", "Jeśli jesteś konsumentem albo przedsiębiorcą na prawach konsumenta, możesz odstąpić od umowy w ciągu 14 dni od jej zawarcia, bez podawania powodu. Wystarczy przed upływem tego czasu napisać na " + MAIL + ", na przykład: „Odstępuję od umowy zakupu kredytów z dnia …, e-mail konta: …”. Nie musisz używać tego wzoru.",
        "Zwrócimy pieniądze za niewykorzystane kredyty w ciągu 14 dni od otrzymania oświadczenia, tą samą drogą, którą przyszła płatność. Jeśli część kredytów została już użyta na Twoje żądanie, potrącimy proporcjonalną cenę użytych."],
      ["11. Reklamacje", "Serwis ma działać zgodnie z umową, a za jej naruszenie odpowiadamy na zasadach ustawy o prawach konsumenta. Reklamację wyślij na " + MAIL + ". Napisz, co się stało, kiedy i czego oczekujesz.",
        "Odpowiemy w ciągu 14 dni od jej otrzymania. Brak odpowiedzi w tym czasie oznacza, że uznajemy reklamację.",
        "Konsument może też poprosić o pomoc miejskiego albo powiatowego rzecznika konsumentów, organizację konsumencką lub Inspekcję Handlową. Listę podmiotów prowadzących polubowne spory ma UOKiK na stronie uokik.gov.pl."],
      ["12. Przerwy i odpowiedzialność", "Serwis jest rozwijany, więc zdarzają się przerwy, aktualizacje i zmiany w grach. O planowanych dłuższych przerwach uprzedzimy na stronie.",
        "Nic w tym regulaminie nie ogranicza praw konsumenta ani odpowiedzialności, której prawo nie pozwala ograniczyć. Wobec użytkowników, którzy nie są konsumentami ani przedsiębiorcami na prawach konsumenta, odpowiedzialność Operatora ogranicza się do kwoty, którą zapłacili w Serwisie w ciągu 12 miesięcy przed zdarzeniem, chyba że szkoda powstała z winy umyślnej."],
      ["13. Zmiany regulaminu i koniec usługi", "Regulamin możemy zmienić z ważnego powodu: zmiany prawa, nowych funkcji, zmiany dostawcy albo potrzeby bezpieczeństwa. O zmianie powiadomimy na stronie lub e-mailem co najmniej 14 dni wcześniej. Jeśli się nie zgadzasz, możesz przed tym dniem usunąć konto. Zakupy zrobione wcześniej rozliczamy na starych zasadach.",
        "Umowę o konto możemy wypowiedzieć z 14-dniowym wyprzedzeniem, gdy kończymy działanie Serwisu, a bez wyprzedzenia przy poważnym naruszeniu regulaminu. Za kupione i niewykorzystane kredyty oddamy pieniądze, jeśli kończymy działanie Serwisu."],
      ["14. Prawo", "Obowiązuje prawo polskie. Jeśli jesteś konsumentem z innego kraju Unii, zachowujesz ochronę, którą dają Ci bezwzględnie obowiązujące przepisy Twojego kraju. Spory z konsumentami rozstrzyga sąd właściwy według ogólnych przepisów.",
        "Zasady przetwarzania danych opisuje Polityka prywatności."],
    ],
  };

  const PRIVACY = {
    title: "Polityka prywatności",
    lead: "Zbieramy tylko to, czego potrzebuje gra. Nie mamy reklam ani narzędzi śledzących i nie sprzedajemy danych.",
    parts: [
      ["1. Administrator", "Administratorem Twoich danych jest " + OWNER + ". W sprawach danych pisz na " + MAIL + "."],
      ["2. Jakie dane mamy", [
        "Konto: adres e-mail, nick, numer konta i daty. Hasło trzyma usługa logowania Amazon Cognito, w postaci, której nie da się odczytać. My go nie widzimy.",
        "Wejście przez Google, jeśli je wybierzesz: Google podaje nam adres e-mail, informację, czy jest potwierdzony, i stały numer Twojego konta Google. Niczego więcej z Google nie zapisujemy.",
        "Wejście przez Apple, jeśli je wybierzesz: Apple podaje nam adres e-mail albo adres zastępczy, gdy ukryjesz prawdziwy, informację, czy jest potwierdzony, i stały numer Twojego konta. Niczego więcej z Apple nie zapisujemy.",
        "Gra: pokoje, w których jesteś, Twój wybór w pokoju i przebieg meczu potrzebny do jego rozegrania.",
        "Czat: treść wiadomości i nick. Wulgarne słowa zasłaniamy automatycznie.",
        "Zgłoszenia z gry: czego dotyczą, powód, treść i nick osoby, która zgłasza. Trzymamy je najwyżej 12 miesięcy.",
        "Studio: opisy i rozmowy z agentem, mapy, modele i ich historia.",
        "Klucz API Claude, jeśli go podasz: zapisany w postaci zaszyfrowanej. Używa go tylko agent, gdy pracuje na Twoje polecenie.",
        "Kredyty i wpłaty: saldo, historia, kwota, data i stan płatności. Danych karty nie widzimy, podajesz je firmie Stripe. Adres e-mail, który wpiszesz przy płatności, bierzemy od Stripe tylko po to, żeby wysłać potwierdzenie zakupu. Nie zapisujemy go.",
        "Dane techniczne: adres IP widzą serwery, z którymi się łączysz. Zgłoszenia błędów zawierają opis błędu, wersję, system i model urządzenia. Zanim błąd trafi do Sentry, usuwamy z niego e-maile, klucze i nazwy użytkownika, a adresu IP nie przekazujemy.",
        "Korespondencja: to, co do nas napiszesz.",
      ], "Podanie adresu e-mail jest dobrowolne, ale bez niego nie założysz konta. Dane mamy od Ciebie albo powstają, gdy korzystasz z Serwisu."],
      ["3. Po co i na jakiej podstawie", [
        "Konto, gry, czat, Studio i kredyty: wykonanie umowy (art. 6 ust. 1 lit. b RODO).",
        "Bezpieczeństwo, naprawianie błędów, reagowanie na nadużycia, odpowiadanie na wiadomości i obrona przed roszczeniami: nasz prawnie uzasadniony interes (art. 6 ust. 1 lit. f RODO).",
        "Rozliczenia podatkowe, reklamacje i zgłoszenia nielegalnych treści: obowiązek prawny (art. 6 ust. 1 lit. c RODO).",
      ], "Nie podejmujemy wobec Ciebie decyzji opartych wyłącznie na automatycznym przetwarzaniu, które wywołują skutki prawne, i nie profilujemy Cię."],
      ["4. Co widzą inni", "Inni gracze widzą Twój nick, wiadomości na czacie, pokoje, do których wchodzisz, i mapy, które publikujesz, razem z nickiem autora. Adresu e-mail nie pokazujemy."],
      ["5. Komu przekazujemy dane", [
        "Amazon Web Services: serwery, logowanie, baza i pliki. Dane trzymamy w regionie Frankfurt w Niemczech.",
        "Google: gdy wchodzisz przez Google, dowiaduje się, że logujesz się w Serwisie. Za te dane odpowiada jako osobny administrator.",
        "Apple: gdy wchodzisz przez Apple, dowiaduje się, że logujesz się w Serwisie. Za te dane odpowiada jako osobny administrator.",
        "Anthropic: opis mapy i rozmowa z agentem, gdy używasz agenta na swoim kluczu.",
        "Tripo: opis modelu 3D, gdy zlecasz jego wykonanie. Nie przekazujemy e-maila ani nicku.",
        "Stripe: płatności. Od nas dostaje numer zamówienia i kwotę, a resztę podajesz na jego stronie. Stripe odpowiada też za część danych jako osobny administrator.",
        "Mailjet: wysyłka potwierdzenia zakupu. Dostaje adres e-mail podany przy płatności i treść potwierdzenia.",
        "Sentry: oczyszczone zgłoszenia błędów, przechowywane w Unii Europejskiej.",
        "Księgowość i organy państwa, gdy wymaga tego prawo.",
      ], "W opisach map i modeli nie podawaj danych osobowych. Trafiają do dostawców sztucznej inteligencji tak, jak je wpiszesz."],
      ["6. Dane poza Europą", "Niektórzy z tych dostawców działają także poza Europejskim Obszarem Gospodarczym, w tym w USA. Przekazanie opiera się wtedy na decyzji Komisji Europejskiej o odpowiednim poziomie ochrony, standardowych klauzulach umownych albo jest niezbędne, żeby wykonać to, o co prosisz. Napisz do nas, jeśli chcesz poznać szczegóły dla konkretnego dostawcy."],
      ["7. Jak długo", [
        "Konto, mapy, modele, rozmowy, klucz i kredyty: do ich usunięcia przez Ciebie albo do usunięcia konta.",
        "Pokój i jego czat: znikają krótko po tym, jak pokój się opróżni, najpóźniej po kilku dniach.",
        "Czat kanału: ostatnie 40 wiadomości.",
        "Dzienniki techniczne serwerów: do 30 dni.",
        "Wpłaty: 5 lat od końca roku, w którym minął termin podatku, także po usunięciu konta. Zamówienia bez wpłaty: 30 dni.",
        "Korespondencja, reklamacje i zapis działań administratora: tak długo, jak można dochodzić roszczeń.",
      ], "Po usunięciu konta na serwerze plików mogą zostać kopie map, które były opublikowane. Nie są już połączone z Twoim kontem. Napisz, jeśli mamy je usunąć."],
      ["8. Twoje prawa", "Możesz poprosić o dostęp do danych i ich kopię, poprawienie, usunięcie, ograniczenie przetwarzania i przeniesienie, a także sprzeciwić się przetwarzaniu opartemu na uzasadnionym interesie. Nick zmienisz, a konto usuniesz w Studiu. W pozostałych sprawach napisz na " + MAIL + ". Odpowiemy w ciągu miesiąca.",
        "Masz też prawo do skargi do Prezesa Urzędu Ochrony Danych Osobowych (uodo.gov.pl)."],
      ["9. Pliki cookie i pamięć urządzenia", "Nie używamy ciasteczek reklamowych ani analitycznych, dlatego nie pytamy o zgodę. Zapisujemy tylko to, co jest niezbędne:", [
        "strona trzyma dane logowania w pamięci karty, do jej zamknięcia, a wybrany język w pamięci przeglądarki,",
        "strona logowania Amazon Cognito używa własnych ciasteczek, żeby Cię zalogować,",
        "strona płatności Stripe używa ciasteczek na swoich zasadach,",
        "CGFClient zapisuje na urządzeniu sesję logowania, ustawienia i pobrane mapy.",
      ]],
      ["10. Dzieci", "Konto jest dla osób, które mają co najmniej 13 lat. Jeśli jesteś rodzicem i Twoje młodsze dziecko założyło konto, napisz do nas, a je usuniemy."],
      ["11. Bezpieczeństwo", "Połączenia są szyfrowane. Klucze API trzymamy zaszyfrowane, dostęp do panelu administratora wymaga drugiego składnika logowania, a pliki i baza nie są publicznie dostępne, poza mapami i modelami, które są opublikowane."],
      ["12. Zmiany", "Gdy zmienimy sposób używania danych, zaktualizujemy tę stronę, a o ważnych zmianach uprzedzimy na stronie lub e-mailem."],
    ],
  };

  // Google Play and the App Store show this address next to the game, so it has to work without signing in and speak English too.
  const DELETE = {
    title: "Usuwanie konta",
    lead: "Jak usunąć konto Custom Games Factory (gra CGFClient) i jego dane. / How to delete a Custom Games Factory account and its data.",
    parts: [
      ["W grze", "Opcje → Konto → Usuń konto. Konto znika od razu."],
      ["Na stronie", "Zaloguj się na customgamesfactory.com, wejdź w Studio → Konto i kliknij „Usuń konto”."],
      ["E-mailem", "Nie możesz się zalogować? Napisz na " + MAIL + " z adresu, na który założono konto. Usuniemy je w ciągu 30 dni."],
      ["Co usuwamy", ["adres e-mail i dane logowania,", "nick,", "mapy, modele i niewykorzystane kredyty."],
        "Zostają dane o płatnościach, których wymagają przepisy podatkowe, oraz zgłoszenia naruszeń, przechowywane najwyżej 12 miesięcy."],
      ["In English", "In the game: Options → Account → Delete account. On the site: sign in, open Studio → Account and choose “Delete account”. If you cannot sign in, write to " + MAIL + " from the address of the account and we will delete it within 30 days.",
        "We delete your e-mail address and sign-in data, nickname, maps, models and unused credits. We keep payment records required by tax law and reports of abuse for up to 12 months."],
    ],
  };

  const PAGES = { "/terms": TERMS, "/privacy": PRIVACY, "/delete-account": DELETE };

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function link(text, href, blank) {
    const node = el("a", "", text);
    node.href = href;
    if (blank) node.target = "_blank";
    return node;
  }

  // The address in a text becomes a link.
  function paragraph(tag, text) {
    const node = el(tag);
    text.split(MAIL).forEach((part, i) => {
      if (i) node.append(link(MAIL, "mailto:" + MAIL));
      node.append(part);
    });
    return node;
  }

  function render(root, path) {
    const page = PAGES[path];
    const article = el("article", "legal");
    article.translate = false;
    article.append(el("h1", "", page.title), el("p", "legal-lead", page.lead));
    if (path !== "/delete-account" && window.CGFLanguage && window.CGFLanguage.now === "en") {
      const note = el("p", "muted", "This page is available only in Polish. Questions in English are welcome: ");
      note.lang = "en";
      note.append(link(MAIL, "mailto:" + MAIL));
      article.prepend(note);
    }
    const news = path !== "/delete-account" && Date.now() < CHANGE.until ? [["Co się zmienia", ...CHANGE.parts]] : [];
    [...news, ...page.parts].forEach(([title, ...parts]) => {
      article.append(el("h2", "", title));
      parts.forEach((part) => {
        if (!Array.isArray(part)) return article.append(paragraph("p", part));
        const list = el("ul");
        list.append(...part.map((item) => paragraph("li", item)));
        article.append(list);
      });
    });
    const other = path === "/terms" ? link("Polityka prywatności", "/privacy") : link("Regulamin", "/terms");
    const end = el("p", "muted", VERSION + " ");
    end.append(other);
    article.append(end);
    document.title = page.title + " · Custom Games Factory";
    root.replaceChildren(article);
  }

  // Before a purchase. The box starts empty, and without it there is no order.
  function purchaseConsent() {
    const label = el("label", "legal-consent");
    const box = el("input");
    box.type = "checkbox";
    label.append(box);
    const text = el("span");
    text.append("Akceptuję ", link("regulamin", "/terms", true), " i chcę dostać kredyty od razu. Wiem, że w ciągu 14 dni mogę odstąpić od umowy i dostać zwrot za niewykorzystane kredyty.");
    label.append(text);
    return { label, box };
  }

  function footer() {
    const node = el("footer", "site-footer");
    node.append(el("span", "", "© 2026 Custom Games Factory"), el("span", "", "provided by ZróbPostęp"), link("Regulamin", "/terms"), link("Prywatność", "/privacy"), link("Kontakt i zgłoszenia", "mailto:" + MAIL));
    if (Date.now() < CHANGE.until) {
      const change = link(CHANGE.link, "/terms");
      change.className = "site-footer-news";
      node.prepend(change);
    }
    document.body.append(node);
  }

  if (typeof module !== "undefined") module.exports = { CHANGE, MAIL, OWNER, PAGES, VERSION };
  else {
    window.CGFLegal = { has: (path) => Object.hasOwn(PAGES, path), purchaseConsent, render };
    footer();
  }
})();
