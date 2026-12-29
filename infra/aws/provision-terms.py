"""Show the terms and the privacy policy on the Cognito sign-up page, and keep the site API logs for 30 days. Safe to re-run.

  python infra/aws/provision-terms.py

Run it after the pages are live. Design: docs/regulaminy.md
"""
import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location("provision_agent", Path(__file__).parent / "provision-agent.py")
agent = importlib.util.module_from_spec(spec)
spec.loader.exec_module(agent)
aws = agent.aws
POOL = "eu-central-1_NorRzV51K"
CLIENTS = {"site": "57849qaieocpv5h984nuh6qc84", "game": "pg5rlljpurihvkqkbsoe6don0"}
PAGES = {"terms-of-use": "https://customgamesfactory.com/terms", "privacy-policy": "https://customgamesfactory.com/privacy"}
LOGS = "/aws/lambda/customgamesfactory-lobby"


def main():
    present = {}
    for item in aws("cognito-idp", "list-terms", "--user-pool-id", POOL)["Terms"]:
        terms = aws("cognito-idp", "describe-terms", "--user-pool-id", POOL, "--terms-id", item["TermsId"])["Terms"]
        present[terms["ClientId"], terms["TermsName"]] = terms
    for name, client in CLIENTS.items():
        for terms, url in PAGES.items():
            old = present.get((client, terms))
            if old:
                if old["Links"].get("cognito:default") != url:
                    aws("cognito-idp", "update-terms", "--user-pool-id", POOL, "--terms-id", old["TermsId"], "--terms-name", terms, "--terms-source", "LINK", "--enforcement", "NONE", "--links", f"cognito:default={url}")
                    print(name, terms, "changed")
                continue
            aws("cognito-idp", "create-terms", "--user-pool-id", POOL, "--client-id", client, "--terms-name", terms,
                "--terms-source", "LINK", "--enforcement", "NONE", "--links", f"cognito:default={url}")
            print(name, terms)
    aws("logs", "put-retention-policy", "--log-group-name", LOGS, "--retention-in-days", "30")
    print("logs: 30 days")


if __name__ == "__main__":
    main()
