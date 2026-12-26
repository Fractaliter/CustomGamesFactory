const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { checkMailKey, ready, send } = require("./mail");

const KEY = "a".repeat(32) + ":" + "b".repeat(32);
const depsWith = (answer, asked = []) => ({ key: async () => KEY, fetch: async (url, options) => { asked.push({ url, ...options }); return answer(url); } });
const good = (data) => ({ ok: true, json: async () => data });

describe("purchase mail", () => {
  it("sends one text message without tracking", async () => {
    const asked = [];
    await send("ala@example.com", { subject: "Temat", text: "Treść" }, depsWith(() => good({ Messages: [{ Status: "success" }] }), asked));
    assert.equal(asked[0].url, "https://api.mailjet.com/v3.1/send");
    assert.equal(asked[0].headers.authorization, "Basic " + Buffer.from(KEY).toString("base64"));
    const [message] = JSON.parse(asked[0].body).Messages;
    assert.deepEqual([message.From.Email, message.To, message.TrackOpens, message.TrackClicks], ["zakupy@customgamesfactory.com", [{ Email: "ala@example.com" }], "disabled", "disabled"]);
  });

  it("fails when Mailjet refuses", async () => {
    await assert.rejects(send("a@b.pl", { subject: "", text: "" }, depsWith(() => ({ ok: false, status: 401 }))), { name: "Mailjet401" });
    await assert.rejects(send("a@b.pl", { subject: "", text: "" }, depsWith(() => good({ Messages: [{ Status: "error" }] }))), { name: "MailjetRefused" });
  });

  it("is ready only with a confirmed domain and right DNS", async () => {
    const state = (Status, DKIMStatus) => depsWith((url) => good({ Data: url.includes("/sender") ? [{ Email: "*@customgamesfactory.com", Status }] : [{ Domain: "customgamesfactory.com", DKIMStatus, SPFStatus: "OK" }] }));
    assert.equal(await ready(state("Active", "OK")), true);
    assert.equal(await ready(state("Inactive", "OK")), false);
    assert.equal(await ready(state("Active", "Error")), false);
    assert.equal(await ready({ key: async () => { throw Object.assign(new Error(), { name: "ResourceNotFoundException" }); }, fetch }), false);
  });

  it("wants both parts of the key", () => {
    checkMailKey(KEY);
    assert.throws(() => checkMailKey("a".repeat(32)), { status: 400 });
  });
});
