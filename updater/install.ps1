# One-time setup for one-click updates: registers the updater helper with Chrome and Edge for this Windows user.
# No admin rights needed. Run Uninstall-Updater.cmd (or this script with -Remove) to undo.
param([string[]]$Browsers = @('Chrome', 'Edge'), [switch]$Remove)

$ErrorActionPreference = 'Stop'
$Name = 'com.iamtareq.contentmaker'
$ExtensionId = 'hcibfebbcdidonfchhknipmemecpioii'   # fixed by the "key" in manifest.json
$Here = $PSScriptRoot
$Manifest = Join-Path $Here 'host.json'
$Keys = @{
  Chrome   = 'HKCU:\Software\Google\Chrome\NativeMessagingHosts'
  Edge     = 'HKCU:\Software\Microsoft\Edge\NativeMessagingHosts'
  Chromium = 'HKCU:\Software\Chromium\NativeMessagingHosts'
}

if ($Remove) {
  foreach ($b in $Browsers) { Remove-Item -Path (Join-Path $Keys[$b] $Name) -Recurse -ErrorAction SilentlyContinue }
  Remove-Item -Path $Manifest -ErrorAction SilentlyContinue
  Write-Host 'The updater helper is removed. Updates now need Update.cmd.'
  exit 0
}

# Chrome reads this file; it must be UTF-8 without a byte order mark.
$json = @"
{
  "name": "$Name",
  "description": "Updates UMS Upload Content Maker from GitHub",
  "path": "$((Join-Path $Here 'host.cmd') -replace '\\', '\\')",
  "type": "stdio",
  "allowed_origins": ["chrome-extension://$ExtensionId/"]
}
"@
[IO.File]::WriteAllText($Manifest, $json, (New-Object Text.UTF8Encoding $false))

foreach ($b in $Browsers) {
  $k = Join-Path $Keys[$b] $Name
  New-Item -Path $k -Force | Out-Null
  Set-Item -Path $k -Value $Manifest
  Write-Host "Registered for $b"
}

$mode = if ((Test-Path (Join-Path (Split-Path -Parent $Here) '.git')) -and (Get-Command git -ErrorAction SilentlyContinue)) { 'git pull' } else { 'download from GitHub' }
Write-Host ''
Write-Host "Done. Updates will use: $mode."
Write-Host 'Go back to the app and click Update.'
