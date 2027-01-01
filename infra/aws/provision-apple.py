"""Signing in with Apple, in the game only. Safe to re-run. Design: docs/plan-logowania.md

  python infra/aws/provision-apple.py                                             says what is there, changes nothing
  python infra/aws/provision-apple.py --live <Services ID> <Key ID> <AuthKey.p8>  gives the key to the real accounts

First at Apple (developer.apple.com, Certificates, Identifiers & Profiles):
  the App ID com.customgamesfactory.client has "Sign in with Apple",
  a Services ID has the domain and the return address that this script prints,
  a key has "Sign in with Apple" and the same App ID. Apple lets its file be downloaded once.

The key goes from the file straight to Cognito. It is never printed or saved here.
"""
import importlib.util
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("provision_google", HERE / "provision-google.py")
google = importlib.util.module_from_spec(spec)
spec.loader.exec_module(google)
login, aws = google.login, google.aws
NAME, TEAM = "SignInWithApple", "85N835PGTC"


def read_key(service, key, file):
    if not re.fullmatch(r"[A-Za-z0-9.-]+\.[A-Za-z0-9.-]+", service) or service == "com.customgamesfactory.client":
        sys.exit("the first one is the Services ID, not the id of the app")
    if not re.fullmatch(r"[A-Z0-9]{10}", key):
        sys.exit("a Key ID has 10 letters and digits")
    lines = Path(file).read_text(encoding="utf-8").strip().splitlines()
    if len(lines) < 3 or lines[0] != "-----BEGIN PRIVATE KEY-----" or lines[-1] != "-----END PRIVATE KEY-----":
        sys.exit("this is not a key file from Apple")
    # Cognito takes the key without its first and last line.
    return {"client_id": service, "team_id": TEAM, "key_id": key, "private_key": "".join(lines[1:-1])}


def live(service, key, file):
    details = {**read_key(service, key, file), "authorize_scopes": "email"}
    body = {"UserPoolId": login.POOL, "ProviderName": NAME, "ProviderDetails": details, "AttributeMapping": google.MAPPING}
    # The function that joins accounts has to know Apple before anybody comes in with it.
    google.trigger(login.POOL, google.function("customgamesfactory-signup", login.POOL))
    if aws("cognito-idp", "describe-identity-provider", "--user-pool-id", login.POOL, "--provider-name", NAME, missing="ResourceNotFoundException") is None:
        aws("cognito-idp", "create-identity-provider", body={**body, "ProviderType": NAME})
    else:
        aws("cognito-idp", "update-identity-provider", body=body)
    print("Apple ready:", service)
    google.let_in(login.POOL, login.CLIENTS["game"], NAME)


def look():
    known = aws("cognito-idp", "list-identity-providers", "--user-pool-id", login.POOL)["Providers"]
    print("providers:", ", ".join(item["ProviderName"] for item in known) or "none")
    print("game:", ", ".join(google.client_now(login.POOL, login.CLIENTS["game"])["SupportedIdentityProviders"]))
    print("at Apple, domain:", login.DOMAIN)
    print("at Apple, return address:", f"https://{login.DOMAIN}/oauth2/idpresponse")


def main():
    options = sys.argv[1:]
    if not options:
        look()
    elif options[0] == "--live" and len(options) == 4:
        live(*options[1:])
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
