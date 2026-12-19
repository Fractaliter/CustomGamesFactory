const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { isInactiveMapId, mapIsOffered, lobbyMapIsOffered } = require("./maps");

const ashValley = {
  id: "ash-valley",
  official: true,
  hash: "77496ca06e5baf7a24873bc1581f813e0691209091b1935ff4533bef096d1bb3",
};

const twoCamps = {
  id: "two-camps",
  official: true,
  hash: "b4d79ccd66b5ea87ad669d1d3b8ec480146c86a5cb775c64af7243339434c34b",
};

describe("official map offering", () => {
  it("keeps the Castle Fight map two-camps selectable", () => {
    assert.equal(isInactiveMapId("two-camps"), false);
    assert.equal(mapIsOffered(twoCamps), true);
    assert.equal(lobbyMapIsOffered({ mapId: "two-camps" }), true);
  });

  it("keeps every other map inactive", () => {
    assert.equal(isInactiveMapId("ash-valley"), true);
    assert.equal(mapIsOffered(ashValley), false);
    assert.equal(mapIsOffered({ ...ashValley, listed: true }), false);
    assert.equal(lobbyMapIsOffered({ mapId: "ash-valley" }), false);
    assert.equal(isInactiveMapId("unknown-map"), true);
  });

  it("still hides unpublished official maps", () => {
    assert.equal(mapIsOffered({ ...twoCamps, listed: false }), false);
  });
});
