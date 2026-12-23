// Pretend AWS for tests and the local site: table, bucket and key encryption. Only what apps/api/my-maps.js and the worker use.
const crypto = require("crypto");

function named(name, message) {
  const error = new Error(message || name);
  error.name = name;
  return error;
}

// Understands: attribute_exists(a), attribute_not_exists(a), a = :v, a < :v, joined with AND and OR.
function holds(expression, item, names, values) {
  const read = (word) => (word.startsWith(":") ? values[word] : (item || {})[word.startsWith("#") ? names[word] : word]);
  const one = (text) => {
    const call = text.match(/^attribute_(not_)?exists\(([\w#]+)\)$/);
    if (call) return (read(call[2]) === undefined) === Boolean(call[1]);
    const compare = text.match(/^([\w#:]+) (=|<) ([\w#:]+)$/);
    if (!compare) throw new Error("fakes: " + text);
    const [left, right] = [read(compare[1]), read(compare[3])];
    if (left === undefined || right === undefined) return false;
    return compare[2] === "=" ? left === right : left < right;
  };
  const any = (text) => text.split(" OR ").some((part) => part.split(" AND ").every((item) => one(item.trim())));
  const inner = expression.match(/^(.*) AND \((.* OR .*)\)$/);
  return inner ? any(inner[1]) && any(inner[2]) : any(expression);
}

function fakeDdb(items = new Map()) {
  const keyOf = (key) => key.pk + "\t" + key.sk;
  return {
    items,
    async send(command) {
      const { input } = command;
      switch (command.constructor.name) {
        case "GetCommand":
          return { Item: structuredClone(items.get(keyOf(input.Key))) };
        case "PutCommand":
          if (input.ConditionExpression
            && !holds(input.ConditionExpression, items.get(keyOf(input.Item)), input.ExpressionAttributeNames || {}, input.ExpressionAttributeValues || {})) {
            throw named("ConditionalCheckFailedException");
          }
          items.set(keyOf(input.Item), JSON.parse(JSON.stringify(input.Item)));
          return {};
        case "DeleteCommand":
          items.delete(keyOf(input.Key));
          return {};
        case "QueryCommand": {
          const values = input.ExpressionAttributeValues;
          return { Items: [...items.values()].filter((item) => item.pk === values[":pk"] && item.sk.startsWith(values[":sk"])).map((item) => structuredClone(item)) };
        }
        default:
          throw new Error("fakes: " + command.constructor.name);
      }
    },
  };
}

function fakeS3(objects = new Map()) {
  return {
    objects,
    async send(command) {
      const { input } = command;
      switch (command.constructor.name) {
        case "GetObjectCommand": {
          const bytes = objects.get(input.Key);
          if (!bytes) throw named("NoSuchKey");
          return { Body: { transformToByteArray: async () => bytes } };
        }
        case "PutObjectCommand":
          objects.set(input.Key, Buffer.from(input.Body));
          return {};
        case "CopyObjectCommand": {
          // One map holds every bucket, so a copy gets the name of its bucket in front.
          const from = decodeURIComponent(input.CopySource.slice(input.CopySource.indexOf("/") + 1));
          objects.set(input.Bucket + ":" + input.Key, objects.get(from));
          return {};
        }
        case "DeleteObjectCommand":
          objects.delete(input.Key);
          return {};
        case "ListObjectsV2Command":
          return { Contents: [...objects.keys()].filter((key) => key.startsWith(input.Prefix)).slice(0, 1000).map((Key) => ({ Key })) };
        default:
          throw new Error("fakes: " + command.constructor.name);
      }
    },
  };
}

// Like KMS, it opens a cipher only with the same encryption context. The secret lives as long as the process.
function fakeKms() {
  const secret = crypto.randomBytes(32);
  const bound = (input) => Buffer.from(JSON.stringify(input.EncryptionContext || {}));
  return {
    async send(command) {
      const { input } = command;
      if (command.constructor.name === "EncryptCommand") {
        const iv = crypto.randomBytes(12);
        const cipher = crypto.createCipheriv("aes-256-gcm", secret, iv).setAAD(bound(input));
        const body = Buffer.concat([cipher.update(input.Plaintext), cipher.final()]);
        return { CiphertextBlob: Buffer.concat([iv, cipher.getAuthTag(), body]) };
      }
      if (command.constructor.name === "DecryptCommand") {
        const blob = Buffer.from(input.CiphertextBlob);
        try {
          const opened = crypto.createDecipheriv("aes-256-gcm", secret, blob.subarray(0, 12)).setAAD(bound(input)).setAuthTag(blob.subarray(12, 28));
          return { Plaintext: Buffer.concat([opened.update(blob.subarray(28)), opened.final()]) };
        } catch {
          throw named("InvalidCiphertextException");
        }
      }
      throw new Error("fakes: " + command.constructor.name);
    },
  };
}

module.exports = { fakeDdb, fakeKms, fakeS3 };
