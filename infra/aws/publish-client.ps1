# Uploads the Windows installer and client.json to the landing bucket under download/.
# Also writes the same manifest to the old klient.json names so existing clients keep working.
# Does not sync apps/web and does not delete other site files, including pobierz/.

param(
    [Parameter(Mandatory = $true)][string]$Installer
)

$ErrorActionPreference = "Stop"
$Region = "eu-central-1"
$Account = (aws sts get-caller-identity --query Account --output text).Trim()
$WebBucket = "customgamesfactory-web-$Account"
$Root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$ManifestPath = Join-Path $Root "downloads\client.json"
$InstallerPath = (Resolve-Path $Installer).Path

if (-not (Test-Path $InstallerPath)) { throw "Brak instalatora: $Installer" }
if (-not (Test-Path $ManifestPath)) { throw "Brak manifestu: $ManifestPath" }

$manifest = Get-Content $ManifestPath -Raw | ConvertFrom-Json
$version = [string]$manifest.required
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw "Manifest required musi być major.minor.patch." }

$hash = (Get-FileHash -Algorithm SHA256 -Path $InstallerPath).Hash.ToLowerInvariant()
$size = (Get-Item $InstallerPath).Length
$manifest.sha256 = $hash
$manifest.size = $size
$manifest.installer = "/download/CGFClient-Setup-$version.exe"
$uploadManifest = Join-Path $env:TEMP "cgf-client.json"
$json = $manifest | ConvertTo-Json -Compress
[System.IO.File]::WriteAllText($uploadManifest, $json + "`n")

aws s3 cp $InstallerPath "s3://$WebBucket/download/CGFClient-Setup-$version.exe" --cache-control "no-cache" --content-type "application/octet-stream"
if ($LASTEXITCODE -ne 0) { throw "upload versioned installer failed" }
aws s3 cp $InstallerPath "s3://$WebBucket/download/CGFClient-Setup.exe" --cache-control "no-cache" --content-type "application/octet-stream"
if ($LASTEXITCODE -ne 0) { throw "upload installer failed" }
aws s3 cp $uploadManifest "s3://$WebBucket/download/client.json" --cache-control "no-cache" --content-type "application/json; charset=utf-8"
if ($LASTEXITCODE -ne 0) { throw "upload manifest failed" }
aws s3 cp $uploadManifest "s3://$WebBucket/download/klient.json" --cache-control "no-cache" --content-type "application/json; charset=utf-8"
if ($LASTEXITCODE -ne 0) { throw "upload legacy manifest failed" }
aws s3 cp $uploadManifest "s3://$WebBucket/pobierz/klient.json" --cache-control "no-cache" --content-type "application/json; charset=utf-8"
if ($LASTEXITCODE -ne 0) { throw "upload published manifest failed" }
aws cloudfront create-invalidation --distribution-id E3J785N4DLVDWF --paths "/download/*" "/pobierz/*"
if ($LASTEXITCODE -ne 0) { throw "invalidation failed" }

Write-Host "published $version $hash $size"
