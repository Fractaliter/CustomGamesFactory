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
  it("keeps the first map ash-valley selectable", () => {
    assert.equal(isInactiveMapId("ash-valley"), false);
    assert.equal(mapIsOffered(ashValley), true);
    assert.equal(lobbyMapIsOffered({ mapId: "ash-valley" }), true);
  });

  it("keeps the second map two-camps inactive", () => {
    assert.equal(isInactiveMapId("two-camps"), true);
    assert.equal(mapIsOffered(twoCamps), false);
    assert.equal(mapIsOffered({ ...twoCamps, listed: true }), false);
    assert.equal(lobbyMapIsOffered({ mapId: "two-camps" }), false);
  });

  it("still hides unpublished official maps", () => {
    assert.equal(mapIsOffered({ ...ashValley, listed: false }), false);
  });
});
