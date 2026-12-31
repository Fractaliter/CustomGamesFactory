"""Let the site API send purchase confirmations from zakupy@customgamesfactory.com through Mailjet. Safe to re-run.

  python infra/aws/provision-mail.py

Run it twice: first for the permission to keep the key, and again after the key is in /admin and the domain is added in Mailjet.
The second run copies the DNS records from Mailjet and asks it to check them. The key is never printed. Design: docs/platnosci-stripe.md
"""
import base64
import importlib.util
import json
import urllib.request
from pathlib import Path

spec = importlib.util.spec_from_file_location("provision_agent", Path(__file__).parent / "provision-agent.py")
agent = importlib.util.module_from_spec(spec)
spec.loader.exec_module(agent)
aws = agent.aws
DOMAIN = "customgamesfactory.com"
SECRET = "customgamesfactory/mailjet"


def mailjet(key, method, path):
    request = urllib.request.Request("https://api.mailjet.com/v3/REST/" + path, method=method,
                                     headers={"Authorization": "Basic " + base64.b64encode(key.encode()).decode()})
    with urllib.request.urlopen(request, timeout=20) as response:
        return json.load(response)["Data"]


def quoted(value):
    """A TXT value longer than 255 characters goes in parts."""
    return " ".join('"' + value[i:i + 255] + '"' for i in range(0, len(value), 255))


def main():
    agent.put_policy(agent.LOBBY_ROLE, "mailjet", [agent.allow(
        ["secretsmanager:DescribeSecret", "secretsmanager:CreateSecret", "secretsmanager:PutSecretValue", "secretsmanager:GetSecretValue"],
        f"arn:aws:secretsmanager:{agent.REGION}:{agent.ACCOUNT}:secret:{SECRET}*")])
    print("key allowed")
    secret = aws("secretsmanager", "get-secret-value", "--secret-id", SECRET, missing="ResourceNotFoundException")
    if secret is None:
        print("next: type the Mailjet key in /admin, add the domain in Mailjet, then run this again")
        return
    key = secret["SecretString"].strip()
    dns = next((item for item in mailjet(key, "GET", "dns?Limit=1000") if item["Domain"] == DOMAIN), None)
    if dns is None:
        print(f"next: add the domain {DOMAIN} in Mailjet, then run this again")
        return
    zone = next(item["Id"] for item in aws("route53", "list-hosted-zones-by-name", "--dns-name", DOMAIN)["HostedZones"] if item["Name"] == DOMAIN + ".")
    present = {item["Name"]: item for item in aws("route53", "list-resource-record-sets", "--hosted-zone-id", zone)["ResourceRecordSets"] if item["Type"] == "TXT"}
    wanted = {
        dns["DKIMRecordName"]: dns["DKIMRecordValue"], dns["OwnerShipTokenRecordName"]: dns["OwnerShipToken"],
        DOMAIN: dns["SPFRecordValue"], "_dmarc." + DOMAIN: "v=DMARC1; p=none",
    }
    changes = []
    for name, value in wanted.items():
        name = name.rstrip(".") + "."
        if not name.endswith("." + DOMAIN + ".") and name != DOMAIN + ".":
            raise SystemExit("unexpected record name: " + name)
        old = present.get(name)
        # The domain itself keeps its other texts, for example the one of Google, and gets SPF next to them.
        if old and name == DOMAIN + "." and not any(record["Value"].startswith('"v=spf1') for record in old["ResourceRecords"]):
            changes.append({"Action": "UPSERT", "ResourceRecordSet": {**old, "ResourceRecords": [*old["ResourceRecords"], {"Value": quoted(value)}]}})
            continue
        # Any other record that is already there stays as it is.
        if old:
            print("already there:", name)
            continue
        changes.append({"Action": "CREATE", "ResourceRecordSet": {"Name": name, "Type": "TXT", "TTL": 1800, "ResourceRecords": [{"Value": quoted(value)}]}})
    if changes:
        aws("route53", "change-resource-record-sets", "--hosted-zone-id", zone, "--change-batch", json.dumps({"Changes": changes}))
        print("dns records:", len(changes))
    checked = mailjet(key, "POST", f"dns/{dns['ID']}/check")[0]
    print("DKIM:", checked["DKIMStatus"], "| SPF:", checked["SPFStatus"], "| new records can need a few minutes, then run this again")


if __name__ == "__main__":
    main()
