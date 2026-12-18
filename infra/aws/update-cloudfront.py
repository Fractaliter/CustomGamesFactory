"""Attach the SPA/www CloudFront function and error mapping. Safe to re-run."""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

DIST_ID = "E3J785N4DLVDWF"
FUNCTION_NAME = "customgamesfactory-web-viewer"
ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "edge" / "viewer-request.js"


def aws(*args, check=True):
    result = subprocess.run(["aws", *args], capture_output=True, text=True)
    if check and result.returncode != 0:
        sys.stderr.write(result.stderr)
        raise SystemExit(result.returncode)
    return result


def main():
    described = aws("cloudfront", "describe-function", "--name", FUNCTION_NAME, "--output", "json", check=False)
    if described.returncode != 0:
        created = aws(
            "cloudfront",
            "create-function",
            "--name",
            FUNCTION_NAME,
            "--function-config",
            "Comment=CustomGamesFactory web,Runtime=cloudfront-js-2.0",
            "--function-code",
            f"fileb://{SOURCE}",
            "--output",
            "json",
        )
        etag = json.loads(created.stdout)["ETag"]
        print("function created")
    else:
        etag = json.loads(described.stdout)["ETag"]
        updated = aws(
            "cloudfront",
            "update-function",
            "--name",
            FUNCTION_NAME,
            "--if-match",
            etag,
            "--function-config",
            "Comment=CustomGamesFactory web,Runtime=cloudfront-js-2.0",
            "--function-code",
            f"fileb://{SOURCE}",
            "--output",
            "json",
        )
        etag = json.loads(updated.stdout)["ETag"]
        print("function updated")

    aws("cloudfront", "publish-function", "--name", FUNCTION_NAME, "--if-match", etag)
    live = aws(
        "cloudfront",
        "describe-function",
        "--name",
        FUNCTION_NAME,
        "--stage",
        "LIVE",
        "--output",
        "json",
    )
    arn = json.loads(live.stdout)["FunctionSummary"]["FunctionMetadata"]["FunctionARN"]
    print("function live", arn)

    current = json.loads(aws("cloudfront", "get-distribution-config", "--id", DIST_ID, "--output", "json").stdout)
    config = current["DistributionConfig"]
    config["DefaultCacheBehavior"]["FunctionAssociations"] = {
        "Quantity": 1,
        "Items": [{"EventType": "viewer-request", "FunctionARN": arn}],
    }
    config["CustomErrorResponses"] = {
        "Quantity": 2,
        "Items": [
            {
                "ErrorCode": 403,
                "ResponsePagePath": "/index.html",
                "ResponseCode": "200",
                "ErrorCachingMinTTL": 0,
            },
            {
                "ErrorCode": 404,
                "ResponsePagePath": "/index.html",
                "ResponseCode": "200",
                "ErrorCachingMinTTL": 0,
            },
        ],
    }
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as handle:
        json.dump(config, handle)
        tmp = handle.name
    aws(
        "cloudfront",
        "update-distribution",
        "--id",
        DIST_ID,
        "--if-match",
        current["ETag"],
        "--distribution-config",
        f"file://{tmp}",
    )
    print("distribution update submitted", DIST_ID)


if __name__ == "__main__":
    main()
