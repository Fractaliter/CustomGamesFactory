// Errors of the site, the game, the agent and this API go to Sentry through here. The page and the game know only
// this address, so the place where errors go can change without a new client, and Sentry never sees who sent them.
const crypto = require("crypto");
const { DeleteCommand, GetCommand, PutCommand, UpdateCommand } = require("@aws-sdk/lib-dynamodb");

const KEY = { pk: "SETTINGS", sk: "SENTRY" };
// Reports a day. Together less than the free plan of Sentry takes in a month, so one broken loop cannot use it up.
const DAILY = { web: 40, client: 60, api: 40, agent: 20 };
const PLATFORM = { web: "javascript", client: "csharp", api: "node", agent: "node" };
const CACHE_MS = 60000;
const SEND_MS = 2000;
const MAX_FRAMES = 50;
// Unity says this at every start on Android and nothing is broken. It would use up the reports of the day.
const NOISE = /'InputUpdateType\.None' is not a valid update mask|'InputSystem\.onDeviceChange' callbacks/;

let cached = { at: 0, dsn: null };

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

// Only Sentry itself: the API must not call an address that somebody typed in.
function parseDsn(value) {
  const match = String(value || "").trim().match(/^https:\/\/([0-9a-f]{32})@(o\d+\.ingest(?:\.[a-z]{2})?\.sentry\.io)\/(\d+)$/);
  return match ? { key: match[1], host: match[2], project: match[3] } : null;
}

// Nothing that says who the player is: addresses, tokens, the name of the user's folder, what stands after ? in a link.
function clean(value, max) {
  return String(value ?? "").slice(0, max * 2)
    .replace(/[^\s@<>()"'/\\]+@[\w.-]+\.[a-z]{2,}/gi, "[e-mail]")
    .replace(/\beyJ[\w-]+(\.[\w-]+)*/g, "[token]")
    .replace(/\bBearer\s+\S+/gi, "Bearer [token]")
    .replace(/\bsk-[\w-]{8,}/g, "[klucz]")
    .replace(/([\\/](?:users|home)[\\/])[^\\/\n]+/gi, "$1[user]")
    .replace(/(https?:\/\/[^\s?#)]+)[?#][^\s:)]*/gi, "$1")
    .replace(/[\u0000-\u0008\u000b-\u001f]/g, "")
    .slice(0, max);
}

// Lines of a stack from a browser, Node and Unity. Sentry wants the oldest call first.
function framesOf(stack) {
  const frames = [];
  for (const line of clean(stack, 8000).split("\n")) {
    const text = line.trim();
    let match = text.match(/^at (?:(.+?) \()?((?:https?:\/\/|file:\/\/|node:|\/|[A-Za-z]:\\)?[^()\s]*?):(\d+)(?::(\d+))?\)?$/) || text.match(/^(.*?)@(.+?):(\d+)(?::(\d+))?$/);
    if (match) frames.push({ function: match[1] || "?", filename: match[2], lineno: Number(match[3]), ...(match[4] ? { colno: Number(match[4]) } : {}) });
    else if ((match = text.match(/^(?:at )?([\w.+<>`$:/\[\],]+) ?\(.*?\)(?: \(at (.+?):(\d+)\))?/))) {
      const own = /^Cgf\./.test(match[1]);
      frames.push({ function: match[1], in_app: own, ...(match[2] ? { filename: match[2], lineno: Number(match[3]) } : {}) });
    }
    if (frames.length === MAX_FRAMES) break;
  }
  return frames.reverse();
}

function eventOf(from, report) {
  const frames = framesOf(report.stack);
  const tags = { from };
  for (const name of ["place", "system", "device", "map"]) if (report[name]) tags[name] = clean(report[name], 100).replace(/\n/g, " ");
  return {
    event_id: crypto.randomUUID().replace(/-/g, ""),
    timestamp: Date.now() / 1000,
    platform: PLATFORM[from],
    level: "error",
    environment: "production",
    ...(report.version ? { release: "cgf-" + from + "@" + clean(report.version, 40).replace(/[^\w.-]/g, "") } : {}),
    tags,
    exception: { values: [{ type: clean(report.type, 100) || "Error", value: clean(report.message, 1000), ...(frames.length ? { stacktrace: { frames } } : {}) }] },
  };
}

async function readDsn(ddb, table) {
  if (Date.now() - cached.at < CACHE_MS) return cached.dsn;
  const item = (await ddb.send(new GetCommand({ TableName: table, Key: KEY }))).Item;
  cached = { at: Date.now(), dsn: parseDsn(item && item.dsn) };
  return cached.dsn;
}

async function mayReport(ddb, table, from) {
  const day = new Date().toISOString().slice(0, 10);
  try {
    await ddb.send(new UpdateCommand({
      TableName: table,
      Key: { pk: "ERRORS#" + day, sk: from },
      UpdateExpression: "ADD sent :one SET expiresAt = :end",
      ConditionExpression: "attribute_not_exists(sent) OR sent < :most",
      ExpressionAttributeValues: { ":one": 1, ":most": DAILY[from], ":end": Math.floor(Date.now() / 1000) + 3 * 86400 },
    }));
    return true;
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") return false;
    throw error;
  }
}

async function post(dsn, event) {
  const body = [{ event_id: event.event_id, sent_at: new Date().toISOString() }, { type: "event" }, event].map((part) => JSON.stringify(part)).join("\n") + "\n";
  return fetch("https://" + dsn.host + "/api/" + dsn.project + "/envelope/", {
    method: "POST",
    headers: { "content-type": "application/x-sentry-envelope", "x-sentry-auth": "Sentry sentry_version=7, sentry_client=cgf/1.0, sentry_key=" + dsn.key },
    body,
    signal: AbortSignal.timeout(SEND_MS),
  });
}

// Never throws: a report that fails must not break what the player does.
async function report(ddb, table, from, details) {
  try {
    const dsn = await readDsn(ddb, table);
    if (!dsn || !(await mayReport(ddb, table, from))) return false;
    return (await post(dsn, eventOf(from, details))).ok;
  } catch (error) {
    console.log("error report: " + error.name);
    return false;
  }
}

// POST /api/errors, without signing in, because the sign in may be what broke.
async function handleReport(ddb, table, body) {
  const from = String((body && body.from) || "");
  if (!["web", "client", "agent"].includes(from)) fail(400, "Nieznane źródło błędu.");
  if (!body.message && !body.type) fail(400, "Pusty błąd.");
  if (from === "client" && NOISE.test(String(body.message))) return { sent: false };
  return { sent: await report(ddb, table, from, body) };
}

// ---- the panel of the admin

async function sentryStatus(ddb, table) {
  const item = (await ddb.send(new GetCommand({ TableName: table, Key: KEY, ConsistentRead: true }))).Item;
  const dsn = parseDsn(item && item.dsn);
  return dsn ? { set: true, url: "https://sentry.io/issues/?project=" + dsn.project } : { set: false };
}

// An empty value turns the reports off.
async function saveSentry(ddb, table, value) {
  const text = String(value || "").trim();
  if (text && !parseDsn(text)) fail(400, "To nie jest adres DSN z Sentry. Wygląda tak: https://…@o123.ingest.de.sentry.io/456");
  await ddb.send(text ? new PutCommand({ TableName: table, Item: { ...KEY, dsn: text } }) : new DeleteCommand({ TableName: table, Key: KEY }));
  cached = { at: 0, dsn: null };
}

// Unlike report(), it says what went wrong.
async function testSentry(ddb, table) {
  cached = { at: 0, dsn: null };
  const dsn = await readDsn(ddb, table);
  if (!dsn) fail(400, "Najpierw zapisz adres DSN.");
  let response;
  try {
    response = await post(dsn, eventOf("api", { type: "Próba", message: "Próbny błąd z panelu admina", place: "admin" }));
  } catch {
    fail(502, "Sentry nie odpowiada. Spróbuj za chwilę.");
  }
  if (!response.ok) fail(502, "Sentry odrzuciło próbny błąd (" + response.status + "). Sprawdź adres DSN.");
}

module.exports = { clean, eventOf, framesOf, handleReport, parseDsn, report, saveSentry, sentryStatus, testSentry };
