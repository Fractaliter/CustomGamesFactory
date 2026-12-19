(function () {
  const PORTS = [17890, 8088];

  function launchUrl(lobbyId) {
    if (lobbyId) return "cgfclient://play/" + encodeURIComponent(lobbyId);
    return "cgfclient://launch";
  }

  function launch(lobbyId) {
    window.location.href = launchUrl(lobbyId);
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

  window.CGFClient = { launch, launchUrl, probe };
})();
