const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { mayReadStats } = require("../match/ticket");
const { readUsage } = require("./usage");

const NOW = Date.UTC(2026, 11, 29, 12, 2);
const KEYS = { MATCH_URL: "wss://m.example/match", MATCH_TICKET_KEY: "m".repeat(32), TABLE_TICKET_KEY: "t".repeat(32) };

function world(change = {}) {
  const items = new Map([
    ["SERVERS tables", { servers: [{ url: "wss://m.example/table", open: true }] }],
    ["SERVERS player-tables", { servers: [{ url: "wss://m.example/player-table", open: false }] }],
  ]);
  const asked = { costs: 0, urls: [] };
  const ddb = { send: async (command) => {
    const input = command.input;
    if (input.Item) return items.set(input.Item.pk + " " + input.Item.sk, input.Item);
    return { Item: items.get(input.Key.pk + " " + input.Key.sk) };
  } };
  const group = (name, amount) => ({ Keys: [name], Metrics: { UnblendedCost: { Amount: amount } } });
  const deps = {
    now: () => NOW,
    env: KEYS,
    budgets: { send: async () => ({ Budget: { BudgetLimit: { Amount: "20.0" }, CalculatedSpend: { ActualSpend: { Amount: "11.587" }, ForecastedSpend: { Amount: "12.277" } }, LastUpdatedTime: new Date(NOW) } }) },
    explorer: { send: async ({ input }) => {
      asked.costs += 1;
      asked.period = input.TimePeriod;
      if (!input.NextPageToken) return { NextPageToken: "2", ResultsByTime: [{ TimePeriod: { Start: "2026-11-01" }, Groups: [group("Tax", "1.5")] }, { TimePeriod: { Start: "2026-12-01" }, Groups: [group("AWS Lambda", "0.0001"), group("Tax", "2.17")] }] };
      return { ResultsByTime: [{ TimePeriod: { Start: "2026-12-01" }, Groups: [group("Amazon Virtual Private Cloud", "5.004")] }] };
    } },
    watch: { send: async ({ input }) => {
      asked.metrics = input;
      return { MetricDataResults: [{ Id: "cpu", Values: [3, 41, 2] }, { Id: "credits", Values: [288] }, { Id: "failed", Values: [0] }, { Id: "calls0", Values: [10, 5] }, { Id: "errors0", Values: [1] }] };
    } },
    fetch: async (url, options) => {
      asked.urls.push(url);
      const key = url.endsWith("/match") ? KEYS.MATCH_TICKET_KEY : KEYS.TABLE_TICKET_KEY;
      return mayReadStats(options.headers.authorization, key, NOW) ? { ok: true, status: 200, json: async () => ({ rooms: 2, players: 3 }) } : { ok: false, status: 404 };
    },
    ...change,
  };
  return { asked, ddb, deps, items, read: () => readUsage(ddb, "t", deps) };
}

const denied = { send: async () => { throw Object.assign(new Error("no"), { name: "AccessDeniedException" }); } };

describe("usage of AWS", () => {
  it("adds up the months, the servers and the functions", async () => {
    const { asked, read } = world();
    const got = await read();
    assert.deepEqual(got.month.data, { limit: 20, actual: 11.59, forecast: 12.28, updatedAt: NOW });
    assert.deepEqual(asked.period, { Start: "2026-07-01", End: "2027-01-01" });
    assert.deepEqual(got.costs.data.months, [
      { month: "2026-12", total: 7.17, services: [{ name: "Amazon Virtual Private Cloud", amount: 5 }, { name: "Tax", amount: 2.17 }] },
      { month: "2026-11", total: 1.5, services: [{ name: "Tax", amount: 1.5 }] },
    ]);
    assert.deepEqual(asked.urls, ["https://m.example/match", "https://m.example/table", "https://m.example/player-table"]);
    assert.deepEqual(got.servers.data[2], { kind: "player-tables", host: "m.example", open: false, on: true, stats: { rooms: 2, players: 3 } });
    assert.deepEqual(got.metrics.data.machine, { cpu: 3, cpuMax: 41, credits: 288, failed: false });
    assert.deepEqual(got.metrics.data.functions[0], { name: "customgamesfactory-lobby", calls: 15, errors: 1 });
    assert.equal(JSON.stringify(got).includes(KEYS.MATCH_TICKET_KEY), false);
  });

  it("asks the paid Cost Explorer once a day, and again in a new month", async () => {
    const { asked, deps, read } = world();
    await read();
    await read();
    assert.equal(asked.costs, 2, "two pages of one question");
    deps.now = () => NOW + 25 * 3600 * 1000;
    await read();
    assert.equal(asked.costs, 4);
    deps.now = () => Date.UTC(2027, 0, 1, 0, 5);
    await read();
    assert.equal(asked.costs, 6);
    assert.deepEqual(asked.period, { Start: "2026-08-01", End: "2027-02-01" });
  });

  it("one closed part does not hide the others, and a failed question is not kept", async (test) => {
    test.mock.method(console, "error", () => {});
    const { deps, items, read } = world({ explorer: denied, watch: { send: async () => { throw new Error("later"); } } });
    const got = await read();
    assert.deepEqual([got.costs, got.metrics], [{ problem: "access" }, { problem: "failed" }]);
    assert.equal(got.month.data.actual, 11.59);
    assert.equal(items.has("USAGE costs"), false);
    deps.budgets = denied;
    assert.deepEqual((await read()).month, { problem: "access" });
  });

  it("tells a server that is down from one that does not know the question yet", async () => {
    const answers = { "/match": { ok: false, status: 404 }, "/table": { ok: false, status: 502 } };
    const { read } = world({ fetch: async (url) => {
      const answer = answers[new URL(url).pathname];
      if (!answer) throw new Error("no net");
      return answer;
    } });
    assert.deepEqual((await read()).servers.data.map((one) => [one.on, one.stats]), [[true, undefined], [false, undefined], [false, undefined]]);
  });

  it("the first days of a month have no forecast", async () => {
    const { read } = world({ budgets: { send: async () => ({ Budget: { BudgetLimit: { Amount: "20" } } }) } });
    assert.deepEqual((await read()).month.data, { limit: 20, actual: 0, forecast: null, updatedAt: null });
  });
});
