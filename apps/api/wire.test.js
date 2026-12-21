const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { appendChat } = require("./chat");
const { appendWire, publicWire, WIRE_KEEP } = require("./wire");

describe("match wire", () => {
  it("keeps a 1v1 order after room chat drops the same line", () => {
    const lobby = { chat: [], wire: [] };
    const order = "~m~0|12|mv|3|8|9";
    appendWire(lobby, "Ala", order, 1);
    lobby.chat = appendChat(lobby.chat, "Ala", order, 1);
    for (let i = 0; i < 42; i += 1) {
      lobby.chat = appendChat(lobby.chat, "Gra", "linia " + i, i + 2);
    }
    assert.equal(lobby.chat.some((line) => line.text === order), false);
    assert.equal(publicWire(lobby).some((line) => line.text === order), true);
  });

  it("keeps go and the latest ack for each seat", () => {
    const lobby = { wire: [] };
    appendWire(lobby, "Ala", "~m~go", 1);
    appendWire(lobby, "Ala", "~m~0|a|3", 2);
    appendWire(lobby, "Ola", "~m~1|a|3", 3);
    appendWire(lobby, "Ala", "~m~0|a|6", 4);
    const texts = publicWire(lobby).map((line) => line.text);
    assert.deepEqual(texts, ["~m~go", "~m~0|a|6", "~m~1|a|3"]);
  });

  it("keeps the latest RTS race line for each player", () => {
    const lobby = { wire: [] };
    appendWire(lobby, "Ala", "~r~sub-a|anioly", 1);
    appendWire(lobby, "Ala", "~r~sub-a|demony", 2);
    appendWire(lobby, "Ola", "~r~sub-b|anioly", 3);
    assert.deepEqual(
      publicWire(lobby).map((line) => line.text),
      ["~r~sub-a|demony", "~r~sub-b|anioly"],
    );
  });

  it("caps stored commands without dropping go or acks", () => {
    const lobby = { wire: [] };
    appendWire(lobby, "Ala", "~m~go", 1);
    appendWire(lobby, "Ala", "~m~0|a|9", 2);
    for (let i = 0; i < WIRE_KEEP + 5; i += 1) {
      appendWire(lobby, "Ala", "~m~0|" + i + "|stp|1", i + 3);
    }
    const texts = publicWire(lobby).map((line) => line.text);
    assert.equal(texts[0], "~m~go");
    assert.equal(texts[1], "~m~0|a|9");
    assert.equal(lobby.wire.length, WIRE_KEEP);
    assert.equal(lobby.wire[0].text, "~m~0|5|stp|1");
  });
});
