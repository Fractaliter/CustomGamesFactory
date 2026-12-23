// Bots play on a real server process: node load.js [rooms] [players in a room] [seconds]
// They send orders, some lose the connection and return, and at the end all bots of a room must hold the same history.
const { fork } = require("node:child_process");
const crypto = require("node:crypto");
const { WebSocket } = require("ws");
const { issueTicket } = require("./ticket");

if (process.argv[2] === "--serve") {
  const { createMatchServer } = require("./server");
  const server = createMatchServer({ key: process.env.MATCH_TICKET_KEY });
  server.listen(0, "127.0.0.1").then((port) => process.send({ port }));
  let cpu = process.cpuUsage();
  let at = Date.now();
  process.on("message", (what) => {
    if (what === "stop") return server.close().then(() => process.exit(0));
    const used = process.cpuUsage(cpu);
    const share = (used.user + used.system) / 10 / (Date.now() - at);
    cpu = process.cpuUsage();
    at = Date.now();
    return process.send({ stats: { ...server.stats(), cpuPercent: +share.toFixed(1), rssMB: Math.round(process.memoryUsage().rss / 1048576) } });
  });
} else {
  run().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

async function run() {
  const [rooms, seats, seconds] = [50, 8, 25].map((value, i) => Number(process.argv[2 + i]) || value);
  const key = crypto.randomBytes(32).toString("hex");
  const child = fork(__filename, ["--serve"], { env: { ...process.env, MATCH_TICKET_KEY: key } });
  const ask = (what) => new Promise((resolve) => {
    child.once("message", resolve);
    if (what) child.send(what);
  });
  const { port } = await ask();
  const delays = [];
  const gaps = [];
  let bytes = 0;
  let returns = 0;
  let refused = 0;
  let stopping = false;
  const exp = Math.floor(Date.now() / 1000) + 600;

  function bot(room, seat) {
    const ticket = issueTicket({ room, seat, seats, sub: room + seat, name: "bot" + seat, exp }, key);
    const self = { turn: 0, hash: "", marks: new Map(), sent: new Map(), nextId: 1, last: 0, broken: "" };
    const apply = (n, commands) => {
      if (commands) self.hash = crypto.createHash("sha1").update(self.hash + n + JSON.stringify(commands)).digest("hex");
      for (const [who, id] of commands || []) {
        if (who !== seat || !self.sent.has(id)) continue;
        delays.push(performance.now() - self.sent.get(id).at);
        self.sent.delete(id);
      }
      self.turn = n;
    };
    const connect = () => {
      const socket = new WebSocket(`ws://127.0.0.1:${port}/match`);
      self.socket = socket;
      const send = (data) => socket.readyState === WebSocket.OPEN && socket.send(JSON.stringify(data));
      self.last = 0;
      socket.on("open", () => send({ t: "join", ticket, have: self.turn }));
      socket.on("error", () => {});
      socket.on("close", (code) => {
        if (stopping) return;
        if (code !== 1005 && code !== 1006) refused += 1;
        returns += 1;
        setTimeout(connect, 300);
      });
      socket.on("message", (raw) => {
        bytes += raw.length;
        const data = JSON.parse(raw);
        if (data.t === "welcome") {
          for (const [id, order] of self.sent) if (id > data.lastId) send({ t: "cmd", id, c: order.c });
        } else if (data.t === "log") {
          const turns = new Map(data.turns);
          for (const [n, commands] of turns) apply(n, commands);
          self.turn = data.to;
          send({ t: "ack", n: self.turn });
        } else if (data.t === "turn") {
          if (data.n !== self.turn + 1) self.broken = `turn ${data.n} after ${self.turn}`;
          const now = performance.now();
          if (self.last) gaps.push(now - self.last);
          self.last = now;
          apply(data.n, data.c);
          if (data.n % 10 === 0) {
            self.marks.set(data.n, self.hash);
            send({ t: "hash", n: data.n, h: self.hash || "0" });
          } else if (data.n % 3 === 0) send({ t: "ack", n: data.n });
          // About three orders per second from each player.
          if (Math.random() < 0.3) {
            const order = { c: `${data.n}|mv|${seat * 100 + 7}|64|32`, at: performance.now() };
            const id = self.nextId++;
            self.sent.set(id, order);
            send({ t: "cmd", id, c: order.c });
          }
        }
      });
    };
    connect();
    return self;
  }

  const all = [];
  for (let r = 0; r < rooms; r += 1) {
    all.push(Array.from({ length: seats }, (_, seat) => bot("room" + r, seat)));
    if (r % 10 === 9) await new Promise((resolve) => setTimeout(resolve, 50));
  }
  await new Promise((resolve) => setTimeout(resolve, 3000));
  await ask("stats");
  delays.length = 0;
  gaps.length = 0;
  bytes = 0;
  const from = Date.now();
  // One room in ten loses a player halfway.
  setTimeout(() => all.filter((_, i) => i % 10 === 0).forEach((room) => room[0].socket.terminate()), seconds * 500);
  await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
  const took = (Date.now() - from) / 1000;
  const { stats } = await ask("stats");
  stopping = true;

  let mismatches = 0;
  let compared = 0;
  for (const room of all) {
    for (const [n, hash] of room[0].marks) {
      for (const other of room.slice(1)) {
        if (!other.marks.has(n)) continue;
        compared += 1;
        if (other.marks.get(n) !== hash) mismatches += 1;
      }
    }
  }
  const broken = all.flat().filter((item) => item.broken).map((item) => item.broken);
  const turns = all.map((room) => room[0].turn);
  const at = (list, share) => +list.sort((x, y) => x - y)[Math.floor(list.length * share)].toFixed(1);
  console.log(JSON.stringify({
    rooms, seats, players: rooms * seats, seconds: took,
    turnGapMs: { p50: at(gaps, 0.5), p99: at(gaps, 0.99), max: at(gaps, 0.99999) },
    orderDelayMs: { p50: at(delays, 0.5), p99: at(delays, 0.99), count: delays.length },
    turns: { min: Math.min(...turns), max: Math.max(...turns) },
    kBPerPlayerPerSecond: +(bytes / 1024 / took / rooms / seats).toFixed(2),
    returns, refused, compared, mismatches, broken: broken.length, server: stats,
  }, null, 2));
  child.send("stop");
  all.flat().forEach((item) => item.socket.terminate());
  const ok = !mismatches && !broken.length && !stats.desyncs && !refused && stats.rooms === rooms && compared > 0;
  console.log(ok ? "load test ok" : "LOAD TEST FAILED");
  await new Promise((resolve) => child.once("exit", resolve));
  process.exit(ok ? 0 : 1);
}
