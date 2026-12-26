"""The look of the Cognito sign-in page, Polish e-mails with codes and our own address of signing in. Safe to re-run.

  python infra/aws/provision-login.py            says what differs, changes nothing
  python infra/aws/provision-login.py --look     our colours, background and logo for the site and the game
  python infra/aws/provision-login.py --mail     Polish e-mail with a code
  python infra/aws/provision-login.py --domain   auth.customgamesfactory.com next to the old address

Every change first saves the present settings in infra/aws/.tmp-login. Design: docs/plan-logowania.md
"""
import base64
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
REGION = "eu-central-1"
POOL = "eu-central-1_NorRzV51K"
CLIENTS = {"site": "57849qaieocpv5h984nuh6qc84", "game": "pg5rlljpurihvkqkbsoe6don0"}
DOMAIN = "auth.customgamesfactory.com"
ZONE = "Z0312362PFG8M68REMIJ"
# The same for every CloudFront address.
CLOUDFRONT_ZONE = "Z2FDTNDATAQYW2"
LOOK = HERE / "login"
ASSETS = [("PAGE_BACKGROUND", "JPEG", "back.jpg"), ("FORM_LOGO", "PNG", "logo.png"), ("FAVICON_ICO", "ICO", "favicon.ico")]
MAIL = {
    "DefaultEmailOption": "CONFIRM_WITH_CODE",
    "EmailSubject": "Kod do konta Custom Games Factory",
    "EmailMessage": "Twój kod do konta Custom Games Factory: <b>{####}</b><br><br>Wpisz go na ekranie, na którym o niego poproszono. "
                    "Jeśli to nie Ty, zignoruj tę wiadomość i nikomu nie podawaj kodu.",
}
# What describe-user-pool returns and update-user-pool accepts. A field left out goes back to its default.
POOL_FIELDS = ("Policies", "DeletionProtection", "LambdaConfig", "AutoVerifiedAttributes", "SmsVerificationMessage", "EmailVerificationMessage",
               "EmailVerificationSubject", "VerificationMessageTemplate", "SmsAuthenticationMessage", "UserAttributeUpdateSettings", "MfaConfiguration",
               "DeviceConfiguration", "EmailConfiguration", "SmsConfiguration", "UserPoolTags", "AdminCreateUserConfig", "UserPoolAddOns",
               "AccountRecoverySetting", "UserPoolTier")


def aws(*args, region=REGION, body=None, missing=None):
    """Runs a command, with a long request in a file. When the error names `missing`, returns None instead of stopping."""
    with tempfile.TemporaryDirectory() as folder:
        if body is not None:
            file = Path(folder) / "body.json"
            file.write_text(json.dumps(body), encoding="utf-8")
            args = (*args, "--cli-input-json", file.as_uri().replace("file:///", "file://"))
        done = subprocess.run(["aws", *args, "--region", region, "--output", "json"], capture_output=True, text=True, encoding="utf-8",
                              env={**os.environ, "PYTHONUTF8": "1", "AWS_CLI_OUTPUT_ENCODING": "UTF-8"})
    if done.returncode == 0:
        return json.loads(done.stdout) if done.stdout.strip() else {}
    if missing and missing in done.stderr:
        return None
    sys.exit(done.stderr.strip())


def save(name, value):
    folder = HERE / ".tmp-login"
    folder.mkdir(exist_ok=True)
    path = folder / f"{time.strftime('%Y%m%d-%H%M%S')}-{name}.json"
    path.write_text(json.dumps(value, indent=1), encoding="utf-8")
    print("saved before the change:", path)


def style_of(client):
    return aws("cognito-idp", "describe-managed-login-branding-by-client", "--user-pool-id", POOL, "--client-id", client, "--return-merged-resources")["ManagedLoginBranding"]


def merge(base, changes, path=""):
    """Puts the changes on a copy of base. Stops at a name which Cognito does not have."""
    result = dict(base)
    for key, value in changes.items():
        if key not in base:
            sys.exit(f"Cognito has no setting {path}{key}")
        result[key] = merge(base[key], value, f"{path}{key}.") if isinstance(value, dict) else value
    return result


def wanted_look(style):
    return merge(style["Settings"], json.loads((LOOK / "look.json").read_text(encoding="utf-8")))


def look(write):
    assets = [{"Category": category, "ColorMode": "DARK", "Extension": extension, "Bytes": base64.b64encode((LOOK / name).read_bytes()).decode()}
              for category, extension, name in ASSETS]
    for name, client in CLIENTS.items():
        style = style_of(client)
        settings = wanted_look(style)
        have = {(item["Category"], item["ColorMode"]): item.get("Bytes") for item in style["Assets"]}
        if settings == style["Settings"] and all(have.get((item["Category"], "DARK")) == item["Bytes"] for item in assets):
            print("look:", name, "ready")
            continue
        if not write:
            print("look:", name, "to change")
            continue
        save("look-" + name, style)
        aws("cognito-idp", "update-managed-login-branding", body={
            "UserPoolId": POOL, "ManagedLoginBrandingId": style["ManagedLoginBrandingId"], "UseCognitoProvidedValues": False, "Settings": settings, "Assets": assets})
        print("look:", name, "changed")


def pool():
    return aws("cognito-idp", "describe-user-pool", "--user-pool-id", POOL)["UserPool"]


def pool_request(before):
    """The whole present pool with a new e-mail."""
    request = {name: before[name] for name in POOL_FIELDS if name in before and not name.startswith("EmailVerification")}
    # The old name of Policies.PasswordPolicy.TemporaryPasswordValidityDays, refused next to the new one.
    request["AdminCreateUserConfig"] = {key: value for key, value in before.get("AdminCreateUserConfig", {}).items() if key != "UnusedAccountValidityDays"}
    request["VerificationMessageTemplate"] = {**before.get("VerificationMessageTemplate", {}), **MAIL}
    return {"UserPoolId": POOL, **request}


def rest_of(value):
    """All that a new e-mail must not change."""
    own = ("LastModifiedDate", "EstimatedNumberOfUsers", "VerificationMessageTemplate", "EmailVerificationMessage", "EmailVerificationSubject")
    return {key: item for key, item in value.items() if key not in own}


def mail(write):
    before = pool()
    if all(before.get("VerificationMessageTemplate", {}).get(key) == value for key, value in MAIL.items()):
        return print("mail: ready")
    if not write:
        return print("mail: to change")
    mfa = aws("cognito-idp", "get-user-pool-mfa-config", "--user-pool-id", POOL)
    save("pool", {"pool": before, "mfa": mfa})
    aws("cognito-idp", "update-user-pool", body=pool_request(before))
    if aws("cognito-idp", "get-user-pool-mfa-config", "--user-pool-id", POOL) != mfa:
        aws("cognito-idp", "set-user-pool-mfa-config", body={"UserPoolId": POOL, **mfa})
    after = pool()
    lost = [key for key in {**rest_of(before), **rest_of(after)} if before.get(key) != after.get(key)]
    if lost or aws("cognito-idp", "get-user-pool-mfa-config", "--user-pool-id", POOL) != mfa:
        sys.exit("mail: changed, but so did: " + (", ".join(lost) or "MFA") + ". Compare with the saved file.")
    print("mail: changed")


def record(changes):
    done = aws("route53", "change-resource-record-sets", body={"HostedZoneId": ZONE, "ChangeBatch": {
        "Changes": [{"Action": "UPSERT", "ResourceRecordSet": item} for item in changes]}})
    aws("route53", "wait", "resource-record-sets-changed", "--id", done["ChangeInfo"]["Id"])


def certificate():
    listed = aws("acm", "list-certificates", region="us-east-1")["CertificateSummaryList"]
    arn = next((item["CertificateArn"] for item in listed if item["DomainName"] == DOMAIN), None)
    if not arn:
        arn = aws("acm", "request-certificate", "--domain-name", DOMAIN, "--validation-method", "DNS", "--idempotency-token", "cgfauth", region="us-east-1")["CertificateArn"]
        print("domain: certificate requested")
    for _ in range(90):
        found = aws("acm", "describe-certificate", "--certificate-arn", arn, region="us-east-1")["Certificate"]
        if found["Status"] == "ISSUED":
            return arn
        if found["Status"] != "PENDING_VALIDATION":
            sys.exit("domain: certificate " + found["Status"])
        proof = found["DomainValidationOptions"][0].get("ResourceRecord")
        if proof:
            record([{"Name": proof["Name"], "Type": proof["Type"], "TTL": 300, "ResourceRecords": [{"Value": proof["Value"]}]}])
        time.sleep(10)
    sys.exit("domain: the certificate still waits. Run it again later.")


def domain(write):
    describe = lambda: aws("cognito-idp", "describe-user-pool-domain", "--domain", DOMAIN).get("DomainDescription") or {}
    now = describe()
    if not write:
        return print("domain:", now.get("Status", "to create"))
    if not now.get("Domain"):
        aws("cognito-idp", "create-user-pool-domain", body={
            "UserPoolId": POOL, "Domain": DOMAIN, "ManagedLoginVersion": 2, "CustomDomainConfig": {"CertificateArn": certificate()}})
        now = describe()
        print("domain: created")
    # Until these records are here nobody can open the address.
    record([{"Name": DOMAIN, "Type": kind, "AliasTarget": {"HostedZoneId": CLOUDFRONT_ZONE, "DNSName": now["CloudFrontDistribution"], "EvaluateTargetHealth": False}}
            for kind in ("A", "AAAA")])
    print("domain:", describe()["Status"], "(it can take up to an hour before it answers)")


def main():
    options = set(sys.argv[1:])
    steps = {"--look": look, "--mail": mail, "--domain": domain}
    if options - set(steps):
        sys.exit(__doc__)
    for option, step in steps.items():
        if not options or option in options:
            step(option in options)


if __name__ == "__main__":
    main()
