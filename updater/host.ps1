# Updater helper for the UMS Upload Content Maker extension.
# Chrome starts it through host.cmd (native messaging), sends one JSON message and reads one JSON answer:
#   {"action":"ping"}    -> {ok, mode, version, dir}
#   {"action":"update"}  -> {ok, mode, before, after, log}
# The update is "git pull" when the app folder is a git clone, else the latest zip from GitHub copied over the folder.
# Run with -Direct to update from a console window instead (Update.cmd does this).
param([switch]$Direct)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$Repo = 'iamtareq/ContentMaker'
$Branch = 'main'
$AppDir = Split-Path -Parent $PSScriptRoot
$LogFile = Join-Path $PSScriptRoot 'last-update.log'

function Read-Message {
  $in = [Console]::OpenStandardInput()
  $head = New-Object byte[] 4
  $got = 0
  while ($got -lt 4) {
    $n = $in.Read($head, $got, 4 - $got)
    if ($n -le 0) { return $null }
    $got += $n
  }
  $len = [BitConverter]::ToInt32($head, 0)
  $buf = New-Object byte[] $len
  $got = 0
  while ($got -lt $len) {
    $n = $in.Read($buf, $got, $len - $got)
    if ($n -le 0) { break }
    $got += $n
  }
  return [Text.Encoding]::UTF8.GetString($buf, 0, $got) | ConvertFrom-Json
}

function Send-Message($obj) {
  $bytes = [Text.Encoding]::UTF8.GetBytes(($obj | ConvertTo-Json -Compress -Depth 5))
  $out = [Console]::OpenStandardOutput()
  $out.Write([BitConverter]::GetBytes([int]$bytes.Length), 0, 4)
  $out.Write($bytes, 0, $bytes.Length)
  $out.Flush()
}

function Get-LocalVersion {
  (Get-Content -Raw -Encoding UTF8 (Join-Path $AppDir 'manifest.json') | ConvertFrom-Json).version
}

function Get-Mode {
  if ((Test-Path (Join-Path $AppDir '.git')) -and (Get-Command git -ErrorAction SilentlyContinue)) { 'git' } else { 'zip' }
}

# Runs git with its own pipes, so nothing it prints reaches Chrome's message channel.
function Invoke-Git([string[]]$GitArgs) {
  $psi = New-Object Diagnostics.ProcessStartInfo
  $psi.FileName = (Get-Command git).Source
  $psi.Arguments = ($GitArgs | ForEach-Object { if ($_ -match '[\s"]') { '"' + ($_ -replace '"', '\"') + '"' } else { $_ } }) -join ' '
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.RedirectStandardInput = $true
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.EnvironmentVariables['GIT_TERMINAL_PROMPT'] = '0'
  $p = [Diagnostics.Process]::Start($psi)
  $p.StandardInput.Close()
  $stdout = $p.StandardOutput.ReadToEndAsync()
  $stderr = $p.StandardError.ReadToEnd()
  $p.WaitForExit()
  [pscustomobject]@{ Code = $p.ExitCode; Text = ($stdout.Result + $stderr).Trim() }
}

function Update-WithGit {
  $r = Invoke-Git @('-C', $AppDir, 'pull', '--ff-only')
  if ($r.Code -ne 0) { throw "git pull did not finish: $($r.Text)" }
  return $r.Text
}

function Update-WithZip {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $tmp = Join-Path ([IO.Path]::GetTempPath()) ('contentmaker-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $tmp | Out-Null
  try {
    $zip = Join-Path $tmp 'latest.zip'
    Invoke-WebRequest -UseBasicParsing -Uri "https://codeload.github.com/$Repo/zip/refs/heads/$Branch" -OutFile $zip
    Expand-Archive -Path $zip -DestinationPath (Join-Path $tmp 'x') -Force
    $src = Get-ChildItem -Path (Join-Path $tmp 'x') -Directory | Select-Object -First 1
    if (-not $src -or -not (Test-Path (Join-Path $src.FullName 'manifest.json'))) { throw 'The download from GitHub did not contain the app.' }
    Copy-Item -Path (Join-Path $src.FullName '*') -Destination $AppDir -Recurse -Force
    return "Copied the latest files from github.com/$Repo into $AppDir"
  } finally {
    Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
  }
}

function Invoke-Update {
  $before = Get-LocalVersion
  $mode = Get-Mode
  $log = if ($mode -eq 'git') { Update-WithGit } else { Update-WithZip }
  $after = Get-LocalVersion
  "$(Get-Date -Format s)  $mode  $before -> $after`r`n$log" | Set-Content -Encoding UTF8 $LogFile
  return @{ ok = $true; action = 'update'; mode = $mode; before = $before; after = $after; log = $log }
}

if ($Direct) {
  try {
    Write-Host "Updating $AppDir ..."
    $r = Invoke-Update
    Write-Host $r.log
    Write-Host ''
    if ($r.before -eq $r.after) { Write-Host "Version $($r.after). Nothing new on GitHub yet." }
    else { Write-Host "Updated $($r.before) -> $($r.after). Now press the reload arrow on the extension's card in chrome://extensions." }
  } catch {
    Write-Host "Update failed: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
  }
  exit 0
}

try {
  $msg = Read-Message
  if ($msg -and $msg.action -eq 'update') {
    Send-Message (Invoke-Update)
  } else {
    Send-Message @{ ok = $true; action = 'ping'; mode = (Get-Mode); version = (Get-LocalVersion); dir = $AppDir }
  }
} catch {
  $err = $_.Exception.Message
  try { "$(Get-Date -Format s)  failed: $err" | Set-Content -Encoding UTF8 $LogFile } catch { }
  Send-Message @{ ok = $false; error = $err }
}
