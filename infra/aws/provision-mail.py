"""Let the site API send purchase confirmations from zakupy@customgamesfactory.com. Safe to re-run.

  python infra/aws/provision-mail.py                the domain in SES, its DNS records and the permission of the API
  python infra/aws/provision-mail.py --production   also asks Amazon to lift the trial limits. A person there reads it, usually within a day

SES limits belong to the whole AWS account, so --production also changes them for the other project on it. Design: docs/platnosci-stripe.md
"""
import importlib.util
import json
import sys
from pathlib import Path

spec = importlib.util.spec_from_file_location("provision_agent", Path(__file__).parent / "provision-agent.py")
agent = importlib.util.module_from_spec(spec)
spec.loader.exec_module(agent)
aws = agent.aws
DOMAIN = "customgamesfactory.com"
IDENTITY = f"arn:aws:ses:{agent.REGION}:{agent.ACCOUNT}:identity/{DOMAIN}"
USE_CASE = (
    "Custom Games Factory is a games website. We send one transactional e-mail after each purchase of credits: "
    "the order, the seller, the withdrawal rights and the terms, as Polish consumer law requires. "
    "The address comes from the buyer in Stripe Checkout. No marketing and no mailing lists. "
    "We expect fewer than 100 messages a day. Bounces and complaints go to the SES account suppression list."
)


def main():
    identity = aws("sesv2", "get-email-identity", "--email-identity", DOMAIN, missing="NotFoundException")
    if identity is None:
        aws("sesv2", "create-email-identity", "--email-identity", DOMAIN)
        identity = aws("sesv2", "get-email-identity", "--email-identity", DOMAIN)
        print("domain added")
    zone = next(item["Id"] for item in aws("route53", "list-hosted-zones-by-name", "--dns-name", DOMAIN)["HostedZones"] if item["Name"] == DOMAIN + ".")
    present = {(item["Name"], item["Type"]) for item in aws("route53", "list-resource-record-sets", "--hosted-zone-id", zone)["ResourceRecordSets"]}
    wanted = [(f"{token}._domainkey.{DOMAIN}.", "CNAME", f"{token}.dkim.amazonses.com") for token in identity["DkimAttributes"]["Tokens"]]
    wanted.append((f"_dmarc.{DOMAIN}.", "TXT", '"v=DMARC1; p=none"'))
    # Only new names. A record that is already there stays as it is.
    changes = [
        {"Action": "CREATE", "ResourceRecordSet": {"Name": name, "Type": kind, "TTL": 1800, "ResourceRecords": [{"Value": value}]}}
        for name, kind, value in wanted if (name, kind) not in present
    ]
    if changes:
        aws("route53", "change-resource-record-sets", "--hosted-zone-id", zone, "--change-batch", json.dumps({"Changes": changes}))
        print("dns records:", len(changes))
    agent.put_policy(agent.LOBBY_ROLE, "purchase-mail", [
        agent.allow(["ses:SendEmail"], IDENTITY, {"StringEquals": {"ses:FromAddress": f"zakupy@{DOMAIN}"}}),
        agent.allow(["ses:GetEmailIdentity"], IDENTITY),
        agent.allow(["ses:GetAccount"], "*"),
    ])
    print("API may send")
    account = aws("sesv2", "get-account")
    if "--production" in sys.argv and not account["ProductionAccessEnabled"]:
        aws("sesv2", "put-account-details", "--production-access-enabled", "--mail-type", "TRANSACTIONAL",
            "--website-url", f"https://{DOMAIN}", "--contact-language", "EN", "--use-case-description", USE_CASE)
        print("asked Amazon for production access")
    print("domain verified:", identity["VerifiedForSendingStatus"], "| production access:", account["ProductionAccessEnabled"])


if __name__ == "__main__":
    main()
