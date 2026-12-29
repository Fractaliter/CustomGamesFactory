// Cognito asks this function before it makes an account (trigger "pre sign-up"). It is a Lambda of its own: infra/aws/provision-google.py.
// One person has one account for one e-mail: the first entry with Google joins the account with a password. docs/plan-logowania.md
const {
  AdminLinkProviderForUserCommand,
  AdminListGroupsForUserCommand,
  CognitoIdentityProviderClient,
  ListUsersCommand,
} = require("@aws-sdk/client-cognito-identity-provider");

const PROVIDERS = { google: "Google", signinwithapple: "SignInWithApple" };

// The site knows the words with CGF_ and says them in the language of the player. The game and Cognito show the rest as it is.
const REFUSE = {
  linked: "CGF_LINKED Your accounts are now connected. Please sign in once more.",
  admin: "CGF_ADMIN This account signs in only with its e-mail and password.",
  blocked: "CGF_BLOCKED This account is blocked.",
  unverified: "CGF_UNVERIFIED This e-mail address is not confirmed by the provider.",
  other: "This e-mail already has an account. Go back and sign in with Google.",
};

async function accountsOf(cognito, UserPoolId, email) {
  const found = new Map();
  // The pool tells big letters from small ones, and Google always gives small ones.
  for (const one of new Set([email, email.toLowerCase()])) {
    const { Users } = await cognito.send(new ListUsersCommand({ UserPoolId, Filter: "email = \"" + one.replace(/[\\"]/g, "\\$&") + "\"" }));
    for (const user of Users || []) found.set(user.Username, user);
  }
  return [...found.values()];
}

const valueOf = (user, name) => (user.Attributes || []).find((item) => item.Name === name)?.Value;
const isFederated = (user) => user.UserStatus === "EXTERNAL_PROVIDER";

async function beforeSignUp(event, cognito) {
  const given = event.request?.userAttributes || {};
  const email = String(given.email || "").trim();
  const { triggerSource, userPoolId } = event;

  if (triggerSource === "PreSignUp_SignUp") {
    if (email && (await accountsOf(cognito, userPoolId, email)).some(isFederated)) throw new Error(REFUSE.other);
    return event;
  }
  if (triggerSource !== "PreSignUp_ExternalProvider") return event;

  // "Google_1234": the provider and the number of the person there.
  const cut = event.userName.indexOf("_");
  const provider = PROVIDERS[event.userName.slice(0, cut).toLowerCase()];
  const subject = event.userName.slice(cut + 1);
  if (cut < 1 || !provider || !subject) throw new Error(REFUSE.unverified);
  if (!email || String(given.email_verified) !== "true") throw new Error(REFUSE.unverified);

  const accounts = await accountsOf(cognito, userPoolId, email);
  if (accounts.some((user) => user.Enabled === false)) throw new Error(REFUSE.blocked);
  for (const user of accounts) {
    // Cognito asks nobody from Google for the second factor, so the admin panel would open without it.
    const { Groups } = await cognito.send(new AdminListGroupsForUserCommand({ UserPoolId: userPoolId, Username: user.Username }));
    if ((Groups || []).some((group) => group.GroupName === "admin")) throw new Error(REFUSE.admin);
  }
  // Somebody could have made an account with an address of another person. Until the code from the e-mail is typed, it is not theirs.
  const own = accounts.find((user) => ["CONFIRMED", "RESET_REQUIRED"].includes(user.UserStatus) && valueOf(user, "email_verified") === "true");
  if (!own) return event;
  await cognito.send(new AdminLinkProviderForUserCommand({
    UserPoolId: userPoolId,
    DestinationUser: { ProviderName: "Cognito", ProviderAttributeValue: own.Username },
    SourceUser: { ProviderName: provider, ProviderAttributeName: "Cognito_Subject", ProviderAttributeValue: subject },
  }));
  // Going on would make a second, empty account. The next entry goes to the joined one, and the site does it at once.
  throw new Error(REFUSE.linked);
}

let client;
exports.handler = (event) => beforeSignUp(event, client || (client = new CognitoIdentityProviderClient({})));
exports.beforeSignUp = beforeSignUp;
