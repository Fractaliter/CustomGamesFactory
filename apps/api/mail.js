// The confirmation of a purchase, sent with Amazon SES. The law wants the whole contract on something the buyer keeps,
// so the mail has the full terms in it and not only a link. Set up: infra/aws/provision-mail.py
const fs = require("fs");
const path = require("path");
const { SESv2Client, SendEmailCommand, GetAccountCommand, GetEmailIdentityCommand } = require("@aws-sdk/client-sesv2");
// The deployment puts a copy next to this file. In the repository there is only the one of the site.
const { MAIL, OWNER, PAGES, VERSION } = require(fs.existsSync(path.join(__dirname, "legal.js")) ? "./legal.js" : "../web/legal.js");

const DOMAIN = "customgamesfactory.com";
const FROM = "Custom Games Factory <zakupy@" + DOMAIN + ">";
const client = new SESv2Client({});
const soon = () => ({ abortSignal: AbortSignal.timeout(4000) });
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

async function send(to, { subject, text }) {
  await client.send(new SendEmailCommand({
    FromEmailAddress: FROM, ReplyToAddresses: [MAIL], Destination: { ToAddresses: [to] },
    Content: { Simple: { Subject: { Data: subject, Charset: "UTF-8" }, Body: { Text: { Data: text, Charset: "UTF-8" } } } },
  }), soon());
}

// Until Amazon lifts the trial limits, mail reaches only addresses confirmed by hand.
async function ready() {
  try {
    const [account, domain] = await Promise.all([client.send(new GetAccountCommand({}), soon()), client.send(new GetEmailIdentityCommand({ EmailIdentity: DOMAIN }), soon())]);
    return Boolean(account.ProductionAccessEnabled && account.SendingEnabled && domain.VerifiedForSendingStatus);
  } catch (error) {
    console.error("mail: " + error.name);
    return false;
  }
}

module.exports = { confirmation, ready, send };
