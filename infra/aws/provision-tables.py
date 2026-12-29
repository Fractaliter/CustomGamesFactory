"""Run the table servers (tools/tables in CGFClient) next to the match server, on the same EC2 machine. Safe to re-run. No extra cost.

There are two of them with the same code: one for official board games, and one for games made by players, which has its own limits
of memory and processor. A bad game of a player can stop only that one.

  CGF_CLIENT=<client repo> python infra/aws/provision-tables.py            the newest code on the machine
  CGF_CLIENT=<client repo> python infra/aws/provision-tables.py --connect  also opens rooms of board games
  python infra/aws/provision-tables.py --off                               no new tables; those in progress play to the end
  --connect-players and --off-players                                      the same for games of players

Needs the .NET SDK 9 for all but the two that close. A restart of the table server does not end games: they come back from the disk.
The first run adds a path to Caddy. That cuts every line once, and clients come back by themselves in a few seconds.
"""
import importlib.util
import json
import os
import secrets
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

spec = importlib.util.spec_from_file_location("match", Path(__file__).with_name("provision-match.py"))
match = importlib.util.module_from_spec(spec)
spec.loader.exec_module(match)
aws, aws_input = match.aws, match.aws_input

CODE = match.TABLES_CODE
PARAMETER = match.TABLES_PARAMETER
TABLE = "customgamesfactory-lobby"
PACKS = "https://dcebka9tigz8y.cloudfront.net"
# The record in the table and the path on the machine.
OFFICIAL, PLAYERS = ("tables", "/table"), ("player-tables", "/player-table")

SERVICE = """[Unit]
Description=CGF table server, NAME
After=network-online.target
Wants=network-online.target

[Service]
ExecStart=/opt/tables/cgf-tables
WorkingDirectory=/opt/tables
EnvironmentFile=/etc/NAME.env
Environment=DOTNET_EnableDiagnostics=0
# .NET cannot open HTTPS without a home folder, and a dynamic user has none.
Environment=HOME=/var/lib/NAME
DynamicUser=yes
StateDirectory=NAME
StateDirectoryMode=0700
ProtectSystem=strict
ProtectHome=yes
NoNewPrivileges=yes
LimitNOFILE=8192
# The match server on this machine comes first.
MemoryMax=MEMORY
CPUWeight=WEIGHT
Restart=always
RestartSec=2

[Install]
WantedBy=multi-user.target
"""


def service(name, memory, weight):
    return SERVICE.replace("NAME", name).replace("MEMORY", memory).replace("WEIGHT", str(weight))


UPDATE = f"""#!/bin/bash
set -euo pipefail
umask 077
aws s3 cp s3://{match.BUCKET}/{CODE} /tmp/tables.zip --region {match.REGION} --only-show-errors
rm -rf /opt/tables.new && mkdir -p /opt/tables.new
unzip -q /tmp/tables.zip -d /opt/tables.new
chmod -R a+rX /opt/tables.new && chmod 755 /opt/tables.new/cgf-tables
key=$(aws ssm get-parameter --name {PARAMETER} --with-decryption --query Parameter.Value --output text --region {match.REGION})
printf 'TABLE_TICKET_KEY=%s\\nTABLE_SITE=https://customgamesfactory.com\\nTABLE_STATE=/var/lib/cgf-tables\\nHOST=127.0.0.1\\nPORT=8091\\n' "$key" > /etc/cgf-tables.env
printf 'TABLE_TICKET_KEY=%s\\nTABLE_PACKS={PACKS}\\nTABLE_STATE=/var/lib/cgf-player-tables\\nTABLE_MAX=40\\nHOST=127.0.0.1\\nPORT=8092\\n' "$key" > /etc/cgf-player-tables.env
rm -rf /opt/tables.old
if [ -d /opt/tables ]; then mv /opt/tables /opt/tables.old; fi
mv /opt/tables.new /opt/tables
systemctl daemon-reload
systemctl enable -q cgf-tables cgf-player-tables
systemctl restart cgf-tables cgf-player-tables
for port in 8091 8092; do curl -fsS --retry 15 --retry-delay 1 --retry-connrefused http://127.0.0.1:$port/health; done
if ! cmp -s /etc/caddy/Caddyfile.new /etc/caddy/Caddyfile; then
  /usr/local/bin/caddy validate --adapter caddyfile --config /etc/caddy/Caddyfile.new
  cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.old
  cp /etc/caddy/Caddyfile.new /etc/caddy/Caddyfile
  chmod 644 /etc/caddy/Caddyfile
  XDG_CONFIG_HOME=/tmp XDG_DATA_HOME=/tmp /usr/local/bin/caddy reload --config /etc/caddy/Caddyfile
fi
"""


def ensure_key():
    if aws("ssm", "get-parameter", "--name", PARAMETER, missing="ParameterNotFound") is None:
        aws_input("ssm", "put-parameter", {"Name": PARAMETER, "Type": "SecureString", "Value": secrets.token_hex(32)})
        print("ticket key created")


def upload_code():
    client = os.environ.get("CGF_CLIENT") or sys.exit("CGF_CLIENT must name the client repo")
    with tempfile.TemporaryDirectory() as temp:
        out = Path(temp) / "out"
        # Self-contained, so the machine needs no .NET.
        subprocess.run(["dotnet", "publish", str(Path(client) / "tools/tables/CgfTables.csproj"), "-c", "Release", "-r", "linux-arm64", "--self-contained",
                        "-p:InvariantGlobalization=true", f"-p:BaseIntermediateOutputPath={(Path(temp) / 'obj').as_posix()}/", "-v", "q", "--nologo", "-o", str(out)], check=True)
        # A wrong library would start and then fail at the first table.
        library = (out / "libcgf_luau.so").read_bytes()
        if library[:4] != b"\x7fELF" or library[18] != 0xB7:
            sys.exit("libcgf_luau.so is not for ARM; is Git LFS content here?")
        path = Path(temp) / "tables.zip"
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
            for file in out.rglob("*"):
                if file.is_file() and file.suffix not in (".pdb", ".dll.config"):
                    archive.write(file, file.relative_to(out).as_posix())
        aws("s3api", "put-object", "--bucket", match.BUCKET, "--key", CODE, "--body", str(path))
        print("code uploaded,", path.stat().st_size // 1048576, "MB")


def lobby_key():
    config = aws("lambda", "get-function-configuration", "--function-name", match.LOBBY)
    variables = config.get("Environment", {}).get("Variables", {})
    key = aws("ssm", "get-parameter", "--name", PARAMETER, "--with-decryption")["Parameter"]["Value"]
    if variables.get("TABLE_TICKET_KEY") == key:
        return
    variables["TABLE_TICKET_KEY"] = key
    aws_input("lambda", "update-function-configuration", {"FunctionName": match.LOBBY, "Environment": {"Variables": variables}})
    aws("lambda", "wait", "function-updated", "--function-name", match.LOBBY)
    print("the API can write tickets")


def set_open(which, on):
    """The list of servers. Another machine is one more entry here."""
    name, path = which
    row, address = {"pk": {"S": "SERVERS"}, "sk": {"S": name}}, f"wss://{match.HOST}{path}"
    found = aws("dynamodb", "get-item", "--table-name", TABLE, "--key", json.dumps(row)).get("Item", {})
    servers = [one for one in found.get("servers", {}).get("L", []) if one["M"]["url"]["S"] != address]
    servers.append({"M": {"url": {"S": address}, "open": {"BOOL": on}}})
    aws_input("dynamodb", "put-item", {"TableName": TABLE, "Item": {**row, "servers": {"L": servers}}})
    print(name, "open" if on else "closed")


def main():
    options = set(sys.argv[1:])
    if options - {"--connect", "--off", "--connect-players", "--off-players"}:
        sys.exit(__doc__)
    closed = [which for option, which in (("--off", OFFICIAL), ("--off-players", PLAYERS)) if option in options]
    if closed:
        for which in closed:
            set_open(which, False)
        return
    ensure_key()
    upload_code()
    match.ensure_role()
    machine, fresh = match.ensure_machine()
    if fresh:
        sys.exit("the machine of the match server was not there; run provision-match.py first")
    units = {"cgf-tables": service("cgf-tables", "450M", 50), "cgf-player-tables": service("cgf-player-tables", "220M", 20)}
    files = "".join(match.write(f"/etc/systemd/system/{name}.service", text) for name, text in units.items())
    files += match.write("/etc/caddy/Caddyfile.new", match.CADDYFILE) + match.write("/usr/local/bin/cgf-tables-update", UPDATE)
    if not match.run_there(machine, "set -e\n" + files + "chmod 755 /usr/local/bin/cgf-tables-update\n/usr/local/bin/cgf-tables-update"):
        sys.exit("the table server did not start")
    for option, which in (("--connect", OFFICIAL), ("--connect-players", PLAYERS)):
        if option in options:
            lobby_key()
            set_open(which, True)


if __name__ == "__main__":
    main()
