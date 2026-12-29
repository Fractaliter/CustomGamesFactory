"""Security headers of the site: the content policy, HTTPS only, no frames. Safe to re-run.

  python infra/aws/provision-headers.py          the policy and its place in CloudFront
  python infra/aws/provision-headers.py --off    takes it out of CloudFront again

Run it after every change of content-security-policy.json. Needs a few minutes to reach every place.
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
NAME = "customgamesfactory-security"
DISTRIBUTION = "E3J785N4DLVDWF"


def aws(*args):
    done = subprocess.run(["aws", *args, "--output", "json"], capture_output=True, text=True)
    if done.returncode != 0:
        sys.exit(done.stderr.strip())
    return json.loads(done.stdout) if done.stdout.strip() else {}


def aws_file(option, data, *args):
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "input.json"
        path.write_text(json.dumps(data), encoding="utf-8")
        return aws(*args, option, "file://" + path.as_posix())


def ensure_policy():
    rules = json.loads((HERE / "content-security-policy.json").read_text(encoding="utf-8"))
    config = {
        "Name": NAME,
        "Comment": "Site of Custom Games Factory",
        "SecurityHeadersConfig": {
            "ContentSecurityPolicy": {"Override": True, "ContentSecurityPolicy": "; ".join(name + " " + " ".join(values) for name, values in rules.items())},
            "StrictTransportSecurity": {"Override": True, "AccessControlMaxAgeSec": 31536000},
            "ContentTypeOptions": {"Override": True},
            "FrameOptions": {"Override": True, "FrameOption": "DENY"},
            "ReferrerPolicy": {"Override": True, "ReferrerPolicy": "strict-origin-when-cross-origin"},
        },
    }
    items = aws("cloudfront", "list-response-headers-policies", "--type", "custom")["ResponseHeadersPolicyList"].get("Items", [])
    found = next((item["ResponseHeadersPolicy"]["Id"] for item in items if item["ResponseHeadersPolicy"]["ResponseHeadersPolicyConfig"]["Name"] == NAME), None)
    if not found:
        return aws_file("--response-headers-policy-config", config, "cloudfront", "create-response-headers-policy")["ResponseHeadersPolicy"]["Id"]
    tag = aws("cloudfront", "get-response-headers-policy", "--id", found)["ETag"]
    aws_file("--response-headers-policy-config", config, "cloudfront", "update-response-headers-policy", "--id", found, "--if-match", tag)
    return found


def main():
    policy = "" if "--off" in sys.argv else ensure_policy()
    current = aws("cloudfront", "get-distribution-config", "--id", DISTRIBUTION)
    config = current["DistributionConfig"]
    before = json.dumps(config)
    for place in [config["DefaultCacheBehavior"], *config.get("CacheBehaviors", {}).get("Items", [])]:
        place.pop("ResponseHeadersPolicyId", None)
        if policy:
            place["ResponseHeadersPolicyId"] = policy
    if json.dumps(config) != before:
        aws_file("--distribution-config", config, "cloudfront", "update-distribution", "--id", DISTRIBUTION, "--if-match", current["ETag"])
    print("headers", policy or "off")


if __name__ == "__main__":
    main()
