# Lets GitHub Actions on Fractaliter/CustomGamesFactory assume a deploy role
# through OIDC. No long-lived AWS keys are stored in GitHub.

$ErrorActionPreference = "Stop"
$Account = (aws sts get-caller-identity --query Account --output text).Trim()
$RoleName = "customgamesfactory-github-deploy"
$ProviderUrl = "token.actions.githubusercontent.com"
$ProviderArn = "arn:aws:iam::${Account}:oidc-provider/$ProviderUrl"
$WebBucket = "customgamesfactory-web-$Account"
$DistributionId = "E3J785N4DLVDWF"

$providers = aws iam list-open-id-connect-providers --output json | ConvertFrom-Json
$exists = $providers.OpenIDConnectProviderList | Where-Object { $_.Arn -eq $ProviderArn }
if (-not $exists) {
    aws iam create-open-id-connect-provider --url "https://$ProviderUrl" --client-id-list "sts.amazonaws.com" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "create oidc provider failed" }
    Write-Host "oidc provider created"
} else {
    Write-Host "oidc provider exists"
}

$trust = @{
    Version = "2012-10-17"
    Statement = @(
        @{
            Effect = "Allow"
            Principal = @{ Federated = $ProviderArn }
            Action = "sts:AssumeRoleWithWebIdentity"
            Condition = @{
                StringEquals = @{
                    "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
                    "token.actions.githubusercontent.com:sub" = "repo:Fractaliter@24720435/CustomGamesFactory@1501772807:ref:refs/heads/main"
                }
            }
        }
    )
} | ConvertTo-Json -Depth 8

$trustFile = Join-Path $env:TEMP "cgf-github-trust.json"
[System.IO.File]::WriteAllText($trustFile, $trust)

$prev = $ErrorActionPreference
$ErrorActionPreference = "Continue"
aws iam get-role --role-name $RoleName --output json 1>$null 2>$null
$roleMissing = ($LASTEXITCODE -ne 0)
$ErrorActionPreference = $prev
if ($roleMissing) {
    aws iam create-role --role-name $RoleName --assume-role-policy-document "file://$trustFile" --description "GitHub Actions deploy for Custom Games Factory" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "create role failed" }
    Write-Host "role created $RoleName"
} else {
    aws iam update-assume-role-policy --role-name $RoleName --policy-document "file://$trustFile" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "update role trust failed" }
    Write-Host "role trust updated $RoleName"
}

$policy = @{
    Version = "2012-10-17"
    Statement = @(
        @{
            Sid = "ListWebBucket"
            Effect = "Allow"
            Action = @("s3:ListBucket")
            Resource = "arn:aws:s3:::$WebBucket"
        },
        @{
            Sid = "WriteWebBucket"
            Effect = "Allow"
            Action = @("s3:GetObject", "s3:PutObject", "s3:DeleteObject")
            Resource = "arn:aws:s3:::$WebBucket/*"
        },
        @{
            Sid = "InvalidateLanding"
            Effect = "Allow"
            Action = @("cloudfront:CreateInvalidation", "cloudfront:GetInvalidation", "cloudfront:GetDistribution")
            Resource = "arn:aws:cloudfront::${Account}:distribution/$DistributionId"
        },
        @{
            Sid = "UpdateLobbyLambda"
            Effect = "Allow"
            Action = @("lambda:UpdateFunctionCode", "lambda:GetFunction", "lambda:GetFunctionConfiguration")
            Resource = "arn:aws:lambda:eu-central-1:${Account}:function:customgamesfactory-lobby"
        }
    )
} | ConvertTo-Json -Depth 8
$policyFile = Join-Path $env:TEMP "cgf-github-policy.json"
[System.IO.File]::WriteAllText($policyFile, $policy)
aws iam put-role-policy --role-name $RoleName --policy-name "deploy-web" --policy-document "file://$policyFile" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "put role policy failed" }

Write-Host "role arn arn:aws:iam::${Account}:role/$RoleName"
