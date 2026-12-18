# Custom Games Factory — research podobnych rozwiązań

Publiczna marka: **Custom Games Factory**. Repo: `CustomGamesFactory`.

**Data:** 18 grudnia 2026, Europe/Warsaw  
**Robocza nazwa repo:** GameFactory  
**Punkt wyjścia:** HeavenFall (Unity 6000.6, URP, NGO, scena `GrayboxArena`, paczki `.hfmap.json`)  
**Cel produktu:** workflow jak custom mapy Warcraft III — autor składa szablon trybu, mapę i modele według guideline’ów, pakuje plik, wrzuca na serwer, gra odpala paczkę **bez rebuildu klienta**. Widok główny: **3D jak HeavenFall** (postać, kamera za plecami / third-person). **Osobny tryb:** strategia / rzut izometryczny.

Ten dokument jest researchiem, nie specyfikacją implementacji. Domeny sprawdzone przez RDAP Verisign i DNS w tej samej sesji; **wolna w RDAP nie znaczy, że da się ją kupić jutro**, i to nie jest porada prawna o znaku towarowym.

---

## 1. Nazwa i domena .com

### Co jest zajęte

| Domena | Stan RDAP (18 XII 2026) |
|--------|-------------------------|
| `gamefactory.com` | zajęta |
| `game-factory.com` | zajęta |
| `playgamefactory.com` | zajęta |
| `thegamefactory.com` | zajęta |
| `gamefactorystudio.com` | zajęta |
| `gamefactoryhq.com` | zajęta |
| `mapforge.com`, `mapfactory.com`, `worldforge.com`, `modeforge.com` | zajęte |
| `customlobby.com`, `customgames.com`, `openlobby.com` | zajęte |
| `arenafactory.com`, `kitfactory.com`, `modefactory.com` | zajęte |
| `heavenfall.com`, `ascensio.com` | zajęte |

„Game Factory” jako fraza jest zajęta rynkowo i domenowo. Repo może nazywać się `GameFactory`. Publiczna marka potrzebuje innej domeny `.com`.

### Kandydaci wolni w RDAP + brak NS w DNS

Sprawdzone ponownie tuż przed zapisaniem dokumentu: RDAP `404` i brak rekordu NS.

| Domena | Dlaczego warto | Ryzyko |
|--------|----------------|--------|
| **`customgamesfactory.com`** | Liczba mnoga: fabryka custom games, jak w WC3 i Dota 2. | Długa. Łatwo pomylić z `customgamefactory.com`. |
| `customgamefactory.com` | Krótsza o jedną literę, bliżej nazwy GameFactory. | Brakuje `s`, którego ludzie dopiszą albo zgubią. |
| `gamefactorylabs.com` | Krótsza, „labs” sugeruje narzędzia i szablony. | Słabiej mówi o grze. |
| `gamefactoryio.com` | Klasyczny sufiks produktu. | `.io` bywa droższe, tu chodzi o `.com` z `io` w nazwie — mylące. |
| `lobbyfactory.com` | Lobby to serce kultury WC3. | Nie mówi o mapach ani 3D. |
| `customgames3d.com` | Od razu odróżnia się od WC3: 3D, nie tylko RTS. | Mało „fabryki”. |
| `custommaplobby.com` | Mapa + lobby, język graczy WC3. | Wąskie. |
| `packlobby.com` | Paczka + lobby; pasuje do „wrzuć plik, hostuj pokój”. | Mało znane słowo. |
| `gamekitforge.com` | Kit trybu + kuźnia. | „Forge” jest przeładowane (Halo Forge). |
| `mapkitfactory.com` | Fabryka kitów map. | Suche. |
| `actioniso.com` / `isoaction.com` | Dual view: akcja 3D i izometria. | Nie mówi o UGC. |
| `custommodes.com` | Szablony trybów. | Zbyt ogólne. |
| `playcustommaps.com` | Proste dla gracza. | Słaba marka. |

### Rekomendacja

1. **Repo:** `GameFactory` — zgodnie z prośbą.
2. **Marka publiczna na start:** **Custom Games Factory**.
3. **Domena do kupienia w pierwszej kolejności:** **`customgamesfactory.com`**. Przekierowanie: `customgamefactory.com`.
4. **Zapas, jeśli rejestrator odmówi albo znak koliduje:** `lobbyfactory.com`, `customgames3d.com`, `packlobby.com`.
5. Przed zakupem: WHOIS/registrar, znak towarowy w EUIPO/USPTO, handle social. RDAP z tej maszyny to sygnał, nie rezerwacja.

Nie kupowałem żadnej domeny.

---

## 2. Czego szukamy (kontrakt produktu)

Workflow, który użytkownik opisał, da się rozłożyć na pięć kroków. Każda platforma z researchu realizuje część z nich; żadna nie daje całego zestawu „WC3 lobby + third-person 3D + osobna izometria + paczka bez rebuildu” w jednym, żywym produkcie.

```text
1. Szablon trybu     (arena FFA, coop boss, race, TD, skirmish izo…)
2. Mapa / layout     (teren albo dysk + katalog obiektów)
3. Modele 3D         (postacie, jednostki, propsy według guideline)
4. Paczka            (jeden plik albo zip z manifestem, hashem, limitem)
5. Host bez rebuildu (klient już ma runtime; paczka to dane)
```

Dwa widoki to **dwa tryby kamery i sterowania**, nie dwa silniki:

| Tryb | Kamera | Sterowanie | Przykład z rynku |
|------|--------|------------|------------------|
| **Akcja 3D** | Third-person / over-shoulder, jak HeavenFall | WASD, skillshot, kamera za postacią | HeavenFall, Roblox Classic, Fortnite Creative third person, Core TPS |
| **Strategia izo** | Stały kąt, zoom, często orthographic albo wąski FOV | Zaznaczanie, rozkazy, minimapa | WC3, AoE, CoH, Zero-K, Core isometric template |

WC3 samo w sobie jest **3D z kamerą izometryczną**. Custom mapy czasem łamią tę kamerę triggerami albo skryptami (Reforged: Camera Palette, społecznościowe systemy typu MagiCam). HeavenFall idzie odwrotnie: startuje od third-person i dokłada izometrię jako osobny tryb. Paczka powinna deklarować `view: action3d | isometric`, a runtime wybiera kamerę, input i HUD. Mieszanie widoków w jednym meczu to osobna decyzja, nie default.

---

## 3. Punkt wyjścia: co HeavenFall już ma

To nie jest start od zera. Na `main` HeavenFall ma zalążek fabryki map, celowo węższy niż WC3.

| Element | Stan w HeavenFall |
|---------|-------------------|
| Paczka | `.hfmap.json` — dane, nie scena Unity |
| Oficjalne mapy | `arena`, `roost`; layout version **9** |
| Katalog | Zamknięte id: `floor_octagon`, `rim`, `cover_*`, `roost`, `cloud`, dummy, pad, spawn, boss, bounds |
| Logika | Zamknięty graf czasowników: `set_mode`, `set_score_limit`, `start_match`, `spawn_catalog`, `announce` |
| Walidacja | `HfMapValidator`, hash `HfMapHasher`, `blessed` tylko po zgodnym hashu |
| Host | `MapHostGate` **odrzuca importy** — mesh spoza katalogu nie idzie z pokojem |
| Transfer szkicu | `MapPackMessenger`, limit **8 KB**; oficjalna mapa jedzie jako id w `hf_map` |
| Postać | `CharacterGate`: URP Lit, ≤ **20 000** tris, wzrost 1,4–2,2 m, stopy przy Y=0, bez klucza API w kliencie |
| Warsztat | Lokalna półka `HeavenFallMaps`; workshop w UI jest schowany |
| Scena | Jedna scena gameplay: `GrayboxArena` |
| Combat / NGO | Stabilne; paczka nie przepisuje `NetworkBehaviour` |

Luki względem wizji GameFactory, widoczne już w skillu map-factory i w wcześniejszym review fabryki:

- Hostowana gra nie przyjmuje custom meshy.
- Szkic 8 KB nie uniesie GLB postaci ani mapy z importami.
- Katalog nie stawia jeszcze wszystkich obiektów w świecie tak, jak obiecuje JSON.
- Nie ma edytora dla gracza na poziomie World Editora.
- Nie ma trybu izometrycznego.
- Prompt do mapy nie emituje C# ani Lua — i to jest dobra decyzja na start, nie brak.

GameFactory ma sens jako **osobne repo i osobny runtime**, które biorą z HeavenFall kontrakt (dane, katalog, gate, hash), a nie cały duel FFA.

---

## 4. Lekcja z Warcraft III — wzorzec, nie klon

### Dlaczego WC3 wygrało kulturę custom games

World Editor szedł z grą za darmo. Był **łatwy na wejściu i głęboki później**: funmapa w weekend, DotA po latach iteracji. Blizzard dał bohaterów, poziomy i przedmioty w silniku, więc mapper nie budował RPG od zera. Z edytora wyszły gatunki: DotA (korzeń MOBA, później LoL i Dota 2), tower defense (Legion TD, Gem TD), arena, footman, ORPG.

Drugi filar to **lobby**. Gracz widział otwarte gry, nazwę pokoju, mapę, liczbę miejsc, ping. Hostował znajomy. Czat i kanały trzymały ludzi między meczami. Transfer mapy był peer-to-peer od hosta (później także cache w chmurze). To jest model społeczny, nie tylko techniczny.

### Anatomia pliku mapy

`.w3m` / `.w3x` to archiwum MPQ z nagłówkiem `HM3W`. W środku, między innymi:

| Plik | Rola |
|------|------|
| `war3map.w3i` | Nazwa, autor, gracze, flagi; bit melee vs custom |
| `war3map.w3e` | Teren |
| `war3map.doo` / units | Doodady, jednostki |
| `war3map.w3u` / `w3a` / `w3t`… | Object data: jednostki, ability, itemy |
| `war3map.wtg` + `wct` | Źródło triggerów w edytorze |
| `war3map.j` (albo `.lua` od 1.31) | To, co runtime naprawdę wykonuje |
| `war3map.imp` + `war3mapImported\` | Importy: modele MDX/MDL, tekstury BLP, dźwięki |
| minimapa, pathing, regiony, kamery | Podgląd i AI |

Dwie warstwy, które GameFactory powinno skopiować jako ideę:

1. **Edytor trzyma źródło** (GUI + własne assety).
2. **Gra ładuje skompilowaną, zwalidowaną paczkę**, nie projekt edytora.

Melee vs custom to flaga w manifeście, nie zgadywanie po skrypcie. Oficjalne szablony GameFactory powinny być „blessed melee”: znany hash, ten sam plik na każdym peerze. Custom paczka ma własną flagę i własną ścieżkę zaufania.

### Limity rozmiaru — lekcja na 3D

| Era | Limit multiplayer (orientacyjnie) |
|-----|----------------------------------|
| Przed 1.24b | 4 MB |
| Od 1.24b | 8 MB |
| 1.27b (XII 2016) | 128 MB |
| Później / Reforged | Społeczność podaje 256 MB, część mówi ~512 MB; Blizzard nie publikuje jednej twardej liczby w źródłach, które tu zebrano |

Nawet po podniesieniu limitu mapperzy trzymają mapy małe, bo lobby czeka na download. Host boty historycznie dławiły transfer. Dla GLB postaci i tekstur 3D to jest **główne ryzyko UX**: ładna mapa, na którą nikt nie chce czekać. Potrzebne są budżety, warianty (full / lite) i cache po hashu, nie sam „większy limit”.

### Kamera WC3 vs wizja HeavenFall

Domyślnie WC3 to kamera RTS. Third-person w WC3 to hack mapy, nie tryb produktu. GameFactory robi odwrotnie: **akcja 3D jest first-class**, izometria jest osobnym szablonem trybu z własnym HUD-em (zaznaczenie, grupy, minimapa). Nie warto udawać, że jedna kamera obsłuży FFA skillshot i skirmish 4v4.

### Czego nie kopiować z WC3

- JASS/Lua z pełnym dostępem do silnika na pierwszym shipie — za duża powierzchnia cheatów i desyncu.
- Import dowolnego MDX bez budżetu tris/tekstur — dziś to GLB bez limitu zabije Androida.
- Zależność od jednego peera jako jedynego CDN — przy paczkach 3D lepiej cache serwera + hash.
- Protekcja map przez korupcję archiwum — społeczność WC3 tak robiła, to psuje zaufanie.

---

## 5. Mapa porównawcza

Ocena: **blisko wizji** = paczka/tryb + multiplayer + autorstwo poza rebuildem klienta. **Daleko** = inny gatunek albo martwa platforma, ale z jedną dobrą lekcją.

| Platforma | Autorstwo | Runtime bez rebuildu gry | Lobby / discovery | Custom 3D meshe | Kamera | Lekcja dla GameFactory |
|-----------|-----------|---------------------------|-------------------|-----------------|--------|------------------------|
| **WC3 World Editor** | Edytor w grze | Tak, mapa to plik | Lista gier, host | Import MDX | Izo RTS, da się nadpisać | Wzorzec kulturowy |
| **SC2 Galaxy / Arcade** | Potężny, trudny edytor | Tak | Arcade + słabe open lobby na starcie | Tak | Izo RTS | Mocniejszy edytor nie uratował kultury, gdy lobby było słabe |
| **Stormgate** | Map / Data / Trigger w kliencie | Tak; P2P map download był jeszcze domykany | Custom games | Dane + edytor | Izo RTS | Świadomy następca WC3/SC2; społeczność nadal krucha |
| **Dota 2 Arcade** | Hammer, Lua, Panorama, modele | Tak, Workshop | Strona trybu + lista lobby | Tak | Głównie z góry jak Dota | Najlepszy żywy spadkobierca lobby WC3 |
| **AoE II / IV** | Scenario / Content Editor | Tak | Custom scenario w lobby, Workshop / mods | Ograniczone | Izo | Osobny tryb „custom scenario” w hoście |
| **CoH 2 / 3** | World Builder / Essence Editor | Tak po Build Mod | Custom lobby + Workshop | Tak, w ramach edytora | Izo | Build → wybór w lobby → auto-subscribe |
| **BAR / Zero-K (Spring)** | Pipeline zewnętrzny, Lua map | Tak | Lobby społeczności | Modele mapy | Izo | Certyfikacja mapy zanim wejdzie do puli |
| **Roblox** | Studio + Luau | Publikacja do chmury Roblox | Ogromne | Import, limit 20k tris/mesh | FPP/TPP, izo skryptem | Budżet mesha; cloud-first, nie plik gracza |
| **UEFN / Fortnite** | Unreal + Verse + devices | Publikacja wyspy | Discover w Fortnite | Tak, cook Epic | TPP, FPP, fixed angle | Budżet pamięci 300 MiB na publikację; review |
| **Rec Room Studio** | Unity plugin + Circuits | Upload do Rec Room | Wewnątrz Rec Room | Import w Unity | VR / 3D social | **Zamknięte 1 VI 2026.** Unity-as-editor bez własnego runtime = zakładnik hosta |
| **Core (Manticore)** | Edytor + Lua + szablony kamer | Publikacja do Core | Core World | Głównie kitbash | FPP, TPP, top-down, **isometric**, side | Szablony kamer jako first-class; platforma w stagnacji |
| **VRChat** | Unity SDK + Udon | Upload świata | Worlds / Labs | Tak | Dowolna w Unity | Limity 200 MB PC / 100 MB Quest; cooking po stronie SDK |
| **Halo Infinite Forge** | W grze | Publikacja pliku | Custom games + playlisty | Prefaby, bez dowolnego DCC pipeline jak WC3 | FPS | Prefab sharing; copy protection |
| **Mario Maker 2** | W grze, zamknięty zestaw | Upload kursu | Course World, ID | Nie | 2D | Musisz przejść kurs, zanim wrzucisz — tani walidator |
| **Dreams** | Głębokie tworzenie | DreamSurfing | W Dreams | Własna rzeźba | Różne | Remix; ciężki publishing |
| **Overwatch Workshop** | Reguły, bez geometrii | Tak | Custom games | Nie | FPS | Tryb bez mapy to za mało dla tej wizji |
| **Garry’s Mod** | Lua + BSP + Workshop | Tak | Serwery | Tak | FPP sandbox | Pełny mod; za szeroki na start, świetny jako antywzorzec scope |
| **Cities: Skylines** | Edytory w grze, C# przy starcie | Tak | Paradox Mods | Import assetów | Różne | Unity da się moddować, gdy runtime jest zaprojektowany z góry |
| **Minecraft** | Świat + datapacki; Bedrock voxelizuje GLB | Tak | Serwery | Voxel, nie mesh combat | FPP | Inny kontrakt świata |
| **Factorio** | Lua + prototypy | Restart z modami | Multiplayer z tym samym zestawem | Sprite | Top-down | Hash zestawu modów przed joinem |
| **HeavenFall dziś** | JSON + katalog | Częściowo | Pokoje 2–4 | Gate blokuje import w hoście | Third-person | Baza kontraktu, nie gotowy GameFactory |

---

## 6. Case studies

### 6.1 Warcraft III — wzorzec

**Co działa:** jeden plik, World Editor, melee vs custom, import modeli, triggery, lobby, download od hosta, gatunki rodzą się z ograniczeń silnika.

**Czego brakuje względem wizji:** first-class third-person, nowoczesny pipeline GLB/PBR, mobile, walidacja pod Android.

**Dla GameFactory:** skopiować pętlę *zrób → spakuj → hostuj → gość dociąga → gracie*, nie format MPQ.

### 6.2 StarCraft II Arcade — ostrzeżenie

Edytor Galaxy był mocniejszy od WC3. Społeczność i tak została przy Warcraftcie. Powody, które wracają na Hive i forach: próg wejścia, ranking popularności, który zakopywał nowe mapy, oraz lobby gorsze od Battle.net 1.0. Późniejsze łatki dodały waiting list, ale kultura już się przesunęła.

**Lekcja:** discovery i hostowanie są produktem. Sam edytor nie wystarczy. Nowa mapa musi dać się znaleźć w dniu publikacji, nie tylko „kiedyś w top 10”.

### 6.3 Stormgate — duchowy następca RTS

Frost Giant od początku mówił o custom games i lobby. Terrain Editor alpha pozwalał hostować mapę; gość nie potrzebował dostępu do edytora. W marcu 2026 studio ogłosiło pełne otwarcie Map, Data i Trigger Editora. Jednocześnie komunikaty Steam mówiły o offline i o P2P download map jako o pracy jeszcze przed nimi; multiplayer bywał wyłączany przy przejściu na offline.

**Lekcja:** nawet studio z DNA WC3 najpierw dowozi edytor i dopiero potem tani join. GameFactory nie powinno ogłaszać „jak WC3”, zanim gość umie wejść do cudzej paczki jednym kliknięciem.

### 6.4 Dota 2 Custom Games — żywe lobby

Valve dało stronę trybu, przycisk Play (najniższy ping / nowe lobby), prywatne lobby, które można otworzyć, listę gier z filtrami, czat trybu, Lua, Hammer, import modeli, Panorama UI. To najbliższy współczesny odpowiednik „wchodzę i widzę, w co ludzie grają”.

**Lekcja:** katalog trybów + lista lobby + szybki join. Hash i wersja paczki muszą być na liście, żeby nie łączyć różnych buildów mapy.

### 6.5 Age of Empires i Company of Heroes — izometria z Workshopem

AoE II DE: scenariusz z edytora, Mod Manager, host wybiera Custom Scenario, goście subskrybują. AoE IV Content Editor rozdziela Crafted Maps, Generated Maps, Tuning Packs i Game Modes (Lua/SCAR) — cztery poziomy trudności autorstwa.

CoH 3: Essence Editor, Build Mod, wybór w custom lobby, auto-download z Workshopu, aktualizacje subskrypcji. Kamera izometryczna jest trybem gry, nie hackiem.

**Lekcja dla trybu strategii:** mapa RTS to osobny typ paczki (`view: isometric`) z własnym walidatorem: start locations, pathing, zasoby, symetria — nie ten sam dysk FFA co HeavenFall.

### 6.6 Beyond All Reason / Zero-K — certyfikacja

BAR nie ma prostego edytora w kliencie. Mapa to pipeline: heightmapa, tekstury, `mapinfo.lua`, archiwum `.sd7`. Wejście do puli wymaga jakości i często certyfikacji. Zero-K ma podobny, bardziej udokumentowany folder mapy; społeczność buduje nawet generatory (Atlas Map Forge).

**Lekcja:** otwarty upload bez gate’u zaleje lobby mapami niegrywalnymi. Blessed / certified / community to trzy półki, nie jedna.

### 6.7 Roblox — skala i budżet mesha

Studio, Luau, multiplayer po stronie Roblox, publikacja do chmury. Import FBX/glTF/OBJ. Pojedynczy mesh: **do 20 000 trójkątów** (awatary mają ostrzejsze limity). Kamera domyślnie third-person z zoomem do first-person; izometrię robi się skryptem. Orthographic w Studio był beta i nie dla opublikowanych gier, według dokumentacji z tej sesji.

**Lekcja:** 20k tris na mesh to ten sam rząd wielkości co `CharacterGate.MaxPolys` w HeavenFall. To dobry default na postać mobile. Roblox nie jest modelem dystrybucji dla GameFactory, jeśli paczka ma być plikiem gracza i działać na własnym NGO/Relay.

### 6.8 UEFN — jakość 3D i budżet publikacji

Unreal Editor for Fortnite, Verse, devices, publikacja wyspy na wszystkie platformy Fortnite. Publishing memory budget: **300 MiB** cooked; powyżej nie da się opublikować. Creative ma urządzenia kamer: third person, first person, fixed point, fixed angle (top-down / isometric).

**Lekcja:** budżet liczony po cooku, widoczny w edytorze, twardy przy publikacji. Fixed-angle camera jako urządzenie trybu, nie jako osobna gra.

### 6.9 Rec Room Studio — Unity jako edytor, cudzy runtime

Partnerstwo z Unity: scena Rec Room otwierana w Unity, import assetów, ProBuilder, Circuits, upload z powrotem. 1 czerwca 2026 Rec Room zamknął logowanie, rec.net i serwery Studio. Twórcy nie dostali działającej kopii pokoi, tylko eksport danych do odtworzenia gdzie indziej.

**Lekcja twarda:** jeśli GameFactory ma przeżyć jako repo i produkt, **runtime musi być Wasz**. Unity może być edytorem albo nawet klientem, ale paczka nie może żyć wyłącznie na cudzej platformie UGC. Rec Room pokazał też sufit: sam Maker Pen nie wystarczał profesjonalistom, więc wpuścili Unity — i uzależnili ich od swoich serwerów cook/upload.

### 6.10 Core — szablony kamer, w tym izometria

Core (Unreal) dawał frameworki third-person, first-person i top-down oraz szablony kamer: FPP, TPP, top-down, **isometric**, side scroller. Kitbash z biblioteki launchera trzymał download mały. Lua, hostowane serwery, publikacja jednym przyciskiem. Stan na grudzień 2026: platforma nadal online, ale bez świeżych patch notes od października 2023; studio poszło w inny tytuł.

**Lekcja:** szablon kamery należy do szablonu trybu. Core jest też ostrzeżeniem produktowym: UGC platforma bez stałego dowożenia umiera przy życiu.

### 6.11 VRChat — Unity SDK i limity wagi

Świat robi się w Unity + VRChat SDK, upload przez Build & Publish, logika w Udon (nie dowolny C#). Dokumentacja creators: trzymaj świat poniżej **200 MB** na PC; Quest **100 MB**. Community Labs: limit publikacji, trust rank. To cooking po stronie SDK, nie „wrzuć FBX do działającej gry”.

**Lekcja:** nawet Unity UGC nie ładuje projektu Unity u gracza. Ładuje zbudowany, sprawdzony bundle. GameFactory na Androidzie powinno mieć budżet bliżej Quest/mobile niż PC Rec Room.

### 6.12 Halo Forge, Mario Maker, Dreams, LBP — zamknięty zestaw

Forge: obiekty, prefaby, publikacja, custom games, później nawet playlisty. Mario Maker: kurs musi być przechodzalny przed uploadem; sharing przez ID. Dreams: głęboka kreacja, remix, cięższy publishing. LittleBigPlanet spopularyzował tworzenie na konsoli.

**Lekcja:** walidator „da się ukończyć / da się zespawnować / są starty” przed publikacją. Zamknięty katalog na start jest cnotą Mario Makera, nie wstydem.

### 6.13 Overwatch Workshop — reguły bez mapy

Warsztat zmienia zasady na oficjalnych mapach. Geometrii nie ma. To dobry model dla mutatorów HeavenFall (first-to-N, spawn), za słaby jako cała wizja GameFactory.

### 6.14 Garry’s Mod, Tabletop Simulator, Trackmania

GMod: pełny sandbox, Lua, mapy BSP, Workshop; addon do 2 GB po zmianach 2020. TTS: stoły i assety graczy. Trackmania: edytor bloków, twardy limit mapy online (historycznie kilka MB, później podniesiony).

**Lekcja:** GMod pokazuje sufit wolności i dno moderacji. Trackmania pokazuje, że mały, twardy format mapy skaluje się społecznościowo lepiej niż „wrzuć co chcesz”.

### 6.15 Cities: Skylines — Unity z modami

Gra na Unity z edytorami map, assetów i scenariuszy **wewnątrz gry**. Skrypty C# kompilowane przy starcie. Custom assety w Cities: Skylines II: import mesha w edytorze, submit na Paradox Mods. Praca FDG 2021 o moddingu silników podkreśla, że Unity samo z siebie nie jest przyjazne modom; trzeba zbudować runtime i edytor w grze.

**Lekcja:** Unity jest OK. Brak wbudowanego „World Editora” to luka produktowa, nie wyrok na silnik.

---

## 7. Dwa widoki: akcja 3D i izometria

### 7.1 Dlaczego osobny tryb, nie przełącznik w locie

Third-person i izometria różnią się prawie wszystkim poza meshami:

| | Akcja 3D (HeavenFall) | Strategia izo |
|--|----------------------|---------------|
| Cel kamery | Postać lokalna | Punkt na mapie / średnia zaznaczenia |
| Input | Ruch postaci, skill | Select, rozkaz, grupy, edge pan |
| HUD | Kit skilli, HP, crosshair/lock | Minimap, panel jednostki, kolejka |
| Czytelność | Sylwetka, telegraph | Kolor drużyny, pierścień zaznaczenia, ikona |
| Netcode | Pozycja, animacja, hit | Rozkazy, stan ekonomii, fog |
| Mapa | Dysk, cover, spawn | Pathing, choke, start, zasoby |
| AI | Proste | Ścieżki, formacje |

Wspólne mogą być: paczka, katalog jednostek, GLB, hash, lobby, konto. Osobne: kamera, input, HUD, walidator mapy, ewentualnie tick symulacji.

### 7.2 Jak robią to inni

- **Core:** osobne szablony kamer, w tym isometric 45°.
- **Fortnite Creative:** Fixed Angle Camera do top-down / isometric, osobno od Third Person Controls.
- **Roblox:** third-person wbudowany; izometria to własny skrypt kamery.
- **WC3 / AoE / CoH:** izometria jest kamerą domyślną całego produktu.
- **HeavenFall:** third-person jest kamerą domyślną; izometrii nie ma.

GameFactory powinno mieć w manifeście trybu pole widoku i **zabronić** mapie akcji startować w kamerze RTS bez szablonu strategii, i odwrotnie.

### 7.3 Asset pod dwa widoki

Jeden GLB postaci może obsłużyć oba tryby, jeśli guideline wymusi:

- pivot u stóp, skala w metrach, przód +Z albo jasno opisany yaw,
- budżet tris i tekstur pod mobile,
- czytelna sylwetka z 12–20 m (izo) i z 3–6 m (akcja),
- osobne LOD albo przynajmniej limit materiałów,
- animacje: idle / walk / attack wystarczą na izo; akcja potrzebuje skilli.

Mapa izo potrzebuje większego terenu i minimapy. Mapa akcji HeavenFall dziś to dysk ~70 m. To dwa szablony layoutu, nie jeden „rozciągnięty” dysk.

### 7.4 Kolejność

Najpierw dowieźć pętlę WC3 na **jednym** widoku — tym, który HeavenFall już umie, czyli akcja 3D. Szablon izo jako drugi runtime kamery na tej samej paczce i tym samym lobby. Odwrotna kolejność buduje RTS, zanim custom mapa w ogóle wstanie.

---

## 8. Silnik: Unity wystarczy, własny nie jest wymagany

Wcześniejsza analiza możliwości Unity (nie kodu HeavenFall) zostaje w mocy i research platform ją wzmacnia.

### Co Unity umie bez rebuildu klienta

| Potrzeba | Mechanizm |
|----------|-----------|
| Modele, których nie było w buildzie | glTF/GLB w runtime: oficjalny **glTFast** (`com.unity.cloud.gltfast`), też IL2CPP |
| Tekstury, audio, JSON | Zwykłe pliki + dekodery |
| Oficjalne paczki live | Addressables / AssetBundles — ale **budowane narzędziem Unity**, per platforma |
| Logika mapy | Dane (graf czasowników) albo sandbox Lua (**MoonSharp**, hard sandbox, IL2CPP) |
| UI | UGUI / UI Toolkit w kliencie; paczka podaje teksty i id |

### Czego Unity nie umie (i nie trzeba obchodzić na start)

| Chęć | Dlaczego nie |
|------|----------------|
| Gracz wrzuca FBX, gra importuje | `ModelImporter` jest w `UnityEditor`, nie w playerze. Runtime FBX nie jest wspierany. |
| Paczka niesie nowe C# | IL2CPP nie ładuje assembly. Android HeavenFall jest w tej klasie buildów. |
| Jeden AssetBundle od gracza na PC i Android | Bundle jest per build target. Twórca bez SDK Androida nie ugotuje paczki mobilnej. |
| Pełny projekt Unity jako mapa | Gracz nie ma Waszego projektu ani licencji pipeline’u. VRChat i Rec Room i tak cookują. |

**Wniosek:** własny silnik nie jest potrzebny, żeby zrobić WC3-like bez rebuildu. Potrzebny jest **runtime danych**: manifest + GLB + katalog albo sandboxed script + walidator. AssetBundle zostaje dla treści oficjalnej i ewentualnego cloud cookingu później (model mod.io: twórca wgrywa źródło, chmura buduje pod konsole). Na start PC+Android: **GLB + JSON**, nie bundle od gracza.

Godot 4 też ładuje glTF w runtime (`GLTFDocument`). To nie jest powód do migracji HeavenFall. GameFactory może być nowym projektem Unity, żeby reuse’ować URP, Input System, NGO i konta.

Uncooked C# od graczy (model Cities: Skylines na PC) odpada na Android/IL2CPP i na zaufaniu lobby.

---

## 9. Paczka, guideline, walidacja

### 9.1 Format

Jeden plik dla gracza, jak `.w3x`:

```text
mymode.gpack          zip
  manifest.json       id, autor, wersja schematu, view, mode template, hash, budgets
  map.json            layout, spawny, katalog albo heightmapa izo
  logic.json          graf czasowników  — albo logic/*.lua w sandboxie, później
  models/*.glb
  textures/           tylko jeśli nie siedzą w GLB
  audio/
  preview.png
  LICENSE.txt
```

Rozszerzenie robocze: `.gpack` albo `.gfpack`. Nie `.unity`, nie `.fbx`, nie `.dll`.

HeavenFall dziś ma `.hfmap.json` bez meshy i z limitem 8 KB na transfer szkicu. GameFactory musi **rozdzielić**:

- mały manifest na liście lobby (id, hash, rozmiar, view, nazwa),
- właściwą paczkę z CDN / cache, nie z właściwości sesji NGO.

### 9.2 Guideline dla autora (szkic, do osobnego dokumentu w repo)

**Paczka**

- schema version, semver paczki, hash SHA-256,
- `view`: `action3d` albo `isometric`,
- max rozmiar: startowo ostro, np. 32–64 MB na paczkę community; lite obowiązkowy powyżej progu,
- zakaz sekretów, zakaz wykonywalnych, zakaz ścieżek `..`.

**Model postaci / jednostki**

- GLB, URP Lit / Simple Lit po stronie runtime,
- ≤ 20 000 tris na start (zgodnie z HeavenFall i rzędem Roblox),
- jedna albo mało materiałów, tekstury potęgi 2, cap 1024 albo 2048,
- stopy na Y=0, wzrost w widełkach, przód opisany,
- bez kamer, świateł i skryptów w GLB,
- licencja w manifeście.

**Mapa akcji 3D**

- szablon: dysk / arena / wnętrze z budżetem,
- spawny, bounds, brak sealed box jeśli szablon tego wymaga,
- obiekty z katalogu albo z whitelist importów po gate.

**Mapa izo**

- rozmiar w kaflach albo metrach, start locations, pathing,
- minimapa preview,
- czytelność drużyn z góry.

**Logika**

- v1: tylko czasowniki szablonu (jak HeavenFall),
- v2: Lua w sandboxie, bez `io`/`os`, z limitem czasu i pamięci,
- nigdy surowy C#.

### 9.3 Gate przed hostem

Kolejność jak w udanych edytorach:

1. Schema i hash.
2. Budżet: bajty, tris, tekstury, liczba encji.
3. Licencja i sekrety.
4. Playability: spawny, start match, brak brakujących id.
5. Dopiero potem upload i host.

Mario Maker nie publikuje kursu, którego autor nie przeszedł. GameFactory może wymagać lokalnego smoke: załaduj paczkę, zespawnuj, zakończ mecz testowy.

Trzy półki zaufania:

| Półka | Kto | Host online |
|-------|-----|-------------|
| Official / blessed | Wy + hash | Tak, id wystarczy |
| Certified | Przeszła gate + ewentualnie review | Tak, pełna paczka |
| Local / workshop | Autor u siebie | Solo albo znajomi, nie publiczna lista |

HeavenFall już rozróżnia blessed i półkę gracza. GameFactory powinno to nazwać w UI.

---

## 10. Dystrybucja i lobby

### Czego uczy WC3, Dota 2 i porażki Arcade

Gracz custom games robi trzy rzeczy: **przegląda co jest hostowane**, **wchodzi**, **albo sam hostuje**. Katalog „najpopularniejsze z tygodnia” tego nie zastępuje.

Minimalny lobby GameFactory:

- lista otwartych gier: nazwa, tryb, mapa, `view`, gracze, ping, hash/wersja,
- host: wybór paczki z biblioteki, public/private, hasło,
- join: jeśli hash lokalny się zgadza, start; jeśli nie, download z cache serwera,
- po meczu paczka zostaje w bibliotece,
- czat lobby.

HeavenFall ma już pokoje 2–4, Dołącz / Stwórz, Relay i LAN. To dobry szkielet sesji. Brakuje listy map jako obywatela pierwszej kategorii i transferu paczki większej niż 8 KB.

### Skąd gość bierze bajty

| Model | Kto | Plus | Minus |
|-------|-----|------|-------|
| P2P od hosta | WC3 klasycznie | Zero kosztu CDN | Wolne, host pada |
| CDN + hash | Współczesne UGC | Szybki join, cache | Koszt i moderacja |
| Workshop / subskrypcja | Steam, Dota, CoH | Aktualizacje | Zależność od sklepu |
| Cloud cook | mod.io, VRChat, Rec Room | Konsole, mobile bundle | Cudza infrastruktura |

Na start PC+Android: **CDN albo object storage + hash**, P2P co najwyżej jako fallback LAN. Lista lobby niesie hash, nie plik.

### Rozmiar

Cel UX: join custom gry w czasie, który WC3 obiecywało przy małych mapach, nie przy 100 MB. Dlatego GLB muszą być agresywnie budżetowane, a preview i manifest jadą pierwsze.

---

## 11. Bezpieczeństwo, moderacja, prawo

Paczka od obcego to niezaufane wejście.

- Zip bomb, path traversal, ogromne tekstury — limity przed unpack.
- GLB: limit węzłów, tris, rozmiaru tekstury po zdekodowaniu (nie tylko bajtów pliku).
- Lua: sandbox, timeout, brak dostępu do plików i sieci.
- Treści: nazwy, preview, modele — report, takedown, hash ban.
- Licencje: autor oświadcza prawa do mesha; generator AI bez klucza w paczce (HeavenFall już tak składa `HfCharacterJob`).
- Cheaty: logika meczu po stronie hosta/serwera; klient nie ufa czasownikom z paczki bez walidacji.
- Desync: przy izo rozważyć lockstep albo serwer autorytatywny; akcja HeavenFall już stoi na NGO — nie mieszać modeli w jednym meczu bez projektu.

RODO / konta: osobny temat. Research UGC nie wymaga jeszcze projektu auth.

---

## 12. Rekomendowany kierunek dla repo GameFactory

### Produkt w jednym zdaniu

Klient GameFactory ładuje zwalidowaną paczkę trybu i mapy, hostuje lobby, goście dociągają paczkę po hashu i grają w widoku 3D albo — w osobnym szablonie — w izometrii, bez przebudowy gry.

### Czego nie robić

- Nie budować własnego silnika.
- Nie przyjmować FBX/C#/DLL od gracza.
- Nie robić od razu Galaxy Editora.
- Nie startować od izometrii, jeśli zespół ma działający third-person.
- Nie opierać runtime na Rec Room / Core / Roblox.
- Nie wkładać całej paczki w pole sesji multiplayer.

### Slice’y (kolejność techniczna, nie kalendarz)

1. **Repo + runtime loader:** manifest, hash, GLB przez glTFast, jedna scena, widok `action3d`.
2. **Szablon trybu:** jeden oficjalny (np. arena FFA albo prosty coop), katalog, validator, blessed hash.
3. **Biblioteka + lobby:** lista, host, join, download paczki, cache.
4. **Guideline + gate postaci:** 20k tris, URP, licencja; upload GLB tylko po gate.
5. **Drugi szablon widoku:** `isometric` — kamera, select, minimapa, osobny walidator mapy.
6. **Półka community:** certified vs local.
7. **Opcjonalnie później:** Lua sandbox, cloud cooking AssetBundle pod ściślejsze platformy, edytor w kliencie.

### Relacja do HeavenFall

HeavenFall zostaje grą: postacie, gacha, FFA, boss. GameFactory jest fabryką i runtime’em custom games. Wspólny może być język paczki (ewolucja `.hfmap`) i guideline mesha. Combat NGO HeavenFall nie musi być pierwszym systemem GameFactory, jeśli pierwszy szablon jest prostszy — ale nie trzeba też pisać netcode od zera, jeśli NGO już dowozi pokoje.

### Nazwa w repo

```text
GameFactory/                  # repo
  README.md                   # Custom Games Factory, domena customgamesfactory.com
  docs/research-similar.md    # ten dokument
  docs/pack-format.md
  docs/author-guidelines.md
  runtime/                    # Unity project
```

Dopóki repo nie istnieje, ten plik leży w store projektu HeavenFall jako deliverable do przeniesienia.

---

## 13. Ryzyka

| Ryzyko | Skąd | Mitygacja |
|--------|------|-----------|
| Lobby bez ludzi | SC2 Arcade | Lista hostów od dnia 1, nie sam katalog |
| Paczki za ciężkie | WC3 8 MB era, VRChat limity | Budżet, lite, cache |
| Android pada na GLB | Mobile GPU | 20k tris, cap tekstur, smoke na urządzeniu |
| Twórcy chcą FBX/C# | Przyzwyczajenie Unity | Guideline + konwerter GLB poza grą |
| Platforma UGC znika | Rec Room VI 2026, stagnacja Core | Własny runtime i format pliku |
| Zakres RTS + akcja naraz | Dwa gatunki | Dwa szablony, jeden format paczki |
| Moderacja meshy | Każde UGC 3D | Gate, report, certified |
| Domena / znak | `gamefactory.com` zajęte | `customgamesfactory.com` + sprawdzenie znaku |
| HeavenFall combat ruszony przy okazji | Pokusa | GameFactory osobne repo |

---

## 14. Źródła

Research z 18 XII 2026. Liczby limitów społecznościowych (np. aktualny cap map WC3) są oznaczone jako nieoficjalne tam, gdzie wydawca nie podaje jednej twardej wartości.

**Warcraft III i kultura custom**

- OpenWarcraft3, format W3M/W3X: https://corepunch.github.io/open-realm/games/warcraft-3/file-docs/w3x-w3m/
- OpenWar3, data formats: https://github.com/elevchyt/openwar3/blob/main/docs/wc3-data-formats.md
- Elil, Import/Export FAQ: https://www.elilz.com/importexport.html
- WC3 Map Doctor, limity rozmiaru: https://wc3mapdoctor.com/guides/map-too-large-to-download/
- Hive, patch 1.27b / 128 MB: https://www.hiveworkshop.com/threads/warcraft-iii-patch-1-27b.290447/
- Hive, limit 2026 (raporty społeczności): https://www.hiveworkshop.com/threads/maximum-map-file-size-limit-on-multiplayer-singleplayer.372843/
- PCGamesN, modding WC3 → DotA / LoL: https://www.pcgamesn.com/warcraft-iii/warcraft-3-mods-dota-league-of-legends
- Postmortem DotA: https://www.gamedeveloper.com/design/postmortem-i-defense-of-the-ancients-i-
- Wikipedia, Defense of the Ancients: https://en.wikipedia.org/wiki/Defense_of_the_Ancients
- Blizzard, Reforged 1.33 zoom i custom games: https://news.blizzard.com/en-us/article/23816417/warcraft-iii-reforged-patch-1-33-0-now-live
- WC3 Tracker, żywe lobby: https://wc3tracker.com/
- Hive, kamera Reforged / MagiCam: https://www.hiveworkshop.com/threads/magicam-free-form-camera-controls-and-utilities.354108/

**SC2, Stormgate, Dota 2**

- Hive, WC3 vs SC2 modding: https://www.hiveworkshop.com/threads/starcraft-2-vs-warcraft-3-modding-why-did-you-choose-warcraft.237894/
- Dota 2 Reborn, custom games: https://www.dota2.com/reborn/part2?l=english
- ModDota getting started: https://moddota.com/getting-started
- Stormgate terrain editor alpha: https://playstormgate.com/news/terrain-editor-alpha
- Stormgate community update, edytory otwarte: https://playstormgate.com/news/the-stormgate-community-update-now-live
- Frost Giant Q&A, custom games: https://www.moddb.com/features/frost-giant-stormgate-qa-w-ryan-schutter-howard-xing

**RTS izometryczne**

- AoE2 scenario editor: https://ugc.aoe2.rocks/scenarios/
- AoE II DE custom scenarios: https://www.ageofempires.com/news/play-these-custom-scenarios-with-all-your-friends-in-aoe-ii-de/
- AoE IV Content Editor: https://www.ageofempires.com/news/customize-your-battle-with-the-age-of-empires-iv-content-editor-beta/
- CoH 3 Essence Editor: https://community.companyofheroes.com/coh-franchise-home/company-of-heroes-3/blogs/24-company-of-heroes-3-essence-editor
- BAR mapping: https://www.beyondallreason.info/guide/mapping-1-file-structure-prerequisites
- Zero-K map guide: https://zero-k.info/mediawiki/ZK_Map_Making_Guide

**Nowoczesne UGC 3D**

- Roblox camera: https://create.roblox.com/docs/workspace/camera
- Roblox mesh spec, 20k tris: https://create.roblox.com/docs/art/modeling/specifications
- UEFN: https://www.unrealengine.com/en-US/uses/uefn-unreal-editor-for-fortnite
- UEFN memory 300 MiB: https://dev.epicgames.com/documentation/fortnite/memory-management-in-unreal-editor-for-fortnite
- Fortnite Creative cameras: https://dev.epicgames.com/documentation/fortnite/designing-with-cameras-and-controls-in-fortnite-creative
- Rec Room Studio: https://recroom.com/studio
- Rec Room shutdown 1 VI 2026: https://blog.recroom.com/posts/schools-out-for-rec-room
- Core cameras: https://docs.coregames.com/references/cameras_and_settings/
- VRChat first world: https://creators.vrchat.com/worlds/creating-your-first-world/
- VRChat Labs / 200 MB: https://creators.vrchat.com/worlds/submitting-a-world-to-be-made-public/
- Halo Infinite Forge: https://support.halowaypoint.com/hc/en-us/articles/10581874119828-Halo-Infinite-Forge-Overview
- Mario Maker 2 share: https://supermariomaker.nintendo.com/share/

**Unity i runtime content**

- glTFast runtime: https://docs.unity3d.com/Packages/com.unity.cloud.gltfast@6.22/manual/ImportRuntime.html
- Unity, Addressables vs glTF: https://unity.com/resources/runtime-asset-loading-technology-for-rt3d
- UnityEditor assembly, ModelImporter: https://docs.unity3d.com/6000.1/Documentation/ScriptReference/UnityEditor.html
- Unity staff: IL2CPP nie ładuje nowych skryptów z bundle: https://discussions.unity.com/t/loading-content-at-runtime-with-hololens-and-il2cpp/215907
- MoonSharp: https://github.com/moonsharp-devs/moonsharp
- mod.io Unity UGC: https://docs.mod.io/unity/ugc-best-practices
- FDG 2021, modding support of engines: https://dl.acm.org/doi/fullHtml/10.1145/3472538.3472574
- Cities: Skylines II custom assets: https://colossalorder.fi/news/development-diary-custom-assets/

**HeavenFall (stan repo)**

- `.cursor/skills/map-factory/SKILL.md`
- `docs/maps/README.md`, `docs/maps/arena.md`
- `Assets/Scripts/Maps/MapHostGate.cs`, `CharacterGate.cs`, `MapPackPayload.cs`

**Domeny**

- RDAP Verisign: `https://rdap.verisign.com/com/v1/domain/<name>`
- DNS NS lookup na tej maszynie dla rekomendowanych nazw

---

## 15. Krótka odpowiedź

Da się zbudować Custom Games Factory bez własnego silnika. Wzorzec to WC3: szablon, mapa, import modeli, jeden plik, lobby, gra bez rebuildu. Różnica: widok 3D jak HeavenFall jako tryb główny, izometria jako osobny szablon, meshe jako GLB, logika najpierw jako dane. `gamefactory.com` jest zajęte; na markę publiczną wybrana domena to **`customgamesfactory.com`**. Rec Room (Unity UGC) zamknął się w czerwcu 2026 — runtime i format paczki muszą być Wasze.
