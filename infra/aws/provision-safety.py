"""Reports of players and deleting an account from the game: the right to delete in Cognito and the routes. Safe to re-run.

  python infra/aws/provision-safety.py
"""
import importlib.util
import json
from pathlib import Path

spec = importlib.util.spec_from_file_location("provision_agent", Path(__file__).parent / "provision-agent.py")
agent = importlib.util.module_from_spec(spec)
spec.loader.exec_module(agent)
aws = agent.aws
POOL = "eu-central-1_NorRzV51K"
# The routes of players take the tokens of the site and of the game, the ones of the admin only what the others there take.
ROUTES = {"POST /api/reports": "POST /api/channel", "POST /api/account/delete": "POST /api/account/release",
          "GET /api/admin/reports": "GET /api/admin/rooms", "POST /api/admin/reports/{id}/close": "POST /api/admin/rooms/{id}/close"}


def main():
    agent.put_policy(agent.LOBBY_ROLE, "delete-account", [agent.allow(["cognito-idp:AdminDeleteUser"], f"arn:aws:cognito-idp:eu-central-1:{agent.ACCOUNT}:userpool/{POOL}"),
                                                         agent.allow(["s3:DeleteObject"], f"arn:aws:s3:::customgamesfactory-uploads-{agent.ACCOUNT}/resources/*")])
    print("deleting accounts allowed")
    api = json.loads((Path(__file__).parent / "lobby-state.json").read_text(encoding="utf-8"))["apiId"]
    present = {item["RouteKey"]: item for item in aws("apigatewayv2", "get-routes", "--api-id", api)["Items"]}
    for route, like in ROUTES.items():
        if route not in present:
            aws("apigatewayv2", "create-route", "--api-id", api, "--route-key", route, "--target", present[like]["Target"], "--authorization-type", "JWT", "--authorizer-id", present[like]["AuthorizerId"])
            print("route", route)


if __name__ == "__main__":
    main()
