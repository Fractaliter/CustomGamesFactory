// Tells the API about errors on the page. First on the list of scripts, so that it also hears the others fail.
(function () {
  const MOST = 5;
  const told = new Set();

  // Extensions of the browser run on the page too, and their errors are not ours.
  function ours(stack, file) {
    return String(stack || file || "").includes(location.origin + "/");
  }

  function tell(error, file) {
    const message = String((error && error.message) || error || "").slice(0, 1000);
    const stack = String((error && error.stack) || file || "").slice(0, 8000);
    if (!message || told.size >= MOST || told.has(message) || !ours(stack, file)) return;
    told.add(message);
    const agent = navigator.userAgent;
    const browser = (agent.match(/(Edg|OPR|Firefox|Chrome|Version)\/\d+/) || [""])[0].replace("Version", "Safari");
    fetch("/api/errors", {
      method: "POST",
      headers: { "content-type": "application/json" },
      keepalive: true,
      body: JSON.stringify({ from: "web", type: (error && error.name) || "Error", message, stack, place: "/" + location.pathname.split("/")[1], device: browser, system: (agent.match(/Windows|Android|iPhone|iPad|Mac OS|Linux/) || [""])[0] }),
    }).catch(() => {});
  }

  if (location.hostname !== "customgamesfactory.com" && location.hostname !== "www.customgamesfactory.com") return;
  // An API error with a status was an answer, and the API reports its own mistakes.
  window.addEventListener("error", (event) => { if (event.message) tell(event.error || event.message, event.filename && event.filename + ":" + event.lineno + ":" + (event.colno || 0)); });
  window.addEventListener("unhandledrejection", (event) => { if (!(event.reason && event.reason.status)) tell(event.reason); });
})();
