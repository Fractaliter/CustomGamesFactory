const crypto = require("node:crypto");

// The site API signs a ticket for one seat when a match starts. The match server checks it without a database.

function sign(body, key) {
  return crypto.createHmac("sha256", key).update(body).digest("base64url");
}

function issueTicket(claims, key) {
  const body = Buffer.from(JSON.stringify({ v: 1, ...claims })).toString("base64url");
  return body + "." + sign(body, key);
}

function readTicket(ticket, key, nowMs) {
  const parts = String(ticket || "").split(".");
  if (parts.length !== 2) return null;
  const want = Buffer.from(sign(parts[0], key));
  const have = Buffer.from(parts[1]);
  if (want.length !== have.length || !crypto.timingSafeEqual(want, have)) return null;
  let claims;
  try {
    claims = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!claims || claims.v !== 1 || !(claims.exp * 1000 > nowMs)) return null;
  if (typeof claims.room !== "string" || !claims.room || typeof claims.sub !== "string" || !claims.sub) return null;
  if (!Number.isInteger(claims.seats) || claims.seats < 1 || claims.seats > 16) return null;
  if (!Number.isInteger(claims.seat) || claims.seat < 0 || claims.seat >= claims.seats) return null;
  return claims;
}

module.exports = { issueTicket, readTicket };
