# Publishes the CloudFront viewer-request function and attaches it to the
# landing distribution. Also maps S3 403/404 to index.html. Safe to re-run.

$ErrorActionPreference = "Stop"
$DistributionId = "E3J785N4DLVDWF"
$FunctionName = "customgamesfactory-web-viewer"
$Root = $PSScriptRoot
$Source = Join-Path $Root "edge\viewer-request.js"

function Write-JsonFile([string]$Path, $Object) {
    [System.IO.File]::WriteAllText($Path, ($Object | ConvertTo-Json -Depth 20))
}

$fn = aws cloudfront describe-function --name $FunctionName --output json 2>$null | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or -not $fn) {
    $etag = (aws cloudfront create-function --name $FunctionName --function-config "Comment=CustomGamesFactory web,Runtime=cloudfront-js-2.0" --function-code "fileb://$Source" --query "ETag" --output text).Trim()
    if ($LASTEXITCODE -ne 0) { throw "create function failed" }
    Write-Host "function created"
} else {
    $etag = $fn.ETag
    $etag = (aws cloudfront update-function --name $FunctionName --if-match $etag --function-config "Comment=CustomGamesFactory web,Runtime=cloudfront-js-2.0" --function-code "fileb://$Source" --query "ETag" --output text).Trim()
    if ($LASTEXITCODE -ne 0) { throw "update function failed" }
    Write-Host "function updated"
}

aws cloudfront publish-function --name $FunctionName --if-match $etag | Out-Null
if ($LASTEXITCODE -ne 0) { throw "publish function failed" }
$arn = (aws cloudfront describe-function --name $FunctionName --stage LIVE --query "FunctionSummary.FunctionMetadata.FunctionARN" --output text).Trim()
Write-Host "function live $arn"

$current = aws cloudfront get-distribution-config --id $DistributionId --output json | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) { throw "get distribution config failed" }
$config = $current.DistributionConfig
$config.DefaultCacheBehavior.FunctionAssociations = @{
    Quantity = 1
    Items = @(
        @{
            EventType = "viewer-request"
            FunctionARN = $arn
        }
    )
}
$config.CustomErrorResponses = @{
    Quantity = 2
    Items = @(
        @{ ErrorCode = 403; ResponsePagePath = "/index.html"; ResponseCode = "200"; ErrorCachingMinTTL = 0 }
        @{ ErrorCode = 404; ResponsePagePath = "/index.html"; ResponseCode = "200"; ErrorCachingMinTTL = 0 }
    )
}

$updateFile = Join-Path $env:TEMP "cgf-web-distribution.json"
Write-JsonFile $updateFile $config
aws cloudfront update-distribution --id $DistributionId --if-match $current.ETag --distribution-config "file://$updateFile" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "update distribution failed" }
Write-Host "distribution update submitted $DistributionId"
