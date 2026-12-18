#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
aws s3 sync "$ROOT/apps/web" "s3://customgamesfactory-web-000475613569" --delete --cache-control "no-cache"
aws cloudfront create-invalidation --distribution-id E3J785N4DLVDWF --paths "/*"
