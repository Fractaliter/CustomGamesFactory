const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { clean, closeReport, isClean, listReports, sendReport } = require("./safety");

function memory() {
  const items = new Map();
  const at = (key) => key.pk + "\t" + key.sk;
  return {
    items,
    async send({ constructor, input }) {
      if (constructor.name === "PutCommand") items.set(at(input.Item), input.Item);
      if (constructor.name === "QueryCommand") return { Items: [...items.values()].filter((item) => item.pk === input.ExpressionAttributeValues[":pk"]).reverse() };
      if (constructor.name === "UpdateCommand") {
        const item = items.get(at(input.Key));
        const values = input.ExpressionAttributeValues;
        const refused = values[":one"] ? item && item.made >= values[":most"] : !item;
        if (refused) throw Object.assign(new Error("no"), { name: "ConditionalCheckFailedException" });
        if (values[":one"]) items.set(at(input.Key), { ...input.Key, made: (item ? item.made : 0) + 1 });
        else item.open = false;
      }
      return {};
    },
  };
}

describe("Words of players", () => {
  it("masks obscene words, also written in a sly way", () => {
    for (const text of ["kurwa", "KURWAAA", "k.u.r.w.a", "kurw4", "wypierdalaj", "zajebisty", "Chuj", "fucking", "sh1t", "pedał"]) assert.match(clean(text), /^.\*\*\*$/, text);
    assert.equal(clean("no kurwa, graj"), "no k***, graj");
  });

  it("leaves other words alone", () => {
    for (const text of ["Zapraszam na mapę", "gg wp", "suknia", "pedal the bike", "Moby Dick", "Scunthorpe", "ubezpieczenie", "podaj 100 złota", "a.b.c", "pierwsza fala"]) assert.equal(clean(text), text);
    assert.ok(isClean("Pokój Ali"));
    assert.ok(!isClean("pokój chuja"));
  });
});

describe("Reports", () => {
  const claims = { sub: "u1" };

  it("reach the admin and can be closed", async () => {
    const db = memory();
    await sendReport(db, "t", claims, "Ala", { kind: "chat", reason: "insult", who: "Zły", text: "x".repeat(500), place: "Kanał" });
    const [one] = await listReports(db, "t");
    assert.deepEqual([one.who, one.by, one.open, one.text.length, one.bySub], ["Zły", "Ala", true, 200, undefined]);
    await closeReport(db, "t", one.id);
    assert.equal((await listReports(db, "t"))[0].open, false);
    await assert.rejects(closeReport(db, "t", "none"), /Nie ma/);
  });

  it("never hides an open report behind newer ones", async () => {
    const rows = Array.from({ length: 300 }, (_, i) => ({ id: "r" + i, open: i === 299 }));
    const db = { send: async ({ input }) => (input.ExclusiveStartKey ? { Items: rows.slice(150) } : { Items: rows.slice(0, 150), LastEvaluatedKey: {} }) };
    const list = await listReports(db, "t");
    assert.equal(list.length, 101);
    assert.equal(list.at(-1).id, "r299");
  });

  it("refuse nonsense and a flood", async () => {
    const db = memory();
    await assert.rejects(sendReport(db, "t", claims, "Ala", { kind: "x", reason: "spam", who: "A" }), /rodzaj/);
    await assert.rejects(sendReport(db, "t", claims, "Ala", { kind: "map", reason: "spam" }), /czego dotyczy/);
    for (let i = 0; i < 20; i += 1) await sendReport(db, "t", claims, "Ala", { kind: "map", reason: "spam", mapId: "m" });
    await assert.rejects(sendReport(db, "t", claims, "Ala", { kind: "map", reason: "spam", mapId: "m" }), /20 zgłoszeń/);
  });
});

it("chat waits a moment between two lines", async () => {
  const { notTooFast } = require("./safety");
  let said = 0;
  const ddb = {
    async send({ input }) {
      if (said && said >= input.ExpressionAttributeValues[":before"]) throw Object.assign(new Error("no"), { name: "ConditionalCheckFailedException" });
      assert.equal(input.Item.pk, "USER#alice");
      said = input.Item.said;
    },
  };
  await notTooFast(ddb, "t", "alice", 10_000);
  await assert.rejects(notTooFast(ddb, "t", "alice", 10_300), (error) => error.status === 400 && /Za szybko/.test(error.message));
  await notTooFast(ddb, "t", "alice", 11_000);
});
