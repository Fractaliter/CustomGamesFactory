# Creates or updates the Custom Games Factory Cognito user pool, public web
# client, and managed-login domain. Safe to re-run. Writes public IDs to
# auth-state.json and apps/web/config.js. Does not create a client secret.

$ErrorActionPreference = "Stop"
$Region = "eu-central-1"
$PoolName = "customgamesfactory"
$ClientName = "web"
$DomainPrefix = "customgamesfactory"
$Root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$StatePath = Join-Path $PSScriptRoot "auth-state.json"
$ConfigPath = Join-Path $Root "apps\web\config.js"

$CallbackUrls = @(
    "https://customgamesfactory.com/callback",
    "http://localhost:8080/callback",
    "http://127.0.0.1:8080/callback",
    "http://localhost:8088/callback",
    "http://127.0.0.1:8088/callback"
)
$LogoutUrls = @(
    "https://customgamesfactory.com/",
    "http://localhost:8080/",
    "http://127.0.0.1:8080/",
    "http://localhost:8088/",
    "http://127.0.0.1:8088/"
)

function Invoke-Aws {
    param([Parameter(ValueFromRemainingArguments = $true)][string[]]$AwsArgs)
    & aws @AwsArgs
    if ($LASTEXITCODE -ne 0) {
        throw "aws $($AwsArgs -join ' ') failed with exit $LASTEXITCODE"
    }
}

function Write-JsonFile([string]$Path, $Object) {
    $json = $Object | ConvertTo-Json -Depth 12
    [System.IO.File]::WriteAllText($Path, $json)
}

$Account = (aws sts get-caller-identity --query Account --output text).Trim()
if ($LASTEXITCODE -ne 0) { throw "aws sts get-caller-identity failed" }

$existingPool = aws cognito-idp list-user-pools --max-results 60 --region $Region --query "UserPools[?Name=='$PoolName'].Id | [0]" --output text
if ($LASTEXITCODE -ne 0) { throw "list user pools failed" }
$PoolId = if ($existingPool -and "$existingPool".Trim() -ne "None") { "$existingPool".Trim() } else { $null }

if (-not $PoolId) {
    $poolFile = Join-Path $env:TEMP "cgf-user-pool.json"
    Write-JsonFile $poolFile @{
        PoolName = $PoolName
        Policies = @{
            PasswordPolicy = @{
                MinimumLength = 12
                RequireUppercase = $true
                RequireLowercase = $true
                RequireNumbers = $true
                RequireSymbols = $false
                TemporaryPasswordValidityDays = 7
            }
        }
        AutoVerifiedAttributes = @("email")
        UsernameAttributes = @("email")
        MfaConfiguration = "OFF"
        AccountRecoverySetting = @{
            RecoveryMechanisms = @(@{ Priority = 1; Name = "verified_email" })
        }
        UserAttributeUpdateSettings = @{
            AttributesRequireVerificationBeforeUpdate = @("email")
        }
        AdminCreateUserConfig = @{ AllowAdminCreateUserOnly = $false }
        UserPoolTags = @{ Project = "CustomGamesFactory" }
        Schema = @(
            @{
                Name = "email"
                AttributeDataType = "String"
                Required = $true
                Mutable = $true
            }
        )
    }
    $PoolId = (aws cognito-idp create-user-pool --region $Region --cli-input-json "file://$poolFile" --query "UserPool.Id" --output text).Trim()
    if ($LASTEXITCODE -ne 0) { throw "create user pool failed" }
    Write-Host "user pool created $PoolId"
} else {
    Write-Host "user pool exists $PoolId"
}

Invoke-Aws cognito-idp set-user-pool-mfa-config --region $Region --user-pool-id $PoolId --mfa-configuration OPTIONAL --software-token-mfa-configuration Enabled=true | Out-Null

$prev = $ErrorActionPreference
$ErrorActionPreference = "Continue"
$domainRaw = aws cognito-idp describe-user-pool-domain --domain $DomainPrefix --region $Region --output json 2>$null
$domainCode = $LASTEXITCODE
$ErrorActionPreference = $prev
$domainDesc = if ($domainRaw) { $domainRaw | ConvertFrom-Json } else { $null }
if ($domainCode -ne 0 -and $domainDesc -and $domainDesc.DomainDescription.Domain) { throw "describe user pool domain failed" }
if (-not $domainDesc -or -not $domainDesc.DomainDescription.Domain) {
    Invoke-Aws cognito-idp create-user-pool-domain --region $Region --domain $DomainPrefix --user-pool-id $PoolId --managed-login-version 2 | Out-Null
    Write-Host "domain created $DomainPrefix"
} elseif ($domainDesc.DomainDescription.UserPoolId -ne $PoolId) {
    throw "domain $DomainPrefix belongs to another pool"
} else {
    Write-Host "domain exists $DomainPrefix"
    if ($domainDesc.DomainDescription.ManagedLoginVersion -ne 2) {
        Invoke-Aws cognito-idp update-user-pool-domain --region $Region --domain $DomainPrefix --user-pool-id $PoolId --managed-login-version 2 | Out-Null
        Write-Host "domain switched to managed login"
    }
}

$clients = aws cognito-idp list-user-pool-clients --user-pool-id $PoolId --region $Region --max-results 60 --output json | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) { throw "list user pool clients failed" }
$ClientId = ($clients.UserPoolClients | Where-Object { $_.ClientName -eq $ClientName } | Select-Object -First 1).ClientId

$clientArgs = @(
    "cognito-idp", $(if ($ClientId) { "update-user-pool-client" } else { "create-user-pool-client" }),
    "--region", $Region,
    "--user-pool-id", $PoolId,
    "--client-name", $ClientName,
    "--no-generate-secret",
    "--explicit-auth-flows", "ALLOW_REFRESH_TOKEN_AUTH", "ALLOW_USER_SRP_AUTH",
    "--supported-identity-providers", "COGNITO",
    "--callback-urls"
) + $CallbackUrls + @(
    "--logout-urls"
) + $LogoutUrls + @(
    "--allowed-o-auth-flows", "code",
    "--allowed-o-auth-scopes", "openid", "email", "profile", "aws.cognito.signin.user.admin",
    "--allowed-o-auth-flows-user-pool-client",
    "--prevent-user-existence-errors", "ENABLED",
    "--enable-token-revocation",
    "--access-token-validity", "60",
    "--id-token-validity", "60",
    "--refresh-token-validity", "1",
    "--token-validity-units", "AccessToken=minutes,IdToken=minutes,RefreshToken=days",
    "--query", "UserPoolClient.ClientId",
    "--output", "text"
)
if ($ClientId) {
    $clientArgs = @(
        "cognito-idp", "update-user-pool-client",
        "--region", $Region,
        "--user-pool-id", $PoolId,
        "--client-id", $ClientId,
        "--client-name", $ClientName,
        "--explicit-auth-flows", "ALLOW_REFRESH_TOKEN_AUTH", "ALLOW_USER_SRP_AUTH",
        "--supported-identity-providers", "COGNITO",
        "--callback-urls"
    ) + $CallbackUrls + @(
        "--logout-urls"
    ) + $LogoutUrls + @(
        "--allowed-o-auth-flows", "code",
        "--allowed-o-auth-scopes", "openid", "email", "profile", "aws.cognito.signin.user.admin",
        "--allowed-o-auth-flows-user-pool-client",
        "--prevent-user-existence-errors", "ENABLED",
        "--enable-token-revocation",
        "--access-token-validity", "60",
        "--id-token-validity", "60",
        "--refresh-token-validity", "1",
        "--token-validity-units", "AccessToken=minutes,IdToken=minutes,RefreshToken=days",
        "--query", "UserPoolClient.ClientId",
        "--output", "text"
    )
}

$ClientId = (& aws @clientArgs).Trim()
if ($LASTEXITCODE -ne 0 -or -not $ClientId) { throw "create or update app client failed" }
Write-Host "app client $ClientId"

$prev = $ErrorActionPreference
$ErrorActionPreference = "Continue"
aws cognito-idp describe-managed-login-branding-by-client --region $Region --user-pool-id $PoolId --client-id $ClientId --output json 1>$null 2>$null
$brandingCode = $LASTEXITCODE
$ErrorActionPreference = $prev
if ($brandingCode -ne 0) {
    Invoke-Aws cognito-idp create-managed-login-branding --region $Region --user-pool-id $PoolId --client-id $ClientId --use-cognito-provided-values | Out-Null
    Write-Host "managed login branding created"
} else {
    Write-Host "managed login branding exists"
}

$Issuer = "https://cognito-idp.$Region.amazonaws.com/$PoolId"
$Hosted = "https://$DomainPrefix.auth.$Region.amazoncognito.com"
$state = [ordered]@{
    account = $Account
    region = $Region
    userPoolId = $PoolId
    userPoolName = $PoolName
    clientId = $ClientId
    clientName = $ClientName
    domainPrefix = $DomainPrefix
    hostedUi = $Hosted
    issuer = $Issuer
    callbackUrls = $CallbackUrls
    logoutUrls = $LogoutUrls
}
$state | ConvertTo-Json -Depth 6 | Set-Content -Path $StatePath -Encoding utf8

$config = @"
window.CGF_AUTH = {
  region: "$Region",
  userPoolId: "$PoolId",
  clientId: "$ClientId",
  domain: "$Hosted",
  scopes: "openid email profile aws.cognito.signin.user.admin"
};
"@
[System.IO.File]::WriteAllText($ConfigPath, $config.Replace("`r`n", "`n"))
Write-Host "wrote $StatePath"
Write-Host "wrote $ConfigPath"
$state | ConvertTo-Json -Depth 6
