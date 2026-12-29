"""Create the lobby HTTP API, Lambda, and DynamoDB table. Safe to re-run."""
import json
import os
import subprocess
import sys
import time
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
API_DIR = ROOT / "apps" / "api"
STATE_PATH = Path(__file__).resolve().parent / "lobby-state.json"
ACCOUNT = "000475613569"
REGION = "eu-central-1"
TABLE = "customgamesfactory-lobby"
FUNCTION = "customgamesfactory-lobby"
ROLE = "customgamesfactory-lobby-lambda"
API_NAME = "customgamesfactory-lobby"
UPLOADS = f"customgamesfactory-uploads-{ACCOUNT}"
USER_POOL = "eu-central-1_NorRzV51K"
CLIENT_ID = "57849qaieocpv5h984nuh6qc84"
GAME_CLIENT_ID = "pg5rlljpurihvkqkbsoe6don0"
JWT_AUDIENCE = [CLIENT_ID, GAME_CLIENT_ID]
DIST_ID = "E3J785N4DLVDWF"
FUNCTION_EDGE = "customgamesfactory-web-viewer"
VIEWER = Path(__file__).resolve().parent / "edge" / "viewer-request.js"

OFFICIAL_MAPS = [
    {"id": "ash-valley", "name": "Dolina Popiołu"},
    {"id": "two-camps", "name": "Dwa obozy"},
]


def aws(*args, check=True):
    result = subprocess.run(["aws", *args, "--region", REGION], capture_output=True, text=True)
    if check and result.returncode != 0:
        sys.stderr.write(result.stderr)
        raise SystemExit(result.returncode)
    return result


def aws_json(*args):
    result = aws(*args, "--output", "json")
    return json.loads(result.stdout or "null")


def ensure_table():
    existing = aws("dynamodb", "describe-table", "--table-name", TABLE, check=False)
    if existing.returncode != 0:
        aws(
            "dynamodb", "create-table",
            "--table-name", TABLE,
            "--billing-mode", "PAY_PER_REQUEST",
            "--attribute-definitions",
            "AttributeName=pk,AttributeType=S",
            "AttributeName=sk,AttributeType=S",
            "AttributeName=gsi1pk,AttributeType=S",
            "AttributeName=gsi1sk,AttributeType=S",
            "--key-schema",
            "AttributeName=pk,KeyType=HASH",
            "AttributeName=sk,KeyType=RANGE",
            "--global-secondary-indexes",
            json.dumps([{
                "IndexName": "gsi1",
                "KeySchema": [
                    {"AttributeName": "gsi1pk", "KeyType": "HASH"},
                    {"AttributeName": "gsi1sk", "KeyType": "RANGE"},
                ],
                "Projection": {"ProjectionType": "ALL"},
            }]),
        )
        aws("dynamodb", "wait", "table-exists", "--table-name", TABLE)
        print("table created")
    else:
        print("table exists")
    ttl = aws_json("dynamodb", "describe-time-to-live", "--table-name", TABLE)
    status = ttl.get("TimeToLiveDescription", {}).get("TimeToLiveStatus")
    if status not in ("ENABLED", "ENABLING"):
        aws(
            "dynamodb", "update-time-to-live",
            "--table-name", TABLE,
            "--time-to-live-specification", "Enabled=true,AttributeName=expiresAt",
        )
        print("ttl enabled")


def seed_maps():
    for item in OFFICIAL_MAPS:
        existing = aws("dynamodb", "get-item", "--table-name", TABLE, "--key", json.dumps({
            "pk": {"S": "MAP#" + item["id"]}, "sk": {"S": "META"},
        }), "--output", "json")
        current = json.loads(existing.stdout or "{}").get("Item") or {}
        if current.get("hash", {}).get("S"):
            print("map kept", item["id"])
            continue
        print("map waits for pack", item["id"])
    channel = aws("dynamodb", "get-item", "--table-name", TABLE, "--key", json.dumps({
        "pk": {"S": "CHANNEL"}, "sk": {"S": "META"},
    }), "--output", "json")
    if "Item" not in json.loads(channel.stdout or "{}"):
        aws(
            "dynamodb", "put-item",
            "--table-name", TABLE,
            "--item", json.dumps({
                "pk": {"S": "CHANNEL"},
                "sk": {"S": "META"},
                "chat": {"L": [{"M": {
                    "from": {"S": "Kanał"},
                    "text": {"S": "Custom Games. Wybierz oficjalną mapę i załóż grę."},
                }}]},
            }, ensure_ascii=True),
        )
    print("maps seeded")


def ensure_role():
    trust = {
        "Version": "2012-10-17",
        "Statement": [{
            "Effect": "Allow",
            "Principal": {"Service": "lambda.amazonaws.com"},
            "Action": "sts:AssumeRole",
        }],
    }
    existing = aws("iam", "get-role", "--role-name", ROLE, check=False)
    trust_path = Path(__file__).resolve().parent / ".tmp-lobby-trust.json"
    trust_path.write_text(json.dumps(trust), encoding="utf-8")
    if existing.returncode != 0:
        aws("iam", "create-role", "--role-name", ROLE, "--assume-role-policy-document", f"file://{trust_path}")
        print("role created")
        time.sleep(8)
    else:
        print("role exists")
    policy = {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Effect": "Allow",
                "Action": ["logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"],
                "Resource": f"arn:aws:logs:{REGION}:{ACCOUNT}:*",
            },
            {
                "Effect": "Allow",
                "Action": [
                    "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:DeleteItem",
                    "dynamodb:Query", "dynamodb:UpdateItem",
                ],
                "Resource": [
                    f"arn:aws:dynamodb:{REGION}:{ACCOUNT}:table/{TABLE}",
                    f"arn:aws:dynamodb:{REGION}:{ACCOUNT}:table/{TABLE}/index/gsi1",
                ],
            },
            {
                "Effect": "Allow",
                "Action": ["s3:PutObject"],
                "Resource": f"arn:aws:s3:::{UPLOADS}/maps/*",
            },
            {
                "Effect": "Allow",
                "Action": ["s3:PutObject", "s3:GetObject", "s3:HeadObject"],
                "Resource": f"arn:aws:s3:::{UPLOADS}/resources/*",
            },
            {
                "Effect": "Allow",
                "Action": [
                    "cognito-idp:AdminGetUser",
                    "cognito-idp:AdminListGroupsForUser",
                    "cognito-idp:ListUsers",
                    "cognito-idp:AdminDisableUser",
                    "cognito-idp:AdminEnableUser",
                    "cognito-idp:AdminAddUserToGroup",
                    "cognito-idp:AdminRemoveUserFromGroup",
                    "cognito-idp:AdminSetUserMFAPreference",
                    "cognito-idp:AdminUserGlobalSignOut",
                ],
                "Resource": f"arn:aws:cognito-idp:{REGION}:{ACCOUNT}:userpool/{USER_POOL}",
            },
            {
                "Effect": "Allow",
                "Action": [
                    "secretsmanager:DescribeSecret",
                    "secretsmanager:CreateSecret",
                    "secretsmanager:PutSecretValue",
                ],
                "Resource": [
                    f"arn:aws:secretsmanager:{REGION}:{ACCOUNT}:secret:customgamesfactory/tripo*",
                    f"arn:aws:secretsmanager:{REGION}:{ACCOUNT}:secret:customgamesfactory/ai-agent*",
                ],
            },
        ],
    }
    policy_path = Path(__file__).resolve().parent / ".tmp-lobby-policy.json"
    policy_path.write_text(json.dumps(policy), encoding="utf-8")
    aws("iam", "put-role-policy", "--role-name", ROLE, "--policy-name", "lobby", "--policy-document", f"file://{policy_path}")
    trust_path.unlink(missing_ok=True)
    policy_path.unlink(missing_ok=True)
    return f"arn:aws:iam::{ACCOUNT}:role/{ROLE}"


def zip_lambda():
    npm = "npm.cmd" if os.name == "nt" else "npm"
    subprocess.run([npm, "install", "--omit=dev"], cwd=API_DIR, check=True)
    zip_path = API_DIR / "function.zip"
    if zip_path.exists():
        zip_path.unlink()
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.write(API_DIR / "index.js", "index.js")
        archive.write(API_DIR / "admin.js", "admin.js")
        archive.write(API_DIR / "account.js", "account.js")
        archive.write(API_DIR / "maps.js", "maps.js")
        archive.write(API_DIR / "chat.js", "chat.js")
        archive.write(API_DIR / "wire.js", "wire.js")
        archive.write(API_DIR / "lobby-rules.js", "lobby-rules.js")
        archive.write(API_DIR / "resources.js", "resources.js")
        archive.write(API_DIR / "my-maps.js", "my-maps.js")
        archive.write(API_DIR / "models.js", "models.js")
        archive.write(API_DIR / "credits.js", "credits.js")
        archive.write(API_DIR / "payments.js", "payments.js")
        archive.write(API_DIR / "ticket.js", "ticket.js")
        archive.write(API_DIR / "boards.js", "boards.js")
        archive.write(API_DIR / "how.js", "how.js")
        archive.write(API_DIR / "errors.js", "errors.js")
        archive.write(API_DIR / "usage.js", "usage.js")
        archive.write(API_DIR / "safety.js", "safety.js")
        archive.write(API_DIR / "mail.js", "mail.js")
        archive.write(API_DIR.parent / "web" / "legal.js", "legal.js")
        archive.write(API_DIR / "package.json", "package.json")
        for path in (API_DIR / "node_modules").rglob("*"):
            if path.is_file():
                archive.write(path, path.relative_to(API_DIR).as_posix())
    return zip_path


def ensure_lambda(role_arn, zip_path):
    existing = aws("lambda", "get-function", "--function-name", FUNCTION, "--output", "json", check=False)
    variables = {"TABLE_NAME": TABLE, "UPLOADS_BUCKET": UPLOADS, "USER_POOL_ID": USER_POOL}
    if existing.returncode == 0:
        # provision-agent.py adds its own variables, and this call replaces the whole set.
        current = json.loads(existing.stdout)["Configuration"].get("Environment", {}).get("Variables", {})
        variables = {**current, **variables}
    env = json.dumps({"Variables": variables})
    if existing.returncode != 0:
        for attempt in range(6):
            created = aws(
                "lambda", "create-function",
                "--function-name", FUNCTION,
                "--runtime", "nodejs22.x",
                "--role", role_arn,
                "--handler", "index.handler",
                "--timeout", "10",
                "--memory-size", "256",
                "--zip-file", f"fileb://{zip_path}",
                "--environment", env,
                check=False,
            )
            if created.returncode == 0:
                print("lambda created")
                break
            sys.stderr.write(created.stderr)
            time.sleep(5)
        else:
            raise SystemExit("lambda create failed")
    else:
        aws("lambda", "update-function-code", "--function-name", FUNCTION, "--zip-file", f"fileb://{zip_path}")
        aws("lambda", "wait", "function-updated", "--function-name", FUNCTION)
        aws(
            "lambda", "update-function-configuration",
            "--function-name", FUNCTION,
            "--timeout", "10",
            "--memory-size", "256",
            "--environment", env,
        )
        print("lambda updated")
    aws("lambda", "wait", "function-active", "--function-name", FUNCTION)
    return aws_json("lambda", "get-function", "--function-name", FUNCTION)["Configuration"]["FunctionArn"]


def ensure_api(function_arn):
    apis = aws_json("apigatewayv2", "get-apis").get("Items", [])
    api = next((item for item in apis if item.get("Name") == API_NAME), None)
    if not api:
        api = aws_json(
            "apigatewayv2", "create-api",
            "--name", API_NAME,
            "--protocol-type", "HTTP",
            "--cors-configuration",
            json.dumps({
                "AllowOrigins": [
                    "https://customgamesfactory.com",
                    "https://www.customgamesfactory.com",
                    "http://localhost:8088",
                    "http://127.0.0.1:8088",
                ],
                "AllowHeaders": ["authorization", "content-type", "x-cgf-client-version"],
                "AllowMethods": ["GET", "POST", "OPTIONS"],
            }),
        )
        print("api created", api["ApiId"])
    api_id = api["ApiId"]
    endpoint = api["ApiEndpoint"]

    integrations = aws_json("apigatewayv2", "get-integrations", "--api-id", api_id).get("Items", [])
    integration = next((item for item in integrations if item.get("IntegrationUri") == function_arn), None)
    if not integration:
        integration = aws_json(
            "apigatewayv2", "create-integration",
            "--api-id", api_id,
            "--integration-type", "AWS_PROXY",
            "--integration-uri", function_arn,
            "--payload-format-version", "2.0",
        )
    integration_id = integration["IntegrationId"]

    authorizers = aws_json("apigatewayv2", "get-authorizers", "--api-id", api_id).get("Items", [])
    authorizer = next((item for item in authorizers if item.get("Name") == "cognito"), None)
    if not authorizer:
        authorizer = aws_json(
            "apigatewayv2", "create-authorizer",
            "--api-id", api_id,
            "--name", "cognito",
            "--authorizer-type", "JWT",
            "--identity-source", "$request.header.Authorization",
            "--jwt-configuration",
            json.dumps({
                "Audience": JWT_AUDIENCE,
                "Issuer": f"https://cognito-idp.{REGION}.amazonaws.com/{USER_POOL}",
            }),
        )
    elif set(authorizer.get("JwtConfiguration", {}).get("Audience") or []) != set(JWT_AUDIENCE):
        authorizer = aws_json(
            "apigatewayv2", "update-authorizer",
            "--api-id", api_id,
            "--authorizer-id", authorizer["AuthorizerId"],
            "--jwt-configuration",
            json.dumps({
                "Audience": JWT_AUDIENCE,
                "Issuer": f"https://cognito-idp.{REGION}.amazonaws.com/{USER_POOL}",
            }),
        )
        print("authorizer audience updated")
    authorizer_id = authorizer["AuthorizerId"]

    wanted = {
        "GET /api/maps": False,
        "GET /api/maps/{id}": False,
        "GET /api/lobbies": False,
        "GET /api/channel": False,
        "POST /api/errors": False,
        "GET /api/account": True,
        "GET /api/account/nickname": True,
        "POST /api/account/nickname": True,
        "POST /api/account/release": True,
        "GET /api/resources": True,
        "POST /api/resources": True,
        "GET /api/resources/{id}": True,
        "GET /api/resources/{id}/file": True,
        "POST /api/resources/{id}/complete": True,
        "POST /api/maps": True,
        "POST /api/channel": True,
        "POST /api/lobbies": True,
        "GET /api/lobbies/{id}": True,
        "POST /api/lobbies/{id}/join": True,
        "POST /api/lobbies/{id}/leave": True,
        "POST /api/lobbies/{id}/ready": True,
        "POST /api/lobbies/{id}/race": True,
        "POST /api/lobbies/{id}/team": True,
        "POST /api/lobbies/{id}/kick": True,
        "POST /api/lobbies/{id}/place": True,
        "POST /api/lobbies/{id}/chat": True,
        "POST /api/lobbies/{id}/start": True,
        "POST /api/lobbies/{id}/heartbeat": True,
        "GET /api/admin/overview": True,
        "GET /api/admin/users": True,
        "GET /api/admin/maps": True,
        "GET /api/admin/rooms": True,
        "GET /api/admin/keys": True,
        "GET /api/admin/audit": True,
        "POST /api/admin/users/{username}/block": True,
        "POST /api/admin/users/{username}/unblock": True,
        "POST /api/admin/users/{username}/group": True,
        "POST /api/admin/users/{username}/mfa": True,
        "POST /api/admin/maps/{id}/publish": True,
        "POST /api/admin/maps/{id}/unpublish": True,
        "POST /api/admin/maps/{id}/how": True,
        "POST /api/admin/rooms/{id}/close": True,
        "POST /api/admin/keys": True,
    }
    routes = {item["RouteKey"]: item for item in aws_json("apigatewayv2", "get-routes", "--api-id", api_id).get("Items", [])}
    target = "integrations/" + integration_id
    for route_key, needs_auth in wanted.items():
        current = routes.get(route_key)
        if not current:
            args = [
                "apigatewayv2", "create-route",
                "--api-id", api_id,
                "--route-key", route_key,
                "--target", target,
            ]
            if needs_auth:
                args += ["--authorization-type", "JWT", "--authorizer-id", authorizer_id]
            aws(*args)
        elif needs_auth and current.get("AuthorizerId") != authorizer_id:
            aws(
                "apigatewayv2", "update-route",
                "--api-id", api_id,
                "--route-id", current["RouteId"],
                "--authorization-type", "JWT",
                "--authorizer-id", authorizer_id,
                "--target", target,
            )

    stages = aws_json("apigatewayv2", "get-stages", "--api-id", api_id).get("Items", [])
    if not any(item.get("StageName") == "$default" for item in stages):
        aws("apigatewayv2", "create-stage", "--api-id", api_id, "--stage-name", "$default", "--auto-deploy")
    aws(
        "apigatewayv2", "update-stage",
        "--api-id", api_id,
        "--stage-name", "$default",
        "--default-route-settings", "ThrottlingBurstLimit=100,ThrottlingRateLimit=100",
    )

    source = f"arn:aws:execute-api:{REGION}:{ACCOUNT}:{api_id}/*/*"
    aws(
        "lambda", "add-permission",
        "--function-name", FUNCTION,
        "--statement-id", "apigateway-lobby",
        "--action", "lambda:InvokeFunction",
        "--principal", "apigateway.amazonaws.com",
        "--source-arn", source,
        check=False,
    )
    return api_id, endpoint


def publish_viewer():
    described = aws("cloudfront", "describe-function", "--name", FUNCTION_EDGE, "--output", "json")
    etag = json.loads(described.stdout)["ETag"]
    updated = aws(
        "cloudfront", "update-function",
        "--name", FUNCTION_EDGE,
        "--if-match", etag,
        "--function-config", "Comment=CustomGamesFactory web,Runtime=cloudfront-js-2.0",
        "--function-code", f"fileb://{VIEWER}",
        "--output", "json",
    )
    etag = json.loads(updated.stdout)["ETag"]
    aws("cloudfront", "publish-function", "--name", FUNCTION_EDGE, "--if-match", etag)
    live = aws("cloudfront", "describe-function", "--name", FUNCTION_EDGE, "--stage", "LIVE", "--output", "json")
    return json.loads(live.stdout)["FunctionSummary"]["FunctionMetadata"]["FunctionARN"]


def attach_cloudfront(api_endpoint, viewer_arn):
    domain = api_endpoint.replace("https://", "")
    current = aws_json("cloudfront", "get-distribution-config", "--id", DIST_ID)
    etag = current["ETag"]
    config = current["DistributionConfig"]
    origin_id = "customgamesfactory-lobby-api"
    origins = [item for item in config["Origins"]["Items"] if item["Id"] != origin_id]
    origins.append({
        "Id": origin_id,
        "DomainName": domain,
        "OriginPath": "",
        "CustomHeaders": {"Quantity": 0},
        "CustomOriginConfig": {
            "HTTPPort": 80,
            "HTTPSPort": 443,
            "OriginProtocolPolicy": "https-only",
            "OriginSslProtocols": {"Quantity": 1, "Items": ["TLSv1.2"]},
            "OriginReadTimeout": 30,
            "OriginKeepaliveTimeout": 5,
        },
        "ConnectionAttempts": 3,
        "ConnectionTimeout": 10,
        "OriginShield": {"Enabled": False},
        "OriginAccessControlId": "",
    })
    config["Origins"] = {"Quantity": len(origins), "Items": origins}
    config["DefaultCacheBehavior"]["FunctionAssociations"] = {
        "Quantity": 1,
        "Items": [{"EventType": "viewer-request", "FunctionARN": viewer_arn}],
    }
    behaviors = [item for item in config.get("CacheBehaviors", {}).get("Items", []) if item.get("PathPattern") != "/api/*"]
    behaviors.insert(0, {
        "PathPattern": "/api/*",
        "TargetOriginId": origin_id,
        "TrustedSigners": {"Enabled": False, "Quantity": 0},
        "TrustedKeyGroups": {"Enabled": False, "Quantity": 0},
        "ViewerProtocolPolicy": "https-only",
        "AllowedMethods": {
            "Quantity": 7,
            "Items": ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"],
            "CachedMethods": {"Quantity": 2, "Items": ["GET", "HEAD"]},
        },
        "SmoothStreaming": False,
        "Compress": True,
        "LambdaFunctionAssociations": {"Quantity": 0},
        "FunctionAssociations": {"Quantity": 0},
        "FieldLevelEncryptionId": "",
        "CachePolicyId": "4135ea2d-6df8-44a3-9df3-4b5a84be39ad",
        "OriginRequestPolicyId": "b689b0a8-53d0-40ab-baf2-68738e2966ac",
        "GrpcConfig": {"Enabled": False},
    })
    config["CacheBehaviors"] = {"Quantity": len(behaviors), "Items": behaviors}
    path = Path(__file__).resolve().parent / ".tmp-cf-config.json"
    path.write_text(json.dumps(config), encoding="utf-8")
    aws(
        "cloudfront", "update-distribution",
        "--id", DIST_ID,
        "--if-match", etag,
        "--distribution-config", f"file://{path}",
    )
    path.unlink(missing_ok=True)
    print("cloudfront updating")


def ensure_upload_cors():
    cors = {
        "CORSRules": [{
            "AllowedHeaders": ["*"],
            "AllowedMethods": ["PUT", "HEAD"],
            "AllowedOrigins": [
                "https://customgamesfactory.com",
                "https://www.customgamesfactory.com",
                "http://localhost:8088",
                "http://127.0.0.1:8088",
            ],
            "ExposeHeaders": ["ETag"],
            "MaxAgeSeconds": 300,
        }]
    }
    path = Path(__file__).resolve().parent / ".tmp-uploads-cors.json"
    path.write_text(json.dumps(cors), encoding="utf-8")
    aws("s3api", "put-bucket-cors", "--bucket", UPLOADS, "--cors-configuration", f"file://{path}")
    path.unlink(missing_ok=True)


def main():
    ensure_table()
    seed_maps()
    role_arn = ensure_role()
    zip_path = zip_lambda()
    function_arn = ensure_lambda(role_arn, zip_path)
    api_id, endpoint = ensure_api(function_arn)
    ensure_upload_cors()
    viewer_arn = publish_viewer()
    attach_cloudfront(endpoint, viewer_arn)
    state = {
        "region": REGION,
        "table": TABLE,
        "function": FUNCTION,
        "apiId": api_id,
        "apiEndpoint": endpoint,
        "distributionId": DIST_ID,
    }
    STATE_PATH.write_text(json.dumps(state, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(state, indent=2))


if __name__ == "__main__":
    main()
