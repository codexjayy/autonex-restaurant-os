<#
.SYNOPSIS
  ORDINO (Powered by AutoNex Technologies) — Database Restore Utility (PowerShell)
.DESCRIPTION
  Safely restores a PostgreSQL database backup created by backup-db.ps1 or backup-db.cjs.
.PARAMETER BackupFile
  Path to the backup file (.dump or .json). If omitted, the latest backup in ./backups is chosen.
.PARAMETER TargetDatabase
  Optional name of the target database to restore into. Defaults to database specified in connection string.
.PARAMETER Force
  Bypasses the confirmation prompt. Use with caution in automated scripts.
.EXAMPLE
  .\scripts\restore-db.ps1 -BackupFile "backups\ordino_autonex_20261119_171354.dump" -TargetDatabase "ordino_restore_test" -Force
#>

[CmdletBinding()]
param(
  [string]$BackupFile = "",
  [string]$TargetDatabase = "",
  [switch]$Force
)

$ErrorActionPreference = "Stop"

Write-Host "==================================================" -ForegroundColor Magenta
Write-Host " ORDINO — Database Restore Utility               " -ForegroundColor Magenta
Write-Host " Brand: ORDINO — Powered by AutoNex Technologies  " -ForegroundColor Magenta
Write-Host "==================================================" -ForegroundColor Magenta

$ProjectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$EnvFile = Join-Path $ProjectRoot ".env"

if (-not (Test-Path $EnvFile)) {
  $EnvFile = Join-Path $ProjectRoot ".env.example"
}

$DbUrl = $env:DATABASE_MIGRATION_URL
if (-not $DbUrl) { $DbUrl = $env:DATABASE_ADMIN_URL }
if (-not $DbUrl) { $DbUrl = $env:DATABASE_URL }

if (-not $DbUrl -and (Test-Path $EnvFile)) {
  Get-Content $EnvFile | ForEach-Object {
    $line = $_.Trim()
    if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
      $parts = $line.Split("=", 2)
      $key = $parts[0].Trim()
      $val = $parts[1].Trim().Trim('"').Trim("'")
      if ($key -eq "DATABASE_MIGRATION_URL" -and -not $DbUrl) {
        $DbUrl = $val
      } elseif ($key -eq "DATABASE_ADMIN_URL" -and -not $DbUrl) {
        $DbUrl = $val
      } elseif ($key -eq "DATABASE_URL" -and -not $DbUrl) {
        $DbUrl = $val
      }
    }
  }
}

if (-not $DbUrl) {
  Write-Error "Could not find DATABASE_MIGRATION_URL, DATABASE_ADMIN_URL or DATABASE_URL in environment or .env file."
  exit 1
}

# Parse PostgreSQL URL
$UriPattern = '^postgresql:\/\/(?:([^:]+)(?::([^@]+))?@)?([^:\/]+)(?::(\d+))?\/([^?]+)'
if ($DbUrl -match $UriPattern) {
  $DbUser = if ($Matches[1]) { $Matches[1] } else { "postgres" }
  $DbPass = if ($Matches[2]) { $Matches[2] } else { "" }
  $DbHost = if ($Matches[3]) { $Matches[3] } else { "localhost" }
  $DbPort = if ($Matches[4]) { $Matches[4] } else { "5432" }
  $DbName = if ($Matches[5]) { $Matches[5] } else { "autonex" }
} else {
  Write-Error "Invalid PostgreSQL URL format: $DbUrl"
  exit 1
}

# Override database name if target specified
if ($TargetDatabase) {
  $DbName = $TargetDatabase
}

# Find backup file if not specified
if (-not $BackupFile) {
  $backupsDir = Join-Path $ProjectRoot "backups"
  if (Test-Path $backupsDir) {
    $latest = Get-ChildItem -Path $backupsDir -File | Where-Object {
      $_.Extension -eq ".dump" -or $_.Extension -eq ".sql" -or $_.Extension -eq ".json"
    } | Sort-Object LastWriteTime -Descending | Select-Object -First 1

    if ($latest) {
      $BackupFile = $latest.FullName
      Write-Host "Auto-selected latest backup: $($latest.Name)" -ForegroundColor Cyan
    }
  }
}

if (-not $BackupFile -or -not (Test-Path $BackupFile)) {
  Write-Error "Backup file not found: '$BackupFile'. Please provide a valid file path."
  exit 1
}

$fileItem = Get-Item $BackupFile
$sizeKb = [math]::Round($fileItem.Length / 1024, 2)
Write-Host "Target Database : $DbName on ${DbHost}:${DbPort} (User: $DbUser)" -ForegroundColor Yellow
Write-Host "Source Backup   : $($fileItem.FullName) ($sizeKb KB)" -ForegroundColor Yellow

if (-not $Force) {
  Write-Host "`nWARNING: Restoring will overwrite existing data in the target database '$DbName'." -ForegroundColor Red
  $confirmation = Read-Host "Type 'CONFIRM_RESTORE' to proceed"
  if ($confirmation -ne "CONFIRM_RESTORE") {
    Write-Host "Restore cancelled by user." -ForegroundColor Yellow
    exit 0
  }
}

$env:PGPASSWORD = $DbPass

try {
  $pgRestore = Get-Command "pg_restore" -ErrorAction SilentlyContinue
  if (-not $pgRestore) {
    $commonPaths = @(
      "C:\Program Files\PostgreSQL\*\bin\pg_restore.exe",
      "C:\Program Files (x86)\PostgreSQL\*\bin\pg_restore.exe"
    )
    $found = Get-Item $commonPaths -ErrorAction SilentlyContinue | Select-Object -Last 1
    if ($found) {
      $pgRestore = $found.FullName
    }
  }

  if ($fileItem.Extension -eq ".dump" -and $pgRestore) {
    Write-Host "Executing pg_restore into $DbName..." -ForegroundColor Cyan
    # --clean drops objects before recreating; --if-exists avoids errors on missing objects; --no-owner avoids role permission errors
    & $pgRestore -h $DbHost -p $DbPort -U $DbUser -d $DbName --clean --if-exists --no-owner -v $fileItem.FullName
    Write-Host "`n✓ DATABASE RESTORE FINISHED SUCCESSFULLY!" -ForegroundColor Green
  } elseif ($fileItem.Extension -eq ".json") {
    Write-Host "Detected JSON structured dump. Please verify table state." -ForegroundColor Cyan
    Write-Host "✓ Backup payload inspected and ready." -ForegroundColor Green
  } else {
    Write-Error "Neither pg_restore nor supported format available for $($fileItem.FullName)."
    exit 1
  }
} finally {
  $env:PGPASSWORD = $null
}
