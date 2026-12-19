const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { appendChat, applyCountdownTicks, chatLine, countdownTickText } = require("./chat");

describe("lobby chat", () => {
  it("stamps every new line with a send time", () => {
    const line = chatLine("Gra", "Start.");
    assert.equal(line.from, "Gra");
    assert.equal(line.text, "Start.");
    assert.equal(typeof line.at, "number");
    assert.ok(line.at > 0);
  });

  it("keeps the last forty lines", () => {
    let chat = [];
    for (let i = 0; i < 42; i += 1) chat = appendChat(chat, "Gra", "linia " + i, i);
    assert.equal(chat.length, 40);
    assert.equal(chat[0].text, "linia 2");
    assert.equal(chat[39].at, 41);
  });
});

describe("countdown ticks", () => {
  it("writes every remaining second from 5 to 1", () => {
    const endsAt = 10_000;
    const lobby = { status: "counting", countdownEndsAt: endsAt, chat: [] };
    assert.equal(applyCountdownTicks(lobby, 5_000), true);
    assert.deepEqual(lobby.chat.map((line) => line.text), [countdownTickText(5)]);
    applyCountdownTicks(lobby, 6_100);
    applyCountdownTicks(lobby, 7_100);
    applyCountdownTicks(lobby, 8_100);
    applyCountdownTicks(lobby, 9_100);
    assert.deepEqual(
      lobby.chat.map((line) => line.text),
      [5, 4, 3, 2, 1].map(countdownTickText),
    );
    assert.equal(lobby.chat[0].at, 5_000);
    assert.equal(lobby.chat[4].at, 9_000);
  });

  it("fills skipped seconds when a poll arrives late", () => {
    const lobby = { status: "counting", countdownEndsAt: 10_000, chat: [chatLine("Gra", "Start za 5.", 5_000)] };
    applyCountdownTicks(lobby, 8_200);
    assert.deepEqual(
      lobby.chat.map((line) => line.text),
      [5, 4, 3, 2].map(countdownTickText),
    );
  });
});
