const COUNTDOWN_SECONDS = 5;

function chatLine(from, text, at) {
  return { from, text, at: at == null ? Date.now() : at };
}

function appendChat(chat, from, text, at) {
  return (chat || []).concat([chatLine(from, text, at)]).slice(-40);
}

function countdownLeft(endsAt, now) {
  return Math.max(0, Math.ceil((Number(endsAt) - now) / 1000));
}

function countdownTickText(seconds) {
  return "Start za " + seconds + ".";
}

function applyCountdownTicks(lobby, now) {
  if (!lobby || lobby.status !== "counting") return false;
  const left = Math.max(1, countdownLeft(lobby.countdownEndsAt, now));
  let changed = false;
  for (let seconds = COUNTDOWN_SECONDS; seconds >= left; seconds -= 1) {
    const text = countdownTickText(seconds);
    if ((lobby.chat || []).some((line) => line && line.text === text)) continue;
    const at = Number(lobby.countdownEndsAt) - seconds * 1000;
    lobby.chat = appendChat(lobby.chat, "Gra", text, at);
    changed = true;
  }
  return changed;
}

module.exports = {
  COUNTDOWN_SECONDS,
  chatLine,
  appendChat,
  countdownLeft,
  countdownTickText,
  applyCountdownTicks,
};
