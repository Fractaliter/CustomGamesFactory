// The site with player maps on this computer: real API code, real agent and simulation, pretend AWS and login.
//   node tools/local-agent/server.js            your own Claude API key, real cost
//   node tools/local-agent/server.js --pretend  a scripted model, any key like sk-ant-test-test-test-test-test
// Stripe: with --pretend its page is pretend too and any key like sk_test_testtesttest works. Otherwise use a test key and `stripe listen`.
//   node tools/local-agent/server.js --models   only 3D models in /admin and /resources, without .NET and CGFClient
// Models: with --pretend Tripo is pretend too. Without it the key from /admin#keys is real, lives in memory, and Tripo takes credits.
// Needs apps/api/node_modules, the .NET SDK 9 and the CGFClient repo (CGF_CLIENT or a sibling folder).
const { execFileSync } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { fakeDdb, fakeKms, fakeS3 } = require("./fakes");

const ROOT = path.join(__dirname, "../..");
const WEB = path.join(ROOT, "apps/web");
const PORT = Number(process.env.PORT || 8090);
const PRETEND = process.argv.includes("--pretend");
const ONLY_MODELS = process.argv.includes("--models");
const SAVE = path.join(__dirname, PRETEND ? "data-pretend" : "data");
// The same policy as on the real site, so a page that it would break breaks here first.
const POLICY = Object.entries(JSON.parse(fs.readFileSync(path.join(ROOT, "infra/aws/content-security-policy.json"), "utf8"))).map(([name, values]) => name + " " + values.join(" ")).join("; ");
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".ttf": "font/ttf", ".glb": "model/gltf-binary",
};

process.env.UPLOADS_BUCKET = "local";
const { handleMyMaps } = require("../../apps/api/my-maps");
const { adminHow, askHow, readDrafts, saveHow } = require("../../apps/api/how");
const { handleJob, runHow, runSim } = require("../../apps/agent/worker");
const { handleAdminModels, handleMyModels, handleShelf } = require("../../apps/api/models");
const { saveSentry, sentryStatus } = require("../../apps/api/errors");
const { handleAdminCredits, moneyOf, todoOf } = require("../../apps/api/admin");
const { checkStripeKey, handleWebhook, readPayments, readWallet, resendConfirmation, savePaySettings, startCheckout } = require("../../apps/api/payments");
const { readSettings } = require("../../apps/api/credits");
const { handleJob: handleModelJob } = require("../../apps/models/worker");
const { prepareFigure } = require("../../apps/agent/model/figure");

function findClient() {
  const near = path.join(ROOT, "../CGFClient");
  const places = [process.env.CGF_CLIENT, path.join(near, "headless-sim"), path.join(near, "CGFClient"), near].filter(Boolean);
  const found = places.find((place) => fs.existsSync(path.join(place, "tools/sim/MapAgent/MapTalk.cs")));
  if (!found) throw new Error("Nie ma repo CGFClient z tools/sim/MapAgent/MapTalk.cs. Wskaż je w CGF_CLIENT.");
  return found;
}

// Maps and talks stay between runs. The key does not: it is sealed with a secret that lives only in this process.
function load() {
  const items = new Map();
  const objects = new Map();
  const table = path.join(SAVE, "table.json");
  if (fs.existsSync(table)) for (const item of JSON.parse(fs.readFileSync(table, "utf8"))) items.set(item.pk + "\t" + item.sk, item);
  const files = path.join(SAVE, "files.json");
  if (fs.existsSync(files)) for (const [key, value] of Object.entries(JSON.parse(fs.readFileSync(files, "utf8")))) objects.set(key, Buffer.from(value, "base64"));
  return { items, objects };
}

function save(items, objects) {
  fs.mkdirSync(SAVE, { recursive: true });
  const kept = [...items.values()].filter((item) => /^(MYMAP#|HOW#|MODEL|CREDIT)/.test(item.sk) || /^PAY/.test(item.pk) || item.how);
  fs.writeFileSync(path.join(SAVE, "table.json"), JSON.stringify(kept));
  fs.writeFileSync(path.join(SAVE, "files.json"), JSON.stringify(Object.fromEntries([...objects].map(([key, value]) => [key, value.toString("base64")]))));
}

// The official maps of this repo, as their records in the table are.
function officialMaps(items) {
  const packs = new Map();
  const folder = path.join(ROOT, "packages/official-maps");
  for (const id of fs.readdirSync(folder)) {
    const pack = JSON.parse(fs.readFileSync(path.join(folder, id, "manifest.json"), "utf8"));
    if (pack.schema !== 2) continue;
    packs.set(pack.hash, path.join(folder, id));
    const key = "MAP#" + id + "\tMETA";
    items.set(key, { ...items.get(key), pk: "MAP#" + id, sk: "META", id, name: pack.displayName, official: true, players: pack.players, view: pack.view, hash: pack.hash, bytes: pack.bytes });
  }
  return packs;
}

function json(response, status, value) {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  response.end(JSON.stringify(value));
}

async function readBody(request) {
  const parts = [];
  for await (const part of request) parts.push(part);
  return Buffer.concat(parts).toString("utf8");
}

// A game with its own rules: reads a skill, asks about resources, then gives the Legion map. Every later remark tries the same map again.
function pretendGame(client, messages) {
  const call = (name, input) => ({ type: "tool_use", id: "toolu_" + name + "_" + messages.length, name, input });
  const done = messages.filter((message) => message.role === "assistant").flatMap((message) => message.content).filter((part) => part.type === "tool_use").map((part) => part.name);
  if (!done.includes("open_skill")) return [call("open_skill", { name: "plan-gry" }), call("list_resources", { kind: "units" })];
  // The models of the player that fit: the first goes on the nexus, the last on the towers.
  const mine = [...String(messages[0].content).matchAll(/^- (moj-\d+): (?!.*NIE NADAJE)/gm)].map((found) => found[1]);
  const may = Number((String(messages[0].content).match(/nowe modele, najwyżej (\d+)/) || [])[1] || 0);
  const orders = [{ id: "nowy-1", name: "Lodowa twierdza", kind: "building", prompt: "A fortress made of blue ice with white towers." }, { id: "nowy-2", name: "Lodowa wieża", kind: "tower", prompt: "A tall narrow tower made of blue ice." }].slice(0, may);
  const pool = [...orders.map((order) => order.id), ...mine];
  const rows = pool.length ? [{ what: "Nexus", model: pool[0] }, { what: "Wieże", model: orders.length ? orders.at(-1).id : pool.at(-1) }] : [];
  if (!done.includes("ask_player")) {
    return [call("ask_player", {
      about: "resources", plan: "Bronicie nexusa przed falami. Złoto wydajecie na wojowników. Przegrywacie, gdy padnie nexus.", missing: "", looks: rows, new_models: orders,
      question: "Proponuję: tłum to Pełzacze i Biegacze, wojownicy to Słudzy i Zaklinacze, wódz to Herszt. Których użyć?", options: ["Użyj tej propozycji", "Wybierz sam"],
    })];
  }
  if (!done.includes("write_map")) {
    const answer = JSON.stringify(messages);
    const said = (row) => [...answer.matchAll(new RegExp(row.what + ": ([a-z0-9-]+) \\(", "g"))].map((found) => found[1]).pop() || row.model;
    return [call("write_map", {
      name: "Straż Świtu", players: 4, nexus: true, roads: ["polnoc", "srodek", "poludnie"], points: [{ id: "oboz", x: 30, y: 23 }],
      towers: [{ x: 27, y: 7.6 }, { x: 28.4, y: 26.6 }, { x: 27, y: 38.4 }, { x: 20, y: 18 }, { x: 20, y: 28 }],
      ...(rows.length ? { looks: { nexus: said(rows[0]), towers: said(rows[1]) } } : {}),
    })];
  }
  if (!done.includes("write_units")) return [call("write_units", { units: ["pelzacz", "biegacz", "sluga", "zaklinacz", "pancerny", "herszt", "kolos"].map((id) => ({ id, from: id, name: id[0].toUpperCase() + id.slice(1) })) })];
  if (!done.includes("write_script")) return [call("write_script", { script: fs.readFileSync(path.join(client, "tools/maps/legion.luau"), "utf8") })];
  return [{ type: "text", text: "Stawiacie wojowników przy drogach, a co falę bronią oni nexusa." }, call("try_map", { difficulty: "easy" })];
}

// A board game: finds the rules, asks about the plan, then gives draughts with the first picture of the player on the light pieces.
function pretendBoard(client, messages) {
  const call = (name, input) => ({ type: "tool_use", id: "toolu_" + name + "_" + messages.length, name, input });
  const done = messages.filter((message) => message.role === "assistant").flatMap((message) => message.content).filter((part) => part.type === "tool_use").map((part) => part.name);
  const said = messages.filter((message) => message.role === "user" && typeof message.content === "string").at(-1).content.split("Gracz pisze:\n").at(-1);
  if (!done.includes("ask_player")) {
    return [
      { type: "server_tool_use", id: "srvtoolu_1", name: "web_search", input: { query: "zasady gry warcaby" } },
      { type: "web_search_tool_result", tool_use_id: "srvtoolu_1", content: [{ type: "web_search_result", url: "https://example.com/zasady", title: "Zasady", encrypted_content: "abc", page_age: null }] },
      call("ask_player", {
        about: "plan", plan: "Gra dla dwóch osób na planszy 8 na 8. Każdy ma dwanaście pionków. Pionek idzie po skosie, a bicie jest obowiązkowe. Wygrywa ten, kto zbije wszystkie pionki przeciwnika albo zablokuje mu ruch.",
        missing: "Bez zegara.", question: "Czy tak ma działać ta gra?", options: ["Tak, zrób taką", "Zmień zasady"],
      }),
    ];
  }
  if (done.includes("try_board") && said.includes("?")) return [{ type: "text", text: "Gdy możesz bić, musisz. Damka bije na dowolną odległość." }];
  const folder = path.join(client, "Assets/StreamingAssets/Boards/warcaby");
  const { name, note, about, how, minPlayers, maxPlayers, pieces, pace, signs, looks } = JSON.parse(fs.readFileSync(path.join(folder, "board.json"), "utf8"));
  const picture = (JSON.stringify(messages).match(/- (obraz-\d+): /) || [])[1];
  const dressed = looks.map((look) => (picture && look.id === "white" ? { ...look, picture } : look));
  return [
    { type: "text", text: "Plansza 8 na 8, po dwanaście pionków, bicie obowiązkowe." },
    call("write_board", { name: done.includes("try_board") ? name + " " + done.length : name, note, about, how, minPlayers, maxPlayers, pieces, pace, signs, looks: dressed }),
    call("write_script", { script: fs.readFileSync(path.join(folder, "script.luau"), "utf8") }), call("try_board", {}),
  ];
}

// Answers like the Claude API: first a map that is too easy, then harder ones until the bot is pleased. A remark with "?" gets text, "trudn" a harder map.
function pretendModel(client) {
  const spec = JSON.parse(fs.readFileSync(path.join(client, "tools/sim/example-map.json"), "utf8"));
  const scaled = (scale, more) => ({
    ...spec, ...more,
    waves: { ...spec.waves, list: spec.waves.list.map((wave) => ({ ...wave, hpScale: Math.round(wave.hpScale * scale * 100) / 100 })) },
  });
  return http.createServer(async (request, response) => {
    const { messages, tools } = JSON.parse(await readBody(request));
    if (tools.some((tool) => tool.name === "write_how")) {
      const name = messages[0].content.match(/^Mapa: (.*)$/m)[1];
      const input = {
        goal: "Wygraj na mapie " + name + ", zanim zrobi to przeciwnik.", play: "Wydawaj złoto od razu, gdy je masz, i patrz, skąd idą wrogowie.",
        controls: "Komputer: prawy przycisk to ruch i atak. Telefon: stuknij cel.", end: "Wygrywasz, gdy padnie główny budynek przeciwnika. Przegrywasz, gdy stracisz swój.", tip: "Nie zostawiaj bazy bez obrony.",
      };
      return setTimeout(() => json(response, 200, { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_how", name: "write_how", input }], usage: { input_tokens: 3000, output_tokens: 500 } }), 1500);
    }
    if (tools.some((tool) => tool.name === "write_script")) {
      const content = tools.some((tool) => tool.name === "write_board") ? pretendBoard(client, messages) : pretendGame(client, messages);
      return setTimeout(() => json(response, 200, { stop_reason: "tool_use", content, usage: { input_tokens: 1500, output_tokens: 3000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, server_tool_use: { web_search_requests: content.filter((part) => part.type === "server_tool_use").length } } }), 500);
    }
    const spoken = messages.filter((message) => message.role === "user" && typeof message.content === "string");
    const tries = messages.length - 1 - messages.lastIndexOf(spoken.at(-1));
    const said = spoken.at(-1).content.split("Gracz pisze:\n").at(-1);
    const maps = spoken.filter((message) => /trudniej/i.test(message.content)).length;
    let content;
    if (spoken.length > 1 && said.includes("?")) content = [{ type: "text", text: "Pająki idą środkiem, więc najlepiej zacząć od wież przy wejściu na bagno." }];
    else {
      const harder = /trudniej/i.test(said);
      const map = scaled((maps ? 1.1 + maps * 0.2 : 0.6) + tries * 0.175, harder ? { goal: "harder" } : {});
      content = [
        { type: "text", text: harder ? "Potwory mają więcej zdrowia, teren zostaje." : "Bagno z dwoma stawami i pajęczą królową na końcu." },
        { type: "tool_use", id: "toolu_" + messages.length, name: "submit_map", input: map },
      ];
    }
    setTimeout(() => json(response, 200, {
      stop_reason: "tool_use", content, usage: { input_tokens: 1500, output_tokens: 3000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    }), 1500);
  });
}

// Answers like Tripo: the task takes four looks. A description with "zepsuj" fails, and one with "smok" has no two legs.
function pretendTripo() {
  const tasks = new Map();
  const server = http.createServer(async (request, response) => {
    const here = "http://127.0.0.1:" + server.address().port;
    const model = request.url.match(/^\/model-([a-z/-]+)\.glb$/);
    if (model) return response.end(fs.readFileSync(path.join(WEB, "models", model[1] + ".glb")));
    if (request.url === "/preview.png") return response.end(fs.readFileSync(path.join(WEB, "sprites/tower-defense/kamienna.png")));
    if (request.url === "/account/balance") return json(response, 200, { code: 0, data: { balance: 600, frozen: 0 } });
    if (request.method === "POST") {
      const id = "task-" + (tasks.size + 1);
      const { prompt = "", input, animation } = JSON.parse(await readBody(request));
      const lab = request.url.match(/^\/animations\/(rig-check|rig|retarget)$/);
      if (lab) {
        // Every move is the same file of our own figure, and the worker takes from it the clip it needs.
        const dragon = tasks.has(input) && tasks.get(input).dragon;
        tasks.set(id, { looks: 2, credits: { "rig-check": 0, rig: 25, retarget: 10 }[lab[1]], output: lab[1] === "rig-check" ? { riggable: true, rig_type: dragon ? "quadruped" : "biped" } : { model_url: here + "/model-siege/ignar.glb" }, animation });
        return json(response, 200, { code: 0, data: { task_id: id } });
      }
      tasks.set(id, { looks: 0, dragon: /smok/i.test(prompt), bad: /zepsuj/i.test(prompt), model: /game tower/.test(prompt) ? "moba/demon-wieza" : /game building/.test(prompt) ? "moba/demon-nexus" : /two-legged/.test(prompt) ? "siege/ignar" : "bonebeast" });
      return json(response, 200, { code: 0, data: { task_id: id } });
    }
    const task = tasks.get(request.url.split("/").pop());
    if (!task) return json(response, 400, { code: 2006, status: "error" });
    task.looks += 1;
    if (task.looks < 4) return json(response, 200, { code: 0, data: { status: "running", progress: task.looks * 25 } });
    if (task.output) return json(response, 200, { code: 0, data: { status: "success", progress: 100, credits_consumed: task.credits, output: task.output } });
    if (task.bad) return json(response, 200, { code: 0, data: { status: "failed", error_code: 1 } });
    return json(response, 200, { code: 0, data: { status: "success", progress: 100, credits_consumed: 40, output: { model_url: here + "/model-" + task.model + ".glb", rendered_image_url: here + "/preview.png" } } });
  });
  return server;
}

// Two uploaded pictures of alicja, for board games.
function pretendPictures(items, objects) {
  ["board-warcaby", "board-poker"].forEach((name, index) => {
    const id = "obrazek-" + (index + 1);
    const s3Key = "resources/alicja/" + id;
    objects.set(s3Key, fs.readFileSync(path.join(WEB, "art", name + ".jpg")));
    items.set("USER#alicja\tRES#" + id, { pk: "USER#alicja", sk: "RES#" + id, id, name: index ? "Karty" : "Znak na pionek", kind: "2d", status: "ready", contentType: "image/jpeg", s3Key });
  });
}

// Two pretend accounts, so it is easy to check that one does not see the maps of the other.
function login(url, response) {
  const back = new URL(url.searchParams.get("redirect_uri") || "/callback", "http://localhost:" + PORT);
  if (back.host !== "localhost:" + PORT) return json(response, 400, { error: "redirect_uri" });
  const link = (name) => {
    back.search = new URLSearchParams({ code: name, state: url.searchParams.get("state") || "" });
    return "<p><a href=\"" + back.href.replace(/&/g, "&amp;").replace(/"/g, "&quot;") + "\">" + name + "</a></p>";
  };
  response.writeHead(200, { "content-type": TYPES[".html"] });
  response.end("<!doctype html><title>Udawane logowanie</title><h1>Udawane logowanie</h1>" + link("alicja") + link("bartek"));
}

function claimsOf(request) {
  const token = (request.headers.authorization || "").replace(/^Bearer /, "").split(".")[1];
  try {
    return JSON.parse(Buffer.from(token, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

async function main() {
  const client = ONLY_MODELS ? "" : findClient();
  const bin = path.join(os.tmpdir(), "cgf-local-agent");
  if (client) console.log("Kompiluję cgf-sim z " + client);
  if (client) execFileSync("dotnet", ["build", path.join(client, "tools/sim/CgfSim.csproj"), "-c", "Release", "-nologo", "-v", "q", "-o", path.join(bin, "bin"),
    "-p:BaseIntermediateOutputPath=" + path.join(bin, "obj").replace(/\\/g, "/") + "/"], { stdio: ["ignore", "ignore", "inherit"] });
  const extraEnv = {};
  if (PRETEND && client) {
    const model = pretendModel(client);
    await new Promise((resolve) => model.listen(0, "127.0.0.1", resolve));
    extraEnv.CGF_AGENT_URL = "http://127.0.0.1:" + model.address().port;
  }

  const { items, objects } = load();
  const official = officialMaps(items);
  if (PRETEND) pretendPictures(items, objects);
  const command = ["dotnet", path.join(bin, "bin/cgf-sim.dll")];
  const packs = path.join(client, "Assets/StreamingAssets/Packs");
  const deps = {
    ddb: fakeDdb(items), table: "local", bucket: "local", s3: fakeS3(objects), kms: fakeKms(), kmsKey: "local",
    queue: async (job, seconds) => {
      setTimeout(() => handleJob(job, deps).then(() => save(items, objects), (error) => console.error("worker: " + error.name)), PRETEND && seconds ? 1000 : (seconds || 0) * 1000);
    },
    run: (folder, item, key) => runSim(command, packs, folder, item, key, extraEnv),
    how: (folder, item, key) => runHow(command, folder, item, key, extraEnv),
    pack: async (hash, name) => fs.readFileSync(path.join(official.get(hash), name)),
    log: (text) => console.log(text),
  };

  async function adminMaps(sub) {
    const drafts = await readDrafts(deps.ddb, "local", sub);
    return [...items.values()].filter((item) => item.pk.startsWith("MAP#") && item.official).map((item) => ({ id: item.id, name: item.name, players: item.players, listed: true, hash: item.hash, how: adminHow(item, drafts.get(item.id)) }));
  }

  let tripoKey = "";
  const localUsers = ["alicja", "bartek"].map((name) => ({ username: name, email: name + "@localhost", status: "CONFIRMED", enabled: true, mfa: name === "alicja", groups: name === "alicja" ? ["admin"] : [] }));
  const localKeys = async () => ({
    tripo: { set: Boolean(tripoKey) }, "ai-agent": { set: false }, stripe: { set: Boolean(stripeKeys.secret) }, "stripe-webhook": { set: Boolean(stripeKeys.webhook) }, mailjet: { set: false }, sentry: await sentryStatus(deps.ddb, "local"),
  });
  const modelDeps = {
    ddb: deps.ddb, table: "local", bucket: "local", s3: deps.s3, log: deps.log, figure: prepareFigure,
    key: async () => tripoKey,
    link: async (key) => "/local-file/" + key,
    queue: async (job, seconds) => {
      setTimeout(() => handleModelJob(job, modelDeps).then(() => save(items, objects), (error) => console.error("models: " + error.name)), (PRETEND ? 1 : seconds || 0) * 1000);
    },
  };
  modelDeps.dress = (job) => deps.queue(job);
  deps.models = modelDeps;
  if (PRETEND) {
    const tripo = pretendTripo();
    await new Promise((resolve) => tripo.listen(0, "127.0.0.1", resolve));
    modelDeps.url = "http://127.0.0.1:" + tripo.address().port;
    modelDeps.allowHttp = true;
  }

  const stripeKeys = { secret: "", webhook: "" };
  const payDeps = { keys: async () => stripeKeys, url: "https://api.stripe.com/v1/checkout/sessions", fetch: (...args) => fetch(...args), site: "http://localhost:" + PORT, mail: { ready: async () => true, send: async (to, { subject, text }) => console.log("mail to " + to + ": " + subject + ", " + text.length + " characters") } };
  if (PRETEND) {
    payDeps.pretend = true;
    payDeps.fetch = async (_url, options) => ({ ok: true, json: async () => ({ url: "/pretend-stripe?" + options.body }) });
  }

  // The page of Stripe: "Zapłać" sends the signed message and goes back, as Stripe does.
  async function pretendStripe(url, response) {
    const form = url.searchParams;
    if (!form.has("pay")) {
      response.writeHead(200, { "content-type": TYPES[".html"] });
      return response.end("<!doctype html><title>Udawany Stripe</title><h1>Udawany Stripe</h1><p>" + (Number(form.get("line_items[0][price_data][unit_amount]")) / 100) + " zł</p><p><a href=\"" + (url.pathname + url.search + "&pay=1").replace(/&/g, "&amp;") + "\">Zapłać</a></p>");
    }
    const order = form.get("metadata[order]");
    const raw = JSON.stringify({ type: "checkout.session.completed", livemode: false, data: { object: { metadata: { order }, payment_status: "paid", amount_total: Number(form.get("line_items[0][price_data][unit_amount]")), currency: "pln", payment_intent: "pi_" + order, customer_details: { email: "gracz@example.com" } } } });
    const time = Math.floor(Date.now() / 1000);
    const mark = crypto.createHmac("sha256", stripeKeys.webhook).update(time + "." + raw).digest("hex");
    setTimeout(() => handleWebhook({ body: raw, headers: { "stripe-signature": "t=" + time + ",v1=" + mark } }, deps.ddb, "local", payDeps).then(() => save(items, objects), (error) => console.error("stripe: " + error.message)), 1500);
    response.writeHead(302, { location: "/credits?order=" + order });
    return response.end();
  }

  // There is no AWS here, so these numbers are made up. The shape is the one of apps/api/usage.js.
  function pretendUsage() {
    const at = Date.now();
    const month = (move) => { const date = new Date(); return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - move, 1)).toISOString().slice(0, 7); };
    const costs = (list) => list.map(([name, amount]) => ({ name, amount }));
    const startedAt = at - 3 * 86400000;
    return {
      at,
      month: { data: { limit: 20, actual: 11.59, forecast: 12.28, updatedAt: at - 5 * 3600000 } },
      costs: { data: { at: at - 3600000, months: [
        { month: month(0), total: 11.59, services: costs([["Amazon Virtual Private Cloud", 5.4], ["EC2 - Other", 2.31], ["Tax", 2.17], ["AWS Key Management Service", 1], ["Amazon Route 53", 0.5], ["AWS Secrets Manager", 0.21]]) },
        { month: month(1), total: 8, services: costs([["Amazon Virtual Private Cloud", 3.6], ["EC2 - Other", 2.4], ["Tax", 1.5], ["Amazon Route 53", 0.5]]) },
        { month: month(2), total: 7.4, services: [] },
      ] } },
      servers: { data: [
        { kind: "match", host: "local", open: true, on: true, stats: { rooms: 3, max: 200, players: 7, memoryMb: 71, startedAt, desyncs: 0, machine: { memoryMb: 916, memoryFreeMb: 388, diskMb: 8132, diskFreeMb: 5012 } } },
        { kind: "tables", host: "local", open: true, on: true, stats: { rooms: 2, max: 200, players: 5, memoryMb: 96, startedAt } },
        { kind: "player-tables", host: "local", open: true, on: false },
      ] },
      metrics: { data: { machine: { cpu: 2.4, cpuMax: 31.7, credits: 288, failed: false }, functions: [["lobby", 18432, 0], ["agent", 14, 1], ["models", 3, 0]].map(([name, calls, errors]) => ({ name: "customgamesfactory-" + name, calls, errors })) } },
    };
  }

  // Here alicja is the admin. In AWS requireAdmin asks Cognito for the group and MFA.
  async function modelsApi(request, url) {
    const claims = claimsOf(request);
    const text = await readBody(request);
    const body = text ? JSON.parse(text) : {};
    if (url.pathname === "/api/models") return handleShelf(request.method, url.pathname, deps.ddb, "local", claims, modelDeps);
    if (url.pathname.startsWith("/api/my-models")) {
      return handleMyModels(request.method, url.pathname, deps.ddb, "local", claims && { ...claims, "cognito:groups": claims.sub === "alicja" ? "[admin]" : "" }, body, modelDeps);
    }
    if (url.pathname.startsWith("/api/credits")) {
      if (!claims) throw Object.assign(new Error("Wymagane logowanie."), { status: 401 });
      const admin = claims.sub === "alicja";
      return request.method === "POST" ? startCheckout(deps.ddb, "local", claims.sub, admin, body, payDeps) : readWallet(deps.ddb, "local", claims.sub, admin, url.searchParams.get("order"), payDeps);
    }
    if (!claims || claims.sub !== "alicja") throw Object.assign(new Error("Ta strona jest tylko dla administratora."), { status: 401 });
    if (url.pathname === "/api/admin/users") return { users: localUsers };
    if (url.pathname === "/api/admin/rooms") return { rooms: [] };
    if (url.pathname === "/api/admin/audit") return { audit: [] };
    if (url.pathname === "/api/admin/reports") return { reports: [{ id: "r1", kind: "chat", reason: "insult", who: "Zły Gracz", text: "k*** ale z ciebie noob", place: "Kanał", mapId: "", note: "", by: "Ala", at: Date.now() - 3e6, open: true }, { id: "r2", kind: "map", reason: "sex", who: "Autor", text: "", place: "", mapId: "mapa-legion", note: "zła nazwa", by: "Bartek", at: Date.now() - 9e7, open: false }] };
    if (url.pathname === "/api/admin/usage") return { usage: pretendUsage() };
    if (url.pathname === "/api/admin/payments") {
      if (request.method === "POST" && body.resend) await resendConfirmation(deps.ddb, "local", body.resend, payDeps);
      else if (request.method === "POST") await savePaySettings(deps.ddb, "local", body, payDeps);
      return readPayments(deps.ddb, "local", payDeps);
    }
    if (url.pathname === "/api/admin/overview") {
      const [maps, pay, models, keys] = await Promise.all([adminMaps(claims.sub), readPayments(deps.ddb, "local", payDeps), readSettings(deps.ddb, "local"), localKeys()]);
      return { overview: { users: localUsers.length, maps: maps.length, listedMaps: maps.length, rooms: 0, keys, money: moneyOf(pay), models: models.access, todo: todoOf({ users: localUsers, maps, keys, pay, models: models }), recent: [] } };
    }
    if (url.pathname.startsWith("/api/admin/maps")) {
      const how = url.pathname.match(/^\/api\/admin\/maps\/([^/]+)\/how$/);
      if (how && request.method === "POST") {
        if (body.write) await askHow(deps.ddb, "local", claims.sub, how[1], deps);
        else await saveHow(deps.ddb, "local", claims.sub, how[1], body.text);
        save(items, objects);
      }
      return { maps: await adminMaps(claims.sub) };
    }
    if (url.pathname.startsWith("/api/admin/credits")) {
      return handleAdminCredits(request.method, url.pathname, deps.ddb, "local", body, claims.sub, async (name) => name, async () => {});
    }
    if (url.pathname === "/api/admin/keys") {
      if (request.method === "POST" && body.name === "tripo") tripoKey = String(body.value || "").trim();
      if (request.method === "POST" && body.name === "sentry") await saveSentry(deps.ddb, "local", body.value);
      if (request.method === "POST" && /^stripe/.test(body.name)) {
        checkStripeKey(body.name, String(body.value || "").trim());
        stripeKeys[body.name === "stripe" ? "secret" : "webhook"] = String(body.value).trim();
      }
      return { keys: await localKeys() };
    }
    return handleAdminModels(request.method, url.pathname, deps.ddb, "local", claims.sub, body, async () => {}, modelDeps);
  }

  const site = http.createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost:" + PORT);
    try {
      // Another page open in the browser must not reach this server under its own name.
      if (request.headers.host !== "localhost:" + PORT) return json(response, 403, { error: "Otwórz http://localhost:" + PORT });
      if (url.pathname === "/config.js") {
        response.writeHead(200, { "content-type": TYPES[".js"], "cache-control": "no-store" });
        // CGF_LOGIN: the file of infra/aws/provision-google.py --trial. Then the sign-in is real, with the trial accounts.
        if (process.env.CGF_LOGIN) return response.end("window.CGF_AUTH = " + fs.readFileSync(process.env.CGF_LOGIN, "utf8") + ";");
        return response.end("window.CGF_AUTH = " + JSON.stringify({
          region: "local", clientId: "local", domain: "http://localhost:" + PORT, scopes: "openid", apiBase: "/api", mapAgent: true, google: true,
        }) + ";");
      }
      if (url.pathname === "/oauth2/authorize" || url.pathname === "/signup") return login(url, response);
      if (PRETEND && url.pathname === "/pretend-stripe") return await pretendStripe(url, response);
      if (url.pathname === "/logout") {
        response.writeHead(302, { location: "/" });
        return response.end();
      }
      if (url.pathname === "/oauth2/token") {
        const name = new URLSearchParams(await readBody(request)).get("code") === "bartek" ? "bartek" : "alicja";
        const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
        const token = [part({ alg: "none" }), part({ sub: name, email: name + "@localhost", "cognito:groups": name === "alicja" ? ["admin"] : [], exp: Math.floor(Date.now() / 1000) + 86400 }), "x"].join(".");
        return json(response, 200, { id_token: token, access_token: token, expires_in: 86400 });
      }
      if (url.pathname.startsWith("/local-file/models/")) {
        const bytes = objects.get(url.pathname.slice("/local-file/".length));
        response.writeHead(bytes ? 200 : 404);
        return response.end(bytes);
      }
      if (/^\/api\/(models$|my-models|credits|admin\/(models|maps|keys|credits|payments|overview|rooms|audit|usage$|reports|users$))/.test(url.pathname)) return json(response, 200, await modelsApi(request, url));
      if (url.pathname === "/api/resources") return json(response, 200, { resources: [...items.values()].filter((item) => item.pk === "USER#" + claimsOf(request)?.sub && item.sk.startsWith("RES#")) });
      if (/^\/api\/resources\/[^/]+\/file$/.test(url.pathname)) {
        const item = items.get("USER#" + claimsOf(request)?.sub + "\tRES#" + url.pathname.split("/")[3]);
        response.writeHead(item ? 200 : 404, { "content-type": item?.contentType || "text/plain" });
        return response.end(item && objects.get(item.s3Key));
      }
      if (url.pathname === "/api/maps") return json(response, 200, { maps: url.search ? [] : [...items.values()].filter((item) => item.pk.startsWith("MAP#") && item.official) });
      if (url.pathname.startsWith("/api/maps/")) {
        const map = items.get("MAP#" + url.pathname.split("/").pop() + "\tMETA");
        return json(response, map ? 200 : 400, map ? { map } : { error: "Nie ma takiej mapy." });
      }
      if (url.pathname.startsWith("/api/")) {
        if (!/^\/api\/(agent|my-maps)/.test(url.pathname)) return json(response, 404, { error: "Lokalnie działają tylko mapy graczy." });
        const text = await readBody(request);
        const event = { requestContext: { http: { method: request.method } }, rawPath: url.pathname };
        const claims = claimsOf(request);
        const answer = await handleMyMaps(event, deps.ddb, "local", claims && { ...claims, "cognito:groups": claims.sub === "alicja" ? "[admin]" : "" }, text ? JSON.parse(text) : {}, (status, value) => ({ status, value }), claims?.sub || "", deps);
        if (request.method === "POST") save(items, objects);
        return json(response, answer.status, answer.value);
      }
      let file = path.join(WEB, path.normalize(decodeURIComponent(url.pathname)));
      if (!file.startsWith(WEB + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(WEB, "index.html");
      response.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-store", "content-security-policy": POLICY });
      return response.end(fs.readFileSync(file));
    } catch (error) {
      if (!error.status) console.error(url.pathname + ": " + error.name);
      return json(response, error.status || 500, { error: error.status ? error.message : "Błąd serwera." });
    }
  });
  site.listen(PORT, "127.0.0.1", () => console.log("Gotowe: http://localhost:" + PORT + (ONLY_MODELS ? "/admin#models" : "/studio") + (PRETEND ? " (udawany model)" : " (prawdziwy model, płaci twój klucz)")));
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
