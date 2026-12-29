const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  checkNickname,
  saveNickname,
  readAccount,
  displayName,
  releaseAccount,
  deleteAccount,
} = require("./account");

function memoryDdb() {
  const items = new Map();
  const keyOf = (key) => key.pk + "\t" + key.sk;
  return {
    items,
    async send(command) {
      const name = command.constructor.name;
      const input = command.input;
      if (name === "GetCommand") {
        return { Item: items.get(keyOf(input.Key)) || undefined };
      }
      if (name === "DeleteCommand") {
        items.delete(keyOf(input.Key));
        return {};
      }
      if (name === "TransactWriteCommand") {
        for (const entry of input.TransactItems) {
          if (entry.Put) {
            const current = items.get(keyOf(entry.Put.Item));
            const condition = entry.Put.ConditionExpression || "";
            if (condition.includes("attribute_not_exists(pk)") && current && current.sub !== entry.Put.ExpressionAttributeValues[":sub"]) {
              const error = new Error("taken");
              error.name = "TransactionCanceledException";
              throw error;
            }
          }
          if (entry.Delete) {
            const current = items.get(keyOf(entry.Delete.Key));
            if (current && current.sub !== entry.Delete.ExpressionAttributeValues[":sub"]) {
              const error = new Error("taken");
              error.name = "TransactionCanceledException";
              throw error;
            }
          }
        }
        for (const entry of input.TransactItems) {
          if (entry.Put) items.set(keyOf(entry.Put.Item), { ...entry.Put.Item });
          if (entry.Delete) items.delete(keyOf(entry.Delete.Key));
        }
        return {};
      }
      throw new Error("unexpected " + name);
    },
  };
}

const table = "test";
const alice = { sub: "alice", email: "alice@example.com" };
const bob = { sub: "bob", email: "bob@example.com" };

describe("nickname", () => {
  it("shows nothing of the e-mail address until a nick is saved", async () => {
    const ddb = memoryDdb();
    const account = await readAccount(ddb, table, alice);
    assert.equal(account.nickname, "Gracz-alic");
    assert.equal(account.saved, false);
    assert.equal(await displayName(ddb, table, alice), "Gracz-alic");
  });

  it("reports a free nickname as available and saves it", async () => {
    const ddb = memoryDdb();
    const checked = await checkNickname(ddb, table, alice, "  Wilk  ");
    assert.deepEqual(checked, { nickname: "Wilk", available: true });
    const saved = await saveNickname(ddb, table, alice, "Wilk");
    assert.equal(saved.nickname, "Wilk");
    const account = await readAccount(ddb, table, alice);
    assert.equal(account.nickname, "Wilk");
    assert.equal(account.saved, true);
    assert.equal(await displayName(ddb, table, alice), "Wilk");
  });

  it("refuses a nickname taken by another player", async () => {
    const ddb = memoryDdb();
    await saveNickname(ddb, table, alice, "Wilk");
    const checked = await checkNickname(ddb, table, bob, "wilk");
    assert.equal(checked.available, false);
    await assert.rejects(() => saveNickname(ddb, table, bob, "wilk"), (error) => {
      assert.equal(error.status, 409);
      assert.equal(error.message, "Ten nick jest zajęty.");
      return true;
    });
    const account = await readAccount(ddb, table, bob);
    assert.equal(account.nickname, "Gracz-bob");
    assert.equal(account.saved, false);
  });

  it("lets a player keep or recase their own nickname", async () => {
    const ddb = memoryDdb();
    await saveNickname(ddb, table, alice, "Wilk");
    const checked = await checkNickname(ddb, table, alice, "wilk");
    assert.equal(checked.available, true);
    const saved = await saveNickname(ddb, table, alice, "wilk");
    assert.equal(saved.nickname, "wilk");
  });

  it("releases a nickname so another player can take it", async () => {
    const ddb = memoryDdb();
    await saveNickname(ddb, table, alice, "Wilk");
    await releaseAccount(ddb, table, alice.sub);
    const checked = await checkNickname(ddb, table, bob, "Wilk");
    assert.equal(checked.available, true);
  });
});

describe("Deleting an account from the game", () => {
  const empty = () => ({ async send() { return { Items: [] }; } });

  it("needs a word of confirmation and leaves the admin alone", async () => {
    const never = async () => assert.fail("must not delete");
    await assert.rejects(deleteAccount(empty(), "t", { sub: "u1" }, {}, never), /potwierdzenia/);
    await assert.rejects(deleteAccount(empty(), "t", { sub: "u1", "cognito:groups": "[admin]" }, { confirm: "delete" }, never), /administratora/);
  });

  it("removes the same person who asks", async () => {
    const gone = [];
    assert.deepEqual(await deleteAccount(empty(), "t", { sub: "u1", "cognito:username": "Google_1" }, { confirm: "delete", sub: "u2" }, async (name) => gone.push(name)), { deleted: true });
    assert.deepEqual(gone, ["Google_1"]);
  });
});
