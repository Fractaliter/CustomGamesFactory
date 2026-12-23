"""Let the site set up MFA and delete an account: Cognito asks for the scope aws.cognito.signin.user.admin. Safe to re-run.

Run it before the site asks for this scope in config.js. In the other order nobody can log in.
"""
import json
import subprocess
import sys

REGION = "eu-central-1"
POOL = "eu-central-1_NorRzV51K"
CLIENT = "57849qaieocpv5h984nuh6qc84"
SCOPE = "aws.cognito.signin.user.admin"


def aws(*args):
    done = subprocess.run(["aws", "cognito-idp", *args, "--region", REGION, "--output", "json"], capture_output=True, text=True, encoding="utf-8")
    if done.returncode:
        sys.exit(done.stderr.strip())
    return json.loads(done.stdout)["UserPoolClient"]


client = aws("describe-user-pool-client", "--user-pool-id", POOL, "--client-id", CLIENT)
if SCOPE in client["AllowedOAuthScopes"]:
    print("scope already allowed")
else:
    # An update replaces every setting, so all of them go back.
    for name in ("CreationDate", "LastModifiedDate", "ClientSecret"):
        client.pop(name, None)
    before = dict(client)
    client["AllowedOAuthScopes"] = [*client["AllowedOAuthScopes"], SCOPE]
    after = aws("update-user-pool-client", "--cli-input-json", json.dumps(client))
    plain = lambda value: sorted(value) if isinstance(value, list) else value
    lost = [name for name in before if name != "AllowedOAuthScopes" and plain(after.get(name)) != plain(before[name])]
    print("scope allowed" if not lost else "scope allowed, check these settings: " + ", ".join(lost))
