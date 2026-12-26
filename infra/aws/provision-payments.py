"""Let the site API take payments with Stripe: permission to its keys and the routes. Safe to re-run.

  python infra/aws/provision-payments.py

The keys are typed in /admin and lie in Secrets Manager. Selling stays off until the admin switches it on. Design: docs/platnosci-stripe.md
"""
import importlib.util
import json
from pathlib import Path

spec = importlib.util.spec_from_file_location("provision_agent", Path(__file__).parent / "provision-agent.py")
agent = importlib.util.module_from_spec(spec)
spec.loader.exec_module(agent)
aws = agent.aws
SECRETS = f"arn:aws:secretsmanager:{agent.REGION}:{agent.ACCOUNT}:secret:customgamesfactory/stripe*"
ROUTES = ["GET /api/credits", "POST /api/credits/checkout", "GET /api/admin/payments", "POST /api/admin/payments"]
# Stripe has no account here. The API checks the signature of every message.
WEBHOOK = "POST /api/stripe/webhook"


def main():
    agent.put_policy(agent.LOBBY_ROLE, "payments", [agent.allow(
        ["secretsmanager:DescribeSecret", "secretsmanager:CreateSecret", "secretsmanager:PutSecretValue", "secretsmanager:GetSecretValue"], SECRETS)])
    print("keys allowed")
    api = json.loads((Path(__file__).parent / "lobby-state.json").read_text(encoding="utf-8"))["apiId"]
    present = {item["RouteKey"]: item for item in aws("apigatewayv2", "get-routes", "--api-id", api)["Items"]}
    pattern = present["GET /api/resources"]
    for route in [*ROUTES, WEBHOOK]:
        if route in present:
            continue
        login = [] if route == WEBHOOK else ["--authorization-type", "JWT", "--authorizer-id", pattern["AuthorizerId"]]
        aws("apigatewayv2", "create-route", "--api-id", api, "--route-key", route, "--target", pattern["Target"], *login)
        print("route", route)


if __name__ == "__main__":
    main()
