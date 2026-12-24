// One match. It orders commands into turns and never looks inside them. No network and no clock here:
// the caller passes the time and connections with send(text) and close(code, reason).

const LIMITS = {
  startWaitMs: 60_000,
  // A player who lost the connection has this long to come back. The others wait.
  returnMs: 45_000,
  // The match waits for a player who is this many turns behind, and drops them after slowMs.
  maxLag: 30,
  slowMs: 60_000,
  // All the time one player may hold the match, over every break together. Without it a player could
  // leave and return just before returnMs forever.
  pauseTotalMs: 180_000,
  maxTurns: 3 * 60 * 60 * 10,
  commandLength: 200,
  chatLength: 120,
  hashLength: 64,
  logChunk: 500,
};

const LEFT = "!left";

class Room {
  constructor(id, seats, now, limits = {}) {
    this.id = id;
    this.limits = { ...LIMITS, ...limits };
    this.createdAt = now;
    this.phase = "waiting";
    this.turn = 0;
    this.log = [];
    this.queue = [];
    this.hashes = new Map();
    this.desyncAt = 0;
    this.waiting = [];
    this.tickedAt = now;
    this.seats = Array.from({ length: seats }, () => ({
      sub: "", name: "", conn: null, ack: 0, lastId: 0, awaySince: now, slowSince: 0, heldMs: 0, gone: false,
    }));
  }

  // Returns an error code or an empty string.
  join(claims, conn, have, now) {
    const seat = this.seats[claims.seat];
    if (this.phase === "over") return "over";
    if (!seat || claims.seats !== this.seats.length || (seat.sub && seat.sub !== claims.sub)) return "seat";
    if (seat.gone) return "left";
    const from = Number.isInteger(have) && have > 0 ? have : 0;
    // The client is ahead of this server, so the server was restarted and the match is lost.
    if (from > this.turn) return "lost";
    if (seat.conn && seat.conn !== conn) seat.conn.close(4001, "replaced");
    seat.sub = claims.sub;
    seat.name = String(claims.name || "").slice(0, 40);
    seat.conn = conn;
    seat.ack = from;
    seat.slowSince = 0;
    this.send(seat, {
      t: "welcome",
      seat: claims.seat,
      names: this.seats.map((item) => item.name),
      turn: this.turn,
      lastId: seat.lastId,
      running: this.phase === "running",
      wait: this.waiting,
    });
    this.sendLog(seat, from);
    return "";
  }

  sendLog(seat, from) {
    const rows = this.log.filter((row) => row[0] > from);
    for (let i = 0; i < rows.length; i += this.limits.logChunk) {
      const part = rows.slice(i, i + this.limits.logChunk);
      this.send(seat, { t: "log", to: part[part.length - 1][0], turns: part });
    }
    const last = rows.length ? rows[rows.length - 1][0] : from;
    if (last < this.turn) this.send(seat, { t: "log", to: this.turn, turns: [] });
  }

  disconnect(index, conn, now) {
    const seat = this.seats[index];
    // A closed socket that was already replaced must not take the new one down.
    if (!seat || seat.conn !== conn) return;
    seat.conn = null;
    seat.awaySince = now;
  }

  // Returns false when the message breaks the protocol.
  message(index, data, now) {
    const seat = this.seats[index];
    if (!seat || seat.gone || !data || typeof data !== "object") return false;
    if (data.t === "cmd") return this.command(index, seat, data);
    if (data.t === "ack") return this.ack(seat, data.n);
    if (data.t === "hash") return this.hash(index, seat, data);
    if (data.t === "chat") {
      const text = typeof data.text === "string" ? data.text.trim().slice(0, this.limits.chatLength) : "";
      if (text) this.broadcast({ t: "chat", seat: index, text });
      return true;
    }
    if (data.t === "leave") {
      this.drop(index);
      return true;
    }
    return false;
  }

  command(index, seat, data) {
    if (!Number.isInteger(data.id) || data.id < 1) return false;
    if (typeof data.c !== "string" || !data.c || data.c.length > this.limits.commandLength || data.c[0] === "!") return false;
    if (this.phase !== "running") return true;
    // After a reconnect the client sends unconfirmed orders again. Each one counts once.
    if (data.id <= seat.lastId) return true;
    seat.lastId = data.id;
    this.queue.push([index, data.id, data.c]);
    return true;
  }

  ack(seat, turn) {
    if (!Number.isInteger(turn) || turn < 0 || turn > this.turn) return false;
    if (turn > seat.ack) seat.ack = turn;
    return true;
  }

  hash(index, seat, data) {
    if (typeof data.h !== "string" || !data.h || data.h.length > this.limits.hashLength) return false;
    if (data.n < 1 || !this.ack(seat, data.n)) return false;
    if (this.desyncAt) return true;
    const seen = this.hashes.get(data.n) || {};
    seen[index] = data.h;
    this.hashes.set(data.n, seen);
    if (Object.values(seen).some((value) => value !== data.h)) {
      this.desyncAt = data.n;
      this.hashes.clear();
      this.broadcast({ t: "desync", n: data.n, hashes: seen });
      return true;
    }
    if (this.seats.every((item, i) => item.gone || seen[i])) this.hashes.delete(data.n);
    if (this.hashes.size > 200) this.hashes.delete(this.hashes.keys().next().value);
    return true;
  }

  // The departure goes through the turns, so every player sees it at the same moment of the match.
  drop(index) {
    const seat = this.seats[index];
    if (seat.gone) return;
    seat.gone = true;
    this.queue.push([index, 0, LEFT]);
    const conn = seat.conn;
    seat.conn = null;
    if (conn) conn.close(4000, "left");
  }

  tick(now) {
    if (this.phase === "over") return;
    // A stall of the server itself is not the fault of a player.
    const passed = Math.min(Math.max(0, now - this.tickedAt), 1000);
    this.tickedAt = now;
    if (this.phase === "waiting") {
      const late = now - this.createdAt >= this.limits.startWaitMs;
      this.seats.forEach((seat, i) => {
        if (late && !seat.conn) this.drop(i);
      });
      if (this.seats.some((seat) => !seat.conn && !seat.gone)) return;
      this.phase = "running";
    }
    const waiting = [];
    const hold = (seat, i) => {
      seat.heldMs += passed;
      if (seat.heldMs >= this.limits.pauseTotalMs) this.drop(i);
      else waiting.push(i);
    };
    this.seats.forEach((seat, i) => {
      if (seat.gone) return;
      if (!seat.conn) {
        if (now - seat.awaySince >= this.limits.returnMs) this.drop(i);
        else hold(seat, i);
        return;
      }
      if (this.turn - seat.ack <= this.limits.maxLag) {
        seat.slowSince = 0;
        return;
      }
      if (!seat.slowSince) seat.slowSince = now;
      if (now - seat.slowSince >= this.limits.slowMs) this.drop(i);
      else hold(seat, i);
    });
    if (this.seats.every((seat) => seat.gone) || this.turn >= this.limits.maxTurns) {
      this.end("over");
      return;
    }
    if (waiting.join() !== this.waiting.join()) {
      this.waiting = waiting;
      this.broadcast({ t: "wait", seats: waiting });
    }
    if (waiting.length) return;
    this.turn += 1;
    if (!this.queue.length) {
      this.broadcast({ t: "turn", n: this.turn });
      return;
    }
    const commands = this.queue;
    this.queue = [];
    this.log.push([this.turn, commands]);
    this.broadcast({ t: "turn", n: this.turn, c: commands });
  }

  end(reason, code = 4000) {
    this.phase = "over";
    for (const seat of this.seats) {
      if (seat.conn) seat.conn.close(code, reason);
      seat.conn = null;
    }
  }

  send(seat, data) {
    if (seat.conn) seat.conn.send(JSON.stringify(data));
  }

  broadcast(data) {
    const text = JSON.stringify(data);
    for (const seat of this.seats) if (seat.conn) seat.conn.send(text);
  }
}

module.exports = { Room, LIMITS, LEFT };
