const { describe, it, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const { fakeDdb } = require("../../tools/local-agent/fakes");
const { handleAdminCredits, moneyOf, todoOf } = require("./admin");
const { releaseCredits } = require("./credits");
const { checkSignature, checkStripeKey, handleWebhook, readPayments, readWallet, savePaySettings, startCheckout } = require("./payments");

const WEBHOOK = "whsec_testtesttest";
const PACKAGES = [{ credits: 100, price: 1000 }, { credits: 300, price: 2700 }];

describe("payments", () => {
  let ddb;
  let keys;
  let asked;
  let answer;
  const deps = () => ({
    keys: async () => keys, url: "https://stripe.test", site: "https://site.test",
    fetch: async (url, options) => { asked.push({ url, ...options, form: Object.fromEntries(new URLSearchParams(options.body)) }); return answer(); },
  });
  beforeEach(() => {
    ddb = fakeDdb();
    asked = [];
    keys = { secret: "sk_test_abcdefghijkl", webhook: WEBHOOK };
    answer = () => ({ ok: true, json: async () => ({ url: "https://checkout.stripe.test/c/1" }) });
  });
  const save = (access, packages = PACKAGES) => savePaySettings(ddb, "t", { access, packages }, deps());
  const buy = async (admin = true, choice = "c100-1000") => {
    await startCheckout(ddb, "t", "ala", admin, { package: choice, agreed: true }, deps());
    return asked.at(-1).form["metadata[order]"];
  };
  const wallet = (order, admin = true, sub = "ala") => readWallet(ddb, "t", sub, admin, order, deps());
  function send(type, object, change = {}) {
    const raw = JSON.stringify({ type, livemode: Boolean(change.live), data: { object } });
    const time = change.time || Math.floor(Date.now() / 1000);
    const mark = crypto.createHmac("sha256", change.secret || WEBHOOK).update(time + "." + raw).digest("hex");
    return handleWebhook({ body: change.raw || (change.base64 ? Buffer.from(raw).toString("base64") : raw), isBase64Encoded: Boolean(change.base64), headers: { "stripe-signature": "t=" + time + ",v0=aa,v1=" + mark } }, ddb, "t", deps());
  }
  const session = (order, more) => ({ metadata: { order }, payment_status: "paid", amount_total: 1000, currency: "pln", payment_intent: "pi_1", ...more });
  const charge = (order, back) => ({ metadata: { order }, amount_refunded: back });

  it("sells nothing until the admin switches it on", async () => {
    assert.deepEqual((await wallet()).packages, []);
    await assert.rejects(startCheckout(ddb, "t", "ala", true, { package: "p1", agreed: true }, deps()), /wyłączone/);
    keys = { secret: "", webhook: "" };
    await assert.rejects(save("admin"), /oba klucze/);
    assert.equal(asked.length, 0);
  });

  it("never opens test payments to players, because the test card is free", async () => {
    await assert.rejects(save("all"), /testowy/);
    await save("admin");
    assert.equal((await wallet("", false)).open, false);
    await assert.rejects(buy(false), /wyłączone/);
    keys.secret = "sk_live_abcdefghijkl";
    await save("all");
    assert.equal((await wallet("", false)).open, true);
    // The admin puts the test key back later: selling to players stops by itself.
    keys.secret = "rk_test_abcdefghijkl";
    assert.equal((await wallet("", false)).open, false);
    await assert.rejects(buy(false), /wyłączone/);
  });

  it("asks Stripe for the price from the server and sends no personal data", async () => {
    await save("admin");
    const order = await buy();
    const { form, headers } = asked[0];
    assert.equal(form["line_items[0][price_data][unit_amount]"], "1000");
    assert.equal(form["payment_intent_data[metadata][order]"], order);
    assert.equal(form.success_url, "https://site.test/credits?order=" + order);
    assert.equal(headers["idempotency-key"], order);
    assert.ok(!asked[0].body.includes("ala"));
    await assert.rejects(startCheckout(ddb, "t", "ala", true, { package: "c100-1", agreed: true }, deps()), /zmienił/);
  });

  it("takes no order without the consent to the terms, and keeps which terms they were", async () => {
    await save("admin");
    await assert.rejects(startCheckout(ddb, "t", "ala", true, { package: "c100-1000" }, deps()), /regulamin/);
    assert.equal(asked.length, 0);
    await buy();
    const { PAGES, VERSION } = require("../web/legal.js");
    const order = [...ddb.items.values()].find((item) => item.terms);
    assert.ok(VERSION.includes("Wersja " + order.terms + ","));
    assert.ok(PAGES["/regulamin"] && PAGES["/prywatnosc"]);
  });

  it("adds credits once, only after a signed payment", async () => {
    await save("admin");
    const order = await buy();
    assert.deepEqual((await wallet(order)).order, { status: "open", credits: 100 });
    await send("checkout.session.completed", session(order, { payment_status: "unpaid" }));
    assert.equal((await wallet()).balance, 0);
    await send("checkout.session.async_payment_succeeded", session(order), { base64: true });
    await send("checkout.session.completed", session(order));
    const after = await wallet(order);
    assert.equal(after.balance, 100);
    assert.equal(after.entries.length, 1);
    assert.equal(after.order.status, "paid");
    assert.equal((await wallet(order, true, "obcy")).order, null);
  });

  it("refuses a wrong, old or missing signature", async () => {
    await save("admin");
    const order = await buy();
    await assert.rejects(send("checkout.session.completed", session(order), { secret: "whsec_inny" }), { status: 400 });
    await assert.rejects(send("checkout.session.completed", session(order), { time: 1000 }), { status: 400 });
    await assert.rejects(send("checkout.session.completed", session(order), { raw: "{}" }), { status: 400 });
    await assert.rejects(handleWebhook({ body: "{}" }, ddb, "t", deps()), { status: 400 });
    assert.equal(checkSignature(Buffer.from("x"), "t=1,v1=" + "0".repeat(64), ""), false);
    assert.equal((await wallet()).balance, 0);
  });

  it("keeps a payment with another amount for the admin", async () => {
    await save("admin");
    const order = await buy();
    await send("checkout.session.completed", session(order, { amount_total: 1 }));
    assert.equal((await wallet()).balance, 0);
    assert.equal((await readPayments(ddb, "t", deps())).payments[0].status, "check");
    await send("charge.refunded", charge(order, 1000));
    assert.equal((await wallet()).balance, 0);
  });

  it("takes credits back with the money, in parts, in any order and once", async () => {
    await save("admin");
    const order = await buy();
    await assert.rejects(send("charge.refunded", charge(order, 1000)), { status: 500 });
    await send("checkout.session.completed", session(order));
    await handleAdminCredits("POST", "/api/admin/credits/ala", ddb, "t", { amount: -90, key: "key-00000000" }, "szef", async (name) => name, async () => {});
    await send("charge.refunded", charge(order, 500));
    await send("charge.refunded", charge(order, 500));
    assert.equal((await wallet()).balance, -40);
    await send("charge.refunded", charge(order, 1000));
    await send("charge.refunded", charge(order, 500));
    const { balance, entries } = await wallet();
    assert.equal(balance, -90);
    assert.equal(entries.reduce((sum, entry) => sum + entry.amount, 0), balance);
    assert.equal((await readPayments(ddb, "t", deps())).payments[0].status, "refunded");
  });

  it("shows a dispute and keeps the payment after the account is gone", async () => {
    await save("admin");
    const order = await buy();
    await send("checkout.session.completed", session(order));
    await send("charge.dispute.created", { payment_intent: "pi_1" });
    assert.equal((await readPayments(ddb, "t", deps())).payments[0].disputed, true);
    await send("charge.dispute.closed", { payment_intent: "pi_1", status: "won" });
    assert.equal((await readPayments(ddb, "t", deps())).payments[0].disputed, false);
    await releaseCredits(ddb, "t", "ala");
    assert.equal((await wallet()).balance, 0);
    assert.equal((await readPayments(ddb, "t", deps())).payments.length, 1);
    await send("customer.created", {});
  });

  it("does not show the answer of Stripe when it refuses", async () => {
    await save("admin");
    answer = () => ({ ok: false, status: 401, json: async () => ({ error: { type: "invalid_request_error", message: "Invalid API Key: sk_test_abc" } }) });
    await assert.rejects(buy(), (error) => error.status === 502 && !/sk_test/.test(error.message));
  });

  it("checks keys and packages of the admin", async () => {
    for (const bad of ["pk_test_abcdefghijkl", "sk_abc", "whsec_abcdefghijkl"]) assert.throws(() => checkStripeKey("stripe", bad), { status: 400 });
    checkStripeKey("stripe", "rk_live_abcdefghijkl");
    checkStripeKey("stripe-webhook", WEBHOOK);
    for (const bad of [[], [{ credits: 1.5, price: 1000 }], [{ credits: 10, price: 100 }], [PACKAGES[0], PACKAGES[0]]]) await assert.rejects(save("off", bad), { status: 400 });
  });

  it("tells the admin what waits and counts only real money", async () => {
    const paid = { status: "paid", paidAt: Date.now(), amount: 1000, returned: 200, live: true };
    const pay = { settings: { access: "all" }, mode: "test", ready: true, payments: [paid, { ...paid, live: false }, { ...paid, paidAt: 0, disputed: true }] };
    assert.deepEqual(moneyOf(pay), { access: "all", mode: "test", count: 1, amount: 800 });
    const set = { set: true };
    const todo = todoOf({ users: [{ groups: ["admin"], mfa: true }], maps: [{ listed: true, how: { text: "" } }], keys: { tripo: set, stripe: set, "stripe-webhook": set, sentry: set }, pay, models: { access: "off" } });
    assert.deepEqual(todo.map((item) => item.view), ["payments", "payments", "how"]);
  });
});
