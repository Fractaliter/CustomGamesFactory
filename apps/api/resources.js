const crypto = require("crypto");
const { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand, DeleteObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { DeleteCommand, GetCommand, PutCommand, QueryCommand } = require("@aws-sdk/lib-dynamodb");

const MAX_BYTES = 4 * 1024 * 1024;
const MAX_ITEMS = 30;
const UPLOAD_TTL_SEC = 120;
const KINDS = {
  "2d": {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
  },
  "3d": {
    ".glb": "model/gltf-binary",
    ".gltf": "model/gltf+json",
  },
};

const defaultS3 = new S3Client({ requestChecksumCalculation: "WHEN_REQUIRED" });

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function bucketName() {
  const bucket = process.env.UPLOADS_BUCKET || "";
  if (!bucket) fail(500, "Magazyn uploadów nie jest skonfigurowany.");
  return bucket;
}

function extOf(fileName) {
  const match = String(fileName || "").toLowerCase().match(/(\.[a-z0-9]+)$/);
  return match ? match[1] : "";
}

function readKind(kind, fileName) {
  const wanted = String(kind || "");
  if (wanted !== "2d" && wanted !== "3d") fail(400, "Zasób ma być 2D albo 3D.");
  const ext = extOf(fileName);
  const contentType = KINDS[wanted][ext];
  if (!contentType) {
    fail(400, wanted === "2d"
      ? "Obraz 2D: PNG, JPEG, WebP albo GIF."
      : "Model 3D: GLB albo glTF.");
  }
  return { kind: wanted, ext, contentType };
}

function readName(raw, fileName) {
  const name = String(raw || "").trim().slice(0, 48);
  if (name) return name;
  const base = String(fileName || "").replace(/\.[^.]+$/, "").trim().slice(0, 48);
  return base || "Zasób";
}

function readBytes(raw) {
  const bytes = Number(raw);
  if (!Number.isInteger(bytes) || bytes < 1) fail(400, "Podaj rozmiar pliku.");
  if (bytes > MAX_BYTES) fail(400, "Plik może mieć najwyżej 4 MB.");
  return bytes;
}

function publicResource(item) {
  return {
    id: item.id,
    name: item.name,
    kind: item.kind,
    fileName: item.fileName,
    contentType: item.contentType,
    bytes: item.bytes,
    createdAt: item.createdAt,
  };
}

function objectKey(sub, id) {
  return "resources/" + sub + "/" + id;
}

async function getItem(ddb, table, pk, sk) {
  const result = await ddb.send(new GetCommand({ TableName: table, Key: { pk, sk } }));
  return result.Item || null;
}

async function listOwned(ddb, table, sub) {
  const result = await ddb.send(new QueryCommand({
    TableName: table,
    KeyConditionExpression: "pk = :pk AND begins_with(sk, :sk)",
    ExpressionAttributeValues: { ":pk": "USER#" + sub, ":sk": "RES#" },
  }));
  return (result.Items || [])
    .filter((item) => item.status === "ready")
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

async function countOwned(ddb, table, sub) {
  const result = await ddb.send(new QueryCommand({
    TableName: table,
    KeyConditionExpression: "pk = :pk AND begins_with(sk, :sk)",
    ExpressionAttributeValues: { ":pk": "USER#" + sub, ":sk": "RES#" },
    Select: "COUNT",
  }));
  return result.Count || 0;
}

async function readOwned(ddb, table, sub, id) {
  const item = await getItem(ddb, table, "USER#" + sub, "RES#" + id);
  if (!item || item.ownerSub !== sub) fail(404, "Nie ma tego zasobu.");
  return item;
}

function looksLike(kind, contentType, bytes) {
  if (!bytes || !bytes.length) return false;
  if (kind === "3d" && contentType === "model/gltf-binary") {
    return bytes.slice(0, 4).toString("utf8") === "glTF";
  }
  if (kind === "3d") {
    const text = bytes.slice(0, 64).toString("utf8").trim();
    return text.startsWith("{");
  }
  if (contentType === "image/png") return bytes[0] === 0x89 && bytes[1] === 0x50;
  if (contentType === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8;
  if (contentType === "image/gif") return bytes.slice(0, 3).toString("utf8") === "GIF";
  if (contentType === "image/webp") {
    return bytes.slice(0, 4).toString("utf8") === "RIFF" && bytes.slice(8, 12).toString("utf8") === "WEBP";
  }
  return false;
}

async function createUpload(ddb, table, claims, body, s3, sign) {
  const fileName = String(body.fileName || "").trim().slice(0, 80);
  if (!fileName) fail(400, "Podaj nazwę pliku.");
  const typed = readKind(body.kind, fileName);
  const bytes = readBytes(body.bytes);
  if ((await countOwned(ddb, table, claims.sub)) >= MAX_ITEMS) {
    fail(400, "Możesz mieć najwyżej 30 własnych zasobów.");
  }
  const id = "r-" + Date.now().toString(36) + "-" + crypto.randomBytes(4).toString("hex");
  const item = {
    pk: "USER#" + claims.sub,
    sk: "RES#" + id,
    id,
    ownerSub: claims.sub,
    name: readName(body.name, fileName),
    kind: typed.kind,
    fileName,
    contentType: typed.contentType,
    bytes,
    status: "pending",
    s3Key: objectKey(claims.sub, id),
    createdAt: Date.now(),
  };
  await ddb.send(new PutCommand({ TableName: table, Item: item }));
  const uploadUrl = await sign(s3, new PutObjectCommand({
    Bucket: bucketName(),
    Key: item.s3Key,
    ContentType: item.contentType,
    ContentLength: item.bytes,
    // Signed together with the address, so it takes only a file of this size and kind.
  }), { expiresIn: UPLOAD_TTL_SEC, signableHeaders: new Set(["host", "content-length", "content-type"]) });
  return {
    resource: publicResource(item),
    uploadUrl,
    headers: {
      "content-type": item.contentType,
    },
  };
}

async function completeUpload(ddb, table, claims, id, s3) {
  const item = await readOwned(ddb, table, claims.sub, id);
  let head;
  try {
    head = await s3.send(new HeadObjectCommand({ Bucket: bucketName(), Key: item.s3Key }));
  } catch {
    fail(400, "Plik jeszcze nie dotarł do magazynu.");
  }
  const size = Number(head.ContentLength || 0);
  if (size !== item.bytes) fail(400, "Rozmiar wgranego pliku się nie zgadza.");
  const object = await s3.send(new GetObjectCommand({ Bucket: bucketName(), Key: item.s3Key }));
  const bytes = Buffer.from(await object.Body.transformToByteArray());
  if (!looksLike(item.kind, item.contentType, bytes)) fail(400, "Plik nie jest zapowiedzianym zasobem 2D albo 3D.");
  item.status = "ready";
  item.bytes = size;
  await ddb.send(new PutCommand({ TableName: table, Item: item }));
  return { resource: publicResource(item) };
}

async function readFile(ddb, table, claims, id, s3) {
  const item = await readOwned(ddb, table, claims.sub, id);
  if (item.status !== "ready") fail(404, "Nie ma tego zasobu.");
  const object = await s3.send(new GetObjectCommand({ Bucket: bucketName(), Key: item.s3Key }));
  const bytes = Buffer.from(await object.Body.transformToByteArray());
  return {
    statusCode: 200,
    headers: {
      "content-type": item.contentType,
      "cache-control": "no-store",
      "content-disposition": "inline; filename=\"" + item.fileName.replace(/"/g, "") + "\"",
    },
    isBase64Encoded: true,
    body: bytes.toString("base64"),
  };
}

// The end of an account: also files that were announced and maybe never came.
async function releaseResources(ddb, table, sub, s3) {
  let from;
  do {
    const page = await ddb.send(new QueryCommand({
      TableName: table,
      KeyConditionExpression: "pk = :pk AND begins_with(sk, :sk)",
      ExpressionAttributeValues: { ":pk": "USER#" + sub, ":sk": "RES#" },
      ExclusiveStartKey: from,
    }));
    for (const item of page.Items || []) {
      await (s3 || defaultS3).send(new DeleteObjectCommand({ Bucket: bucketName(), Key: item.s3Key }));
      await ddb.send(new DeleteCommand({ TableName: table, Key: { pk: item.pk, sk: item.sk } }));
    }
    from = page.LastEvaluatedKey;
  } while (from);
}

async function handleResources(event, ddb, table, claims, body, reply, deps) {
  const method = event.requestContext?.http?.method || "GET";
  const path = (event.rawPath || "/").replace(/\/+$/, "") || "/";
  if (!path.startsWith("/api/resources")) return null;
  if (!claims || !claims.sub) return reply(401, { error: "Wymagane logowanie." });

  const s3 = (deps && deps.s3) || defaultS3;
  const sign = (deps && deps.sign) || getSignedUrl;

  if (method === "GET" && path === "/api/resources") {
    const items = await listOwned(ddb, table, claims.sub);
    return reply(200, { resources: items.map(publicResource) });
  }
  if (method === "POST" && path === "/api/resources") {
    return reply(200, await createUpload(ddb, table, claims, body, s3, sign));
  }

  const fileMatch = path.match(/^\/api\/resources\/([^/]+)\/file$/);
  if (method === "GET" && fileMatch) {
    return readFile(ddb, table, claims, decodeURIComponent(fileMatch[1]), s3);
  }
  const completeMatch = path.match(/^\/api\/resources\/([^/]+)\/complete$/);
  if (method === "POST" && completeMatch) {
    return reply(200, await completeUpload(ddb, table, claims, decodeURIComponent(completeMatch[1]), s3));
  }
  const oneMatch = path.match(/^\/api\/resources\/([^/]+)$/);
  if (method === "GET" && oneMatch) {
    const item = await readOwned(ddb, table, claims.sub, decodeURIComponent(oneMatch[1]));
    if (item.status !== "ready") fail(404, "Nie ma tego zasobu.");
    return reply(200, { resource: publicResource(item) });
  }
  fail(400, "Nieznana ścieżka.");
}

module.exports = {
  MAX_BYTES,
  handleResources,
  looksLike,
  publicResource,
  readKind,
  releaseResources,
};
