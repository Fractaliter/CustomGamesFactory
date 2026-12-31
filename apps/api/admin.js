const {
  CognitoIdentityProviderClient,
  AdminGetUserCommand,
  AdminListGroupsForUserCommand,
  ListUsersCommand,
  AdminDisableUserCommand,
  AdminEnableUserCommand,
  AdminAddUserToGroupCommand,
  AdminRemoveUserFromGroupCommand,
  AdminSetUserMFAPreferenceCommand,
  AdminUserGlobalSignOutCommand,
} = require("@aws-sdk/client-cognito-identity-provider");
const {
  SecretsManagerClient,
  DescribeSecretCommand,
  CreateSecretCommand,
  PutSecretValueCommand,
} = require("@aws-sdk/client-secrets-manager");
const {
  QueryCommand,
  PutCommand,
  DeleteCommand,
  UpdateCommand,
  GetCommand,
} = require("@aws-sdk/lib-dynamodb");
const { isInactiveMapId } = require("./maps");
const { handleAdminModels, readLow } = require("./models");
const { adminHow, askHow, readDrafts, saveHow } = require("./how");
const { saveSentry, sentryStatus, testSentry } = require("./errors");
const { MAIL_SECRETS, checkMailKey } = require("./mail");
const { STRIPE_SECRETS, checkStripeKey, forgetKeys, readPayments, resendConfirmation, savePaySettings } = require("./payments");
const { readUsage } = require("./usage");
const { closeReport, listReports } = require("./safety");
const { grant, readCredits, readSettings, saveSettings } = require("./credits");

const USER_POOL = process.env.USER_POOL_ID || "eu-central-1_NorRzV51K";
const TABLE = process.env.TABLE_NAME;
const KEYS = {
  tripo: "customgamesfactory/tripo",
  "ai-agent": "customgamesfactory/ai-agent",
  ...STRIPE_SECRETS,
  ...MAIL_SECRETS,
};

const cognito = new CognitoIdentityProviderClient({});
const secrets = new SecretsManagerClient({});

function fail(status, message, extra) {
  const error = new Error(message);
  error.status = status;
  if (extra) error.extra = extra;
  throw error;
}

function groupsFromClaims(claims) {
  const raw = claims["cognito:groups"];
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map(String);
  const text = String(raw).trim();
  if (text.startsWith("[")) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      return [];
    }
  }
  return text.split(",").map((item) => item.trim()).filter(Boolean);
}

function usernameOf(claims) {
  return claims["cognito:username"] || claims.username || claims.sub;
}

async function requireAdmin(claims) {
  if (!claims || !claims.sub) fail(401, "Wymagane logowanie.");
  const username = usernameOf(claims);
  let record;
  try {
    record = await cognito.send(new AdminGetUserCommand({
      UserPoolId: USER_POOL,
      Username: username,
    }));
  } catch {
    fail(401, "Wymagane logowanie.");
  }
  const listed = await cognito.send(new AdminListGroupsForUserCommand({
    UserPoolId: USER_POOL,
    Username: username,
  }));
  const groups = (listed.Groups || []).map((item) => item.GroupName);
  const claimGroups = groupsFromClaims(claims);
  if (!groups.includes("admin") && !claimGroups.includes("admin")) {
    fail(401, "Ta strona jest tylko dla administratora.");
  }
  if (!groups.includes("admin")) fail(401, "Ta strona jest tylko dla administratora.");
  const mfa = record.UserMFASettingList || [];
  if (!mfa.includes("SOFTWARE_TOKEN_MFA")) {
    fail(401, "Admin wymaga MFA.", { mfaRequired: true });
  }
  if (record.Enabled === false) fail(401, "Konto jest zablokowane.");
  // Cognito asks nobody from Google for the code from the phone. apps/api/signup.js never joins an admin, and this is the second lock.
  const joined = (record.UserAttributes || []).find((item) => item.Name === "identities");
  if (joined && joined.Value && joined.Value !== "[]") fail(401, "Konto admina nie może być połączone z Google.");
  const email = (record.UserAttributes || []).find((item) => item.Name === "email");
  return {
    sub: claims.sub,
    username,
    email: email ? email.Value : "",
  };
}

async function writeAudit(ddb, actor, action, target) {
  const at = Date.now();
  const id = at.toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  await ddb.send(new PutCommand({
    TableName: TABLE,
    Item: {
      pk: "AUDIT",
      sk: String(at).padStart(16, "0") + "#" + id,
      gsi1pk: "AUDIT",
      gsi1sk: String(at).padStart(16, "0") + "#" + id,
      at,
      actorSub: actor.sub,
      action,
      target: String(target || "").slice(0, 120),
    },
  }));
}

async function listAudit(ddb) {
  const result = await ddb.send(new QueryCommand({
    TableName: TABLE,
    KeyConditionExpression: "pk = :pk",
    ExpressionAttributeValues: { ":pk": "AUDIT" },
    ScanIndexForward: false,
    Limit: 80,
  }));
  return (result.Items || []).map((item) => ({
    at: item.at,
    actorSub: item.actorSub,
    action: item.action,
    target: item.target,
  }));
}

function attr(user, name) {
  const found = (user.Attributes || user.UserAttributes || []).find((item) => item.Name === name);
  return found ? found.Value : "";
}

async function listUsers() {
  const users = [];
  let token;
  for (let page = 0; page < 5; page += 1) {
    const result = await cognito.send(new ListUsersCommand({
      UserPoolId: USER_POOL,
      Limit: 60,
      PaginationToken: token,
    }));
    for (const user of result.Users || []) {
      const [groups, detail] = await Promise.all([
        cognito.send(new AdminListGroupsForUserCommand({
          UserPoolId: USER_POOL,
          Username: user.Username,
        })),
        cognito.send(new AdminGetUserCommand({
          UserPoolId: USER_POOL,
          Username: user.Username,
        })),
      ]);
      users.push({
        username: user.Username,
        email: attr(user, "email"),
        status: user.UserStatus,
        enabled: user.Enabled !== false,
        mfa: (detail.UserMFASettingList || []).includes("SOFTWARE_TOKEN_MFA"),
        groups: (groups.Groups || []).map((item) => item.GroupName),
        createdAt: user.UserCreateDate,
      });
    }
    token = result.PaginationToken;
    if (!token) break;
  }
  return users;
}

async function setBlocked(username, blocked) {
  if (blocked) {
    await cognito.send(new AdminDisableUserCommand({ UserPoolId: USER_POOL, Username: username }));
    await cognito.send(new AdminUserGlobalSignOutCommand({ UserPoolId: USER_POOL, Username: username }));
  } else {
    await cognito.send(new AdminEnableUserCommand({ UserPoolId: USER_POOL, Username: username }));
  }
}

async function setGroup(username, group, enabled) {
  if (!["admin", "author"].includes(group)) fail(400, "Nieznana grupa.");
  // One stolen session must not be able to make more admins. The owner adds one in the Cognito console.
  if (group === "admin" && enabled) fail(400, "Grupy admin nie nadaje się z panelu.");
  const command = enabled ? AdminAddUserToGroupCommand : AdminRemoveUserFromGroupCommand;
  await cognito.send(new command({
    UserPoolId: USER_POOL,
    Username: username,
    GroupName: group,
  }));
}

async function forceMfa(username) {
  await cognito.send(new AdminSetUserMFAPreferenceCommand({
    UserPoolId: USER_POOL,
    Username: username,
    SoftwareTokenMfaSettings: { Enabled: true, PreferredMfa: true },
  }));
}

async function secretSet(name) {
  try {
    await secrets.send(new DescribeSecretCommand({ SecretId: KEYS[name] }));
    return true;
  } catch (error) {
    // Until provision-payments.py runs, the site may not even ask about the Stripe keys.
    if (error.name === "ResourceNotFoundException" || error.name === "AccessDeniedException") return false;
    throw error;
  }
}

async function keyStatus(ddb) {
  return {
    tripo: { set: await secretSet("tripo") },
    "ai-agent": { set: await secretSet("ai-agent") },
    stripe: { set: await secretSet("stripe") },
    "stripe-webhook": { set: await secretSet("stripe-webhook") },
    mailjet: { set: await secretSet("mailjet") },
    sentry: await sentryStatus(ddb, TABLE),
  };
}

async function writeKey(name, value) {
  if (!KEYS[name]) fail(400, "Nieznany klucz.");
  const secret = String(value || "").trim();
  if (secret.length < 8) fail(400, "Klucz jest za krótki.");
  if (secret.length > 4096) fail(400, "Klucz jest za długi.");
  if (MAIL_SECRETS[name]) checkMailKey(secret);
  if (STRIPE_SECRETS[name]) {
    checkStripeKey(name, secret);
    forgetKeys();
  }
  try {
    await secrets.send(new PutSecretValueCommand({
      SecretId: KEYS[name],
      SecretString: secret,
    }));
  } catch (error) {
    if (error.name !== "ResourceNotFoundException") throw error;
    await secrets.send(new CreateSecretCommand({
      Name: KEYS[name],
      SecretString: secret,
    }));
  }
}

function adminMap(item, draft) {
  return {
    id: item.id,
    name: item.name,
    official: Boolean(item.official),
    listed: item.listed !== false && !isInactiveMapId(item.id),
    view: item.view || "",
    players: Number(item.players) || 0,
    hash: item.hash || "",
    bytes: item.bytes || 0,
    previewUrl: item.previewUrl || "",
    how: adminHow(item, draft),
  };
}

async function listAdminMaps(ddb, sub) {
  const drafts = await readDrafts(ddb, TABLE, sub);
  const result = await ddb.send(new QueryCommand({
    TableName: TABLE,
    IndexName: "gsi1",
    KeyConditionExpression: "gsi1pk = :pk",
    ExpressionAttributeValues: { ":pk": "MAPS" },
  }));
  return (result.Items || [])
    .filter((item) => item.official && item.hash)
    .map((item) => adminMap(item, drafts.get(item.id)))
    .sort((a, b) => a.name.localeCompare(b.name, "pl"));
}

async function setMapListed(ddb, id, listed) {
  const item = await ddb.send(new GetCommand({
    TableName: TABLE,
    Key: { pk: "MAP#" + id, sk: "META" },
  }));
  if (!item.Item || !item.Item.official || !item.Item.hash) fail(400, "Nie ma takiej mapy.");
  if (listed && isInactiveMapId(id)) fail(400, "Ta mapa jest teraz nieaktywna.");
  await ddb.send(new UpdateCommand({
    TableName: TABLE,
    Key: { pk: "MAP#" + id, sk: "META" },
    UpdateExpression: "SET listed = :listed",
    ExpressionAttributeValues: { ":listed": Boolean(listed) },
  }));
}

async function listAdminRooms(ddb) {
  const now = Math.floor(Date.now() / 1000);
  const rooms = [];
  for (const pk of ["OPEN", "CLOSED"]) {
    const result = await ddb.send(new QueryCommand({
      TableName: TABLE,
      IndexName: "gsi1",
      KeyConditionExpression: "gsi1pk = :pk",
      ExpressionAttributeValues: { ":pk": pk },
    }));
    for (const item of result.Items || []) {
      if (item.expiresAt <= now) continue;
      rooms.push({
        id: item.id,
        name: item.name,
        mapName: item.mapName,
        hostName: item.hostName,
        players: (item.players || []).length,
        slots: item.slots,
        status: item.status,
        expiresAt: item.expiresAt,
      });
    }
  }
  return rooms.sort((a, b) => String(a.name).localeCompare(String(b.name), "pl"));
}

async function closeRoom(ddb, id) {
  const item = await ddb.send(new GetCommand({
    TableName: TABLE,
    Key: { pk: "LOBBY#" + id, sk: "META" },
  }));
  if (!item.Item) fail(400, "Nie ma takiego pokoju.");
  await ddb.send(new DeleteCommand({
    TableName: TABLE,
    Key: { pk: "LOBBY#" + id, sk: "META" },
  }));
}

const MONTH_MS = 30 * 86400 * 1000;

function moneyOf({ settings, payments, mode }) {
  const paid = payments.filter((item) => item.paidAt && item.live && item.paidAt > Date.now() - MONTH_MS);
  return { access: settings.access, mode, count: paid.length, amount: paid.reduce((sum, item) => sum + item.amount - item.returned - (item.lost || 0), 0) };
}

// What waits for the admin. `view` is the page of the panel where it is done.
function todoOf({ users, maps, keys, pay, models, reports = [], low = 0 }) {
  const todo = [];
  const told = reports.filter((item) => item.open).length;
  if (told) todo.push({ view: "reports", bad: true, text: "Zgłoszenia graczy: " + told + "." });
  const disputed = pay.payments.filter((item) => item.disputed).length;
  const odd = pay.payments.filter((item) => item.status === "check").length;
  if (disputed) todo.push({ view: "payments", bad: true, text: "Reklamacje wpłat w banku: " + disputed + ". Odpowiedz na nie w Stripe." });
  if (odd) todo.push({ view: "payments", bad: true, text: "Wpłaty z niezgodną kwotą: " + odd + ". Kredyty nie zostały dodane." });
  const silent = pay.payments.filter((item) => item.live && item.paidAt && !item.mailed).length;
  if (silent) todo.push({ view: "payments", bad: true, text: "Wpłaty bez e-maila z potwierdzeniem: " + silent + ". Wyślij je ponownie." });
  if (pay.settings.access === "all" && !pay.mailReady) todo.push({ view: "payments", bad: true, text: "Sprzedaż działa, ale poczta nie wysyła potwierdzeń zakupu." });
  if (low) todo.push({ view: "models", bad: true, text: "Na koncie Tripo zabrakło kredytów. Gracze dostają zwrot zamiast modeli, doładuj konto." });
  if (models.access !== "off" && !keys.tripo.set) todo.push({ view: "keys", bad: true, text: "Generowanie modeli jest włączone, ale nie ma klucza Tripo." });
  if (pay.settings.access !== "off" && !pay.ready) todo.push({ view: "keys", bad: true, text: "Sprzedaż kredytów jest włączona, ale brakuje klucza Stripe." });
  if (pay.settings.access === "all" && pay.mode === "test") todo.push({ view: "payments", bad: true, text: "Klucz Stripe jest testowy, więc gracze nie kupią kredytów." });
  const noHow = maps.filter((map) => map.listed && !map.how.text).length;
  const oldHow = maps.filter((map) => map.listed && map.how.text && map.how.old).length;
  if (noHow) todo.push({ view: "how", text: "Mapy bez instrukcji „Jak grać”: " + noHow + "." });
  if (oldHow) todo.push({ view: "how", text: "Instrukcje starsze niż mapa: " + oldHow + "." });
  if (!keys.stripe.set || !keys["stripe-webhook"].set) todo.push({ view: "keys", text: "Stripe nie jest jeszcze podłączony." });
  if (!keys.sentry.set) todo.push({ view: "keys", text: "Zbieranie błędów (Sentry) jest wyłączone." });
  if (users.some((user) => user.groups.includes("admin") && !user.mfa)) todo.push({ view: "users", bad: true, text: "Konto z grupy admin nie ma MFA." });
  return todo;
}

async function overview(ddb) {
  const [users, maps, rooms, keys, audit, pay, models, reports, low] = await Promise.all([
    listUsers(),
    listAdminMaps(ddb),
    listAdminRooms(ddb),
    keyStatus(ddb),
    listAudit(ddb),
    readPayments(ddb, TABLE),
    readSettings(ddb, TABLE),
    listReports(ddb, TABLE),
    readLow(ddb, TABLE),
  ]);
  return {
    users: users.length,
    maps: maps.length,
    listedMaps: maps.filter((item) => item.listed).length,
    rooms: rooms.length,
    keys,
    money: moneyOf(pay),
    models: models.access,
    todo: todoOf({ users, maps, keys, pay, models, reports, low }),
    recent: audit.slice(0, 8),
  };
}

async function subOf(username) {
  try {
    return attr(await cognito.send(new AdminGetUserCommand({ UserPoolId: USER_POOL, Username: username })), "sub");
  } catch {
    fail(404, "Nie ma takiego konta.");
  }
}

// Behind requireAdmin. sub(username) and audit(action, target) come from outside, so the local site can use its own.
async function handleAdminCredits(method, path, ddb, table, body, actorSub, sub, audit) {
  if (path === "/api/admin/credits") {
    if (method === "GET") return { settings: await readSettings(ddb, table) };
    if (method !== "POST") fail(400, "Nieznana ścieżka.");
    const settings = await saveSettings(ddb, table, body);
    await audit("credits.settings", settings.access + " " + settings.price + " " + settings.daily);
    return { settings };
  }
  const username = decodeURIComponent(path.slice("/api/admin/credits/".length));
  const target = await sub(username);
  if (method === "GET") return { credits: await readCredits(ddb, table, target) };
  if (method !== "POST") fail(400, "Nieznana ścieżka.");
  const credits = await grant(ddb, table, target, body, actorSub);
  await audit("credits.grant", username + ":" + Number(body.amount));
  return { credits };
}

async function handleAdmin(event, ddb, claims, body, reply) {
  const method = event.requestContext?.http?.method || "GET";
  const path = (event.rawPath || "/").replace(/\/+$/, "") || "/";
  if (!path.startsWith("/api/admin")) return null;

  const actor = await requireAdmin(claims);

  if (path === "/api/admin/models" || path.startsWith("/api/admin/models/")) {
    return reply(200, await handleAdminModels(method, path, ddb, TABLE, actor.sub, body, (action, target) => writeAudit(ddb, actor, action, target)));
  }
  if (path === "/api/admin/credits" || path.startsWith("/api/admin/credits/")) {
    return reply(200, await handleAdminCredits(method, path, ddb, TABLE, body, actor.sub, subOf, (action, target) => writeAudit(ddb, actor, action, target)));
  }
  if (path === "/api/admin/payments") {
    if (method === "POST" && body.resend) {
      await resendConfirmation(ddb, TABLE, body.resend);
      await writeAudit(ddb, actor, "payments.mail", String(body.resend));
    } else if (method === "POST") {
      const saved = await savePaySettings(ddb, TABLE, body);
      await writeAudit(ddb, actor, "payments.settings", saved.access + (saved.tax ? " vat " : " ") + saved.packages.map((item) => item.id).join(" "));
    }
    return reply(200, await readPayments(ddb, TABLE));
  }
  if (method === "GET" && path === "/api/admin/overview") {
    return reply(200, { overview: await overview(ddb) });
  }
  if (method === "GET" && path === "/api/admin/users") {
    return reply(200, { users: await listUsers() });
  }
  if (method === "GET" && path === "/api/admin/maps") {
    return reply(200, { maps: await listAdminMaps(ddb, actor.sub) });
  }
  if (method === "GET" && path === "/api/admin/rooms") {
    return reply(200, { rooms: await listAdminRooms(ddb) });
  }
  if (method === "GET" && path === "/api/admin/reports") {
    return reply(200, { reports: await listReports(ddb, TABLE) });
  }
  const reportMatch = path.match(/^\/api\/admin\/reports\/([^/]+)\/close$/);
  if (method === "POST" && reportMatch) {
    const id = decodeURIComponent(reportMatch[1]);
    await closeReport(ddb, TABLE, id);
    await writeAudit(ddb, actor, "report.close", id);
    return reply(200, { reports: await listReports(ddb, TABLE) });
  }
  if (method === "GET" && path === "/api/admin/keys") {
    return reply(200, { keys: await keyStatus(ddb) });
  }
  if (method === "GET" && path === "/api/admin/usage") {
    return reply(200, { usage: await readUsage(ddb, TABLE) });
  }
  if (method === "GET" && path === "/api/admin/audit") {
    return reply(200, { audit: await listAudit(ddb) });
  }

  const userMatch = path.match(/^\/api\/admin\/users\/([^/]+)\/(block|unblock|group|mfa)$/);
  if (method === "POST" && userMatch) {
    const username = decodeURIComponent(userMatch[1]);
    const action = userMatch[2];
    if (action === "block") {
      if (username === actor.username) fail(400, "Nie blokujesz własnego konta.");
      await setBlocked(username, true);
      await writeAudit(ddb, actor, "user.block", username);
    } else if (action === "unblock") {
      await setBlocked(username, false);
      await writeAudit(ddb, actor, "user.unblock", username);
    } else if (action === "group") {
      const group = String(body.group || "");
      const enabled = Boolean(body.enabled);
      if (username === actor.username && group === "admin" && !enabled) {
        fail(400, "Nie zdejmujesz sobie grupy admin.");
      }
      await setGroup(username, group, enabled);
      await writeAudit(ddb, actor, enabled ? "user.group.add" : "user.group.remove", username + ":" + group);
    } else if (action === "mfa") {
      await forceMfa(username);
      await writeAudit(ddb, actor, "user.mfa", username);
    }
    return reply(200, { users: await listUsers() });
  }

  const mapMatch = path.match(/^\/api\/admin\/maps\/([^/]+)\/(publish|unpublish)$/);
  if (method === "POST" && mapMatch) {
    const id = decodeURIComponent(mapMatch[1]);
    const listed = mapMatch[2] === "publish";
    await setMapListed(ddb, id, listed);
    await writeAudit(ddb, actor, listed ? "map.publish" : "map.unpublish", id);
    return reply(200, { maps: await listAdminMaps(ddb, actor.sub) });
  }

  const howMatch = path.match(/^\/api\/admin\/maps\/([^/]+)\/how$/);
  if (method === "POST" && howMatch) {
    const id = decodeURIComponent(howMatch[1]);
    if (body.write) await askHow(ddb, TABLE, actor.sub, id);
    else await saveHow(ddb, TABLE, actor.sub, id, body.text);
    await writeAudit(ddb, actor, body.write ? "map.how.write" : "map.how.save", id);
    return reply(200, { maps: await listAdminMaps(ddb, actor.sub) });
  }

  const roomMatch = path.match(/^\/api\/admin\/rooms\/([^/]+)\/close$/);
  if (method === "POST" && roomMatch) {
    const id = decodeURIComponent(roomMatch[1]);
    await closeRoom(ddb, id);
    await writeAudit(ddb, actor, "room.close", id);
    return reply(200, { rooms: await listAdminRooms(ddb) });
  }

  if (method === "POST" && path === "/api/admin/keys") {
    const name = String(body.name || "");
    if (name === "sentry") await saveSentry(ddb, TABLE, body.value);
    else if (name === "sentry-test") await testSentry(ddb, TABLE);
    else await writeKey(name, body.value);
    await writeAudit(ddb, actor, name === "sentry-test" ? "key.test" : "key.replace", name === "sentry-test" ? "sentry" : name);
    return reply(200, { keys: await keyStatus(ddb) });
  }

  fail(400, "Nieznana ścieżka.");
}

module.exports = { handleAdmin, handleAdminCredits, moneyOf, setGroup, todoOf };
