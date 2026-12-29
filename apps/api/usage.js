const { BudgetsClient, DescribeBudgetCommand } = require("@aws-sdk/client-budgets");
const { CloudWatchClient, GetMetricDataCommand } = require("@aws-sdk/client-cloudwatch");
const { CostExplorerClient, GetCostAndUsageCommand } = require("@aws-sdk/client-cost-explorer");
const { GetCommand, PutCommand } = require("@aws-sdk/lib-dynamodb");
const { issueTicket } = require("./ticket");

const ACCOUNT = "000475613569";
const BUDGET = "cgf-monthly-20-usd";
// The machine of infra/aws/provision-match.py. After a new one is made, its id goes here.
const MACHINE = "i-03700fcb393fbe193";
const FUNCTIONS = ["customgamesfactory-lobby", "customgamesfactory-agent", "customgamesfactory-models"];
const MONTHS = 6;
const HOUR_MS = 60 * 60 * 1000;
// Cost Explorer takes 0.01 USD for every question, and AWS counts the costs only a few times a day.
const COSTS_MS = 24 * HOUR_MS;
const SERVER_WAIT_MS = 4000;

// Billing has one address for the whole world.
const budgets = new BudgetsClient({ region: "us-east-1" });
const explorer = new CostExplorerClient({ region: "us-east-1" });
const watch = new CloudWatchClient({});

const DEPS = { budgets, explorer, watch, fetch: (...args) => fetch(...args), env: process.env, now: () => Date.now() };

const cents = (amount) => Math.round(Number(amount) * 100) / 100;

async function readMonth({ budgets: client }) {
  const { Budget } = await client.send(new DescribeBudgetCommand({ AccountId: ACCOUNT, BudgetName: BUDGET }));
  const spend = Budget.CalculatedSpend || {};
  return {
    limit: cents(Budget.BudgetLimit.Amount),
    actual: spend.ActualSpend ? cents(spend.ActualSpend.Amount) : 0,
    // In the first days of a month AWS has no forecast yet.
    forecast: spend.ForecastedSpend ? cents(spend.ForecastedSpend.Amount) : null,
    updatedAt: Budget.LastUpdatedTime ? new Date(Budget.LastUpdatedTime).getTime() : null,
  };
}

function monthStart(now, move) {
  const date = new Date(now);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + move, 1)).toISOString().slice(0, 10);
}

async function askCosts(client, now) {
  const months = new Map();
  let NextPageToken;
  do {
    const page = await client.send(new GetCostAndUsageCommand({
      TimePeriod: { Start: monthStart(now, 1 - MONTHS), End: monthStart(now, 1) },
      Granularity: "MONTHLY",
      Metrics: ["UnblendedCost"],
      GroupBy: [{ Type: "DIMENSION", Key: "SERVICE" }],
      NextPageToken,
    }));
    for (const part of page.ResultsByTime || []) {
      const month = part.TimePeriod.Start.slice(0, 7);
      const services = months.get(month) || [];
      for (const group of part.Groups || []) services.push({ name: group.Keys[0], amount: Number(group.Metrics.UnblendedCost.Amount) });
      months.set(month, services);
    }
    NextPageToken = page.NextPageToken;
  } while (NextPageToken);
  return [...months].map(([month, services]) => ({
    month,
    total: cents(services.reduce((sum, item) => sum + item.amount, 0)),
    services: services.map((item) => ({ name: item.name, amount: cents(item.amount) })).filter((item) => item.amount !== 0).sort((a, b) => b.amount - a.amount),
  })).sort((a, b) => b.month.localeCompare(a.month));
}

async function readCosts(ddb, table, { explorer: client, now }) {
  const Key = { pk: "USAGE", sk: "costs" };
  const { Item } = await ddb.send(new GetCommand({ TableName: table, Key }));
  const fresh = Item && now() - Item.at < COSTS_MS && Item.months[0]?.month === monthStart(now(), 0).slice(0, 7);
  if (fresh) return { at: Item.at, months: Item.months };
  const saved = { at: now(), months: await askCosts(client, now()) };
  await ddb.send(new PutCommand({ TableName: table, Item: { ...Key, ...saved } }));
  return saved;
}

async function askServer({ kind, url, open, key }, deps) {
  const server = { kind, host: new URL(url).host, open, on: false };
  try {
    const ticket = issueTicket({ kind: "stats", exp: Math.floor(deps.now() / 1000) + 60 }, key);
    const signal = AbortSignal.timeout(SERVER_WAIT_MS);
    const answer = await deps.fetch(url.replace(/^ws/, "http"), { headers: { authorization: "Bearer " + ticket }, signal });
    // Below 500 the server itself has answered. One from before the numbers does not know this question.
    server.on = answer.status < 500;
    if (answer.ok) server.stats = await answer.json();
  } catch {
    server.on = false;
  }
  return server;
}

// The addresses of table servers: see boardServer in boards.js.
async function readServers(ddb, table, deps) {
  const { env } = deps;
  const list = [];
  if (env.MATCH_URL && env.MATCH_TICKET_KEY) list.push({ kind: "match", url: env.MATCH_URL, open: true, key: env.MATCH_TICKET_KEY });
  if (env.TABLE_TICKET_KEY) {
    const kinds = ["tables", "player-tables"];
    const records = await Promise.all(kinds.map((sk) => ddb.send(new GetCommand({ TableName: table, Key: { pk: "SERVERS", sk } }))));
    records.forEach(({ Item }, i) => {
      for (const one of Item?.servers || []) list.push({ kind: kinds[i], url: one.url, open: Boolean(one.open), key: env.TABLE_TICKET_KEY });
    });
  }
  return Promise.all(list.map((one) => askServer(one, deps)));
}

async function readMetrics({ watch: client, now }) {
  const ask = (Id, Namespace, MetricName, Name, Value, Stat, Period) => ({ Id, MetricStat: { Metric: { Namespace, MetricName, Dimensions: [{ Name, Value }] }, Period, Stat } });
  const machine = (id, name, stat) => ask(id, "AWS/EC2", name, "InstanceId", MACHINE, stat, 300);
  const end = Math.ceil(now() / 300000) * 300000;
  const { MetricDataResults } = await client.send(new GetMetricDataCommand({
    StartTime: new Date(end - 24 * HOUR_MS),
    EndTime: new Date(end),
    ScanBy: "TimestampDescending",
    MetricDataQueries: [
      machine("cpu", "CPUUtilization", "Average"),
      machine("credits", "CPUCreditBalance", "Average"),
      machine("failed", "StatusCheckFailed", "Maximum"),
      ...FUNCTIONS.flatMap((name, i) => [
        ask("calls" + i, "AWS/Lambda", "Invocations", "FunctionName", name, "Sum", 3600),
        ask("errors" + i, "AWS/Lambda", "Errors", "FunctionName", name, "Sum", 3600),
      ]),
    ],
  }));
  const values = new Map((MetricDataResults || []).map((item) => [item.Id, item.Values || []]));
  const of = (id) => values.get(id) || [];
  const last = (id) => (of(id).length ? of(id)[0] : null);
  const sum = (id) => of(id).reduce((all, value) => all + value, 0);
  const cpu = of("cpu");
  return {
    machine: { cpu: last("cpu"), cpuMax: cpu.length ? Math.max(...cpu) : null, credits: last("credits"), failed: last("failed") > 0 },
    functions: FUNCTIONS.map((name, i) => ({ name, calls: sum("calls" + i), errors: sum("errors" + i) })),
  };
}

// Every part answers on its own: { data } or { problem }. One closed door must not hide the rest.
async function part(work) {
  try {
    return { data: await work };
  } catch (error) {
    console.error("usage: " + error.name + " " + error.message);
    return { problem: /AccessDenied|NotAuthorized|UnauthorizedOperation/i.test(error.name) ? "access" : "failed" };
  }
}

async function readUsage(ddb, table, deps = DEPS) {
  const [month, costs, servers, metrics] = await Promise.all([
    part(readMonth(deps)), part(readCosts(ddb, table, deps)), part(readServers(ddb, table, deps)), part(readMetrics(deps)),
  ]);
  return { at: deps.now(), month, costs, servers, metrics };
}

module.exports = { readUsage };
