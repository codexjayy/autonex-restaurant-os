#!/usr/bin/env bash
# ==============================================================================
# AutoNex Restaurant OS — Automated Database Backup Script (Bash)
# ==============================================================================
# Usage: ./scripts/backup-db.sh [backup_dir] [retention_days]
# Default: ./backups, 14 days retention
# ==============================================================================

set -euo pipefail

BACKUP_DIR="${1:-backups}"
RETENTION_DAYS="${2:-14}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

ENV_FILE="${PROJECT_ROOT}/.env"
if [ ! -f "${ENV_FILE}" ]; then
  ENV_FILE="${PROJECT_ROOT}/.env.example"
fi

# Extract DB URL
DB_URL="${DATABASE_MIGRATION_URL:-${DATABASE_URL:-}}"
if [ -z "${DB_URL}" ] && [ -f "${ENV_FILE}" ]; then
  DB_URL=$(grep -E '^(DATABASE_MIGRATION_URL|DATABASE_URL)=' "${ENV_FILE}" | head -n 1 | cut -d '=' -f2- | tr -d '"' | tr -d "'")
fi

if [ -z "${DB_URL}" ]; then
  echo "Error: Could not determine DATABASE_MIGRATION_URL or DATABASE_URL." >&2
  exit 1
fi

# Parse postgres URL: postgresql://[user[:pass]@]host[:port]/dbname
# Remove protocol
PROTO_REMOVED="${DB_URL#*://}"
AUTH_PART="${PROTO_REMOVED%@*}"
HOST_PART="${PROTO_REMOVED#*@}"

if [ "${AUTH_PART}" != "${PROTO_REMOVED}" ]; then
  DB_USER="${AUTH_PART%:*}"
  DB_PASS="${AUTH_PART#*:}"
  if [ "${DB_USER}" = "${DB_PASS}" ]; then
    DB_PASS=""
  fi
else
  DB_USER="postgres"
  DB_PASS=""
  HOST_PART="${PROTO_REMOVED}"
fi

HOST_AND_PORT="${HOST_PART%%/*}"
DB_AND_QUERY="${HOST_PART#*/}"
DB_NAME="${DB_AND_QUERY%%\?*}"

DB_HOST="${HOST_AND_PORT%:*}"
DB_PORT="${HOST_AND_PORT#*:}"
if [ "${DB_HOST}" = "${DB_PORT}" ]; then
  DB_PORT="5432"
fi

TARGET_DIR="${PROJECT_ROOT}/${BACKUP_DIR}"
mkdir -p "${TARGET_DIR}"

TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_FILE="${TARGET_DIR}/autonex_${DB_NAME}_${TIMESTAMP}.dump"

echo "=================================================="
echo " AutoNex Restaurant OS — Database Backup Utility "
echo "=================================================="
echo "Target Database : ${DB_NAME} on ${DB_HOST}:${DB_PORT} (User: ${DB_USER})"
echo "Backup File     : ${BACKUP_FILE}"

export PGPASSWORD="${DB_PASS}"

if command -v pg_dump >/dev/null 2>&1; then
  echo "Executing pg_dump (Custom compressed archive format -Fc)..."
  pg_dump -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -F c -b -v -f "${BACKUP_FILE}" "${DB_NAME}"
  
  SIZE_KB=$(du -k "${BACKUP_FILE}" | cut -f1)
  echo ""
  echo "✓ BACKUP COMPLETED SUCCESSFULLY!"
  echo "  File Size : ${SIZE_KB} KB"
  if command -v sha256sum >/dev/null 2>&1; then
    echo "  SHA-256   : $(sha256sum "${BACKUP_FILE}" | cut -d ' ' -f1)"
  fi
else
  echo "Warning: pg_dump not found in PATH."
  echo "Falling back to node script data dump..."
  JSON_BACKUP="${TARGET_DIR}/autonex_${DB_NAME}_${TIMESTAMP}.json"
  node -e "
    const { PrismaClient } = require('@prisma/client');
    const fs = require('fs');
    async function run() {
      const prisma = new PrismaClient();
      const data = {
        timestamp: new Date().toISOString(),
        tenants: await prisma.tenant.findMany(),
        outlets: await prisma.outlet.findMany(),
        tables: await prisma.diningTable.findMany(),
        menuCategories: await prisma.menuCategory.findMany(),
        menuItems: await prisma.menuItem.findMany(),
        bills: await prisma.bill.findMany({ include: { lines: true, paymentAttempts: true } }),
        drawerSessions: await prisma.cashDrawerSession.findMany(),
        inventoryItems: await prisma.inventoryItem.findMany()
      };
      fs.writeFileSync('${JSON_BACKUP}', JSON.stringify(data, null, 2));
      await prisma.\$disconnect();
      console.log('✓ JSON backup saved to ${JSON_BACKUP}');
    }
    run();
  "
fi

unset PGPASSWORD

# Retention policy pruning
echo "Pruning backups older than ${RETENTION_DAYS} days in ${TARGET_DIR}..."
find "${TARGET_DIR}" -type f \( -name "*.dump" -o -name "*.sql" -o -name "*.json" \) -mtime "+${RETENTION_DAYS}" -exec rm -f {} \; || true
echo "Pruning complete."

