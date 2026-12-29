const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const { WebSocketServer, WebSocket } = require("ws");
const { Room } = require("./room");
const { mayReadStats, readTicket } = require("./ticket");

const STEP_MS = 100;
const JOIN_WAIT_MS = 5_000;
const PING_MS = 10_000;
const MAX_BUFFERED = 1024 * 1024;
// One order per selected unit is a message, so a big army sends many at once.
const MESSAGES_PER_SECOND = 400;

const MB = 1024 * 1024;

// The whole machine, because the table servers live on it too.
function machine() {
  const disk = fs.statfsSync(process.cwd());
  return {
    memoryMb: Math.round(os.totalmem() / MB), memoryFreeMb: Math.round(os.freemem() / MB),
    diskMb: Math.round(disk.blocks * disk.bsize / MB), diskFreeMb: Math.round(disk.bavail * disk.bsize / MB),
  };
}

function createMatchServer({ key, maxRooms = 200, limits = {}, log = () => {} }) {
  if (!key || key.length < 32) throw new Error("MATCH_TICKET_KEY must have at least 32 characters.");
  const rooms = new Map();
  // A ticket lives longer than its match. Without this list an old ticket would open the room again.
  const ended = new Map();
  const stats = { turns: 0, desyncs: 0, maxLateMs: 0, maxTickMs: 0 };
  const startedAt = Date.now();
  let closing = false;

  const web = http.createServer((request, response) => {
    if (request.method === "GET" && request.url === "/match" && mayReadStats(request.headers.authorization, key, Date.now())) {
      response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      response.end(JSON.stringify({ rooms: rooms.size, max: maxRooms, players: sockets.clients.size, memoryMb: Math.round(process.memoryUsage().rss / MB), startedAt, desyncs: stats.desyncs, machine: machine() }));
      return;
    }
    const ok = request.method === "GET" && request.url === "/health";
    response.writeHead(ok ? 200 : 404, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    response.end(ok ? '{"ok":true}' : '{"error":"not found"}');
  });
  const sockets = new WebSocketServer({ server: web, path: "/match", maxPayload: 2048 });
  sockets.on("error", (error) => log("server error", error.message));

  sockets.on("connection", (socket) => {
    let room = null;
    let seat = -1;
    let second = 0;
    let count = 0;
    socket.alive = true;
    const conn = {
      send(text) {
        if (socket.readyState !== WebSocket.OPEN) return;
        if (socket.bufferedAmount > MAX_BUFFERED) socket.terminate();
        else socket.send(text);
      },
      close(code, reason) {
        socket.close(code, reason);
      },
    };
    const joinTimer = setTimeout(() => socket.close(4002, "join"), JOIN_WAIT_MS);
    socket.on("pong", () => { socket.alive = true; });
    socket.on("error", () => {});
    socket.on("close", () => {
      clearTimeout(joinTimer);
      if (room) room.disconnect(seat, conn, Date.now());
    });
    socket.on("message", (raw, binary) => {
      const now = Date.now();
      if (now - second >= 1000) {
        second = now;
        count = 0;
      }
      count += 1;
      if (count > MESSAGES_PER_SECOND) return socket.close(1008, "rate");
      let data;
      try {
        data = binary ? null : JSON.parse(raw.toString("utf8"));
      } catch {
        data = null;
      }
      if (!data) return socket.close(1008, "protocol");
      if (room) {
        if (!room.message(seat, data, now)) socket.close(1008, "protocol");
        return undefined;
      }
      const claims = data.t === "join" ? readTicket(data.ticket, key, now) : null;
      if (!claims) return socket.close(4003, "ticket");
      if (closing) return socket.close(1012, "restart");
      if (ended.has(claims.room)) return socket.close(4004, "over");
      let target = rooms.get(claims.room);
      if (!target) {
        if (rooms.size >= maxRooms) return socket.close(1013, "full");
        target = new Room(claims.room, claims.seats, now, limits);
        target.ticketEnd = claims.exp * 1000;
      }
      const refused = target.join(claims, conn, data.have, now);
      if (refused) return socket.close(4004, refused);
      target.ticketEnd = Math.max(target.ticketEnd, claims.exp * 1000);
      clearTimeout(joinTimer);
      rooms.set(claims.room, target);
      room = target;
      seat = claims.seat;
      return undefined;
    });
  });

  let next = 0;
  let timer = null;
  function loop() {
    const now = Date.now();
    stats.maxLateMs = Math.max(stats.maxLateMs, now - next);
    for (const room of rooms.values()) {
      const turn = room.turn;
      room.tick(now);
      stats.turns += room.turn - turn;
      if (room.desyncAt && !room.desyncLogged) {
        room.desyncLogged = true;
        stats.desyncs += 1;
        log("desync", room.id, "turn", room.desyncAt);
      }
      if (room.phase === "over") {
        rooms.delete(room.id);
        ended.set(room.id, room.ticketEnd);
        log("room over", room.id, "turns", room.turn);
      }
    }
    stats.maxTickMs = Math.max(stats.maxTickMs, Date.now() - now);
    next += STEP_MS;
    // After a long stall the matches go on from now. They do not race through the missed turns.
    if (Date.now() - next > 5 * STEP_MS) next = Date.now() + STEP_MS;
    timer = setTimeout(loop, Math.max(0, next - Date.now()));
  }

  const pings = setInterval(() => {
    const now = Date.now();
    for (const socket of sockets.clients) {
      if (!socket.alive) {
        socket.terminate();
        continue;
      }
      socket.alive = false;
      socket.ping();
    }
    for (const [id, until] of ended) if (until < now) ended.delete(id);
  }, PING_MS);

  return {
    listen(port, host) {
      return new Promise((resolve, reject) => {
        web.once("error", reject);
        web.listen(port, host, () => {
          next = Date.now() + STEP_MS;
          timer = setTimeout(loop, STEP_MS);
          resolve(web.address().port);
        });
      });
    },
    stats() {
      return { ...stats, rooms: rooms.size, players: sockets.clients.size };
    },
    async close() {
      closing = true;
      clearTimeout(timer);
      clearInterval(pings);
      for (const socket of sockets.clients) socket.close(1012, "restart");
      const force = setTimeout(() => sockets.clients.forEach((socket) => socket.terminate()), 2000);
      await new Promise((resolve) => sockets.close(resolve));
      await new Promise((resolve) => web.close(resolve));
      clearTimeout(force);
    },
  };
}

module.exports = { createMatchServer, STEP_MS };
