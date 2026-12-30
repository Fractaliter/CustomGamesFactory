"""Run the 3D model generator in AWS: job queue, worker function, permissions, routes. Safe to re-run.

  python infra/aws/provision-models.py            the worker itself; nothing on the site uses it yet
  python infra/aws/provision-models.py --connect  also lets the site API use it (/admin only) and adds the routes

The Tripo key is typed in /admin and lies in Secrets Manager. Only the worker may read it. Design: docs/modele-3d.md
"""
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("provision_agent", Path(__file__).parent / "provision-agent.py")
agent = importlib.util.module_from_spec(spec)
spec.loader.exec_module(agent)
aws, allow, put_policy = agent.aws, agent.allow, agent.put_policy
ACCOUNT, REGION, LOBBY, UPLOADS, TABLE_ARN = agent.ACCOUNT, agent.REGION, agent.LOBBY, agent.UPLOADS, agent.TABLE_ARN

NAME = "customgamesfactory-models"
DEAD = NAME + "-dead"
QUEUE_ARN = f"arn:aws:sqs:{REGION}:{ACCOUNT}:{NAME}"
QUEUE_URL = f"https://sqs.{REGION}.amazonaws.com/{ACCOUNT}/{NAME}"
FILES = f"arn:aws:s3:::{UPLOADS}/models/*"
TIMEOUT = 180
ROUTES = [
    "GET /api/models", "GET /api/admin/models", "POST /api/admin/models", "POST /api/admin/models/check",
    "GET /api/admin/models/{id}", "POST /api/admin/models/{id}/retry", "POST /api/admin/models/{id}/delete",
    "POST /api/admin/models/{id}/publish", "POST /api/admin/models/{id}/unpublish",
    "GET /api/admin/credits", "POST /api/admin/credits", "GET /api/admin/credits/{username}", "POST /api/admin/credits/{username}",
    "GET /api/my-models", "POST /api/my-models", "GET /api/my-models/{id}", "POST /api/my-models/{id}/retry", "POST /api/my-models/{id}/delete",
    "POST /api/admin/models/{id}/kind", "POST /api/admin/models/{id}/animate", "POST /api/my-models/{id}/kind",
]


def ensure_queues():
    def queue(name, attributes):
        if aws("sqs", "get-queue-url", "--queue-name", name, missing="NonExistentQueue") is None:
            aws("sqs", "create-queue", "--queue-name", name, "--attributes", json.dumps(attributes), "--tags", "project=customgamesfactory")
            print("queue created", name)
    queue(DEAD, {"MessageRetentionPeriod": "1209600", "SqsManagedSseEnabled": "true"})
    queue(NAME, {
        "VisibilityTimeout": str(TIMEOUT + 60), "MessageRetentionPeriod": "3600", "SqsManagedSseEnabled": "true",
        "RedrivePolicy": json.dumps({"deadLetterTargetArn": f"arn:aws:sqs:{REGION}:{ACCOUNT}:{DEAD}", "maxReceiveCount": 3}),
    })


def ensure_role():
    if aws("iam", "get-role", "--role-name", NAME, missing="NoSuchEntity") is None:
        trust = {"Version": "2012-10-17", "Statement": [{"Effect": "Allow", "Principal": {"Service": "lambda.amazonaws.com"}, "Action": "sts:AssumeRole"}]}
        aws("iam", "create-role", "--role-name", NAME, "--assume-role-policy-document", json.dumps(trust))
        print("role created")
        time.sleep(10)
    put_policy(NAME, "models", [
        allow(["logs:CreateLogStream", "logs:PutLogEvents"], f"arn:aws:logs:{REGION}:{ACCOUNT}:log-group:/aws/lambda/{NAME}:*"),
        allow(["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem"], TABLE_ARN, {"ForAllValues:StringLike": {"dynamodb:LeadingKeys": ["USER#*"]}}),
        allow(["secretsmanager:GetSecretValue"], f"arn:aws:secretsmanager:{REGION}:{ACCOUNT}:secret:customgamesfactory/tripo*"),
        allow(["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:GetQueueAttributes", "sqs:SendMessage"], QUEUE_ARN),
        # Tells the map agent that a model ordered for a map is ready.
        allow(["sqs:SendMessage"], agent.QUEUE_ARN),
        allow(["s3:PutObject"], FILES),
    ])
    return f"arn:aws:iam::{ACCOUNT}:role/{NAME}"


def build(work):
    for name in ("package.json", "package-lock.json"):
        shutil.copy(ROOT / "apps/api" / name, work)
    npm = "npm.cmd" if os.name == "nt" else "npm"
    subprocess.run([npm, "ci", "--omit=dev", "--silent"], cwd=work, check=True)
    # sharp has its own build for every system, and the function runs on Linux.
    looks = work / "model"
    looks.mkdir()
    for name in ("package.json", "package-lock.json", "index.js", "figure.js"):
        shutil.copy(ROOT / "apps/agent/model" / name, looks)
    subprocess.run([npm, "ci", "--omit=dev", "--silent", "--os=linux", "--cpu=x64", "--libc=glibc"], cwd=looks, check=True)
    files = {"index.js": ROOT / "apps/models/index.js", "worker.js": ROOT / "apps/models/worker.js", "api/models.js": ROOT / "apps/api/models.js", "api/credits.js": ROOT / "apps/api/credits.js"}
    for path in (work / "node_modules").rglob("*"):
        if path.is_file():
            files["node_modules/" + path.relative_to(work / "node_modules").as_posix()] = path
    for path in looks.rglob("*"):
        # npm also brings the build of sharp for another kind of Linux.
        if path.is_file() and "linuxmusl" not in path.as_posix():
            files["model/" + path.relative_to(looks).as_posix()] = path
    package = work / "models.zip"
    with zipfile.ZipFile(package, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, path in files.items():
            data = path.read_bytes()
            if name == "worker.js":
                data = data.replace(b'"../api/models"', b'"./api/models"')
            archive.writestr(name, data)
    print(f"package {package.stat().st_size / 1e6:.1f} MB")
    return package


def ensure_function(role_arn, package):
    env = json.dumps({"Variables": {"TABLE_NAME": LOBBY, "UPLOADS_BUCKET": UPLOADS, "MODELS_QUEUE_URL": QUEUE_URL, "AGENT_QUEUE_URL": agent.QUEUE_URL}})
    group = "/aws/lambda/" + NAME
    aws("logs", "create-log-group", "--log-group-name", group, missing="ResourceAlreadyExists")
    aws("logs", "put-retention-policy", "--log-group-name", group, "--retention-in-days", "30")
    settings = ["--role", role_arn, "--handler", "index.handler", "--runtime", "nodejs22.x", "--timeout", str(TIMEOUT), "--memory-size", "1536", "--environment", env]
    if aws("lambda", "get-function", "--function-name", NAME, missing="ResourceNotFoundException") is None:
        aws("lambda", "create-function", "--function-name", NAME, "--zip-file", f"fileb://{package}", *settings, "--tags", "project=customgamesfactory")
        aws("lambda", "wait", "function-active", "--function-name", NAME)
    else:
        aws("lambda", "update-function-code", "--function-name", NAME, "--zip-file", f"fileb://{package}")
        aws("lambda", "wait", "function-updated", "--function-name", NAME)
        aws("lambda", "update-function-configuration", "--function-name", NAME, *settings)
        aws("lambda", "wait", "function-updated", "--function-name", NAME)
    print("function ready")
    # The account may run 1000 functions at once since the end of 2026. This keeps the bill and the load on others small.
    scaling = "MaximumConcurrency=5"
    links = aws("lambda", "list-event-source-mappings", "--function-name", NAME)["EventSourceMappings"]
    if links:
        aws("lambda", "update-event-source-mapping", "--uuid", links[0]["UUID"], "--scaling-config", scaling)
    else:
        aws("lambda", "create-event-source-mapping", "--function-name", NAME, "--event-source-arn", QUEUE_ARN,
            "--batch-size", "1", "--scaling-config", scaling)
        print("queue connected")


def connect():
    put_policy(agent.LOBBY_ROLE, "models", [
        allow(["sqs:SendMessage"], QUEUE_ARN),
        allow(["s3:GetObject", "s3:DeleteObject"], FILES),
    ])
    # The browser reads a model straight from the bucket, by a link valid for 15 minutes.
    rules = aws("s3api", "get-bucket-cors", "--bucket", UPLOADS)["CORSRules"]
    if not any("GET" in rule["AllowedMethods"] for rule in rules):
        rules[0]["AllowedMethods"].append("GET")
        aws("s3api", "put-bucket-cors", "--bucket", UPLOADS, "--cors-configuration", json.dumps({"CORSRules": rules}))
        print("bucket opened for signed links")
    current = aws("lambda", "get-function-configuration", "--function-name", LOBBY).get("Environment", {}).get("Variables", {})
    aws("lambda", "update-function-configuration", "--function-name", LOBBY,
        "--environment", json.dumps({"Variables": {**current, "MODELS_QUEUE_URL": QUEUE_URL}}))
    aws("lambda", "wait", "function-updated", "--function-name", LOBBY)
    api = json.loads((Path(__file__).parent / "lobby-state.json").read_text(encoding="utf-8"))["apiId"]
    present = {item["RouteKey"]: item for item in aws("apigatewayv2", "get-routes", "--api-id", api)["Items"]}
    pattern = present["GET /api/resources"]
    for route in ROUTES:
        if route not in present:
            aws("apigatewayv2", "create-route", "--api-id", api, "--route-key", route, "--target", pattern["Target"],
                "--authorization-type", "JWT", "--authorizer-id", pattern["AuthorizerId"])
            print("route", route)
    print("site connected")


def main():
    options = set(sys.argv[1:])
    if options - {"--connect"}:
        sys.exit(__doc__)
    ensure_queues()
    role_arn = ensure_role()
    with tempfile.TemporaryDirectory() as folder:
        ensure_function(role_arn, build(Path(folder)))
    if options:
        connect()


if __name__ == "__main__":
    main()
