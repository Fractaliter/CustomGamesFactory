"""Signing in with Google. Safe to re-run. Design: docs/plan-logowania.md

  python infra/aws/provision-google.py                  says what the real accounts still need, changes nothing
  python infra/aws/provision-google.py --trial          a separate pool of accounts for tests, with the function that joins accounts
  python infra/aws/provision-google.py --trial --key    asks for the file from Google and gives the key to the trial pool
  python infra/aws/provision-google.py --trial --delete takes the trial pool and its function away
  python infra/aws/provision-google.py --live --key     the same for the real accounts

The key goes from the file straight to Cognito. It is never printed or saved here.
"""
import importlib.util
import io
import json
import sys
import time
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("provision_login", HERE / "provision-login.py")
login = importlib.util.module_from_spec(spec)
spec.loader.exec_module(login)
aws = login.aws
ACCOUNT = "000475613569"
CODE = HERE.parents[1] / "apps/api/signup.js"
TRIAL_NAME, TRIAL_DOMAIN = "customgamesfactory-login-trial", "cgf-login-trial"
TRIAL_FILE = HERE / ".tmp-login/trial.json"
OLD_DOMAIN = "customgamesfactory.auth.eu-central-1.amazoncognito.com"
# Nothing about the name or the picture of the person.
SCOPES, MAPPING = "openid email", {"email": "email", "email_verified": "email_verified", "username": "sub"}


def package():
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w", zipfile.ZIP_DEFLATED) as archive:
        # A fixed date, so the same code gives the same package. The SDK is a part of the Lambda runtime.
        archive.writestr(zipfile.ZipInfo("index.js", (2026, 1, 1, 0, 0, 0)), CODE.read_bytes())
    return data.getvalue()


def function(name, pool):
    """The trigger with the right to look at accounts and join them in this one pool."""
    pool_arn = f"arn:aws:cognito-idp:{login.REGION}:{ACCOUNT}:userpool/{pool}"
    role = f"arn:aws:iam::{ACCOUNT}:role/{name}"
    fresh = aws("iam", "get-role", "--role-name", name, missing="NoSuchEntity") is None
    if fresh:
        aws("iam", "create-role", "--role-name", name, "--assume-role-policy-document", json.dumps({"Version": "2012-10-17", "Statement": [
            {"Effect": "Allow", "Principal": {"Service": "lambda.amazonaws.com"}, "Action": "sts:AssumeRole"}]}))
    aws("iam", "put-role-policy", "--role-name", name, "--policy-name", "signup", "--policy-document", json.dumps({"Version": "2012-10-17", "Statement": [
        {"Effect": "Allow", "Action": ["cognito-idp:ListUsers", "cognito-idp:AdminListGroupsForUser", "cognito-idp:AdminLinkProviderForUser"], "Resource": pool_arn},
        {"Effect": "Allow", "Action": ["logs:CreateLogStream", "logs:PutLogEvents"], "Resource": f"arn:aws:logs:{login.REGION}:{ACCOUNT}:log-group:/aws/lambda/{name}:*"}]}))
    if fresh:
        time.sleep(12)
    aws("logs", "create-log-group", "--log-group-name", f"/aws/lambda/{name}", missing="ResourceAlreadyExists")
    aws("logs", "put-retention-policy", "--log-group-name", f"/aws/lambda/{name}", "--retention-in-days", "30")
    file = HERE / ".tmp-login/signup.zip"
    file.parent.mkdir(exist_ok=True)
    file.write_bytes(package())
    if aws("lambda", "get-function", "--function-name", name, missing="ResourceNotFoundException") is None:
        # Cognito waits 5 seconds for an answer, and more memory means a faster start.
        aws("lambda", "create-function", "--function-name", name, "--runtime", "nodejs22.x", "--role", role, "--handler", "index.handler",
            "--timeout", "5", "--memory-size", "512", "--zip-file", f"fileb://{file}", "--tags", "project=customgamesfactory")
        aws("lambda", "wait", "function-active-v2", "--function-name", name)
    else:
        aws("lambda", "update-function-code", "--function-name", name, "--zip-file", f"fileb://{file}")
        aws("lambda", "wait", "function-updated", "--function-name", name)
    aws("lambda", "add-permission", "--function-name", name, "--statement-id", "cognito", "--action", "lambda:InvokeFunction",
        "--principal", "cognito-idp.amazonaws.com", "--source-arn", pool_arn, "--source-account", ACCOUNT, missing="ResourceConflictException")
    print("function ready:", name)
    return f"arn:aws:lambda:{login.REGION}:{ACCOUNT}:function:{name}"


def read_key(domains):
    """The file is chosen in a window. Only its name and the public number are shown."""
    from tkinter import Tk, filedialog
    window = Tk()
    window.withdraw()
    window.attributes("-topmost", True)
    path = filedialog.askopenfilename(title="Plik client_secret_….json z Google", filetypes=[("JSON", "*.json")])
    window.destroy()
    if not path:
        sys.exit("no file chosen, nothing changed")
    try:
        web = json.loads(Path(path).read_text(encoding="utf-8"))["web"]
        client, secret = web["client_id"], web["client_secret"]
    except (ValueError, KeyError, TypeError):
        sys.exit("this is not the file of a web client from Google")
    for domain in domains:
        if f"https://{domain}/oauth2/idpresponse" not in web.get("redirect_uris", []):
            print(f"note: the file does not name https://{domain}/oauth2/idpresponse. If it was added in Google later, it is fine.")
    return {"client_id": client, "client_secret": secret}


def provider(pool, key):
    body = {"UserPoolId": pool, "ProviderName": "Google", "ProviderDetails": {**key, "authorize_scopes": SCOPES}, "AttributeMapping": MAPPING}
    if aws("cognito-idp", "describe-identity-provider", "--user-pool-id", pool, "--provider-name", "Google", missing="ResourceNotFoundException") is None:
        aws("cognito-idp", "create-identity-provider", body={**body, "ProviderType": "Google"})
    else:
        aws("cognito-idp", "update-identity-provider", body=body)
    print("Google ready:", key["client_id"].split("-")[0])


def client_now(pool, client):
    return aws("cognito-idp", "describe-user-pool-client", "--user-pool-id", pool, "--client-id", client)["UserPoolClient"]


def let_in(pool, client, name="Google"):
    """One more way in, next to those that are there. The call replaces all settings of the client, so it sends the present ones back."""
    now = client_now(pool, client)
    if name in now["SupportedIdentityProviders"]:
        return print("client ready:", now["ClientName"])
    login.save("client-" + now["ClientName"], now)
    own = ("LastModifiedDate", "CreationDate", "ClientSecret")
    aws("cognito-idp", "update-user-pool-client", body={**{key: value for key, value in now.items() if key not in own}, "SupportedIdentityProviders": [*(now["SupportedIdentityProviders"] or ["COGNITO"]), name]})
    after = client_now(pool, client)
    lost = [key for key in {**now, **after} if key not in (*own, "SupportedIdentityProviders") and now.get(key) != after.get(key)]
    if lost:
        sys.exit("client changed, but so did: " + ", ".join(lost) + ". Compare with the saved file.")
    print("client changed:", now["ClientName"])


def trigger(pool, arn):
    describe = lambda: aws("cognito-idp", "describe-user-pool", "--user-pool-id", pool)["UserPool"]
    security = lambda: aws("cognito-idp", "get-user-pool-mfa-config", "--user-pool-id", pool)
    before, mfa = describe(), security()
    if before.get("LambdaConfig", {}).get("PreSignUp") == arn:
        return print("trigger ready")
    login.save("pool", {"pool": before, "mfa": mfa})
    request = {name: before[name] for name in login.POOL_FIELDS if name in before and not name.startswith("EmailVerification")}
    request["AdminCreateUserConfig"] = {key: value for key, value in before.get("AdminCreateUserConfig", {}).items() if key != "UnusedAccountValidityDays"}
    request["LambdaConfig"] = {**before.get("LambdaConfig", {}), "PreSignUp": arn}
    aws("cognito-idp", "update-user-pool", body={"UserPoolId": pool, **request})
    if security() != mfa:
        aws("cognito-idp", "set-user-pool-mfa-config", body={"UserPoolId": pool, **mfa})
    after = describe()
    own = ("LastModifiedDate", "EstimatedNumberOfUsers", "LambdaConfig")
    lost = [key for key in {**before, **after} if key not in own and before.get(key) != after.get(key)]
    if lost or security() != mfa:
        sys.exit("trigger set, but these changed too: " + (", ".join(lost) or "MFA") + ". Compare with the saved file.")
    print("trigger set")


def trial_pool():
    found = aws("cognito-idp", "list-user-pools", "--max-results", "60")["UserPools"]
    return next((item["Id"] for item in found if item["Name"] == TRIAL_NAME), None)


def trial(with_key):
    pool = trial_pool()
    if not pool:
        # The same rules as the real accounts have, without the mail limits and the protection against deleting.
        real = login.pool()
        same = ("Policies", "AutoVerifiedAttributes", "UsernameAttributes", "UserAttributeUpdateSettings", "AccountRecoverySetting", "VerificationMessageTemplate", "UserPoolTier")
        pool = aws("cognito-idp", "create-user-pool", body={"PoolName": TRIAL_NAME, **{key: real[key] for key in same if key in real},
                   "UserPoolTags": {"project": "customgamesfactory"}})["UserPool"]["Id"]
        aws("cognito-idp", "set-user-pool-mfa-config", body={"UserPoolId": pool, "SoftwareTokenMfaConfiguration": {"Enabled": True}, "MfaConfiguration": "OPTIONAL"})
        print("trial pool created:", pool)
    clients = {item["ClientName"]: item["ClientId"] for item in aws("cognito-idp", "list-user-pool-clients", "--user-pool-id", pool, "--max-results", "60")["UserPoolClients"]}
    if "web" not in clients:
        real = client_now(login.POOL, login.CLIENTS["site"])
        own = ("LastModifiedDate", "CreationDate", "ClientSecret", "ClientId", "UserPoolId", "CallbackURLs", "LogoutURLs")
        clients["web"] = aws("cognito-idp", "create-user-pool-client", body={**{key: value for key, value in real.items() if key not in own}, "UserPoolId": pool, "SupportedIdentityProviders": ["COGNITO"],
                             "CallbackURLs": ["http://localhost:8096/callback"], "LogoutURLs": ["http://localhost:8096/"]})["UserPoolClient"]["ClientId"]
        print("trial client created")
    if not aws("cognito-idp", "describe-user-pool-domain", "--domain", TRIAL_DOMAIN).get("DomainDescription", {}).get("Domain"):
        aws("cognito-idp", "create-user-pool-domain", "--domain", TRIAL_DOMAIN, "--user-pool-id", pool, "--managed-login-version", "2")
        aws("cognito-idp", "create-managed-login-branding", "--user-pool-id", pool, "--client-id", clients["web"], "--use-cognito-provided-values")
        print("trial address created")
    trigger(pool, function(TRIAL_NAME, pool))
    host = f"{TRIAL_DOMAIN}.auth.{login.REGION}.amazoncognito.com"
    known = aws("cognito-idp", "list-identity-providers", "--user-pool-id", pool)["Providers"]
    if with_key or not known:
        # Without the file a made-up key: joining accounts can be tested, signing in with Google cannot.
        provider(pool, read_key([host]) if with_key else {"client_id": "trial-without-key.apps.googleusercontent.com", "client_secret": "none"})
    let_in(pool, clients["web"])
    TRIAL_FILE.write_text(json.dumps({"region": login.REGION, "userPoolId": pool, "clientId": clients["web"], "domain": f"https://{host}",
                                      "scopes": "openid email profile aws.cognito.signin.user.admin", "apiBase": "/api", "mapAgent": False, "google": True}, indent=1), encoding="utf-8")
    print("in Google add:", f"https://{host}/oauth2/idpresponse")


def trial_delete():
    pool = trial_pool()
    if pool:
        aws("cognito-idp", "delete-user-pool-domain", "--domain", TRIAL_DOMAIN, "--user-pool-id", pool, missing="InvalidParameterException")
        aws("cognito-idp", "delete-user-pool", "--user-pool-id", pool)
    aws("lambda", "delete-function", "--function-name", TRIAL_NAME, missing="ResourceNotFoundException")
    aws("logs", "delete-log-group", "--log-group-name", f"/aws/lambda/{TRIAL_NAME}", missing="ResourceNotFoundException")
    aws("iam", "delete-role-policy", "--role-name", TRIAL_NAME, "--policy-name", "signup", missing="NoSuchEntity")
    aws("iam", "delete-role", "--role-name", TRIAL_NAME, missing="NoSuchEntity")
    TRIAL_FILE.unlink(missing_ok=True)
    print("trial deleted")


def live():
    # First the function: nobody may come in with Google before it is there.
    key = read_key([login.DOMAIN, OLD_DOMAIN])
    trigger(login.POOL, function("customgamesfactory-signup", login.POOL))
    provider(login.POOL, key)
    for client in login.CLIENTS.values():
        let_in(login.POOL, client)


def look():
    print("trigger:", login.pool().get("LambdaConfig", {}).get("PreSignUp", "to set"))
    known = aws("cognito-idp", "list-identity-providers", "--user-pool-id", login.POOL)["Providers"]
    print("providers:", ", ".join(item["ProviderName"] for item in known) or "none")
    for name, client in login.CLIENTS.items():
        print(name + ":", ", ".join(client_now(login.POOL, client)["SupportedIdentityProviders"]))
    print("trial pool:", trial_pool() or "none")


def main():
    options = frozenset(sys.argv[1:])
    steps = {frozenset(): look, frozenset({"--trial"}): lambda: trial(False), frozenset({"--trial", "--key"}): lambda: trial(True),
             frozenset({"--trial", "--delete"}): trial_delete, frozenset({"--live", "--key"}): live}
    if options not in steps:
        sys.exit(__doc__)
    steps[options]()


if __name__ == "__main__":
    main()
