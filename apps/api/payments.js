// Credits bought with Stripe Checkout. Design: docs/platnosci-stripe.md
// Only a signed message from Stripe adds credits. The return of the player to the site adds nothing.
const crypto = require("crypto");
const { SecretsManagerClient, GetSecretValueCommand } = require("@aws-sdk/client-secrets-manager");
const { GetCommand, PutCommand, QueryCommand, UpdateCommand } = require("@aws-sdk/lib-dynamodb");
const mail = require("./mail");
const { move, readCredits, readSettings: readModelSettings } = require("./credits");

const STRIPE_URL = "https://api.stripe.com/v1/checkout/sessions";
const STRIPE_VERSION = "2026-12-16.endive";
const SITE_URL = process.env.SITE_URL || "https://customgamesfactory.com";
const SECRETS = { stripe: "customgamesfactory/stripe", "stripe-webhook": "customgamesfactory/stripe-webhook" };
const FORMATS = { stripe: /^(sk|rk)_(test|live)_[A-Za-z0-9]{10,240}$/, "stripe-webhook": /^whsec_[A-Za-z0-9+/=]{10,240}$/ };
const SETTINGS = { pk: "SETTINGS", sk: "PAYMENTS" };
const ACCESS = ["off", "admin", "all"];
// Prices in grosze. A proposal, the admin changes it in /admin.
const DEFAULTS = { access: "off", tax: false, packages: [{ id: "p1", credits: 100, price: 1000 }, { id: "p2", credits: 300, price: 2700 }, { id: "p3", credits: 1000, price: 8000 }] };
const MAX_PACKAGES = 6;
const SIGNATURE_AGE = 300;
const SECRETS_MS = 60000;
// An order nobody paid for disappears by itself. A paid one stays for the books, also after the account is gone.
// The version of apps/web/legal.js that the player agrees to when buying.
const TERMS_VERSION = "1.0";
const OPEN_DAYS = 30;
const CHECKOUTS_A_DAY = 10;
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

const defaultDeps = { keys: defaultKeys, fetch: (...args) => fetch(...args), url: STRIPE_URL, site: SITE_URL, mail };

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
  return { access: ACCESS.includes(item.access) ? item.access : DEFAULTS.access, tax: item.tax === true, packages: item.packages || DEFAULTS.packages };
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
    if (access === "all" && !(await deps.mail.ready())) fail(400, "Potwierdzenia zakupu nie dojdą do graczy, bo poczta nie jest gotowa. Zobacz docs/platnosci-stripe.md.");
  }
  await ddb.send(new PutCommand({ TableName: table, Item: { ...SETTINGS, access, tax: body.tax === true, packages } }));
  return { access, tax: body.tax === true, packages };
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

// A stolen card is tried many times in a row. Nobody needs so many top-ups in one day.
async function notTooMany(ddb, table, sub) {
  const now = Date.now();
  try {
    await ddb.send(new UpdateCommand({
      TableName: table, Key: { pk: "USER#" + sub, sk: "CHECKOUTS#" + new Date(now).toISOString().slice(0, 10) },
      UpdateExpression: "ADD made :one SET expiresAt = :end",
      ConditionExpression: "attribute_not_exists(made) OR made < :most",
      ExpressionAttributeValues: { ":one": 1, ":most": CHECKOUTS_A_DAY, ":end": Math.floor(now / 1000) + 2 * 86400 },
    }));
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") fail(400, "Za dużo prób zakupu dziś. Spróbuj jutro.");
    throw error;
  }
}

async function startCheckout(ddb, table, sub, admin, body, deps = defaultDeps) {
  const [settings, keys] = await Promise.all([readPaySettings(ddb, table), deps.keys()]);
  if (!mayBuy(settings, keys, admin)) fail(400, "Doładowania są teraz wyłączone.");
  const chosen = settings.packages.find((item) => item.id === body.package);
  if (!chosen) fail(400, "Ten pakiet się zmienił. Odśwież stronę.");
  if (body.agreed !== true) fail(400, "Najpierw zaakceptuj regulamin.");
  await notTooMany(ddb, table, sub);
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
    // The price already has the tax in it, so the player pays the same. Stripe counts it only where a registration was added in its panel.
    ...(settings.tax ? { "automatic_tax[enabled]": "true", "line_items[0][price_data][tax_behavior]": "inclusive" } : {}),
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
  if (session.id) {
    await ddb.send(new UpdateCommand({ TableName: table, Key: orderKey(id), UpdateExpression: "SET checkout = :id", ExpressionAttributeValues: { ":id": session.id } }));
  }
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

async function settle(ddb, table, session, live, deps) {
  const id = session.metadata && session.metadata.order;
  // A payment method that takes days sends async_payment_succeeded later.
  if (!id || session.payment_status !== "paid") return;
  const order = await readOrder(ddb, table, id);
  if (!order) fail(500, "Nie ma zamówienia.");
  if (order.status !== "open") return;
  const { expiresAt, ...old } = order;
  // The message can come before startCheckout writes the id down.
  const rest = { ...old, checkout: order.checkout || session.id || "" };
  if ((session.id || "") !== rest.checkout || session.amount_total !== order.amount || session.currency !== order.currency || live !== order.live) {
    await ddb.send(new PutCommand({ TableName: table, Item: { ...rest, status: "check" } }));
    return;
  }
  const intent = String(session.payment_intent || "");
  if (intent) await ddb.send(new PutCommand({ TableName: table, Item: { ...intentKey(intent), order: id } }));
  const paid = { ...rest, status: "paid", paidAt: Date.now(), intent, tax: (session.total_details && session.total_details.amount_tax) || 0 };
  const stopped = await move(ddb, table, order.sub, { amount: order.credits, ref: "stripe#" + id, kind: "payment", note: zloty(order.amount) + (live ? "" : " (test)") },
    { Item: paid, ConditionExpression: "paidAt = :open", ExpressionAttributeValues: { ":open": 0 } });
  // "used" and "also" both mean that the same message came twice at once.
  if (stopped && (await readOrder(ddb, table, id)).status !== "paid") fail(500, "Wpłata nie została zapisana.");
  // The credits are there already. A mail that fails must not make Stripe send the payment again, the admin sees it in the panel.
  if (!stopped) await confirm(ddb, table, paid, session, deps).catch((error) => console.error("purchase mail: " + error.name));
}

async function confirm(ddb, table, order, session, deps) {
  const to = session.customer_details && session.customer_details.email;
  if (!to) fail(400, "Stripe nie podał adresu e-mail kupującego.");
  await deps.mail.send(to, mail.confirmation(order));
  await ddb.send(new UpdateCommand({ TableName: table, Key: orderKey(order.id), UpdateExpression: "SET mailedAt = :at", ExpressionAttributeValues: { ":at": Date.now() } }));
}

// The admin sends the confirmation again. The address is only in Stripe.
async function resendConfirmation(ddb, table, id, deps = defaultDeps) {
  const order = await readOrder(ddb, table, String(id));
  if (!order || !order.paidAt || !order.checkout) fail(400, "Nie ma takiej wpłaty.");
  const session = await askStripe(deps, "checkout/sessions/" + order.checkout);
  try {
    await confirm(ddb, table, order, session, deps);
  } catch (error) {
    console.error("purchase mail: " + error.name);
    fail(400, error.status ? error.message : "E-mail nie wyszedł. Sprawdź, czy poczta jest gotowa.");
  }
}

// A message about a refund or a dispute names only the payment. The link may be missing for two reasons:
// the payment is not ours, or the message about it has not come yet and Stripe should ask again.
async function orderOfIntent(ddb, table, intent, deps) {
  if (!/^pi_\w+$/.test(intent || "")) return null;
  const link = (await ddb.send(new GetCommand({ TableName: table, Key: intentKey(intent), ConsistentRead: true }))).Item;
  if (link) return readOrder(ddb, table, link.order);
  const { metadata } = await askStripe(deps, "payment_intents/" + intent);
  const order = metadata && metadata.order ? await readOrder(ddb, table, metadata.order) : null;
  if (order && order.status === "open") fail(500, "Wpłata nie jest jeszcze zapisana.");
  return null;
}

// Reads from Stripe. An error becomes 500, so the same message comes again later.
async function askStripe(deps, path) {
  const { secret } = await deps.keys();
  let answer;
  try {
    const response = await deps.fetch(deps.url.replace(/checkout\/sessions$/, "") + path, {
      headers: { authorization: "Bearer " + secret, "stripe-version": STRIPE_VERSION },
      signal: AbortSignal.timeout(10000),
    });
    answer = await response.json();
    if (!response.ok) throw Object.assign(new Error("stripe"), { code: (answer.error && (answer.error.code || answer.error.type)) || response.status });
  } catch (error) {
    console.error("stripe read: " + (error.code || error.name));
    fail(500, "Stripe nie odpowiada.");
  }
  return answer;
}

// Credits follow the money: what was given back or lost in a dispute takes them, also below zero,
// and a refund that failed returns them. Messages come in any order, so the refunds are read from Stripe.
// The order is read before them. If another message changes it meanwhile, the condition stops this one.
async function balanceOrder(ddb, table, order, deps, change = {}) {
  // A payment that waits for a check gave no credits.
  if (!order.paidAt) return;
  const list = await askStripe(deps, "refunds?limit=100&payment_intent=" + order.intent);
  const returned = list.data.filter((item) => item.status !== "failed" && item.status !== "canceled").reduce((sum, item) => sum + item.amount, 0);
  const next = { ...order, ...change, returned };
  const gone = returned + (next.lost || 0);
  const all = gone >= order.amount;
  const due = all ? order.credits : Math.floor(order.credits * gone / order.amount);
  const amount = order.refunded - due;
  Object.assign(next, { refunded: due, status: next.lost ? "lost" : returned >= order.amount ? "refunded" : "paid", moves: (order.moves || 0) + (amount ? 1 : 0) });
  const same = { ConditionExpression: "refunded = :old", ExpressionAttributeValues: { ":old": order.refunded } };
  if (!amount) {
    await ddb.send(new PutCommand({ TableName: table, Item: next, ...same }));
    return;
  }
  const note = amount > 0 ? "zwrot się nie udał" : next.lost && !order.lost ? "reklamacja w banku" : zloty(returned);
  const stopped = await move(ddb, table, order.sub, { amount, debt: true, ref: "payback#" + order.id + "#" + next.moves, kind: "payback", note }, { Item: next, ...same });
  if (stopped) fail(500, "Zwrot zapisuje się równolegle.");
}

async function dispute(ddb, table, item, deps) {
  const order = await orderOfIntent(ddb, table, item.payment_intent, deps);
  // The message about the end may come before the one about the start.
  if (!order || order.disputeEnded === item.id) return;
  const ended = ["won", "lost", "warning_closed", "prevented"].includes(item.status);
  const change = { disputed: !ended, ...(ended ? { disputeEnded: item.id } : {}) };
  if (item.status === "lost") return balanceOrder(ddb, table, order, deps, { ...change, lost: item.currency === order.currency ? Math.min(item.amount, order.amount) : order.amount });
  const names = Object.keys(change);
  await ddb.send(new UpdateCommand({
    TableName: table, Key: orderKey(order.id), UpdateExpression: "SET " + names.map((name) => name + " = :" + name).join(", "),
    ExpressionAttributeValues: Object.fromEntries(names.map((name) => [":" + name, change[name]])),
  }));
}

// CloudFront turns 403 and 404 into the start page with 200, so a refusal here is 400 and "send it again" is 500.
async function handleWebhook(event, ddb, table, deps = defaultDeps) {
  const raw = Buffer.from(event.body || "", event.isBase64Encoded ? "base64" : "utf8");
  const headers = event.headers || {};
  const { webhook } = await deps.keys();
  if (!checkSignature(raw, headers["stripe-signature"] || headers["Stripe-Signature"], webhook)) fail(400, "Zły podpis.");
  const { type, data, livemode } = JSON.parse(raw.toString("utf8"));
  if (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") await settle(ddb, table, data.object, Boolean(livemode), deps);
  else if (["charge.refunded", "refund.updated", "refund.failed"].includes(type)) {
    const order = await orderOfIntent(ddb, table, data.object.payment_intent, deps);
    if (order) await balanceOrder(ddb, table, order, deps);
  } else if (type === "charge.dispute.created" || type === "charge.dispute.closed") await dispute(ddb, table, data.object, deps);
  return { received: true };
}

async function listPayments(ddb, table) {
  const page = await ddb.send(new QueryCommand({
    TableName: table, IndexName: "gsi1", KeyConditionExpression: "gsi1pk = :pk", ExpressionAttributeValues: { ":pk": "PAYMENTS" }, ScanIndexForward: false, Limit: 200,
  }));
  return (page.Items || []).map(({ id, sub, credits, amount, status, live, createdAt, paidAt, returned, disputed, tax, lost, mailedAt }) => ({
    id, sub, credits, amount, status, live, createdAt, paidAt, returned: returned || 0, disputed: Boolean(disputed), tax: tax || 0, lost: lost || 0, mailed: Boolean(mailedAt),
  }));
}

async function readPayments(ddb, table, deps = defaultDeps) {
  const [settings, payments, keys, mailReady] = await Promise.all([readPaySettings(ddb, table), listPayments(ddb, table), deps.keys(), deps.mail.ready()]);
  return { settings, payments, mode: modeOf(keys.secret), ready: Boolean(keys.secret && keys.webhook), mailReady, webhookUrl: deps.site + "/api/stripe/webhook" };
}

module.exports = { STRIPE_SECRETS: SECRETS, checkSignature, checkStripeKey, forgetKeys, handleWebhook, modeOf, readPayments, readWallet, resendConfirmation, savePaySettings, startCheckout };
