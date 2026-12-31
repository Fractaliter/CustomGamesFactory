"""Run the map agent in AWS: key encryption, job queue, agent function. Safe to re-run.

  python infra/aws/provision-agent.py            the agent itself; nothing on the site uses it yet
  python infra/aws/provision-agent.py --connect  also lets the site API use it (group admin only)
  python infra/aws/provision-agent.py --open     the same for every player

Needs .NET SDK 9 and the CGFClient repo (CGF_CLIENT or a sibling folder). Costs: docs/koszty-aws.md.
"""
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
ACCOUNT = "000475613569"
REGION = "eu-central-1"
NAME = "customgamesfactory-agent"
DEAD = NAME + "-dead"
ALIAS = "alias/" + NAME
LOBBY = "customgamesfactory-lobby"
LOBBY_ROLE = "customgamesfactory-lobby-lambda"
UPLOADS = f"customgamesfactory-uploads-{ACCOUNT}"
PACKS = f"customgamesfactory-packs-{ACCOUNT}"
TABLE_ARN = f"arn:aws:dynamodb:{REGION}:{ACCOUNT}:table/{LOBBY}"
QUEUE_ARN = f"arn:aws:sqs:{REGION}:{ACCOUNT}:{NAME}"
QUEUE_URL = f"https://sqs.{REGION}.amazonaws.com/{ACCOUNT}/{NAME}"
FUNCTION_ARN = f"arn:aws:lambda:{REGION}:{ACCOUNT}:function:{NAME}"
TIMEOUT = 900
ROUTES = [
    "GET /api/agent/key", "POST /api/agent/key", "POST /api/agent/key/delete",
    "GET /api/my-maps", "POST /api/my-maps", "GET /api/my-maps/{id}",
    "GET /api/my-maps/{id}/preview", "POST /api/my-maps/{id}/messages", "POST /api/my-maps/{id}/delete",
    "POST /api/my-maps/{id}/test", "POST /api/my-maps/{id}/played", "POST /api/my-maps/{id}/publish", "POST /api/my-maps/{id}/unpublish",
]


def aws(*args, missing=None):
    """Runs a command. When the error names `missing`, returns None instead of stopping."""
    done = subprocess.run(["aws", *args, "--region", REGION, "--output", "json"], capture_output=True, text=True, encoding="utf-8")
    if done.returncode == 0:
        return json.loads(done.stdout) if done.stdout.strip() else {}
    if missing and missing in done.stderr:
        return None
    sys.exit(done.stderr.strip())


def allow(actions, resources, condition=None):
    statement = {"Effect": "Allow", "Action": actions, "Resource": resources}
    if condition:
        statement["Condition"] = condition
    return statement


def put_policy(role, name, statements):
    aws("iam", "put-role-policy", "--role-name", role, "--policy-name", name,
        "--policy-document", json.dumps({"Version": "2012-10-17", "Statement": statements}))


def drafts(actions):
    return [
        allow(actions, f"arn:aws:s3:::{UPLOADS}/drafts/*"),
        allow(["s3:ListBucket"], f"arn:aws:s3:::{UPLOADS}", {"StringLike": {"s3:prefix": "drafts/*"}}),
    ]


def ensure_key():
    found = aws("kms", "describe-key", "--key-id", ALIAS, missing="NotFoundException")
    if found:
        return found["KeyMetadata"]["Arn"]
    key = aws("kms", "create-key", "--description", "CGF: API keys of players for the map agent",
              "--tags", "TagKey=project,TagValue=customgamesfactory")["KeyMetadata"]
    aws("kms", "create-alias", "--alias-name", ALIAS, "--target-key-id", key["KeyId"])
    print("kms key created")
    return key["Arn"]


def ensure_queues():
    def queue(name, attributes):
        if aws("sqs", "get-queue-url", "--queue-name", name, missing="NonExistentQueue") is None:
            aws("sqs", "create-queue", "--queue-name", name, "--attributes", json.dumps(attributes), "--tags", "project=customgamesfactory")
            print("queue created", name)
    queue(DEAD, {"MessageRetentionPeriod": "1209600", "SqsManagedSseEnabled": "true"})
    # A job delivered again does not ask the model again: the worker marks every step it has taken.
    queue(NAME, {
        "VisibilityTimeout": str(TIMEOUT + 60), "MessageRetentionPeriod": "3600", "SqsManagedSseEnabled": "true",
        "RedrivePolicy": json.dumps({"deadLetterTargetArn": f"arn:aws:sqs:{REGION}:{ACCOUNT}:{DEAD}", "maxReceiveCount": 3}),
    })


def ensure_agent_role(key_arn):
    if aws("iam", "get-role", "--role-name", NAME, missing="NoSuchEntity") is None:
        trust = {"Version": "2012-10-17", "Statement": [{"Effect": "Allow", "Principal": {"Service": "lambda.amazonaws.com"}, "Action": "sts:AssumeRole"}]}
        aws("iam", "create-role", "--role-name", NAME, "--assume-role-policy-document", json.dumps(trust))
        print("role created")
        time.sleep(10)
    put_policy(NAME, "agent", [
        allow(["logs:CreateLogStream", "logs:PutLogEvents"], f"arn:aws:logs:{REGION}:{ACCOUNT}:log-group:/aws/lambda/{NAME}:*"),
        allow(["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:DeleteItem"], TABLE_ARN,
              {"ForAllValues:StringLike": {"dynamodb:LeadingKeys": ["USER#*"]}}),
        allow(["kms:Decrypt"], key_arn),
        allow(["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:GetQueueAttributes", "sqs:SendMessage"], QUEUE_ARN),
        *drafts(["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]),
        # The player's own models for buildings and towers, only to read. The record of the map says which ones.
        allow(["s3:GetObject"], [f"arn:aws:s3:::{UPLOADS}/models/*", f"arn:aws:s3:::{UPLOADS}/resources/*"]),
        # Without this S3 answers "access denied" about a file that is gone.
        allow(["s3:ListBucket"], f"arn:aws:s3:::{UPLOADS}", {"StringLike": {"s3:prefix": ["models/*", "resources/*"]}}),
    ])
    return f"arn:aws:iam::{ACCOUNT}:role/{NAME}"


def client_folder():
    near = ROOT.parent / "CGFClient"
    for place in (os.environ.get("CGF_CLIENT"), near / "headless-sim", near / "CGFClient", near):
        if place and (Path(place) / "tools/sim/CgfSim.csproj").exists():
            return Path(place)
    sys.exit("CGFClient with tools/sim/CgfSim.csproj not found, set CGF_CLIENT")


def build(work):
    client = client_folder()
    print("building from", client)
    subprocess.run(["dotnet", "publish", str(client / "tools/sim/CgfSim.csproj"), "-c", "Release", "-r", "linux-x64", "--self-contained",
                    "-p:PublishSingleFile=true", "-p:DebugType=none", "-nologo", "-v", "q", "-o", str(work / "sim"),
                    f"-p:BaseIntermediateOutputPath={(work / 'obj').as_posix()}/"], check=True, stdout=subprocess.DEVNULL)
    # Clean packages: only those the lock file names.
    shutil.copy(ROOT / "apps/api/package.json", work)
    shutil.copy(ROOT / "apps/api/package-lock.json", work)
    subprocess.run(["npm.cmd" if os.name == "nt" else "npm", "ci", "--omit=dev", "--silent"], cwd=work, check=True)
    # sharp has its own build for every system, and the function runs on Linux.
    looks = work / "model"
    looks.mkdir()
    for name in ("package.json", "package-lock.json", "index.js"):
        shutil.copy(ROOT / "apps/agent/model" / name, looks)
    subprocess.run(["npm.cmd" if os.name == "nt" else "npm", "ci", "--omit=dev", "--silent", "--os=linux", "--cpu=x64", "--libc=glibc"], cwd=looks, check=True)
    files = {"index.js": ROOT / "apps/agent/index.js", "worker.js": ROOT / "apps/agent/worker.js", "api/my-maps.js": ROOT / "apps/api/my-maps.js",
             "api/models.js": ROOT / "apps/api/models.js", "api/credits.js": ROOT / "apps/api/credits.js"}
    packs = client / "Assets/StreamingAssets/Packs"
    # The engine of map scripts lies next to the program.
    files["libcgf_luau.so"] = client / "Assets/Plugins/CgfLuau/Linux/libcgf_luau.so"
    for folder, target in ((packs / "tower-defense", "packs/tower-defense"), (packs / "siege", "packs/siege"),
                           *((packs / name, f"packs/{name}") for name in ("rts", "castle-fight", *(f"{mode}-{size}" for mode in ("rts", "tower-defense", "two-camps") for size in ("2v2", "4v4")))), (work / "node_modules", "node_modules"), (looks, "model")):
        for path in folder.rglob("*"):
            # npm also brings the build of sharp for another kind of Linux.
            if path.is_file() and path.suffix != ".meta" and "linuxmusl" not in path.as_posix():
                files[f"{target}/{path.relative_to(folder).as_posix()}"] = path
    # Of the MOBA only the models that the siege does not have.
    files["packs/moba/catalog.json"] = packs / "moba/catalog.json"
    for path in (packs / "moba/models").glob("*.glb"):
        if not (packs / "siege/models" / path.name).exists():
            files[f"packs/moba/models/{path.name}"] = path
    package = work / "agent.zip"
    with zipfile.ZipFile(package, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, path in files.items():
            data = path.read_bytes()
            if name == "worker.js":
                data = data.replace(b'"../api/', b'"./api/')
            archive.writestr(name, data)
        program = zipfile.ZipInfo("cgf-sim", (2026, 1, 1, 0, 0, 0))
        program.create_system = 3
        program.external_attr = 0o100755 << 16
        program.compress_type = zipfile.ZIP_DEFLATED
        archive.writestr(program, (work / "sim/cgf-sim").read_bytes())
    print(f"package {package.stat().st_size / 1e6:.1f} MB")
    return package


def ensure_function(role_arn, package):
    # Lambda takes at most 50 MB in a request, and the models of the games make the package larger. It goes through a private bucket for a moment.
    code = "deploy/agent.zip"
    print("sending the package")
    aws("s3api", "put-object", "--bucket", UPLOADS, "--key", code, "--body", str(package))
    try:
        put_function(role_arn, ["--s3-bucket", UPLOADS, "--s3-key", code])
    finally:
        aws("s3api", "delete-object", "--bucket", UPLOADS, "--key", code)


def put_function(role_arn, code):
    env = json.dumps({"Variables": {"TABLE_NAME": LOBBY, "UPLOADS_BUCKET": UPLOADS, "AGENT_QUEUE_URL": QUEUE_URL}})
    group = "/aws/lambda/" + NAME
    aws("logs", "create-log-group", "--log-group-name", group, missing="ResourceAlreadyExists")
    aws("logs", "put-retention-policy", "--log-group-name", group, "--retention-in-days", "30")
    # 1769 MB is one whole processor, which the bot matches need.
    settings = ["--role", role_arn, "--handler", "index.handler", "--runtime", "nodejs22.x", "--timeout", str(TIMEOUT), "--memory-size", "1769", "--environment", env]
    if aws("lambda", "get-function", "--function-name", NAME, missing="ResourceNotFoundException") is None:
        aws("lambda", "create-function", "--function-name", NAME, "--code", f"S3Bucket={code[1]},S3Key={code[3]}", *settings, "--tags", "project=customgamesfactory")
        aws("lambda", "wait", "function-active", "--function-name", NAME)
    else:
        aws("lambda", "update-function-code", "--function-name", NAME, *code)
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


def connect(key_arn, groups):
    put_policy(LOBBY_ROLE, "agent", [
        allow(["kms:Encrypt"], key_arn),
        allow(["sqs:SendMessage"], QUEUE_ARN),
        *drafts(["s3:GetObject", "s3:DeleteObject"]),
        allow(["s3:PutObject"], f"arn:aws:s3:::{PACKS}/*"),
    ])
    current = aws("lambda", "get-function-configuration", "--function-name", LOBBY).get("Environment", {}).get("Variables", {})
    variables = {**current, "AGENT_KMS_KEY": key_arn, "AGENT_QUEUE_URL": QUEUE_URL, "AGENT_GROUPS": groups, "PACKS_BUCKET": PACKS}
    aws("lambda", "update-function-configuration", "--function-name", LOBBY, "--environment", json.dumps({"Variables": variables}))
    aws("lambda", "wait", "function-updated", "--function-name", LOBBY)
    api = json.loads((Path(__file__).parent / "lobby-state.json").read_text(encoding="utf-8"))["apiId"]
    # The same target and login check as the private resources have.
    present = {item["RouteKey"]: item for item in aws("apigatewayv2", "get-routes", "--api-id", api)["Items"]}
    pattern = present["GET /api/resources"]
    for route in ROUTES:
        if route not in present:
            aws("apigatewayv2", "create-route", "--api-id", api, "--route-key", route, "--target", pattern["Target"],
                "--authorization-type", "JWT", "--authorizer-id", pattern["AuthorizerId"])
            print("route", route)
    print("site connected for", groups or "everyone")


def main():
    options = set(sys.argv[1:])
    if options - {"--connect", "--open"}:
        sys.exit(__doc__)
    key_arn = ensure_key()
    ensure_queues()
    role_arn = ensure_agent_role(key_arn)
    with tempfile.TemporaryDirectory() as folder:
        ensure_function(role_arn, build(Path(folder)))
    if options:
        connect(key_arn, "" if "--open" in options else "admin")


if __name__ == "__main__":
    main()
