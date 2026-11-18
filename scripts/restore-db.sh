#!/usr/bin/env bash
# ==============================================================================
# AutoNex Restaurant OS — Database Restore Utility (Bash)
# ==============================================================================
# Usage: ./scripts/restore-db.sh [backup_file] [--force]
# ==============================================================================

set -euo pipefail

BACKUP_FILE="${1:-}"
FORCE="${2:-}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

ENV_FILE="${PROJECT_ROOT}/.env"
if [ ! -f "${ENV_FILE}" ]; then
  ENV_FILE="${PROJECT_ROOT}/.env.example"
fi

DB_URL="${DATABASE_MIGRATION_URL:-${DATABASE_URL:-}}"
if [ -z "${DB_URL}" ] && [ -f "${ENV_FILE}" ]; then
  DB_URL=$(grep -E '^(DATABASE_MIGRATION_URL|DATABASE_URL)=' "${ENV_FILE}" | head -n 1 | cut -d '=' -f2- | tr -d '"' | tr -d "'")
fi

if [ -z "${DB_URL}" ]; then
  echo "Error: Could not determine DATABASE_MIGRATION_URL or DATABASE_URL." >&2
  exit 1
fi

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

# Auto-select latest if not supplied
if [ -z "${BACKUP_FILE}" ]; then
  TARGET_DIR="${PROJECT_ROOT}/backups"
  if [ -d "${TARGET_DIR}" ]; then
    BACKUP_FILE=$(find "${TARGET_DIR}" -type f \( -name "*.dump" -o -name "*.sql" -o -name "*.json" \) -printf '%T@ %p\n' 2>/dev/null | sort -n | tail -1 | cut -d ' ' -f 2-)
  fi
fi

if [ -z "${BACKUP_FILE}" ] || [ ! -f "${BACKUP_FILE}" ]; then
  echo "Error: Backup file not found: '${BACKUP_FILE}'." >&2
  exit 1
fi

echo "=================================================="
echo " AutoNex Restaurant OS — Database Restore Utility "
echo "=================================================="
echo "Target Database : ${DB_NAME} on ${DB_HOST}:${DB_PORT} (User: ${DB_USER})"
echo "Source Backup   : ${BACKUP_FILE}"

if [ "${FORCE}" != "--force" ] && [ "${FORCE}" != "-f" ]; then
  echo ""
  echo "WARNING: Restoring will overwrite existing data in database '${DB_NAME}'."
  read -r -p "Type 'CONFIRM_RESTORE' to proceed: " CONFIRMATION
  if [ "${CONFIRMATION}" != "CONFIRM_RESTORE" ]; then
    echo "Restore cancelled by user."
    exit 0
  fi
fi

export PGPASSWORD="${DB_PASS}"

if command -v pg_restore >/dev/null 2>&1; then
  echo "Executing pg_restore into ${DB_NAME}..."
  pg_restore -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -d "${DB_NAME}" --clean --if-exists -v "${BACKUP_FILE}"
  echo ""
  echo "✓ DATABASE RESTORE FINISHED SUCCESSFULLY!"
else
  echo "Warning: pg_restore not found on PATH."
fi

unset PGPASSWORD

