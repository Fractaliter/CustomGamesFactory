"""Let the admin panel read the costs and the state of AWS: permission and the route. Safe to re-run.

  python infra/aws/provision-usage.py

Only reading. The budget itself is made by hand: docs/koszty-aws.md
"""
import importlib.util
import json
from pathlib import Path

spec = importlib.util.spec_from_file_location("provision_agent", Path(__file__).parent / "provision-agent.py")
agent = importlib.util.module_from_spec(spec)
spec.loader.exec_module(agent)
aws = agent.aws
ROUTE = "GET /api/admin/usage"


def main():
    agent.put_policy(agent.LOBBY_ROLE, "usage", [
        agent.allow(["budgets:ViewBudget"], f"arn:aws:budgets::{agent.ACCOUNT}:budget/cgf-monthly-20-usd"),
        # These two have no narrower resource.
        agent.allow(["ce:GetCostAndUsage", "cloudwatch:GetMetricData"], "*"),
    ])
    print("reading allowed")
    api = json.loads((Path(__file__).parent / "lobby-state.json").read_text(encoding="utf-8"))["apiId"]
    present = {item["RouteKey"]: item for item in aws("apigatewayv2", "get-routes", "--api-id", api)["Items"]}
    if ROUTE not in present:
        pattern = present["GET /api/resources"]
        aws("apigatewayv2", "create-route", "--api-id", api, "--route-key", ROUTE, "--target", pattern["Target"], "--authorization-type", "JWT", "--authorizer-id", pattern["AuthorizerId"])
        print("route", ROUTE)


if __name__ == "__main__":
    main()
