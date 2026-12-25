const { it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { fakeDdb } = require("../../tools/local-agent/fakes");
const { clean, framesOf, handleReport, parseDsn, report, saveSentry, sentryStatus, testSentry } = require("./errors");

const DSN = "https://" + "a".repeat(32) + "@o123.ingest.de.sentry.io/456";
const real = global.fetch;
let ddb, sent, status;

beforeEach(async () => {
  ddb = fakeDdb();
  sent = [];
  status = 200;
  global.fetch = async (url, options) => { sent.push({ url, options, event: JSON.parse(options.body.split("\n")[2]) }); return { ok: status < 300, status }; };
  await saveSentry(ddb, "t", "");
});
afterEach(() => { global.fetch = real; });

it("takes only an address of Sentry", () => {
  assert.deepEqual(parseDsn(DSN), { key: "a".repeat(32), host: "o123.ingest.de.sentry.io", project: "456" });
  assert.ok(parseDsn(DSN.replace(".de", "")));
  for (const wrong of ["", "https://sentry.io", DSN.replace("https", "http"), DSN.replace("sentry.io", "sentry.io.example.com"), "https://" + "a".repeat(32) + "@169.254.169.254/1", DSN + "/../x"]) assert.equal(parseDsn(wrong), null, wrong);
});

it("sends nothing until the admin gives the address, and nothing after they take it away", async () => {
  const body = { from: "client", message: "x" };
  assert.deepEqual(await handleReport(ddb, "t", body), { sent: false });
  await saveSentry(ddb, "t", " " + DSN + " ");
  assert.deepEqual(await sentryStatus(ddb, "t"), { set: true, url: "https://sentry.io/issues/?project=456" });
  assert.deepEqual(await handleReport(ddb, "t", body), { sent: true });
  await saveSentry(ddb, "t", "");
  assert.deepEqual(await handleReport(ddb, "t", body), { sent: false });
  assert.deepEqual(await sentryStatus(ddb, "t"), { set: false });
  assert.equal(sent.length, 1);
  await assert.rejects(saveSentry(ddb, "t", "https://example.com"), { status: 400 });
});

it("sends one event in the form of an envelope, with the version, the device and the calls", async () => {
  await saveSentry(ddb, "t", DSN);
  await handleReport(ddb, "t", { from: "client", version: "1.0.0", type: "NullReferenceException", message: "Object", device: "Pixel 8", system: "Android 16", map: "rts", stack: "Cgf.MatchSim.Step () (at Assets/Scripts/Cgf/MatchSim.cs:12)\nCgf.LobbyApp:Update() (at Assets/Scripts/Cgf/LobbyApp.cs:900)\nUnityEngine.Thing.Run (System.Int32 a)", extra: "no" });
  const { url, options, event } = sent[0];
  assert.equal(url, "https://o123.ingest.de.sentry.io/api/456/envelope/");
  assert.match(options.headers["x-sentry-auth"], new RegExp("sentry_version=7.*sentry_key=" + "a".repeat(32)));
  const lines = options.body.split("\n");
  assert.equal(JSON.parse(lines[0]).event_id, event.event_id);
  assert.deepEqual(JSON.parse(lines[1]), { type: "event" });
  assert.match(event.event_id, /^[0-9a-f]{32}$/);
  assert.equal(event.release, "cgf-client@1.0.0");
  assert.deepEqual(event.tags, { from: "client", system: "Android 16", device: "Pixel 8", map: "rts" });
  const thrown = event.exception.values[0];
  assert.equal(thrown.type, "NullReferenceException");
  assert.deepEqual(thrown.stacktrace.frames.map((frame) => [frame.function, frame.lineno, frame.in_app]), [["UnityEngine.Thing.Run", undefined, false], ["Cgf.LobbyApp:Update", 900, true], ["Cgf.MatchSim.Step", 12, true]]);
  assert.ok(!options.body.includes("extra"));
});

it("reads stacks of browsers and Node", () => {
  assert.deepEqual(framesOf("TypeError: x\n    at tell (https://customgamesfactory.com/app.js?code=1:10:5)\n    at https://customgamesfactory.com/app.js:7:3\n    at async handler (/var/task/index.js:40:9)").map((frame) => [frame.function, frame.filename, frame.lineno]),
    [["async handler", "/var/task/index.js", 40], ["?", "https://customgamesfactory.com/app.js", 7], ["tell", "https://customgamesfactory.com/app.js", 10]]);
  assert.deepEqual(framesOf("open@https://customgamesfactory.com/lobby.js:3:4"), [{ function: "open", filename: "https://customgamesfactory.com/lobby.js", lineno: 3, colno: 4 }]);
  assert.deepEqual(framesOf(undefined), []);
});

it("leaves out what says who the player is", () => {
  const text = clean("jan.kowalski@example.com C:\\Users\\Jan Kowalski\\game /home/jan/x Bearer abc.def eyJhbGci.eyJzdWIi.sig https://x.pl/a?code=tajne&b=1 sk-ant-api03-abcdef", 1000);
  for (const secret of ["kowalski", "Kowalski", "jan", "abc", "eyJ", "tajne", "sk-ant"]) assert.ok(!text.includes(secret), secret + " in " + text);
  assert.equal(clean("a".repeat(50), 10).length, 10);
});

it("stops at the daily number, for each source apart", async () => {
  await saveSentry(ddb, "t", DSN);
  for (let i = 0; i < 45; i += 1) await handleReport(ddb, "t", { from: "web", message: "x" + i });
  assert.equal(sent.length, 40);
  assert.equal(await report(ddb, "t", "api", { message: "y" }), true);
});

it("leaves out what Unity says at every start on Android", async () => {
  await saveSentry(ddb, "t", DSN);
  for (const message of ["'InputUpdateType.None' is not a valid update mask", "ArgumentException while executing 'InputSystem.onDeviceChange' callbacks"]) {
    assert.deepEqual(await handleReport(ddb, "t", { from: "client", type: "ArgumentException", message }), { sent: false });
  }
  assert.equal(sent.length, 0);
});

it("never breaks the answer to the player", async () => {
  await saveSentry(ddb, "t", DSN);
  global.fetch = async () => { throw new Error("no network"); };
  assert.equal(await report(ddb, "t", "api", { message: "y" }), false);
  await assert.rejects(testSentry(ddb, "t"), { status: 502 });
  global.fetch = async () => ({ ok: false, status: 403 });
  await assert.rejects(testSentry(ddb, "t"), /403/);
});

it("refuses reports in the name of the API and empty ones", async () => {
  for (const body of [null, {}, { from: "api", message: "x" }, { from: "web" }]) await assert.rejects(handleReport(ddb, "t", body), { status: 400 });
});
