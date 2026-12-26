// Credits bought with Stripe Checkout. Design: docs/platnosci-stripe.md
// Only a signed message from Stripe adds credits. The return of the player to the site adds nothing.
const crypto = require("crypto");
const { SecretsManagerClient, GetSecretValueCommand } = require("@aws-sdk/client-secrets-manager");
const { GetCommand, PutCommand, QueryCommand, UpdateCommand } = require("@aws-sdk/lib-dynamodb");
const { move, readCredits, readSettings: readModelSettings } = require("./credits");

const STRIPE_URL = "https://api.stripe.com/v1/checkout/sessions";
const STRIPE_VERSION = "2026-12-16.endive";
const SITE_URL = process.env.SITE_URL || "https://customgamesfactory.com";
const SECRETS = { stripe: "customgamesfactory/stripe", "stripe-webhook": "customgamesfactory/stripe-webhook" };
const FORMATS = { stripe: /^(sk|rk)_(test|live)_[A-Za-z0-9]{10,240}$/, "stripe-webhook": /^whsec_[A-Za-z0-9+/=]{10,240}$/ };
const SETTINGS = { pk: "SETTINGS", sk: "PAYMENTS" };
const ACCESS = ["off", "admin", "all"];
// Prices in grosze. A proposal, the admin changes it in /admin.
const DEFAULTS = { access: "off", packages: [{ id: "p1", credits: 100, price: 1000 }, { id: "p2", credits: 300, price: 2700 }, { id: "p3", credits: 1000, price: 8000 }] };
const MAX_PACKAGES = 6;
const SIGNATURE_AGE = 300;
const SECRETS_MS = 60000;
// An order nobody paid for disappears by itself. A paid one stays for the books, also after the account is gone.
// The version of apps/web/legal.js that the player agrees to when buying.
const TERMS_VERSION = "1.0";
const OPEN_DAYS = 30;
const orderKey = (id) => ({ pk: "PAYMENT#" + id, sk: "META" });
const intentKey = (id) => ({ pk: "PAYINTENT#" + id, sk: "META" });

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

const client = new SecretsManagerClient({});
let kept = null;

async function readSecret(name) {
  try {
    return (await client.send(new GetSecretValueCommand({ SecretId: SECRETS[name] }))).SecretString || "";
  } catch (error) {
    // Without provision-payments.py the site may not read it, which is the same as no key.
    if (error.name === "ResourceNotFoundException" || error.name === "AccessDeniedException") return "";
    throw error;
  }
}

async function defaultKeys() {
  if (kept && kept.until > Date.now()) return kept.keys;
  const [secret, webhook] = await Promise.all([readSecret("stripe"), readSecret("stripe-webhook")]);
  kept = { until: Date.now() + SECRETS_MS, keys: { secret, webhook } };
  return kept.keys;
}

const defaultDeps = { keys: defaultKeys, fetch: (...args) => fetch(...args), url: STRIPE_URL, site: SITE_URL };

function forgetKeys() {
  kept = null;
}

const modeOf = (key) => (/^(sk|rk)_live_/.test(key) ? "live" : /^(sk|rk)_test_/.test(key) ? "test" : "");
const zloty = (amount) => (amount / 100).toFixed(2).replace(".", ",") + " zł";

function checkStripeKey(name, value) {
  if (FORMATS[name].test(value)) return;
  fail(400, name === "stripe" ? "To nie wygląda na tajny klucz Stripe. Zaczyna się od sk_test_, rk_test_, sk_live_ albo rk_live_." : "To nie wygląda na sekret webhooka. Zaczyna się od whsec_.");
}

async function readPaySettings(ddb, table) {
  const item = (await ddb.send(new GetCommand({ TableName: table, Key: SETTINGS, ConsistentRead: true }))).Item || {};
  return { access: ACCESS.includes(item.access) ? item.access : DEFAULTS.access, packages: item.packages || DEFAULTS.packages };
}

async function savePaySettings(ddb, table, body, deps = defaultDeps) {
  const access = String(body.access || "");
  if (!ACCESS.includes(access)) fail(400, "Nieznany dostęp.");
  if (!Array.isArray(body.packages) || !body.packages.length || body.packages.length > MAX_PACKAGES) fail(400, "Podaj od 1 do " + MAX_PACKAGES + " pakietów.");
  const packages = body.packages.map((item) => {
    const [credits, price] = [Number(item.credits), Number(item.price)];
    if (!Number.isInteger(credits) || credits < 1 || credits > 100000) fail(400, "Pakiet ma od 1 do 100000 kredytów.");
    // Stripe takes at least 2 zł.
    if (!Number.isInteger(price) || price < 200 || price > 200000) fail(400, "Pakiet kosztuje od 2 do 2000 zł.");
    // The same offer keeps its id, so a page left open cannot buy another one.
    return { id: "c" + credits + "-" + price, credits, price };
  });
  if (new Set(packages.map((item) => item.id)).size !== packages.length) fail(400, "Dwa pakiety są takie same.");
  if (access !== "off") {
    const keys = await deps.keys();
    if (!keys.secret || !keys.webhook) fail(400, "Najpierw wpisz oba klucze Stripe w zakładce Klucze.");
    // With a test key everybody could pay with the test card.
    if (access === "all" && modeOf(keys.secret) !== "live") fail(400, "Klucz jest testowy. Dla wszystkich graczy włączysz sprzedaż dopiero z kluczem na żywo.");
  }
  await ddb.send(new PutCommand({ TableName: table, Item: { ...SETTINGS, access, packages } }));
  return { access, packages };
}

function mayBuy(settings, keys, admin) {
  if (!keys.secret || !keys.webhook || settings.access === "off") return false;
  return admin || (settings.access === "all" && modeOf(keys.secret) === "live");
}

async function readOrder(ddb, table, id) {
  return (await ddb.send(new GetCommand({ TableName: table, Key: orderKey(id), ConsistentRead: true }))).Item;
}

// What the player sees in /credits. `order` is the one the player has just come back from.
async function readWallet(ddb, table, sub, admin, order, deps = defaultDeps) {
  const [credits, settings, models] = await Promise.all([readCredits(ddb, table, sub), readPaySettings(ddb, table), readModelSettings(ddb, table)]);
  const keys = settings.access === "off" ? {} : await deps.keys();
  const open = mayBuy(settings, keys, admin);
  const mine = order ? await readOrder(ddb, table, order) : null;
  return {
    ...credits,
    modelPrice: models.price,
    models: models.access === "all" || (models.access === "admin" && admin),
    open,
    test: open && modeOf(keys.secret) === "test",
    packages: open ? settings.packages : [],
    order: mine && mine.sub === sub ? { status: mine.status, credits: mine.credits } : null,
  };
}

async function startCheckout(ddb, table, sub, admin, body, deps = defaultDeps) {
  const [settings, keys] = await Promise.all([readPaySettings(ddb, table), deps.keys()]);
  if (!mayBuy(settings, keys, admin)) fail(400, "Doładowania są teraz wyłączone.");
  const chosen = settings.packages.find((item) => item.id === body.package);
  if (!chosen) fail(400, "Ten pakiet się zmienił. Odśwież stronę.");
  if (body.agreed !== true) fail(400, "Najpierw zaakceptuj regulamin.");
  const id = Date.now().toString(36) + "-" + crypto.randomBytes(8).toString("hex");
  const at = Date.now();
  const order = {
    ...orderKey(id), gsi1pk: "PAYMENTS", gsi1sk: String(at).padStart(16, "0") + "#" + id,
    id, sub, credits: chosen.credits, amount: chosen.price, currency: "pln", status: "open", live: modeOf(keys.secret) === "live",
    createdAt: at, terms: TERMS_VERSION, paidAt: 0, refunded: 0, expiresAt: Math.floor(at / 1000) + OPEN_DAYS * 86400,
  };
  await ddb.send(new PutCommand({ TableName: table, Item: order }));
  // No e-mail and no nick go to Stripe from here. The player types what the payment needs on its page.
  const form = new URLSearchParams({
    mode: "payment",
    locale: "pl",
    client_reference_id: id,
    "metadata[order]": id,
    "payment_intent_data[metadata][order]": id,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "pln",
    "line_items[0][price_data][unit_amount]": String(chosen.price),
    "line_items[0][price_data][product_data][name]": chosen.credits + " kredytów Custom Games Factory",
    success_url: deps.site + "/credits?order=" + id,
    cancel_url: deps.site + "/credits",
  });
  let session;
  try {
    const response = await deps.fetch(deps.url, {
      method: "POST",
      headers: { authorization: "Bearer " + keys.secret, "content-type": "application/x-www-form-urlencoded", "stripe-version": STRIPE_VERSION, "idempotency-key": id },
      body: form.toString(),
      signal: AbortSignal.timeout(10000),
    });
    session = await response.json();
    // Only the code of the error, because the text can quote a part of the key.
    if (!response.ok) throw Object.assign(new Error("stripe"), { code: (session.error && (session.error.code || session.error.type)) || response.status });
  } catch (error) {
    console.error("stripe checkout: " + (error.code || error.name));
    fail(502, "Operator płatności nie odpowiada. Nic nie zapłacono, spróbuj za chwilę.");
  }
  if (!/^https:\/\//.test(session.url || "") && !deps.pretend) fail(502, "Operator płatności nie odpowiada. Nic nie zapłacono, spróbuj za chwilę.");
  return { url: session.url };
}

// https://docs.stripe.com/webhooks: HMAC-SHA256 of "time.body", any of the v1 signatures may match.
function checkSignature(raw, header, secret, now = Date.now()) {
  const parts = String(header || "").split(",").map((part) => part.split("="));
  const time = (parts.find(([name]) => name === "t") || [])[1];
  if (!secret || !/^\d+$/.test(time || "") || Math.abs(now / 1000 - Number(time)) > SIGNATURE_AGE) return false;
  const wanted = crypto.createHmac("sha256", secret).update(time + ".").update(raw).digest();
  return parts.some(([name, value]) => {
    if (name !== "v1") return false;
    const given = Buffer.from(value || "", "hex");
    return given.length === wanted.length && crypto.timingSafeEqual(given, wanted);
  });
}

async function settle(ddb, table, session, live) {
  const id = session.metadata && session.metadata.order;
  // A payment method that takes days sends async_payment_succeeded later.
  if (!id || session.payment_status !== "paid") return;
  const order = await readOrder(ddb, table, id);
  if (!order) fail(500, "Nie ma zamówienia.");
  if (order.status !== "open") return;
  const { expiresAt, ...rest } = order;
  if (session.amount_total !== order.amount || session.currency !== order.currency || live !== order.live) {
    await ddb.send(new PutCommand({ TableName: table, Item: { ...rest, status: "check" } }));
    return;
  }
  const intent = String(session.payment_intent || "");
  if (intent) await ddb.send(new PutCommand({ TableName: table, Item: { ...intentKey(intent), order: id } }));
  const paid = { ...rest, status: "paid", paidAt: Date.now(), intent };
  const stopped = await move(ddb, table, order.sub, { amount: order.credits, ref: "stripe#" + id, kind: "payment", note: zloty(order.amount) + (live ? "" : " (test)") },
    { Item: paid, ConditionExpression: "paidAt = :open", ExpressionAttributeValues: { ":open": 0 } });
  // "used" and "also" both mean that the same message came twice at once.
  if (stopped && (await readOrder(ddb, table, id)).status !== "paid") fail(500, "Wpłata nie została zapisana.");
}

// Money back takes the credits back, also below zero when the player has already used them.
async function takeBack(ddb, table, charge) {
  const id = charge.metadata && charge.metadata.order;
  if (!id) return;
  const order = await readOrder(ddb, table, id);
  // Messages may come in another order. Stripe sends this one again after an error.
  if (!order || order.status === "open") fail(500, "Wpłata nie jest jeszcze zapisana.");
  const all = charge.amount_refunded >= order.amount;
  const due = all ? order.credits : Math.floor(order.credits * charge.amount_refunded / order.amount);
  const amount = due - order.refunded;
  // A payment that waits for a check gave no credits.
  if (amount <= 0 || !order.paidAt) return;
  const stopped = await move(ddb, table, order.sub, { amount: -amount, debt: true, ref: "refund#" + id + "#" + due, kind: "payback", note: zloty(charge.amount_refunded) },
    { Item: { ...order, refunded: due, returned: charge.amount_refunded, status: all ? "refunded" : "paid" }, ConditionExpression: "refunded = :old", ExpressionAttributeValues: { ":old": order.refunded } });
  if (stopped === "also") fail(500, "Zwrot zapisuje się równolegle.");
}

async function dispute(ddb, table, item, open) {
  const link = (await ddb.send(new GetCommand({ TableName: table, Key: intentKey(String(item.payment_intent || "")) }))).Item;
  if (!link) return;
  await ddb.send(new UpdateCommand({ TableName: table, Key: orderKey(link.order), UpdateExpression: "SET disputed = :state", ExpressionAttributeValues: { ":state": open } }));
}

// CloudFront turns 403 and 404 into the start page with 200, so a refusal here is 400 and "send it again" is 500.
async function handleWebhook(event, ddb, table, deps = defaultDeps) {
  const raw = Buffer.from(event.body || "", event.isBase64Encoded ? "base64" : "utf8");
  const headers = event.headers || {};
  const { webhook } = await deps.keys();
  if (!checkSignature(raw, headers["stripe-signature"] || headers["Stripe-Signature"], webhook)) fail(400, "Zły podpis.");
  const { type, data, livemode } = JSON.parse(raw.toString("utf8"));
  if (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") await settle(ddb, table, data.object, Boolean(livemode));
  else if (type === "charge.refunded") await takeBack(ddb, table, data.object);
  else if (type === "charge.dispute.created") await dispute(ddb, table, data.object, true);
  else if (type === "charge.dispute.closed") await dispute(ddb, table, data.object, data.object.status !== "won");
  return { received: true };
}

async function listPayments(ddb, table) {
  const page = await ddb.send(new QueryCommand({
    TableName: table, IndexName: "gsi1", KeyConditionExpression: "gsi1pk = :pk", ExpressionAttributeValues: { ":pk": "PAYMENTS" }, ScanIndexForward: false, Limit: 200,
  }));
  return (page.Items || []).map(({ id, sub, credits, amount, status, live, createdAt, paidAt, returned, disputed }) => ({
    id, sub, credits, amount, status, live, createdAt, paidAt, returned: returned || 0, disputed: Boolean(disputed),
  }));
}

async function readPayments(ddb, table, deps = defaultDeps) {
  const [settings, payments, keys] = await Promise.all([readPaySettings(ddb, table), listPayments(ddb, table), deps.keys()]);
  return { settings, payments, mode: modeOf(keys.secret), ready: Boolean(keys.secret && keys.webhook), webhookUrl: deps.site + "/api/stripe/webhook" };
}

module.exports = { STRIPE_SECRETS: SECRETS, checkSignature, checkStripeKey, forgetKeys, handleWebhook, modeOf, readPayments, readWallet, savePaySettings, startCheckout };
