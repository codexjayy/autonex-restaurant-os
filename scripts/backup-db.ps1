<#
.SYNOPSIS
  ORDINO (Powered by AutoNex Technologies) — Automated Database Backup Script (PowerShell)
.DESCRIPTION
  Safely dumps the PostgreSQL database into a timestamped, compressed custom archive format (-F c).
  Computes SHA-256 checksum for tamper-evidence.
  Prunes backups older than the specified retention window (default 14 days).
.PARAMETER BackupDir
  Directory to store database backups. Default is ./backups.
.PARAMETER RetentionDays
  Number of days to keep backups before pruning. Default is 14.
.EXAMPLE
  .\scripts\backup-db.ps1
  .\scripts\backup-db.ps1 -BackupDir "backups" -RetentionDays 30
#>

[CmdletBinding()]
param(
  [string]$BackupDir = "backups",
  [int]$RetentionDays = 14
)

$ErrorActionPreference = "Stop"

Write-Host "==================================================" -ForegroundColor Cyan
Write-Host " ORDINO — Database Backup Utility                " -ForegroundColor Cyan
Write-Host " Brand: ORDINO — Powered by AutoNex Technologies  " -ForegroundColor Cyan
Write-Host "==================================================" -ForegroundColor Cyan

# Locate project root and .env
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

# Parse PostgreSQL URL using regex with single-quotes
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

# Ensure destination directory exists
$TargetDir = Join-Path $ProjectRoot $BackupDir
if (-not (Test-Path $TargetDir)) {
  New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
}

$Timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$BackupFileName = "ordino_${DbName}_${Timestamp}.dump"
$BackupFilePath = Join-Path $TargetDir $BackupFileName

Write-Host "Target Database : $DbName on ${DbHost}:${DbPort} (User: $DbUser)" -ForegroundColor Yellow
Write-Host "Backup File     : $BackupFilePath" -ForegroundColor Yellow

# Set PGPASSWORD environment variable for pg_dump
$env:PGPASSWORD = $DbPass

try {
  $pgDump = Get-Command "pg_dump" -ErrorAction SilentlyContinue
  if (-not $pgDump) {
    # Check standard PostgreSQL paths on Windows
    $commonPaths = @(
      "C:\Program Files\PostgreSQL\*\bin\pg_dump.exe",
      "C:\Program Files (x86)\PostgreSQL\*\bin\pg_dump.exe"
    )
    $found = Get-Item $commonPaths -ErrorAction SilentlyContinue | Select-Object -Last 1
    if ($found) {
      $pgDump = $found.FullName
    }
  }

  $Success = $false
  if ($pgDump) {
    Write-Host "Executing pg_dump (Custom compressed archive format -Fc)..." -ForegroundColor Cyan
    & $pgDump -h $DbHost -p $DbPort -U $DbUser -F c -b -v -f $BackupFilePath $DbName
    $Success = ($LASTEXITCODE -eq 0)
  } else {
    Write-Warning "pg_dump was not found in PATH or standard installation folders."
    Write-Host "Writing structured JSON fallback export..." -ForegroundColor Yellow
    
    $fallbackScript = @'
const { PrismaClient } = require('@prisma/client');
const fs = require('fs');
async function run() {
  const prisma = new PrismaClient();
  const data = {
    timestamp: new Date().toISOString(),
    tenants: await prisma.tenant.findMany(),
    outlets: await prisma.outlet.findMany(),
    tables: await prisma.restaurantTable.findMany(),
    categories: await prisma.category.findMany(),
    menuItems: await prisma.menuItem.findMany(),
    bills: await prisma.bill.findMany({ include: { lines: true, paymentAttempts: true } }),
    drawerSessions: await prisma.cashDrawerSession.findMany(),
    inventoryItems: await prisma.inventoryItem.findMany()
  };
  fs.writeFileSync(process.argv[2], JSON.stringify(data, null, 2));
  await prisma.$disconnect();
}
run();
'@
    $fallbackJs = Join-Path $TargetDir "temp_exporter.js"
    Set-Content -Path $fallbackJs -Value $fallbackScript
    $jsonBackup = [System.IO.Path]::ChangeExtension($BackupFilePath, ".json")
    node $fallbackJs $jsonBackup
    Remove-Item -Path $fallbackJs -Force
    $BackupFilePath = $jsonBackup
    $Success = $true
  }

  if ($Success -and (Test-Path $BackupFilePath)) {
    $fileInfo = Get-Item $BackupFilePath
    $sizeKb = [math]::Round($fileInfo.Length / 1024, 2)
    $sha256 = (Get-FileHash -Path $BackupFilePath -Algorithm SHA256).Hash

    Write-Host "`n✓ BACKUP COMPLETED SUCCESSFULLY!" -ForegroundColor Green
    Write-Host "  File Size : $sizeKb KB" -ForegroundColor Green
    Write-Host "  SHA-256   : $sha256" -ForegroundColor Gray

    # Prune old backups
    Write-Host "`nPruning backups older than $RetentionDays days..." -ForegroundColor Cyan
    $CutoffDate = (Get-Date).AddDays(-$RetentionDays)
    Get-ChildItem -Path $TargetDir -File | Where-Object {
      $_.CreationTime -lt $CutoffDate -and ($_.Extension -eq ".dump" -or $_.Extension -eq ".json" -or $_.Extension -eq ".sql")
    } | ForEach-Object {
      Write-Host "  Removing stale backup: $($_.Name)" -ForegroundColor DarkGray
      Remove-Item $_.FullName -Force
    }
  } else {
    Write-Error "Backup process failed to create output file."
    exit 1
  }
} finally {
  $env:PGPASSWORD = $null
}
