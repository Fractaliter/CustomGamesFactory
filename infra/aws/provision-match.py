"""Run the match server (apps/match) on its own small EC2 machine. Safe to re-run. About 11.42 USD a month before tax.

  python infra/aws/provision-match.py            the machine with its address, and the newest code on it
  python infra/aws/provision-match.py --connect  also lets the site API give players tickets to it
  python infra/aws/provision-match.py --off      the API stops giving tickets; matches go through lobby.wire again

New code restarts the server, and that ends the matches in progress. There is no SSH: access is through AWS Systems Manager.
"""
import base64
import http.client
import io
import json
import os
import secrets
import socket
import ssl
import subprocess
import sys
import tempfile
import time
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ACCOUNT = "000475613569"
REGION = "eu-central-1"
NAME = "customgamesfactory-match"
HOST = "match.customgamesfactory.com"
ZONE = "Z0312362PFG8M68REMIJ"
TYPE = "t4g.micro"
BUCKET = f"customgamesfactory-uploads-{ACCOUNT}"
CODE = "server/match.zip"
PARAMETER = "/customgamesfactory/match-ticket-key"
# The table server lives on the same machine: provision-tables.py.
TABLES_CODE = "server/tables.zip"
TABLES_PARAMETER = "/customgamesfactory/table-ticket-key"
LOBBY = "customgamesfactory-lobby"
IMAGE = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64"
CADDY = "2.11.9"
CADDY_SHA512 = "9e5e76d7888542924de2c25353ae87c5f77e2a22c5b1198633cae13688922282e05383d142599205c88d8d80eee5e967d291214d7abce4835329a191b20dd6e0"

UPDATE = f"""#!/bin/bash
# Fetches the code and the ticket key, then restarts the server.
set -euo pipefail
umask 077
aws s3 cp s3://{BUCKET}/{CODE} /tmp/match.zip --region {REGION} --only-show-errors
rm -rf /opt/match.new && mkdir -p /opt/match.new
unzip -q /tmp/match.zip -d /opt/match.new
chmod -R a+rX /opt/match.new
key=$(aws ssm get-parameter --name {PARAMETER} --with-decryption --query Parameter.Value --output text --region {REGION})
printf 'MATCH_TICKET_KEY=%s\\nHOST=127.0.0.1\\nPORT=8090\\n' "$key" > /etc/cgf-match.env
rm -rf /opt/match.old
if [ -d /opt/match ]; then mv /opt/match /opt/match.old; fi
mv /opt/match.new /opt/match
systemctl restart cgf-match
curl -fsS --retry 15 --retry-delay 1 --retry-connrefused http://127.0.0.1:8090/health
"""

SERVICE = """[Unit]
Description=CGF match server
After=network-online.target
Wants=network-online.target

[Service]
ExecStart=/usr/local/bin/cgf-node /opt/match/index.js
EnvironmentFile=/etc/cgf-match.env
Environment=NODE_ENV=production
DynamicUser=yes
ProtectSystem=strict
ProtectHome=yes
NoNewPrivileges=yes
LimitNOFILE=8192
Restart=always
RestartSec=2

[Install]
WantedBy=multi-user.target
"""

CADDY_SERVICE = """[Unit]
Description=Caddy, TLS for the match server
After=network-online.target
Wants=network-online.target

[Service]
ExecStart=/usr/local/bin/caddy run --config /etc/caddy/Caddyfile
Environment=XDG_DATA_HOME=/var/lib/caddy XDG_CONFIG_HOME=/var/lib/caddy
DynamicUser=yes
StateDirectory=caddy
AmbientCapabilities=CAP_NET_BIND_SERVICE
ProtectSystem=strict
ProtectHome=yes
NoNewPrivileges=yes
LimitNOFILE=8192
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
"""

CADDYFILE = f"""{HOST} {{
	reverse_proxy /table 127.0.0.1:8091
	reverse_proxy /player-table 127.0.0.1:8092
	reverse_proxy 127.0.0.1:8090
}}
"""


def write(path, text):
    return f"base64 -d > {path} <<'END'\n{base64.b64encode(text.encode()).decode()}\nEND\n"


BOOT = f"""#!/bin/bash
set -euxo pipefail
dnf install -y nodejs22 unzip tar
ln -sf "$(command -v node-22 || command -v node)" /usr/local/bin/cgf-node
curl -fsSL -o /tmp/caddy.tar.gz https://github.com/caddyserver/caddy/releases/download/v{CADDY}/caddy_{CADDY}_linux_arm64.tar.gz
echo "{CADDY_SHA512}  /tmp/caddy.tar.gz" | sha512sum -c
tar -xzf /tmp/caddy.tar.gz -C /usr/local/bin caddy
mkdir -p /etc/caddy
{write("/etc/caddy/Caddyfile", CADDYFILE)}{write("/etc/systemd/system/cgf-match.service", SERVICE)}{write("/etc/systemd/system/cgf-caddy.service", CADDY_SERVICE)}{write("/usr/local/bin/cgf-match-update", UPDATE)}chmod 755 /usr/local/bin/cgf-match-update
systemctl daemon-reload
systemctl enable cgf-match cgf-caddy
systemctl start cgf-caddy
/usr/local/bin/cgf-match-update
"""


def aws(*args, missing=None):
    """Runs a command. When the error names `missing`, returns None instead of stopping."""
    done = subprocess.run(["aws", *args, "--region", REGION, "--output", "json"], capture_output=True, text=True, encoding="utf-8",
                          env={**os.environ, "PYTHONUTF8": "1"})
    if done.returncode == 0:
        return json.loads(done.stdout) if done.stdout.strip() else {}
    if missing and missing in done.stderr:
        return None
    sys.exit(done.stderr.strip())


def aws_input(service, command, data):
    """The data goes through a private file, so a secret is not visible in the list of processes."""
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "input.json"
        path.write_text(json.dumps(data), encoding="utf-8")
        return aws(service, command, "--cli-input-json", path.as_uri().replace("file:///", "file://"))


def ensure_key():
    if aws("ssm", "get-parameter", "--name", PARAMETER, missing="ParameterNotFound") is None:
        aws_input("ssm", "put-parameter", {"Name": PARAMETER, "Type": "SecureString", "Value": secrets.token_hex(32)})
        print("ticket key created")


def upload_code():
    folder = ROOT / "apps/match"
    subprocess.run(["npm.cmd" if sys.platform == "win32" else "npm", "ci", "--omit=dev", "--silent"], cwd=folder, check=True)
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w", zipfile.ZIP_DEFLATED) as archive:
        for path in folder.rglob("*"):
            if path.is_file() and not path.name.endswith(".test.js"):
                archive.write(path, path.relative_to(folder).as_posix())
    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp) / "match.zip"
        path.write_bytes(data.getvalue())
        aws("s3api", "put-object", "--bucket", BUCKET, "--key", CODE, "--body", str(path))
    print("code uploaded")


def ensure_role():
    if aws("iam", "get-role", "--role-name", NAME, missing="NoSuchEntity") is None:
        trust = {"Version": "2012-10-17", "Statement": [{"Effect": "Allow", "Principal": {"Service": "ec2.amazonaws.com"}, "Action": "sts:AssumeRole"}]}
        aws("iam", "create-role", "--role-name", NAME, "--assume-role-policy-document", json.dumps(trust))
        aws("iam", "create-instance-profile", "--instance-profile-name", NAME)
        aws("iam", "add-role-to-instance-profile", "--instance-profile-name", NAME, "--role-name", NAME)
        print("role created")
        time.sleep(15)
    aws("iam", "attach-role-policy", "--role-name", NAME, "--policy-arn", "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore")
    # The managed policy reads every parameter and could read other secrets of the account, so all but these two are denied.
    aws("iam", "put-role-policy", "--role-name", NAME, "--policy-name", "match", "--policy-document", json.dumps({
        "Version": "2012-10-17", "Statement": [
            {"Effect": "Allow", "Action": "s3:GetObject", "Resource": [f"arn:aws:s3:::{BUCKET}/{name}" for name in (CODE, TABLES_CODE)]},
            {"Effect": "Deny", "Action": ["ssm:GetParameter", "ssm:GetParameters"],
             "NotResource": [f"arn:aws:ssm:{REGION}:{ACCOUNT}:parameter{name}" for name in (PARAMETER, TABLES_PARAMETER)]},
        ]}))


def ensure_group(vpc):
    found = aws("ec2", "describe-security-groups", "--filters", f"Name=group-name,Values={NAME}", f"Name=vpc-id,Values={vpc}")["SecurityGroups"]
    if found:
        return found[0]["GroupId"]
    group = aws("ec2", "create-security-group", "--group-name", NAME, "--description", "CGF match server, HTTPS only", "--vpc-id", vpc)["GroupId"]
    # Port 80 is for the certificate and the redirect to HTTPS.
    for port in ("80", "443"):
        aws("ec2", "authorize-security-group-ingress", "--group-id", group, "--protocol", "tcp", "--port", port, "--cidr", "0.0.0.0/0")
    return group


def ensure_machine():
    found = [item for part in aws("ec2", "describe-instances", "--filters", f"Name=tag:Name,Values={NAME}",
                                  "Name=instance-state-name,Values=pending,running,stopping,stopped")["Reservations"] for item in part["Instances"]]
    if found:
        return found[0]["InstanceId"], False
    vpc = aws("ec2", "describe-vpcs", "--filters", "Name=is-default,Values=true")["Vpcs"][0]["VpcId"]
    tags = [{"Key": "Name", "Value": NAME}, {"Key": "project", "Value": "customgamesfactory"}]
    machine = aws_input("ec2", "run-instances", {
        "ImageId": aws("ssm", "get-parameter", "--name", IMAGE)["Parameter"]["Value"],
        "InstanceType": TYPE, "MinCount": 1, "MaxCount": 1,
        "SecurityGroupIds": [ensure_group(vpc)],
        "IamInstanceProfile": {"Name": NAME},
        "UserData": base64.b64encode(BOOT.encode()).decode(),
        # Without this a busy processor would cost extra. Now it only slows down.
        "CreditSpecification": {"CpuCredits": "standard"},
        "MetadataOptions": {"HttpTokens": "required", "HttpPutResponseHopLimit": 1},
        "BlockDeviceMappings": [{"DeviceName": "/dev/xvda", "Ebs": {"VolumeSize": 8, "VolumeType": "gp3", "Encrypted": True, "DeleteOnTermination": True}}],
        "TagSpecifications": [{"ResourceType": kind, "Tags": tags} for kind in ("instance", "volume")],
    })["Instances"][0]["InstanceId"]
    print("machine", machine)
    aws("ec2", "wait", "instance-running", "--instance-ids", machine)
    return machine, True


def ensure_address(machine):
    found = aws("ec2", "describe-addresses", "--filters", f"Name=tag:Name,Values={NAME}")["Addresses"]
    if not found:
        aws("ec2", "allocate-address", "--domain", "vpc", "--tag-specifications",
            json.dumps([{"ResourceType": "elastic-ip", "Tags": [{"Key": "Name", "Value": NAME}, {"Key": "project", "Value": "customgamesfactory"}]}]))
        found = aws("ec2", "describe-addresses", "--filters", f"Name=tag:Name,Values={NAME}")["Addresses"]
    if found[0].get("InstanceId") != machine:
        aws("ec2", "associate-address", "--allocation-id", found[0]["AllocationId"], "--instance-id", machine)
    aws("route53", "change-resource-record-sets", "--hosted-zone-id", ZONE, "--change-batch", json.dumps({"Changes": [{
        "Action": "UPSERT", "ResourceRecordSet": {"Name": HOST, "Type": "A", "TTL": 300, "ResourceRecords": [{"Value": found[0]["PublicIp"]}]}}]}))
    print(HOST, found[0]["PublicIp"])
    return found[0]["PublicIp"]


def run_there(machine, command):
    sent = aws_input("ssm", "send-command", {"InstanceIds": [machine], "DocumentName": "AWS-RunShellScript", "Parameters": {"commands": [command]}})
    for _ in range(60):
        time.sleep(2)
        done = aws("ssm", "get-command-invocation", "--command-id", sent["Command"]["CommandId"], "--instance-id", machine, missing="InvocationDoesNotExist")
        if done and done["Status"] not in ("Pending", "InProgress", "Delayed"):
            print(done["Status"], done["StandardOutputContent"].strip(), done["StandardErrorContent"].strip())
            return done["Status"] == "Success"
    return False


def wait_public(address):
    """Goes straight to the address, because this computer may still remember that the name did not exist."""
    for _ in range(60):
        try:
            line = http.client.HTTPSConnection(HOST, timeout=5)
            line.sock = ssl.create_default_context().wrap_socket(socket.create_connection((address, 443), 5), server_hostname=HOST)
            line.request("GET", "/health")
            if json.load(line.getresponse()).get("ok"):
                print("public", f"https://{HOST}/health")
                return
        except (OSError, http.client.HTTPException):
            pass
        time.sleep(5)
    sys.exit(f"https://{HOST}/health does not answer")


def set_tickets(on):
    config = aws("lambda", "get-function-configuration", "--function-name", LOBBY)
    variables = config.get("Environment", {}).get("Variables", {})
    for name in ("MATCH_TICKET_KEY", "MATCH_URL"):
        variables.pop(name, None)
    if on:
        variables["MATCH_TICKET_KEY"] = aws("ssm", "get-parameter", "--name", PARAMETER, "--with-decryption")["Parameter"]["Value"]
        variables["MATCH_URL"] = f"wss://{HOST}/match"
    aws_input("lambda", "update-function-configuration", {"FunctionName": LOBBY, "Environment": {"Variables": variables}})
    aws("lambda", "wait", "function-updated", "--function-name", LOBBY)
    print("tickets", "on" if on else "off")


def main():
    options = set(sys.argv[1:])
    if options - {"--connect", "--off"}:
        sys.exit(__doc__)
    if "--off" in options:
        return set_tickets(False)
    ensure_key()
    upload_code()
    ensure_role()
    machine, fresh = ensure_machine()
    address = ensure_address(machine)
    if not fresh and not run_there(machine, "/usr/local/bin/cgf-match-update"):
        sys.exit("the new code did not start")
    wait_public(address)
    if "--connect" in options:
        set_tickets(True)


if __name__ == "__main__":
    main()
