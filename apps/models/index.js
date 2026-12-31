// Lambda customgamesfactory-models: takes jobs from the queue. Deployed with infra/aws/provision-models.py.
const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const { DynamoDBDocumentClient } = require("@aws-sdk/lib-dynamodb");
const { S3Client } = require("@aws-sdk/client-s3");
const { SQSClient, SendMessageCommand } = require("@aws-sdk/client-sqs");
const { SecretsManagerClient, GetSecretValueCommand } = require("@aws-sdk/client-secrets-manager");
const { handleJob } = require("./worker");
const { prepareFigure } = require("./model/figure");

const sqs = new SQSClient({});
const secrets = new SecretsManagerClient({});
const deps = {
  ddb: DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } }),
  table: process.env.TABLE_NAME,
  bucket: process.env.UPLOADS_BUCKET,
  s3: new S3Client({}),
  // Read every time, so a key replaced in the panel works at once.
  async key() {
    try {
      return ((await secrets.send(new GetSecretValueCommand({ SecretId: "customgamesfactory/tripo" }))).SecretString || "").trim();
    } catch (error) {
      if (error.name === "ResourceNotFoundException") return "";
      throw error;
    }
  },
  queue: (job, seconds) => sqs.send(new SendMessageCommand({
    QueueUrl: process.env.MODELS_QUEUE_URL, MessageBody: JSON.stringify(job), DelaySeconds: seconds,
  })),
  dress: async (job) => {
    if (process.env.AGENT_QUEUE_URL) await sqs.send(new SendMessageCommand({ QueueUrl: process.env.AGENT_QUEUE_URL, MessageBody: JSON.stringify(job) }));
  },
  figure: prepareFigure,
  log: (text) => console.log(text),
};

exports.handler = async (event) => {
  for (const record of event.Records) await handleJob(JSON.parse(record.body), deps);
};
