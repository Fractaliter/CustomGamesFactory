const {
  GetCommand,
  DeleteCommand,
  TransactWriteCommand,
} = require("@aws-sdk/lib-dynamodb");
const { releaseMyMaps } = require("./my-maps");
const { releaseModels } = require("./models");
const { releaseCredits } = require("./credits");
const { releaseResources } = require("./resources");
const { isClean } = require("./safety");

const NICK_MIN = 3;
const NICK_MAX = 16;
const NICK_RE = /^[\p{L}\p{N}_-]+$/u;
const RESERVED = new Set(["kanał", "kanal", "gra", "gracz"]);

function fail(status, message, extra) {
  const error = new Error(message);
  error.status = status;
  if (extra) error.extra = extra;
  throw error;
}

function defaultName(claims) {
  // Others see this name, so nothing of the e-mail address may be in it. LobbyApp.PlayerName in the client makes the same one.
  const mark = String(claims.sub || "").replace(/[^a-z0-9]/gi, "").slice(0, 4);
  return mark ? "Gracz-" + mark : "Gracz";
}

function nickKey(name) {
  return String(name || "").trim().toLocaleLowerCase("pl");
}

function readNickname(raw) {
  const nickname = String(raw || "").trim();
  if (!nickname) fail(400, "Podaj nick.");
  if (nickname.length < NICK_MIN || nickname.length > NICK_MAX) {
    fail(400, "Nick ma od 3 do 16 znaków.");
  }
  if (!NICK_RE.test(nickname)) fail(400, "Nick może mieć litery, cyfry, _ i -.");
  if (RESERVED.has(nickKey(nickname))) fail(400, "Ten nick jest zastrzeżony.");
  if (!isClean(nickname)) fail(400, "Ten nick zawiera niedozwolone słowo.");
  return nickname;
}

async function getItem(ddb, table, pk, sk) {
  const result = await ddb.send(new GetCommand({ TableName: table, Key: { pk, sk } }));
  return result.Item || null;
}

async function readProfile(ddb, table, sub) {
  return getItem(ddb, table, "USER#" + sub, "META");
}

async function displayName(ddb, table, claims) {
  const profile = await readProfile(ddb, table, claims.sub);
  if (profile && profile.nickname) return String(profile.nickname);
  return defaultName(claims);
}

async function readAccount(ddb, table, claims) {
  const profile = await readProfile(ddb, table, claims.sub);
  const saved = Boolean(profile && profile.nickname);
  return {
    sub: claims.sub,
    email: claims.email || "",
    nickname: saved ? String(profile.nickname) : defaultName(claims),
    saved,
  };
}

async function nicknameOwner(ddb, table, nickname) {
  return getItem(ddb, table, "NICK#" + nickKey(nickname), "META");
}

async function checkNickname(ddb, table, claims, raw) {
  const nickname = readNickname(raw);
  const owner = await nicknameOwner(ddb, table, nickname);
  const available = !owner || owner.sub === claims.sub;
  return { nickname, available };
}

async function saveNickname(ddb, table, claims, raw) {
  const checked = await checkNickname(ddb, table, claims, raw);
  if (!checked.available) fail(409, "Ten nick jest zajęty.");

  const profile = await readProfile(ddb, table, claims.sub);
  const previous = profile && profile.nickname ? String(profile.nickname) : "";
  if (previous && nickKey(previous) === nickKey(checked.nickname) && previous === checked.nickname) {
    return { nickname: previous, saved: true, available: true };
  }

  const now = Date.now();
  const items = [
    {
      Put: {
        TableName: table,
        Item: {
          pk: "NICK#" + nickKey(checked.nickname),
          sk: "META",
          nickname: checked.nickname,
          sub: claims.sub,
          updatedAt: now,
        },
        ConditionExpression: "attribute_not_exists(pk) OR #sub = :sub",
        ExpressionAttributeNames: { "#sub": "sub" },
        ExpressionAttributeValues: { ":sub": claims.sub },
      },
    },
    {
      Put: {
        TableName: table,
        Item: {
          pk: "USER#" + claims.sub,
          sk: "META",
          sub: claims.sub,
          nickname: checked.nickname,
          nickKey: nickKey(checked.nickname),
          updatedAt: now,
        },
      },
    },
  ];
  if (previous && nickKey(previous) !== nickKey(checked.nickname)) {
    items.push({
      Delete: {
        TableName: table,
        Key: { pk: "NICK#" + nickKey(previous), sk: "META" },
        ConditionExpression: "attribute_not_exists(pk) OR #sub = :sub",
        ExpressionAttributeNames: { "#sub": "sub" },
        ExpressionAttributeValues: { ":sub": claims.sub },
      },
    });
  }

  try {
    await ddb.send(new TransactWriteCommand({ TransactItems: items }));
  } catch (error) {
    if (error.name === "TransactionCanceledException" || error.name === "ConditionalCheckFailedException") {
      fail(409, "Ten nick jest zajęty.");
    }
    throw error;
  }
  return { nickname: checked.nickname, saved: true, available: true };
}

async function releaseAccount(ddb, table, sub) {
  const profile = await readProfile(ddb, table, sub);
  if (profile && profile.nickname) {
    const owner = await nicknameOwner(ddb, table, profile.nickname);
    if (!owner || owner.sub === sub) {
      await ddb.send(new DeleteCommand({
        TableName: table,
        Key: { pk: "NICK#" + nickKey(profile.nickname), sk: "META" },
      }));
    }
  }
  if (profile) {
    await ddb.send(new DeleteCommand({
      TableName: table,
      Key: { pk: "USER#" + sub, sk: "META" },
    }));
  }
  return { released: true };
}

async function releaseAll(ddb, table, sub) {
  await releaseMyMaps(ddb, table, sub);
  await releaseModels(ddb, table, sub);
  await releaseResources(ddb, table, sub);
  await releaseCredits(ddb, table, sub);
  return releaseAccount(ddb, table, sub);
}

// The data goes first. When that fails, the account is still there and the player can try again.
async function deleteAccount(ddb, table, claims, body, removeUser) {
  if (body.confirm !== "delete") fail(400, "Usunięcie konta wymaga potwierdzenia.");
  if (/\badmin\b/.test(String(claims["cognito:groups"] || ""))) fail(400, "Konta administratora nie usuwa się z gry.");
  await releaseAll(ddb, table, claims.sub);
  await removeUser(claims["cognito:username"] || claims.username || claims.sub);
  return { deleted: true };
}

async function removeFromCognito(username) {
  const { AdminDeleteUserCommand, CognitoIdentityProviderClient } = require("@aws-sdk/client-cognito-identity-provider");
  await new CognitoIdentityProviderClient({}).send(new AdminDeleteUserCommand({ UserPoolId: process.env.USER_POOL_ID || "eu-central-1_NorRzV51K", Username: username }));
}

async function handleAccount(event, ddb, table, claims, body, reply) {
  const method = event.requestContext?.http?.method || "GET";
  const path = (event.rawPath || "/").replace(/\/+$/, "") || "/";
  if (!path.startsWith("/api/account")) return null;
  if (!claims || !claims.sub) return reply(401, { error: "Wymagane logowanie." });

  if (method === "GET" && path === "/api/account") {
    return reply(200, { account: await readAccount(ddb, table, claims) });
  }
  if (method === "GET" && path === "/api/account/nickname") {
    const query = event.queryStringParameters || {};
    return reply(200, await checkNickname(ddb, table, claims, query.nickname || query.name || ""));
  }
  if (method === "POST" && path === "/api/account/nickname") {
    return reply(200, await saveNickname(ddb, table, claims, body.nickname || body.name || ""));
  }
  // Pages opened before the site began to ask for /delete still call this one.
  if (method === "POST" && path === "/api/account/release") {
    return reply(200, await releaseAll(ddb, table, claims.sub));
  }
  if (method === "POST" && path === "/api/account/delete") {
    return reply(200, await deleteAccount(ddb, table, claims, body, removeFromCognito));
  }
  fail(400, "Nieznana ścieżka.");
}

module.exports = {
  defaultName,
  deleteAccount,
  displayName,
  handleAccount,
  readAccount,
  checkNickname,
  saveNickname,
  releaseAccount,
  releaseAll,
};
