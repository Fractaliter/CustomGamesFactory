# Creates private S3 buckets and CloudFront distributions for the landing page
# and the pack store. Does not change DNS. Safe to re-run: existing named
# resources are reused.

$ErrorActionPreference = "Stop"
$Region = "eu-central-1"
$Account = (aws sts get-caller-identity --query Account --output text).Trim()
$WebBucket = "customgamesfactory-web-$Account"
$UploadsBucket = "customgamesfactory-uploads-$Account"
$PacksBucket = "customgamesfactory-packs-$Account"
$Root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$WebRoot = Join-Path $Root "apps\web"
$StatePath = Join-Path $PSScriptRoot "deploy-state.json"

function Invoke-Aws {
    param([Parameter(ValueFromRemainingArguments = $true)][string[]]$AwsArgs)
    & aws @AwsArgs
    if ($LASTEXITCODE -ne 0) {
        throw "aws $($AwsArgs -join ' ') failed with exit $LASTEXITCODE"
    }
}

function Test-Bucket([string]$Name) {
    $prev = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    aws s3api head-bucket --bucket $Name 1>$null 2>$null
    $ok = ($LASTEXITCODE -eq 0)
    $ErrorActionPreference = $prev
    return $ok
}

function Ensure-Bucket([string]$Name) {
    if (Test-Bucket $Name) {
        Write-Host "bucket exists $Name"
        return
    }
    Invoke-Aws s3api create-bucket --bucket $Name --region $Region --create-bucket-configuration "LocationConstraint=$Region" | Out-Null
    Write-Host "bucket created $Name"
}

function Write-JsonFile([string]$Path, [string]$Json) {
    [System.IO.File]::WriteAllText($Path, $Json)
}

function Lock-Bucket([string]$Name) {
    $block = Join-Path $env:TEMP "$Name-public-access.json"
    $enc = Join-Path $env:TEMP "$Name-encryption.json"
    $tags = Join-Path $env:TEMP "$Name-tags.json"
    Write-JsonFile $block '{"BlockPublicAcls":true,"IgnorePublicAcls":true,"BlockPublicPolicy":true,"RestrictPublicBuckets":true}'
    Write-JsonFile $enc '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'
    Write-JsonFile $tags '{"TagSet":[{"Key":"Project","Value":"CustomGamesFactory"}]}'
    Invoke-Aws s3api put-public-access-block --bucket $Name --public-access-block-configuration "file://$block" | Out-Null
    Invoke-Aws s3api put-bucket-encryption --bucket $Name --server-side-encryption-configuration "file://$enc" | Out-Null
    Invoke-Aws s3api put-bucket-tagging --bucket $Name --tagging "file://$tags" | Out-Null
}

function Get-OacId([string]$Name) {
    $prev = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    $list = aws cloudfront list-origin-access-controls --query "OriginAccessControlList.Items[?Name=='$Name'].Id" --output text
    $listCode = $LASTEXITCODE
    $ErrorActionPreference = $prev
    if ($listCode -ne 0) { throw "list origin access controls failed" }
    if ($list -and "$list".Trim() -and "$list".Trim() -ne "None") { return "$list".Trim() }
    $oacFile = Join-Path $env:TEMP "$Name-oac.json"
    Write-JsonFile $oacFile (@{
        Name = $Name
        Description = "CustomGamesFactory"
        SigningProtocol = "sigv4"
        SigningBehavior = "always"
        OriginAccessControlOriginType = "s3"
    } | ConvertTo-Json)
    $created = aws cloudfront create-origin-access-control --origin-access-control-config "file://$oacFile" --query "OriginAccessControl.Id" --output text
    if ($LASTEXITCODE -ne 0) { throw "create origin access control $Name failed" }
    return $created.Trim()
}

function Get-DistributionId([string]$Comment) {
    $prev = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    $id = aws cloudfront list-distributions --query "DistributionList.Items[?Comment=='$Comment'].Id | [0]" --output text
    $listCode = $LASTEXITCODE
    $ErrorActionPreference = $prev
    if ($listCode -ne 0) { throw "list distributions failed" }
    if ($id -and "$id".Trim() -and "$id".Trim() -ne "None") { return "$id".Trim() }
    return $null
}

function Ensure-Distribution([string]$Comment, [string]$Bucket, [string]$OacId, [string]$DefaultRoot) {
    $existing = Get-DistributionId $Comment
    if ($existing) {
        Write-Host "distribution exists $Comment $existing"
        return $existing
    }
    $originDomain = "$Bucket.s3.$Region.amazonaws.com"
    $config = @{
        CallerReference = "$Comment-$(Get-Date -Format yyyyMMddHHmmss)"
        Comment = $Comment
        Enabled = $true
        DefaultRootObject = $DefaultRoot
        Origins = @{
            Quantity = 1
            Items = @(
                @{
                    Id = $Bucket
                    DomainName = $originDomain
                    OriginAccessControlId = $OacId
                    S3OriginConfig = @{ OriginAccessIdentity = "" }
                }
            )
        }
        DefaultCacheBehavior = @{
            TargetOriginId = $Bucket
            ViewerProtocolPolicy = "redirect-to-https"
            AllowedMethods = @{ Quantity = 2; Items = @("GET", "HEAD"); CachedMethods = @{ Quantity = 2; Items = @("GET", "HEAD") } }
            Compress = $true
            CachePolicyId = "658327ea-f89d-4fab-a63d-7e88639e58f6"
        }
        PriceClass = "PriceClass_100"
    } | ConvertTo-Json -Depth 8
    $tmp = Join-Path $env:TEMP "$Comment-distribution.json"
    [System.IO.File]::WriteAllText($tmp, $config)
    $id = aws cloudfront create-distribution --distribution-config "file://$tmp" --query "Distribution.Id" --output text
    if ($LASTEXITCODE -ne 0) { throw "create distribution $Comment failed" }
    Write-Host "distribution created $Comment $id"
    return $id.Trim()
}

function Set-CloudFrontReadPolicy([string]$Bucket, [string]$DistributionId) {
    $policy = @{
        Version = "2012-10-17"
        Statement = @(
            @{
                Sid = "AllowCloudFrontRead"
                Effect = "Allow"
                Principal = @{ Service = "cloudfront.amazonaws.com" }
                Action = "s3:GetObject"
                Resource = "arn:aws:s3:::$Bucket/*"
                Condition = @{
                    StringEquals = @{
                        "AWS:SourceArn" = "arn:aws:cloudfront::${Account}:distribution/$DistributionId"
                    }
                }
            }
        )
    } | ConvertTo-Json -Depth 8
    $tmp = Join-Path $env:TEMP "$Bucket-policy.json"
    [System.IO.File]::WriteAllText($tmp, $policy)
    Invoke-Aws s3api put-bucket-policy --bucket $Bucket --policy "file://$tmp" | Out-Null
}

Ensure-Bucket $WebBucket
Ensure-Bucket $UploadsBucket
Ensure-Bucket $PacksBucket
Lock-Bucket $WebBucket
Lock-Bucket $UploadsBucket
Lock-Bucket $PacksBucket
$versioning = Join-Path $env:TEMP "cgf-packs-versioning.json"
Write-JsonFile $versioning '{"Status":"Enabled"}'
Invoke-Aws s3api put-bucket-versioning --bucket $PacksBucket --versioning-configuration "file://$versioning" | Out-Null

Invoke-Aws s3 sync $WebRoot "s3://$WebBucket" --delete --exclude "pobierz/*" --exclude "download/*" --cache-control "no-cache" | Out-Null
# Download and upload installers. A bucket-to-bucket copy asks for s3:GetObjectTagging.
$InstallerDir = Join-Path $env:TEMP "cgf-installers"
New-Item -ItemType Directory -Force -Path $InstallerDir | Out-Null
$InstallerKeys = (Invoke-Aws s3api list-objects-v2 --bucket $WebBucket --prefix "pobierz/" --query "Contents[].Key" --output text).Trim()
if ($InstallerKeys -and $InstallerKeys -ne "None") {
    foreach ($Key in ($InstallerKeys -split "\s+")) {
        if (-not $Key.EndsWith(".exe")) { continue }
        $Name = $Key.Substring("pobierz/".Length)
        $Local = Join-Path $InstallerDir $Name
        Invoke-Aws s3 cp "s3://$WebBucket/$Key" $Local | Out-Null
        Invoke-Aws s3 cp $Local "s3://$WebBucket/download/$Name" --cache-control "no-cache" --content-type "application/octet-stream" | Out-Null
    }
}
$Manifest = Join-Path $Root "downloads\client.json"
Invoke-Aws s3 cp $Manifest "s3://$WebBucket/download/client.json" --cache-control "no-cache" --content-type "application/json; charset=utf-8" | Out-Null
Invoke-Aws s3 cp $Manifest "s3://$WebBucket/download/klient.json" --cache-control "no-cache" --content-type "application/json; charset=utf-8" | Out-Null
Invoke-Aws s3 cp $Manifest "s3://$WebBucket/pobierz/klient.json" --cache-control "no-cache" --content-type "application/json; charset=utf-8" | Out-Null

$webOac = Get-OacId "customgamesfactory-web"
$packsOac = Get-OacId "customgamesfactory-packs"
$webDist = Ensure-Distribution "CustomGamesFactory web" $WebBucket $webOac "index.html"
$packsDist = Ensure-Distribution "CustomGamesFactory packs" $PacksBucket $packsOac ""
Set-CloudFrontReadPolicy $WebBucket $webDist
Set-CloudFrontReadPolicy $PacksBucket $packsDist

$webDomain = (aws cloudfront get-distribution --id $webDist --query "Distribution.DomainName" --output text).Trim()
$packsDomain = (aws cloudfront get-distribution --id $packsDist --query "Distribution.DomainName" --output text).Trim()
$webStatus = (aws cloudfront get-distribution --id $webDist --query "Distribution.Status" --output text).Trim()
$packsStatus = (aws cloudfront get-distribution --id $packsDist --query "Distribution.Status" --output text).Trim()

$state = [ordered]@{
    account = $Account
    region = $Region
    webBucket = $WebBucket
    uploadsBucket = $UploadsBucket
    packsBucket = $PacksBucket
    webDistributionId = $webDist
    packsDistributionId = $packsDist
    webUrl = "https://$webDomain"
    packsUrl = "https://$packsDomain"
    webStatus = $webStatus
    packsStatus = $packsStatus
}
$state | ConvertTo-Json | Set-Content -Path $StatePath -Encoding utf8
$state | ConvertTo-Json
