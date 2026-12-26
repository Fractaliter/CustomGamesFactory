// Lambda customgamesfactory-agent: takes jobs from the queue. Deployed with infra/aws/provision-agent.py.
const path = require("path");
const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const { DynamoDBDocumentClient } = require("@aws-sdk/lib-dynamodb");
const { S3Client } = require("@aws-sdk/client-s3");
const { KMSClient } = require("@aws-sdk/client-kms");
const { SQSClient, SendMessageCommand } = require("@aws-sdk/client-sqs");
const { PACKS_URL, handleJob, runHow, runSim } = require("./worker");

const ROOT = process.env.LAMBDA_TASK_ROOT || __dirname;
const sqs = new SQSClient({});
const REPORTS_URL = process.env.CGF_REPORTS_URL || "https://customgamesfactory.com/api/errors";
// The worker logs only what went wrong. Lambda stops the program right after the answer, so the reports are awaited.
let reports = [];
function tell(error) {
  reports.push(fetch(REPORTS_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ from: "agent", type: error.name || "Agent", message: String(error.message || error).slice(0, 1000), stack: error.stack || "" }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => {}));
}

const deps = {
  ddb: DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } }),
  table: process.env.TABLE_NAME,
  bucket: process.env.UPLOADS_BUCKET,
  s3: new S3Client({}),
  kms: new KMSClient({}),
  queue: (job, seconds) => sqs.send(new SendMessageCommand({ QueueUrl: process.env.AGENT_QUEUE_URL, MessageBody: JSON.stringify(job), DelaySeconds: seconds || 0 })),
  run: (folder, item, key) => runSim([path.join(ROOT, "cgf-sim")], path.join(ROOT, "packs"), folder, item, key),
  how: (folder, item, key) => runHow([path.join(ROOT, "cgf-sim")], folder, item, key),
  pack: async (hash, name) => {
    const response = await fetch(PACKS_URL + "/" + hash + "/" + name);
    if (!response.ok) throw new Error("pack " + response.status);
    return Buffer.from(await response.arrayBuffer());
  },
  log: (text) => {
    console.log(text);
    tell(text);
  },
};

exports.handler = async (event) => {
  reports = [];
  try {
    for (const record of event.Records) await handleJob(JSON.parse(record.body), deps);
  } catch (error) {
    tell(error);
    throw error;
  } finally {
    await Promise.all(reports);
  }
};
