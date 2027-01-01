const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  DeleteCommand,
  QueryCommand,
} = require("@aws-sdk/lib-dynamodb");
const { handleAdmin } = require("./admin");
const { displayName, handleAccount } = require("./account");
const { isInactiveMapId, isPlayerMapId, isTestMapId, mapIsOffered, mapIsPlayable, lobbyMapIsOffered } = require("./maps");
const { allowedSlots, raceAllowed, normalizeLobbyName, openLobbyNameTaken, nextTeam, teamHasRoom, setPlace, setAllPlaces, tableSeats } = require("./lobby-rules");
const { appendChat, applyCountdownTicks, chatLine } = require("./chat");
const { appendWire, isWireLine, publicWire } = require("./wire");
const { handleResources } = require("./resources");
const { groupsOf, handleMyMaps, markPlayed } = require("./my-maps");
const { handleWebhook, readWallet, startCheckout } = require("./payments");
const { handleMyModels, handleShelf } = require("./models");
const { matchAccess } = require("./ticket");
const { handleReport, report } = require("./errors");
const { clean, isClean, notTooFast, sendReport } = require("./safety");
const { boardOf, findBoard, isBoardRoom, pickTableServer } = require("./boards");
const TABLE = process.env.TABLE_NAME;
const LOBBY_TTL_SEC = 120;
const MAX_KICKED = 100;
const MAX_HOSTED = 5;
const TABLES_CLOSED = "Stoły do gry z ludźmi są teraz zamknięte. Z komputerem zagrasz od razu.";
// The first client that can play on the match server.
const MATCH_CLIENT = "0.9.0";
const COUNTDOWN_MS = 5000;
const SAVE_ATTEMPTS = 4;
const APPLE_PLATFORMS = ["ios", "macos"];
const GAME_CLIENT_ID = "pg5rlljpurihvkqkbsoe6don0";
const CLIENT_MANIFEST_URL = process.env.CGF_CLIENT_MANIFEST_URL || "https://customgamesfactory.com/download/client.json";
const CLIENT_REQUIRED_FALLBACK = process.env.CGF_CLIENT_REQUIRED || "1.5.1";
const INSTALLER_URL = "https://customgamesfactory.com/download/CGFClient-Setup-1.5.1.exe";
const COLORS = ["#c23b3b", "#2f62d6", "#1aa3a3", "#7a3cc4", "#d6c23a", "#d67a22", "#3aaa45", "#d45b9a"];

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});
exports.handler = async (event) => {
  try {
    const method = event.requestContext?.http?.method || "GET";
    const path = (event.rawPath || "/").replace(/\/+$/, "") || "/";
    if (method === "OPTIONS") return reply(204, {});

    // Stripe signs the exact bytes, so this goes before anything reads the body.
    if (method === "POST" && path === "/api/stripe/webhook") return reply(200, await handleWebhook(event, ddb, TABLE));

    const claims = event.requestContext?.authorizer?.jwt?.claims || null;
    const body = parseBody(event);

    if (method === "GET" && path === "/api/maps") return reply(200, { maps: event.queryStringParameters?.source === "players" ? await listPlayerMaps(event.queryStringParameters.boards === "1") : await listMaps() });
    const mapMatch = path.match(/^\/api\/maps\/([^/]+)$/);
    if (method === "GET" && mapMatch) return reply(200, { map: await readMap(decodeURIComponent(mapMatch[1])) });
    if (method === "GET" && path === "/api/lobbies") return reply(200, { lobbies: await listLobbies() });
    if (method === "GET" && path === "/api/channel") return reply(200, { chat: await channelChat() });

    if (method === "POST" && path === "/api/errors") return reply(200, await handleReport(ddb, TABLE, body));

    if (path.startsWith("/api/admin")) {
      const adminReply = await handleAdmin(event, ddb, claims, body, reply);
      if (adminReply) return adminReply;
    }

    if (path.startsWith("/api/account")) {
      const accountReply = await handleAccount(event, ddb, TABLE, claims, body, reply);
      if (accountReply) return accountReply;
    }

    if (path.startsWith("/api/resources")) {
      const resourcesReply = await handleResources(event, ddb, TABLE, claims, body, reply);
      if (resourcesReply) return resourcesReply;
    }

    if (path === "/api/models") return reply(200, await handleShelf(method, path, ddb, TABLE, claims));

    if (path === "/api/my-models" || path.startsWith("/api/my-models/")) return reply(200, await handleMyModels(method, path, ddb, TABLE, claims, body));

    if (path.startsWith("/api/agent") || path.startsWith("/api/my-maps")) {
      const author = claims && claims.sub ? (await identity(claims)).name : "";
      return await handleMyMaps(event, ddb, TABLE, claims, body, reply, author);
    }

    if (!claims || !claims.sub) return reply(401, { error: "Wymagane logowanie." });
    if (path === "/api/credits" || path === "/api/credits/checkout") {
      const admin = groupsOf(claims).includes("admin");
      if (method === "GET" && path === "/api/credits") return reply(200, await readWallet(ddb, TABLE, claims.sub, admin, String(event.queryStringParameters?.order || "").slice(0, 60)));
      if (method === "POST" && path === "/api/credits/checkout") return reply(200, await startCheckout(ddb, TABLE, claims.sub, admin, body));
    }
    const user = await identity(claims);

    if (method === "POST" && path === "/api/maps") fail(400, "Gracz jeszcze nie wgrywa map. Na półce są dwie oficjalne.");
    if (method === "POST" && path === "/api/reports") return reply(200, await sendReport(ddb, TABLE, claims, user.name, body));
    if (method === "POST" && path === "/api/channel") return reply(200, await sayChannel(user, body));
    if (method === "POST" && path === "/api/lobbies") {
      const client = await requireCurrentGameClient(event, claims);
      return reply(200, await createLobby(user, body, client));
    }

    const roomMatch = path.match(/^\/api\/lobbies\/([^/]+)(?:\/([^/]+))?$/);
    if (roomMatch) {
      const id = decodeURIComponent(roomMatch[1]);
      const action = roomMatch[2] || "";
      if (method === "GET" && !action) return reply(200, { lobby: await readLobby(id, user) });
      if (method === "POST" && action === "join") {
        const client = await requireCurrentGameClient(event, claims);
        return reply(200, { lobby: await joinLobby(id, user, client) });
      }
      if (method === "POST" && action === "leave") return reply(200, await leaveLobby(id, user));
      if (method === "POST" && action === "ready") {
        const client = await requireCurrentGameClient(event, claims);
        return reply(200, { lobby: await setReady(id, user, body, isAtLeast(header(event, "x-cgf-client-version"), MATCH_CLIENT), client) });
      }
      if (method === "POST" && action === "race") {
        await requireCurrentGameClient(event, claims);
        return reply(200, { lobby: await setRace(id, user, body) });
      }
      if (method === "POST" && action === "team") {
        await requireCurrentGameClient(event, claims);
        return reply(200, { lobby: await setTeam(id, user, body) });
      }
      if (method === "POST" && action === "kick") {
        await requireCurrentGameClient(event, claims);
        return reply(200, { lobby: await kickPlayer(id, user, body) });
      }
      if (method === "POST" && action === "place") {
        await requireCurrentGameClient(event, claims);
        return reply(200, { lobby: await choosePlace(id, user, body) });
      }
      if (method === "POST" && action === "chat") return reply(200, { lobby: await sayRoom(id, user, body) });
      if (method === "POST" && action === "start") {
        await requireCurrentGameClient(event, claims);
        return reply(200, { lobby: await startLobby(id, user) });
      }
      if (method === "POST" && action === "heartbeat") {
        await requireCurrentGameClient(event, claims);
        return reply(200, { lobby: await heartbeat(id, user) });
      }
    }

    return reply(400, { error: "Nieznana ścieżka." });
  } catch (error) {
    // An error without a status is not an answer to the player but a mistake of ours.
    if (!error.status) await report(ddb, TABLE, "api", { type: error.name, message: error.message, stack: error.stack, place: routeOf(event) });
    // CloudFront answers 403 and 404 with the home page and 200, also for /api. The caller would take it for a success.
    const status = error.status === 403 || error.status === 404 ? 400 : error.status || 500;
    // The words of our own mistake may name a table or a file, so they go only to the reports.
    return reply(status, { error: (error.status && error.message) || "Błąd serwera. Spróbuj za chwilę.", ...(error.extra || {}) });
  }
};

// The path without ids of rooms, maps and people.
function routeOf(event) {
  return event.routeKey && event.routeKey !== "$default" ? event.routeKey : (event.requestContext?.http?.method || "GET") + " " + String(event.rawPath || "/").split("/").slice(0, 3).join("/");
}

async function identity(claims) {
  return { sub: claims.sub, name: await displayName(ddb, TABLE, claims) };
}

function header(event, name) {
  const headers = event.headers || {};
  const want = String(name || "").toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === want) return headers[key];
  }
  return "";
}

function parseVersion(value) {
  const match = String(value || "").trim().match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function isAtLeast(current, required) {
  const have = parseVersion(current);
  const need = parseVersion(required);
  if (!have || !need) return false;
  for (let i = 0; i < 3; i += 1) {
    if (have[i] > need[i]) return true;
    if (have[i] < need[i]) return false;
  }
  return true;
}

function isGameClient(claims) {
  const aud = claims && (claims.aud || claims.client_id);
  if (Array.isArray(aud)) return aud.includes(GAME_CLIENT_ID);
  return aud === GAME_CLIENT_ID;
}

let manifestCache = { at: 0, required: "", apple: "", installer: INSTALLER_URL };

async function requiredClient() {
  if (Date.now() - manifestCache.at < 30000 && manifestCache.required) return manifestCache;
  try {
    const response = await fetch(CLIENT_MANIFEST_URL, { cache: "no-store" });
    const data = await response.json();
    if (data && data.app === "CGFClient" && data.required) {
      manifestCache = {
        at: Date.now(),
        required: String(data.required),
        // The App Store lets a new version in later, so its game has its own number. Without one the common number counts.
        apple: String(data.apple?.version || ""),
        installer: data.installer || INSTALLER_URL,
      };
      return manifestCache;
    }
  } catch (error) {
  }
  manifestCache = { at: Date.now(), required: CLIENT_REQUIRED_FALLBACK, apple: manifestCache.apple, installer: INSTALLER_URL };
  return manifestCache;
}

// Returns the version of the game that asks and the common required version, or null for the site.
async function requireCurrentGameClient(event, claims) {
  if (!isGameClient(claims)) return null;
  const release = await requiredClient();
  const version = header(event, "x-cgf-client-version");
  const apple = APPLE_PLATFORMS.includes(header(event, "x-cgf-client-platform"));
  const required = (apple && release.apple) || release.required;
  if (isAtLeast(version, required)) return { version, required: release.required };
  const error = new Error(apple
    ? "Wymagana jest nowa wersja gry. Zaktualizuj ją w App Store."
    : "Wymagana jest nowa wersja CGFClient. Pobierz instalator: " + release.installer);
  error.status = 426;
  error.extra = apple ? { required } : { installer: release.installer, required };
  throw error;
}

// Every game in a match counts the same world, so an old game from the App Store plays only with the same version.
function requireSameGame(lobby, client) {
  if (!client || !lobby.clientVersion || lobby.clientVersion === client.version) return;
  if (isAtLeast(client.version, client.required) && isAtLeast(lobby.clientVersion, client.required)) return;
  fail(400, "Ten pokój gra w innej wersji gry: " + lobby.clientVersion + ". Ty masz " + client.version + ".");
}

function parseBody(event) {
  if (!event.body) return {};
  const raw = event.isBase64Encoded ? Buffer.from(event.body, "base64").toString("utf8") : event.body;
  try {
    return JSON.parse(raw);
  } catch {
    fail(400, "Niepoprawny JSON.");
  }
}

function reply(status, payload) {
  return {
    statusCode: status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
    body: status === 204 ? "" : JSON.stringify(payload),
  };
}

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function nowSec() {
  return Math.floor(Date.now() / 1000);
}

function freshExpiry() {
  return nowSec() + LOBBY_TTL_SEC;
}

async function listMaps() {
  const result = await ddb.send(new QueryCommand({
    TableName: TABLE,
    IndexName: "gsi1",
    KeyConditionExpression: "gsi1pk = :pk",
    ExpressionAttributeValues: { ":pk": "MAPS" },
  }));
  return (result.Items || [])
    .filter(mapIsOffered)
    .map(publicMap)
    .sort((a, b) => a.name.localeCompare(b.name, "pl"));
}

// Clients before 1.4 cannot open board games of players, so only those who ask for them get them.
async function listPlayerMaps(boards) {
  const result = await ddb.send(new QueryCommand({
    TableName: TABLE,
    IndexName: "gsi1",
    KeyConditionExpression: "gsi1pk = :pk",
    ExpressionAttributeValues: { ":pk": "PLAYERMAPS" },
    ScanIndexForward: false,
    Limit: 100,
  }));
  return (result.Items || []).filter((item) => mapIsPlayable(item) && (boards || item.view !== "board")).map(publicMap);
}

async function readMap(id) {
  const item = await getItem("MAP#" + id, "META");
  if (isTestMapId(id) || !mapIsPlayable(item)) fail(400, "Nie ma takiej mapy.");
  return publicMap(item);
}

async function requireOfferedMap(mapId, user) {
  if (boardOf(mapId)) {
    const board = await findBoard(mapId);
    if (!board) fail(400, "Nie ma takiej planszówki.");
    return { ...board, view: "board", hash: "", players: board.maxPlayers };
  }
  if (isInactiveMapId(mapId) && !isPlayerMapId(mapId)) fail(400, "Ta mapa jest teraz nieaktywna.");
  const map = await getItem("MAP#" + mapId, "META");
  if (!mapIsPlayable(map, user.sub)) fail(400, isTestMapId(mapId) ? "Tę wersję testuje tylko jej autor." : "Nie ma takiej mapy.");
  return map;
}

async function listLobbies() {
  const result = await ddb.send(new QueryCommand({
    TableName: TABLE,
    IndexName: "gsi1",
    KeyConditionExpression: "gsi1pk = :pk",
    ExpressionAttributeValues: { ":pk": "OPEN" },
  }));
  const now = nowSec();
  return (result.Items || [])
    .filter((item) => item.expiresAt > now && item.status === "open" && lobbyMapIsOffered(item))
    .map(publicLobbySummary)
    .sort((a, b) => b.createdAt - a.createdAt);
}

async function channelChat() {
  const item = await getItem("CHANNEL", "META");
  return item?.chat || [{ from: "Kanał", text: "Custom Games. Podgląd kanału. Pokoje są w CGFClient." }];
}

async function sayChannel(user, body, quiet) {
  const text = String(body.text || "").trim().slice(0, 120);
  if (!text) fail(400, "Pusta wiadomość.");
  // Quiet: the line that a room has been opened or closed, not something a person wrote.
  if (!quiet) await notTooFast(ddb, TABLE, user.sub);
  const item = (await getItem("CHANNEL", "META")) || { pk: "CHANNEL", sk: "META", chat: [] };
  item.chat = appendChat(item.chat, user.name, clean(text));
  await ddb.send(new PutCommand({ TableName: TABLE, Item: item }));
  if (quiet) return { chat: item.chat };
  return { chat: item.chat };
}

async function createLobby(user, body, client) {
  const name = normalizeLobbyName(body.name);
  const mapId = String(body.mapId || "");
  const slots = Number(body.slots);
  if (!name) fail(400, "Podaj nazwę gry.");
  if (!isClean(name)) fail(400, "Ta nazwa zawiera niedozwolone słowo.");
  if (!isPlayerMapId(mapId) && !boardOf(mapId) && !allowedSlots(slots)) fail(400, "Gra ma 2, 4, 6 albo 8 miejsc.");
  const map = await requireOfferedMap(mapId, user);
  const table = map.view === "board";
  const least = Math.max(2, map.minPlayers || 0);
  if (table) {
    if (Number(map.players) < 2) fail(400, "To gra dla jednej osoby. Zagraj w nią bez pokoju.");
    if (!Number.isInteger(slots) || slots < least || slots > map.players) fail(400, "Przy tym stole siada od " + least + " do " + map.players + " graczy.");
    if (!(await pickTableServer(ddb, TABLE, mapId))) fail(400, TABLES_CLOSED);
  } else if (slots !== Number(map.players)) fail(400, "Ta mapa ma " + map.players + " miejsca.");

  const open = await listLobbies();
  if (openLobbyNameTaken(name, open)) fail(409, "Ta nazwa pokoju jest już zajęta.");
  const hosted = open.filter((lobby) => lobby.hostSub === user.sub);
  if (hosted.length >= MAX_HOSTED) fail(400, "Możesz mieć najwyżej 5 otwartych gier.");

  const id = "g-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  const createdAt = Date.now();
  const lobby = {
    pk: "LOBBY#" + id,
    sk: "META",
    gsi1pk: "OPEN",
    gsi1sk: String(createdAt).padStart(16, "0") + "#" + id,
    id,
    name,
    mapId,
    mapName: map.name,
    mapHash: map.hash,
    mapView: map.view || "isometric",
    mapPreview: map.previewUrl || "",
    // The room keeps the instruction of its own version of the map.
    mapHow: map.how || "",
    mapPlayers: Number(map.players) || slots,
    hostSub: user.sub,
    hostName: user.name,
    clientVersion: client?.version,
    slots,
    minPlayers: table ? least : 1,
    nobody: [],
    players: [seat(user, [])],
    chat: [chatLine("Gra", user.name + " utworzył grę. Ustaw gotowość.")],
    wire: [],
    wireAcks: {},
    status: "open",
    countdownEndsAt: 0,
    createdAt,
    expiresAt: freshExpiry(),
    version: 1,
  };
  await ddb.send(new PutCommand({
    TableName: TABLE,
    Item: lobby,
    ConditionExpression: "attribute_not_exists(pk)",
  }));
  await sayChannel(user, { text: "otworzył grę " + name + "." }, true);
  return { lobby: publicLobby(lobby, user) };
}

async function readLobby(id, user) {
  for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt += 1) {
    const lobby = await loadLobby(id);
    refuseKicked(lobby, user);
    const touched = touchIfSeated(lobby, user);
    const settled = settleCountdown(lobby);
    if (!touched && !settled) return publicLobby(lobby, user);
    if (await saveLobby(lobby, lobby.version || 1)) return publicLobby(lobby, user);
  }
  fail(409, "Pokój był zajęty. Spróbuj jeszcze raz.");
}

async function joinLobby(id, user, client) {
  return publicLobby(await mutate(id, async (lobby) => {
    if (lobby.status !== "open") fail(400, "Ta gra już nie przyjmuje graczy.");
    requireSameGame(lobby, client);
    if (lobby.players.some((player) => player.sub === user.sub)) {
      seated(lobby, user);
      return lobby;
    }
    refuseKicked(lobby, user);
    await requireOfferedMap(lobby.mapId, user);
    if (lobby.players.length >= lobby.slots) fail(400, "Brak wolnego miejsca.");
    lobby.players.push(seat(user, lobby.players));
    pushChat(lobby, "Gra", user.name + " dołączył.");
    lobby.expiresAt = freshExpiry();
    return lobby;
  }), user);
}

async function leaveLobby(id, user) {
  const lobby = await loadLobby(id);
  if (lobby.hostSub === user.sub) {
    await ddb.send(new DeleteCommand({ TableName: TABLE, Key: { pk: lobby.pk, sk: lobby.sk } }));
    await sayChannel(user, { text: "zamknął grę " + lobby.name + "." }, true);
    return { left: true, closed: true };
  }
  const next = await mutate(id, async (current) => {
    if (!current.players.some((player) => player.sub === user.sub)) return current;
    current.players = current.players.filter((player) => player.sub !== user.sub);
    pushChat(current, "Gra", user.name + " wyszedł.");
    current.expiresAt = freshExpiry();
    return current;
  });
  return { left: true, closed: false, lobby: publicLobby(next) };
}

async function setReady(id, user, body, net, client) {
  return publicLobby(await mutate(id, async (lobby) => {
    if (lobby.status !== "open") fail(400, "Odliczanie już trwa.");
    const player = seated(lobby, user);
    // A room made on the site gets the version of the first game that is ready.
    if (body.ready && client) {
      requireSameGame(lobby, client);
      lobby.clientVersion = lobby.clientVersion || client.version;
    }
    player.ready = Boolean(body.ready);
    player.net = net;
    pushChat(lobby, "Gra", user.name + (player.ready ? " jest gotów." : " cofa gotowość."));
    lobby.expiresAt = freshExpiry();
    return lobby;
  }), user);
}

async function setRace(id, user, body) {
  return publicLobby(await mutate(id, async (lobby) => {
    if (lobby.status !== "open") fail(400, "Odliczanie już trwa.");
    if (isBoardRoom(lobby)) fail(400, "W planszówkach nie ma ras.");
    const race = String(body.race || "");
    if (!raceAllowed(lobby.mapId, race)) fail(400, "Nieznana rasa.");
    const player = seated(lobby, user);
    player.race = race;
    pushChat(lobby, "Gra", user.name + " zmienia rasę na " + race + ".");
    lobby.expiresAt = freshExpiry();
    return lobby;
  }), user);
}

async function setTeam(id, user, body) {
  return publicLobby(await mutate(id, async (lobby) => {
    if (lobby.status !== "open") fail(400, "Odliczanie już trwa.");
    if (isBoardRoom(lobby)) fail(400, "W planszówkach nie ma drużyn.");
    const team = Number(body.team);
    const player = seated(lobby, user);
    if (player.team === team) return lobby;
    if (!teamHasRoom(lobby, team)) fail(400, "W tej drużynie nie ma wolnego miejsca.");
    player.team = team;
    pushChat(lobby, "Gra", user.name + " przechodzi do drużyny " + team + ".");
    lobby.expiresAt = freshExpiry();
    return lobby;
  }), user);
}

// The host takes a player out of a room that still waits. That player may not come back to this room, only to others.
async function kickPlayer(id, user, body) {
  const sub = String(body.sub || "");
  return publicLobby(await mutate(id, async (lobby) => {
    if (lobby.hostSub !== user.sub) fail(403, "Wyrzucić gracza może tylko gospodarz.");
    if (lobby.status !== "open") fail(400, "Odliczanie już trwa.");
    if (sub === user.sub) fail(400, "Nie możesz wyrzucić siebie.");
    const player = lobby.players.find((item) => item.sub === sub);
    // They may have left a moment ago.
    if (!player) return lobby;
    lobby.players = lobby.players.filter((item) => item !== player);
    lobby.kicked = [...(lobby.kicked || []), sub].slice(-MAX_KICKED);
    pushChat(lobby, "Gra", player.name + " wyrzucony przez gospodarza.");
    lobby.expiresAt = freshExpiry();
    return lobby;
  }), user);
}

// The host says what happens with a place that stays free: the computer plays there, or nobody. People may still take it.
async function choosePlace(id, user, body) {
  const place = Number(body.place);
  const empty = body.nobody === true;
  return publicLobby(await mutate(id, async (lobby) => {
    if (lobby.hostSub !== user.sub) fail(403, "Miejsca ustawia tylko gospodarz.");
    if (lobby.status !== "open") fail(400, "Odliczanie już trwa.");
    if (body.all !== true && (!Number.isInteger(place) || place < 0 || place >= lobby.slots)) fail(400, "Nie ma takiego miejsca.");
    lobby.nobody = body.all === true ? setAllPlaces(lobby.slots, empty) : setPlace(lobby.nobody, place, empty);
    lobby.expiresAt = freshExpiry();
    return lobby;
  }), user);
}

// The client leaves the room on this answer and shows the text.
function refuseKicked(lobby, user) {
  if ((lobby.kicked || []).includes(user.sub)) fail(403, "Gospodarz usunął Cię z tego pokoju.");
}

async function sayRoom(id, user, body) {
  const text = String(body.text || "").trim().slice(0, 120);
  if (!text) fail(400, "Pusta wiadomość.");
  // The game itself talks this way too, and it must not wait.
  if (!isWireLine(text)) await notTooFast(ddb, TABLE, user.sub);
  return publicLobby(await mutate(id, async (lobby) => {
    seated(lobby, user);
    const wire = isWireLine(text);
    if (wire) appendWire(lobby, user.name, text);
    pushChat(lobby, user.name, wire ? text : clean(text));
    lobby.expiresAt = freshExpiry();
    return lobby;
  }), user);
}

async function startLobby(id, user) {
  return publicLobby(await mutate(id, async (lobby) => {
    if (lobby.hostSub !== user.sub) fail(400, "Rozpocząć może tylko gospodarz.");
    await requireOfferedMap(lobby.mapId, user);
    if (lobby.status !== "open") return lobby;
    if (!lobby.players.length || lobby.players.some((player) => !player.ready)) {
      pushChat(lobby, "Gra", "Nie wszyscy są gotowi.");
      lobby.expiresAt = freshExpiry();
      return lobby;
    }
    if (isBoardRoom(lobby)) {
      lobby.server = await pickTableServer(ddb, TABLE, lobby.mapId);
      if (!lobby.server) fail(400, TABLES_CLOSED);
    }
    if (isTestMapId(lobby.mapId)) await markPlayed(ddb, TABLE, user.sub, lobby.mapId, lobby.mapHash);
    lobby.status = "counting";
    lobby.countdownEndsAt = Date.now() + COUNTDOWN_MS;
    lobby.gsi1pk = "OPEN";
    applyCountdownTicks(lobby, Date.now());
    lobby.expiresAt = freshExpiry();
    return lobby;
  }), user);
}

async function heartbeat(id, user) {
  return publicLobby(await mutate(id, async (lobby) => {
    seated(lobby, user);
    lobby.expiresAt = freshExpiry();
    return lobby;
  }), user);
}

function touchIfSeated(lobby, user) {
  if (!lobby.players.some((player) => player.sub === user.sub)) return false;
  if (lobby.expiresAt > nowSec() + 60) return false;
  lobby.expiresAt = freshExpiry();
  return true;
}

// Moves the countdown to the present time. Returns true when the room changed and should be saved.
function settleCountdown(lobby) {
  if (lobby.status !== "counting") return false;
  const ticksChanged = applyCountdownTicks(lobby, Date.now());
  if (Date.now() < lobby.countdownEndsAt) return ticksChanged;
  if (isInactiveMapId(lobby.mapId) && !isPlayerMapId(lobby.mapId) && !boardOf(lobby.mapId)) return ticksChanged;
  lobby.status = "started";
  // Somebody may leave the room later, and the places at the table must not move then: a place shows its cards.
  if (isBoardRoom(lobby)) {
    lobby.seats = lobby.players.map(({ sub, name }) => ({ sub, name }));
    lobby.tableSeats = tableSeats(lobby);
  }
  lobby.gsi1pk = "CLOSED";
  lobby.gsi1sk = String(lobby.createdAt).padStart(16, "0") + "#" + lobby.id;
  if (!lobby.chat.some((line) => line.text === "Start.")) pushChat(lobby, "Gra", "Start.");
  lobby.expiresAt = freshExpiry();
  return true;
}

async function mutate(id, fn) {
  for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt += 1) {
    const lobby = await loadLobby(id);
    settleCountdown(lobby);
    const next = await fn(clone(lobby));
    if (await saveLobby(next, lobby.version || 1)) return next;
  }
  fail(409, "Pokój był zajęty. Spróbuj jeszcze raz.");
}

// Every write of an existing room goes through here. Returns false when somebody saved or closed the room after
// it was read: writing the old copy would lose their change or bring a closed room back.
async function saveLobby(lobby, version) {
  lobby.version = version + 1;
  try {
    await ddb.send(new PutCommand({
      TableName: TABLE,
      Item: lobby,
      ConditionExpression: "version = :version",
      ExpressionAttributeValues: { ":version": version },
    }));
    return true;
  } catch (error) {
    if (error.name === "ConditionalCheckFailedException") return false;
    throw error;
  }
}

async function loadLobby(id) {
  const lobby = await getItem("LOBBY#" + id, "META");
  if (!lobby || lobby.expiresAt <= nowSec()) fail(400, "Tej gry już nie ma na liście.");
  return lobby;
}

async function getItem(pk, sk) {
  const result = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk, sk } }));
  return result.Item || null;
}

function seat(user, players) {
  return {
    sub: user.sub,
    name: user.name,
    ready: false,
    race: "Losowa",
    color: COLORS.find((color) => !players.some((player) => player.color === color)),
    team: nextTeam(players),
  };
}

function seated(lobby, user) {
  const player = lobby.players.find((item) => item.sub === user.sub);
  if (!player) refuseKicked(lobby, user);
  if (!player) fail(400, "Nie jesteś w tym pokoju.");
  player.name = user.name;
  if (lobby.hostSub === user.sub) lobby.hostName = user.name;
  return player;
}

function pushChat(lobby, from, text) {
  lobby.chat = appendChat(lobby.chat, from, text);
}

function publicMap(item) {
  return {
    id: item.id,
    name: item.name,
    official: Boolean(item.official),
    view: item.view || "",
    kind: item.kind || "",
    ...(item.view === "board" ? { minPlayers: item.minPlayers } : {}),
    players: Number(item.players) || 0,
    hash: item.hash || "",
    bytes: item.bytes || 0,
    previewUrl: item.previewUrl || "",
    fileName: item.fileName || "",
    how: item.how || "",
    ...(isPlayerMapId(item.id) ? { author: item.author || "", game: item.game || "td", version: item.version, usd: item.usd || 0, seconds: item.seconds || 0 } : {}),
  };
}

function publicLobbySummary(item) {
  return {
    id: item.id,
    name: item.name,
    mapId: item.mapId,
    mapName: item.mapName,
    mapHash: item.mapHash || "",
    mapView: item.mapView || "",
    hostName: item.hostName,
    hostSub: item.hostSub,
    slots: item.slots,
    players: (item.players || []).length,
    createdAt: item.createdAt,
  };
}

function publicLobby(item, user) {
  return {
    id: item.id,
    name: item.name,
    mapId: item.mapId,
    mapName: item.mapName,
    mapHash: item.mapHash || "",
    mapView: item.mapView || "",
    mapPreview: item.mapPreview || "",
    mapHow: item.mapHow || "",
    mapPlayers: item.mapPlayers || item.slots,
    hostSub: item.hostSub,
    hostName: item.hostName,
    slots: item.slots,
    minPlayers: item.minPlayers || 1,
    nobody: item.nobody || [],
    players: item.players || [],
    chat: item.chat || [],
    wire: publicWire(item),
    status: item.status,
    countdownEndsAt: item.countdownEndsAt || 0,
    expiresAt: item.expiresAt,
    match: user ? matchAccess(item, user.sub, process.env, nowSec()) : undefined,
  };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}
