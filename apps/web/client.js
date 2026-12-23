(function () {
  const PORTS = [17890, 8088];
  const MANIFEST_URL = "/download/client.json";
  const PHONE_MESSAGE = "Na tym telefonie nie ma jeszcze gry. Działa na komputerze z Windows i na Androidzie.";
  const ANDROID_PACKAGE = "com.customgamesfactory.trial";
  const ANDROID_LINES = [
    "To samo konto i te same pokoje co na komputerze. Grasz solo, 1v1 albo 2v2 w RTS, Tower Defense, Dwa obozy i MOBA oraz w Oblężenie do 4 osób razem, także przeciw graczowi na komputerze.",
    "Po pobraniu otwórz plik. Android zapyta o zgodę na instalowanie aplikacji z przeglądarki, bo gra nie jest jeszcze w Google Play.",
  ];

  function launchUrl(lobbyId) {
    if (lobbyId) return "cgfclient://play/" + encodeURIComponent(lobbyId);
    return "cgfclient://launch";
  }

  function isPhone() {
    const ua = navigator.userAgent || "";
    if (/iPhone|iPod|Windows Phone|IEMobile|Opera Mini|BlackBerry/i.test(ua)) return true;
    if (/Android/i.test(ua) && /Mobile/i.test(ua)) return true;
    if (navigator.userAgentData && navigator.userAgentData.mobile) return true;
    return false;
  }

  function isAndroid() {
    const platform = navigator.userAgentData && navigator.userAgentData.platform;
    return /Android/i.test(platform || "") || (/Android/i.test(navigator.userAgent || "") && !/Windows Phone/i.test(navigator.userAgent || ""));
  }

  // Opens the installed game. Without it the browser goes to the download page instead of Google Play.
  function androidLaunchUrl() {
    const fallback = encodeURIComponent(window.location.origin + "/download");
    return "intent://launch#Intent;scheme=cgfclient;package=" + ANDROID_PACKAGE + ";S.browser_fallback_url=" + fallback + ";end";
  }

  function isWindows() {
    const platform = navigator.userAgentData && navigator.userAgentData.platform;
    if (platform) return /Win/i.test(platform);
    return /Windows/i.test(navigator.userAgent || "");
  }

  function parseVersion(value) {
    const match = String(value || "").trim().match(/^(\d+)\.(\d+)\.(\d+)/);
    if (!match) return null;
    return [Number(match[1]), Number(match[2]), Number(match[3])];
  }

  function isAtLeast(current, required) {
    const have = parseVersion(current);
    const need = parseVersion(required);
    if (!have || !need) return false;
    for (let i = 0; i < 3; i += 1) {
      if (have[i] > need[i]) return true;
      if (have[i] < need[i]) return false;
    }
    return true;
  }

  async function probe() {
    for (let i = 0; i < PORTS.length; i++) {
      const port = PORTS[i];
      try {
        const response = await fetch("http://127.0.0.1:" + port + "/ready", { method: "GET" });
        if (!response.ok) continue;
        const data = await response.json();
        if (data && data.app === "CGFClient") return data;
      } catch (error) {
      }
    }
    return null;
  }

  async function loadManifest() {
    const response = await fetch(MANIFEST_URL, { cache: "no-store" });
    if (!response.ok) throw new Error("Nie można sprawdzić aktualizacji CGFClient.");
    const data = await response.json();
    if (!data || data.app !== "CGFClient" || !data.required || !data.installer) {
      throw new Error("Nie można sprawdzić aktualizacji CGFClient.");
    }
    return data;
  }

  function gateBox() {
    let box = document.getElementById("cgf-client-gate");
    if (!box) {
      box = document.createElement("div");
      box.id = "cgf-client-gate";
      document.body.append(box);
    }
    return box;
  }

  function clearGate() {
    const box = document.getElementById("cgf-client-gate");
    if (box) box.remove();
  }

  function showGate(title, lines, actions) {
    const box = gateBox();
    box.className = "panel client-gate";
    box.replaceChildren();
    const heading = document.createElement("h2");
    heading.textContent = title;
    box.append(heading);
    (lines || []).forEach((text) => {
      const p = document.createElement("p");
      p.textContent = text;
      box.append(p);
    });
    const row = document.createElement("div");
    row.className = "client-gate-actions";
    (actions || []).forEach((action) => row.append(action));
    if (row.childNodes.length) box.append(row);
  }

  function button(label, onClick, primary) {
    const node = document.createElement("button");
    node.type = "button";
    if (primary) node.className = "primary";
    node.textContent = label;
    node.addEventListener("click", onClick);
    return node;
  }

  function linkButton(label, href) {
    const node = document.createElement("a");
    node.className = "button primary";
    node.href = href;
    node.textContent = label;
    return node;
  }

  function openProtocol(lobbyId) {
    window.location.href = launchUrl(lobbyId);
  }

  async function waitForClient(timeoutMs) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      const ready = await probe();
      if (ready) return ready;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    return probe();
  }

  function androidLabel(android) {
    const size = Number(android.size) > 0 ? " (" + Math.round(android.size / 1048576) + " MB)" : "";
    return "Pobierz grę na Androida" + size;
  }

  async function androidActions() {
    const manifest = await loadManifest();
    if (!manifest.android || !manifest.android.apk) throw new Error("Brak wersji na Androida.");
    const open = linkButton("Uruchom zainstalowaną grę", androidLaunchUrl());
    open.className = "button";
    return [linkButton(androidLabel(manifest.android), manifest.android.apk), open];
  }

  async function showAndroid() {
    try {
      showGate("Gra na Androida", ANDROID_LINES, await androidActions());
    } catch (error) {
      showGate("Nie można sprawdzić wersji na Androida", ["Sprawdź połączenie i spróbuj ponownie."], [button("Spróbuj ponownie", showAndroid, true)]);
    }
  }

  function showPhone() {
    showGate("Telefon nie uruchamia meczu", [PHONE_MESSAGE], []);
  }

  function showWindowsOnly() {
    showGate("CGFClient działa na Windows", [
      "Mecz uruchamia się na komputerze z Windows. Ta przeglądarka nie startuje klienta.",
    ], []);
  }

  function showDownload(manifest, lobbyId) {
    showGate("Pobierz CGFClient", [
      "Na tym komputerze nie ma uruchomionego CGFClient.",
      "Pobierz instalator, uruchom CGFClient-Setup.exe i wróć na tę kartę. Instalator nie wymaga administratora.",
      "Plik nie jest jeszcze podpisany, więc Windows może pokazać ostrzeżenie SmartScreen.",
    ], [
      linkButton("Pobierz CGFClient", manifest.installer),
      button("Już zainstalowałem", () => launch(lobbyId), true),
    ]);
  }

  function showUpdate(manifest, current, lobbyId) {
    showGate("Wymagana jest nowa wersja CGFClient", [
      "Masz " + (current || "nieznaną wersję") + ", wymagana jest " + manifest.required + ".",
      "Pobierz instalator, zaktualizuj klienta i wróć na tę kartę. Stary klient nie wchodzi do pokoju.",
    ], [
      linkButton("Pobierz aktualizację", manifest.installer),
      button("Już zaktualizowałem", () => launch(lobbyId), true),
    ]);
  }

  async function launch(lobbyId) {
    if (isAndroid()) {
      await showAndroid();
      return { ok: false, reason: "android" };
    }
    if (isPhone()) {
      showPhone();
      return { ok: false, reason: "phone" };
    }
    if (!isWindows()) {
      showWindowsOnly();
      return { ok: false, reason: "windows" };
    }

    let manifest;
    try {
      manifest = await loadManifest();
    } catch (error) {
      showGate("Nie można sprawdzić aktualizacji", [
        "Strona nie wpuści do gry, dopóki nie odczyta wymaganej wersji CGFClient.",
      ], [button("Spróbuj ponownie", () => launch(lobbyId), true)]);
      return { ok: false, reason: "manifest" };
    }

    showGate("Uruchamiam CGFClient", ["Sprawdzam, czy klient jest zainstalowany."], []);
    let ready = await probe();
    if (!ready) {
      openProtocol(lobbyId);
      ready = await waitForClient(10000);
    }
    if (!ready) {
      showDownload(manifest, lobbyId);
      return { ok: false, reason: "missing" };
    }
    if (!isAtLeast(ready.version, manifest.required)) {
      showUpdate(manifest, ready.version, lobbyId);
      return { ok: false, reason: "update" };
    }
    openProtocol(lobbyId);
    clearGate();
    return { ok: true, ready: ready };
  }

  function preparePage() {
    if (isAndroid()) showAndroid();
    else if (isPhone()) showPhone();
  }

  window.CGFClient = {
    launch,
    launchUrl,
    probe,
    isPhone,
    isAndroid,
    isWindows,
    androidActions,
    androidLaunchUrl,
    androidLines: ANDROID_LINES,
    preparePage,
    phoneMessage: PHONE_MESSAGE,
  };
})();
