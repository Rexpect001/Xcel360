<#
  Lets the Xcel360 website send personal emails from ONE Microsoft 365 mailbox.

  Run it in PowerShell from the project folder:
    .\scripts\setup-microsoft-mailbox.ps1 -Mailbox you@yourdomain.com

  You sign in twice, as the administrator of your Microsoft 365. It then:
    1. creates an app called "Xcel360 personal email" with a key that lasts one year
    2. gives that app permission to send from this one mailbox and nothing else
       (it cannot read mail, and it cannot send as anyone else)
    3. saves the details to Documents\Xcel360-secrets\microsoft-mailbox.env

  Safe to run again: it reuses the app and makes a new key.
  Undo: delete the app in entra.microsoft.com > App registrations.
#>
param([Parameter(Mandatory = $true)][string]$Mailbox)
$ErrorActionPreference = 'Stop'

$AppName = 'Xcel360 personal email'
$ScopeName = 'Xcel360 personal email mailbox'
$RoleName = 'Xcel360 personal email send'

function Assert-Az([string]$Step) { if ($LASTEXITCODE -ne 0) { throw "$Step failed. Nothing further was changed." } }

if ($Mailbox -notmatch "^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+$") { throw 'That does not look like an email address.' }
$domain = $Mailbox.Split('@')[1]
$tenant = ((Invoke-RestMethod "https://login.microsoftonline.com/$domain/v2.0/.well-known/openid-configuration").issuer -split '/')[3]

# A separate sign-in folder, so your normal Azure sign-in is left alone
$oldConfig = $env:AZURE_CONFIG_DIR
$env:AZURE_CONFIG_DIR = Join-Path $env:TEMP 'xcel360-mailbox-setup'
try {
  Write-Host "`nSign-in 1 of 2: choose $Mailbox (or your Microsoft 365 administrator)." -ForegroundColor Cyan
  az login --tenant $tenant --allow-no-subscriptions --scope https://graph.microsoft.com//.default --output none
  Assert-Az 'Microsoft sign-in'

  $appId = az ad app list --display-name $AppName --query "[?displayName=='$AppName'].appId | [0]" --output tsv
  Assert-Az 'Looking for the app'
  if (-not $appId) {
    $appId = az ad app create --display-name $AppName --sign-in-audience AzureADMyOrg --query appId --output tsv
    Assert-Az 'Creating the app'
    Start-Sleep -Seconds 10
  }
  $spId = az ad sp list --filter "appId eq '$appId'" --query '[0].id' --output tsv
  Assert-Az 'Looking for the app in your organisation'
  if (-not $spId) {
    $spId = az ad sp create --id $appId --query id --output tsv
    Assert-Az 'Adding the app to your organisation'
  }

  Write-Host "`nSign-in 2 of 2: the same account, for Exchange." -ForegroundColor Cyan
  if (-not (Get-Module -ListAvailable ExchangeOnlineManagement)) {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Install-PackageProvider NuGet -MinimumVersion 2.8.5.201 -Scope CurrentUser -Force | Out-Null
    Install-Module ExchangeOnlineManagement -Scope CurrentUser -Force -AllowClobber
  }
  Import-Module ExchangeOnlineManagement
  Connect-ExchangeOnline -ShowBanner:$false

  $address = (Get-Mailbox -Identity $Mailbox).PrimarySmtpAddress
  if ((Get-OrganizationConfig).IsDehydrated) { Enable-OrganizationCustomization }
  if (-not (Get-ServicePrincipal | Where-Object { $_.AppId -eq $appId })) {
    New-ServicePrincipal -AppId $appId -ObjectId $spId -DisplayName $AppName | Out-Null
  }
  $filter = "PrimarySmtpAddress -eq '$address'"
  if (Get-ManagementScope | Where-Object { $_.Name -eq $ScopeName }) { Set-ManagementScope $ScopeName -RecipientRestrictionFilter $filter }
  else { New-ManagementScope -Name $ScopeName -RecipientRestrictionFilter $filter | Out-Null }
  if (-not (Get-ManagementRoleAssignment | Where-Object { $_.Name -eq $RoleName })) {
    New-ManagementRoleAssignment -Name $RoleName -App $spId -Role 'Application Mail.Send' -CustomResourceScope $ScopeName | Out-Null
  }
  $check = Test-ServicePrincipalAuthorization -Identity $spId -Resource $address | Where-Object { $_.RoleName -eq 'Application Mail.Send' }
  if ("$($check.InScope)" -ne 'True') { throw 'The permission is not active yet. Wait a few minutes and run this again.' }

  # Last, so a key only exists once everything else works. It is never shown on screen.
  $secret = az ad app credential reset --id $appId --display-name 'Xcel360 website' --years 1 --query password --output tsv --only-show-errors
  Assert-Az 'Creating the key'
  $folder = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Xcel360-secrets'
  New-Item -ItemType Directory -Force $folder | Out-Null
  $file = Join-Path $folder 'microsoft-mailbox.env'
  $lines = "MICROSOFT_MAIL_TENANT_ID=$tenant", "MICROSOFT_MAIL_CLIENT_ID=$appId", "MICROSOFT_MAIL_CLIENT_SECRET=$secret", "MICROSOFT_MAIL_SENDER=$address"
  [IO.File]::WriteAllLines($file, $lines)

  Write-Host "`nDone. The app can send only from $address." -ForegroundColor Green
  Write-Host "Saved to $file. Do not share or email this file."
  Write-Host 'Now tell Claude: "mailbox setup is done".'
}
finally {
  if (Get-Command Disconnect-ExchangeOnline -ErrorAction SilentlyContinue) { try { Disconnect-ExchangeOnline -Confirm:$false } catch {} }
  try { az logout --only-show-errors } catch {}
  Remove-Item -Recurse -Force $env:AZURE_CONFIG_DIR -ErrorAction SilentlyContinue
  $env:AZURE_CONFIG_DIR = $oldConfig
}
