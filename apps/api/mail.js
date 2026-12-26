// The confirmation of a purchase, sent with Mailjet. The law wants the whole contract on something the buyer keeps,
// so the mail has the full terms in it and not only a link. Set up: infra/aws/provision-mail.py
const fs = require("fs");
const path = require("path");
const { SecretsManagerClient, GetSecretValueCommand } = require("@aws-sdk/client-secrets-manager");
// The deployment puts a copy next to this file. In the repository there is only the one of the site.
const { MAIL, OWNER, PAGES, VERSION } = require(fs.existsSync(path.join(__dirname, "legal.js")) ? "./legal.js" : "../web/legal.js");

const DOMAIN = "customgamesfactory.com";
const FROM = { Email: "zakupy@" + DOMAIN, Name: "Custom Games Factory" };
const API = "https://api.mailjet.com/";
// Both parts of the key in one secret: "API key:secret key".
const MAIL_SECRETS = { mailjet: "customgamesfactory/mailjet" };
const client = new SecretsManagerClient({});
const zloty = (amount) => (amount / 100).toFixed(2).replace(".", ",") + " zł";

function termsText() {
  const { title, parts } = PAGES["/regulamin"];
  const line = (part) => (Array.isArray(part) ? part.map((item) => "- " + item).join("\n") : part);
  return [title + ". " + VERSION, ...parts.map(([name, ...texts]) => [name, ...texts.map(line)].join("\n\n"))].join("\n\n");
}

function confirmation(order) {
  const day = new Date(order.paidAt).toLocaleDateString("pl-PL", { timeZone: "Europe/Warsaw", day: "numeric", month: "long", year: "numeric" });
  const text = [
    "Dziękujemy za zakup w Custom Games Factory. Ten e-mail potwierdza zawarcie umowy, więc go zachowaj.",
    [
      "Zamówienie: " + order.id,
      "Data zakupu: " + day,
      "Co kupujesz: " + order.credits + " kredytów, dodane do Twojego konta",
      "Zapłacono: " + zloty(order.amount) + (order.tax ? ", w tym VAT " + zloty(order.tax) : ""),
      "Sprzedawca: " + OWNER,
      "Kontakt i reklamacje: " + MAIL,
    ].join("\n"),
    "Kredyty dodaliśmy od razu, zgodnie z Twoją zgodą zaznaczoną przy zakupie.",
    "ODSTĄPIENIE OD UMOWY\n\nMożesz odstąpić od umowy w ciągu 14 dni od zakupu, bez podawania powodu. Napisz na " + MAIL
      + ", na przykład: „Odstępuję od umowy zakupu kredytów, zamówienie " + order.id + " z dnia " + day + ", e-mail konta: …”."
      + " Oddamy pieniądze za niewykorzystane kredyty w ciągu 14 dni, tą samą drogą, którą przyszła płatność.",
    "Poniżej jest regulamin, który obowiązuje przy tym zakupie.",
    "----------------------------------------",
    termsText(),
  ].join("\n\n");
  return { subject: "Potwierdzenie zakupu kredytów, " + zloty(order.amount), text };
}

function checkMailKey(value) {
  if (!/^[A-Za-z0-9]{16,64}:[A-Za-z0-9]{16,64}$/.test(value)) throw Object.assign(new Error("Wpisz oba klucze Mailjet razem, z dwukropkiem: API key:Secret key."), { status: 400 });
}

const readKey = async () => (await client.send(new GetSecretValueCommand({ SecretId: MAIL_SECRETS.mailjet }))).SecretString || "";
const defaultDeps = { key: readKey, fetch: (...args) => fetch(...args) };

async function ask(deps, path, body) {
  const response = await deps.fetch(API + path, {
    method: body ? "POST" : "GET",
    headers: { authorization: "Basic " + Buffer.from(await deps.key()).toString("base64"), "content-type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(4000),
  });
  // Only the number, because the text of the error can quote the address.
  if (!response.ok) throw Object.assign(new Error("mailjet"), { name: "Mailjet" + response.status });
  return response.json();
}

async function send(to, { subject, text }, deps = defaultDeps) {
  const answer = await ask(deps, "v3.1/send", { Messages: [{
    From: FROM, To: [{ Email: to }], ReplyTo: { Email: MAIL }, Subject: subject, TextPart: text, TrackOpens: "disabled", TrackClicks: "disabled",
  }] });
  if (answer.Messages[0].Status !== "success") throw Object.assign(new Error("mailjet"), { name: "MailjetRefused" });
}

// The domain has to be confirmed in Mailjet, and its DNS records have to be right.
async function ready(deps = defaultDeps) {
  try {
    const [senders, dns] = await Promise.all([ask(deps, "v3/REST/sender?Limit=1000"), ask(deps, "v3/REST/dns?Limit=1000")]);
    const mine = [FROM.Email, "*@" + DOMAIN, DOMAIN];
    const domain = dns.Data.find((item) => item.Domain === DOMAIN);
    return senders.Data.some((item) => mine.includes(item.Email) && item.Status === "Active") && Boolean(domain && domain.DKIMStatus === "OK" && domain.SPFStatus === "OK");
  } catch (error) {
    // Before the key is typed there is no secret, and that is not an error.
    if (!["ResourceNotFoundException", "AccessDeniedException"].includes(error.name)) console.error("mail: " + error.name);
    return false;
  }
}

module.exports = { MAIL_SECRETS, checkMailKey, confirmation, ready, send };
