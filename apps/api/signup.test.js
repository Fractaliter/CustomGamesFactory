const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { beforeSignUp } = require("./signup");

const person = (Username, UserStatus = "CONFIRMED", more = {}) => ({ Username, UserStatus, Enabled: true, Attributes: [{ Name: "email", Value: "ala@x.pl" }, { Name: "email_verified", Value: UserStatus === "UNCONFIRMED" ? "false" : "true" }], ...more });
const google = (attributes = {}) => ({ triggerSource: "PreSignUp_ExternalProvider", userPoolId: "pool", userName: "Google_123", request: { userAttributes: { email: "ala@x.pl", email_verified: "true", ...attributes } } });
const password = { triggerSource: "PreSignUp_SignUp", userPoolId: "pool", userName: "u1", request: { userAttributes: { email: "ala@x.pl" } } };

function pool(users, admins = []) {
  const sent = [];
  return { sent, links: () => sent.filter(([name]) => /Link/.test(name)), send: async ({ constructor, input }) => {
    sent.push([constructor.name, input]);
    if (/ListUsers/.test(constructor.name)) return { Users: users };
    if (/Groups/.test(constructor.name)) return { Groups: admins.includes(input.Username) ? [{ GroupName: "admin" }] : [] };
    return {};
  } };
}

describe("one account for one e-mail", () => {
  it("a new person from Google gets an account", async () => {
    const cognito = pool([]);
    const event = google();
    assert.equal(await beforeSignUp(event, cognito), event);
    assert.deepEqual(cognito.links(), []);
  });

  it("Google joins the confirmed account with a password, and no second account is made", async () => {
    const cognito = pool([person("u1")]);
    await assert.rejects(beforeSignUp(google(), cognito), /CGF_LINKED/);
    assert.deepEqual(cognito.links()[0][1], {
      UserPoolId: "pool",
      DestinationUser: { ProviderName: "Cognito", ProviderAttributeValue: "u1" },
      SourceUser: { ProviderName: "Google", ProviderAttributeName: "Cognito_Subject", ProviderAttributeValue: "123" },
    });
  });

  it("does not join an account that nobody confirmed", async () => {
    const forged = person("u1", "CONFIRMED", { Attributes: [{ Name: "email_verified", Value: "false" }] });
    for (const user of [person("u1", "UNCONFIRMED"), forged]) {
      const cognito = pool([user]);
      assert.ok(await beforeSignUp(google(), cognito));
      assert.deepEqual(cognito.links(), []);
    }
  });

  it("refuses the admin, a blocked account and an e-mail that Google does not confirm", async () => {
    const admin = pool([person("u1")], ["u1"]);
    await assert.rejects(beforeSignUp(google(), admin), /CGF_ADMIN/);
    const blocked = pool([person("u1", "CONFIRMED", { Enabled: false })]);
    await assert.rejects(beforeSignUp(google(), blocked), /CGF_BLOCKED/);
    for (const wrong of [{ email_verified: "false" }, { email_verified: undefined }, { email: "" }]) {
      const cognito = pool([person("u1")]);
      await assert.rejects(beforeSignUp(google(wrong), cognito), /CGF_UNVERIFIED/);
      assert.deepEqual(cognito.sent, []);
    }
    await assert.rejects(beforeSignUp({ ...google(), userName: "Facebook_1" }, pool([])), /CGF_UNVERIFIED/);
    for (const cognito of [admin, blocked]) assert.deepEqual(cognito.links(), []);
  });

  it("who came through Google does not get a second account with a password", async () => {
    await assert.rejects(beforeSignUp(password, pool([person("Google_123", "EXTERNAL_PROVIDER")])), /sign in with Google/);
    assert.equal(await beforeSignUp(password, pool([])), password);
    const byAdmin = { ...password, triggerSource: "PreSignUp_AdminCreateUser" };
    assert.equal(await beforeSignUp(byAdmin, pool([person("Google_123", "EXTERNAL_PROVIDER")])), byAdmin);
  });

  it("looks also for the address in small letters, and an address cannot change the question", async () => {
    const cognito = pool([]);
    await beforeSignUp(google({ email: "A\"b\\@X.pl" }), cognito);
    assert.deepEqual(cognito.sent.map(([, input]) => input.Filter), ["email = \"A\\\"b\\\\@X.pl\"", "email = \"a\\\"b\\\\@x.pl\""]);
  });
});
