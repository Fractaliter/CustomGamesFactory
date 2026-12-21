const { chatLine } = require("./chat");

const WIRE_KEEP = 400;

function isWireLine(text) {
  const value = String(text || "");
  return value.startsWith("~m~") || value.startsWith("~r~");
}

function parseAck(text) {
  const match = String(text || "").match(/^~m~(\d+)\|a\|(\d+)$/);
  if (!match) return null;
  return { seat: match[1], tick: Number(match[2]) };
}

function raceSub(text) {
  const value = String(text || "");
  if (!value.startsWith("~r~")) return "";
  const body = value.slice(3);
  const split = body.indexOf("|");
  if (split <= 0) return "";
  return body.slice(0, split);
}

function appendWire(lobby, from, text, at) {
  if (!lobby || !isWireLine(text)) return lobby;
  const line = chatLine(from, text, at);
  if (text === "~m~go") lobby.wireGo = line;
  const ack = parseAck(text);
  if (ack) {
    lobby.wireAcks = lobby.wireAcks || {};
    const prev = Number(lobby.wireAcks[ack.seat]);
    if (!Number.isFinite(prev) || ack.tick > prev) lobby.wireAcks[ack.seat] = ack.tick;
    return lobby;
  }
  if (text === "~m~go") return lobby;
  const sub = raceSub(text);
  let next = lobby.wire || [];
  if (sub) next = next.filter((item) => raceSub(item && item.text) !== sub);
  lobby.wire = next.concat([line]).slice(-WIRE_KEEP);
  return lobby;
}

function publicWire(lobby) {
  const lines = [];
  if (lobby && lobby.wireGo) lines.push(lobby.wireGo);
  const acks = (lobby && lobby.wireAcks) || {};
  for (const seat of Object.keys(acks).sort()) {
    lines.push(chatLine("Gra", "~m~" + seat + "|a|" + acks[seat]));
  }
  return lines.concat((lobby && lobby.wire) || []);
}

module.exports = {
  WIRE_KEEP,
  isWireLine,
  parseAck,
  appendWire,
  publicWire,
};
