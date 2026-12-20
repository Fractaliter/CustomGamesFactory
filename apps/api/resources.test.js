const { describe, it, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { handleResources } = require("./resources");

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
      if (name === "PutCommand") {
        items.set(keyOf(input.Item), { ...input.Item });
        return {};
      }
      if (name === "QueryCommand") {
        const pk = input.ExpressionAttributeValues[":pk"];
        const sk = input.ExpressionAttributeValues[":sk"];
        const matched = [...items.values()].filter((item) => item.pk === pk && String(item.sk).startsWith(sk));
        if (input.Select === "COUNT") return { Count: matched.length };
        return { Items: matched };
      }
      throw new Error("unexpected " + name);
    },
  };
}

function memoryS3() {
  const objects = new Map();
  return {
    objects,
    async send(command) {
      const name = command.constructor.name;
      const input = command.input;
      if (name === "HeadObjectCommand") {
        const object = objects.get(input.Key);
        if (!object) {
          const error = new Error("missing");
          error.name = "NotFound";
          throw error;
        }
        return { ContentLength: object.bytes.length, ContentType: object.contentType };
      }
      if (name === "GetObjectCommand") {
        const object = objects.get(input.Key);
        if (!object) {
          const error = new Error("missing");
          error.name = "NoSuchKey";
          throw error;
        }
        return {
          Body: {
            async transformToByteArray() {
              return object.bytes;
            },
          },
        };
      }
      throw new Error("unexpected " + name);
    },
  };
}

function reply(status, payload) {
  return { statusCode: status, payload };
}

async function call(ddb, s3, claims, method, path, body) {
  return handleResources(
    { requestContext: { http: { method } }, rawPath: path },
    ddb,
    "test",
    claims,
    body || {},
    reply,
    {
      s3,
      sign: async () => "https://uploads.example/put",
    },
  );
}

const alice = { sub: "alice" };
const bob = { sub: "bob" };
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);

describe("private resource uploads", () => {
  let ddb;
  let s3;

  beforeEach(() => {
    ddb = memoryDdb();
    s3 = memoryS3();
    process.env.UPLOADS_BUCKET = "uploads-test";
  });

  it("requires a signed-in owner", async () => {
    const result = await call(ddb, s3, null, "GET", "/api/resources");
    assert.equal(result.statusCode, 401);
  });

  it("lets the owner finish a 2D upload and hides it from anyone else", async () => {
    const created = await call(ddb, s3, alice, "POST", "/api/resources", {
      kind: "2d",
      fileName: "hero.png",
      bytes: png.length,
      name: "Bohater",
    });
    assert.equal(created.statusCode, 200);
    assert.equal(created.payload.uploadUrl, "https://uploads.example/put");
    const id = created.payload.resource.id;
    const stored = [...ddb.items.values()][0];
    s3.objects.set(stored.s3Key, { bytes: png, contentType: "image/png" });

    const done = await call(ddb, s3, alice, "POST", "/api/resources/" + id + "/complete");
    assert.equal(done.statusCode, 200);
    assert.equal(done.payload.resource.name, "Bohater");

    const listed = await call(ddb, s3, alice, "GET", "/api/resources");
    assert.equal(listed.payload.resources.length, 1);
    assert.equal(listed.payload.resources[0].id, id);
    assert.equal(listed.payload.resources[0].s3Key, undefined);

    const file = await call(ddb, s3, alice, "GET", "/api/resources/" + id + "/file");
    assert.equal(file.statusCode, 200);
    assert.equal(file.isBase64Encoded, true);
    assert.equal(Buffer.from(file.body, "base64").equals(png), true);

    await assert.rejects(() => call(ddb, s3, bob, "GET", "/api/resources/" + id), (error) => {
      assert.equal(error.status, 404);
      return true;
    });
    await assert.rejects(() => call(ddb, s3, bob, "GET", "/api/resources/" + id + "/file"), (error) => {
      assert.equal(error.status, 404);
      return true;
    });
    const bobList = await call(ddb, s3, bob, "GET", "/api/resources");
    assert.deepEqual(bobList.payload.resources, []);
  });

  it("accepts a GLB upload and rejects a mismatched file", async () => {
    const glb = Buffer.from("glTFxxxx");
    const fake = Buffer.from("XXXXXXXX");
    const created = await call(ddb, s3, alice, "POST", "/api/resources", {
      kind: "3d",
      fileName: "prop.glb",
      bytes: glb.length,
    });
    const id = created.payload.resource.id;
    const stored = [...ddb.items.values()].find((item) => item.id === id);
    s3.objects.set(stored.s3Key, { bytes: fake, contentType: "model/gltf-binary" });
    await assert.rejects(() => call(ddb, s3, alice, "POST", "/api/resources/" + id + "/complete"), (error) => {
      assert.equal(error.status, 400);
      return true;
    });
    s3.objects.set(stored.s3Key, { bytes: glb, contentType: "model/gltf-binary" });
    const done = await call(ddb, s3, alice, "POST", "/api/resources/" + id + "/complete");
    assert.equal(done.payload.resource.kind, "3d");
  });
});
