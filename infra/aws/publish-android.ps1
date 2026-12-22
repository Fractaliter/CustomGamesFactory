# Uploads the Android APK to the landing bucket under download/ and writes its entry to downloads/client.json.
# The site shows the new version after that file reaches main and the deploy publishes it.

param(
    [Parameter(Mandatory = $true)][string]$Apk,
    [Parameter(Mandatory = $true)][string]$Version
)

$ErrorActionPreference = "Stop"
if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "Version must be major.minor.patch." }
$ApkPath = (Resolve-Path $Apk).Path
$ManifestPath = Join-Path (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path "downloads\client.json"
$Account = (aws sts get-caller-identity --query Account --output text).Trim()
$Name = "CGF-Android-$Version.apk"

aws s3 cp $ApkPath "s3://customgamesfactory-web-$Account/download/$Name" --cache-control "no-cache" --content-type "application/vnd.android.package-archive"
if ($LASTEXITCODE -ne 0) { throw "upload apk failed" }
aws cloudfront create-invalidation --distribution-id E3J785N4DLVDWF --paths "/download/$Name" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "invalidation failed" }

$manifest = Get-Content $ManifestPath -Raw | ConvertFrom-Json
$android = [ordered]@{
    version = $Version
    apk = "/download/$Name"
    sha256 = (Get-FileHash -Algorithm SHA256 -Path $ApkPath).Hash.ToLowerInvariant()
    size = (Get-Item $ApkPath).Length
}
$manifest | Add-Member -NotePropertyName android -NotePropertyValue $android -Force
[System.IO.File]::WriteAllText($ManifestPath, ($manifest | ConvertTo-Json) + "`n")
Write-Host "uploaded $Name $($android.sha256) $($android.size)"
