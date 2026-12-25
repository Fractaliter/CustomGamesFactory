const { it } = require("node:test");
const assert = require("node:assert/strict");
const { CognitoIdentityProviderClient } = require("@aws-sdk/client-cognito-identity-provider");

it("nobody can be made an admin from the panel, and the group can still be taken away", async (test) => {
  const sent = [];
  test.mock.method(CognitoIdentityProviderClient.prototype, "send", async (command) => { sent.push(command.constructor.name + " " + command.input.GroupName); });
  const { setGroup } = require("./admin");
  await assert.rejects(setGroup("gracz", "admin", true), (error) => error.status === 400 && /admin/.test(error.message));
  await assert.rejects(setGroup("gracz", "root", true), /Nieznana grupa/);
  assert.deepEqual(sent, []);
  await setGroup("gracz", "admin", false);
  await setGroup("gracz", "author", true);
  assert.deepEqual(sent, ["AdminRemoveUserFromGroupCommand admin", "AdminAddUserToGroupCommand author"]);
});
