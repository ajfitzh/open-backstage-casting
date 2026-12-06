#!/usr/bin/env bash
# scripts/ops/backup-postgres.sh
# Dumps the Dockerized PostgreSQL database (`staged-postgres`) and uploads
# the gzipped dump to DigitalOcean Spaces with automated 30-day retention.
#
# Usage:
#   ./scripts/ops/backup-postgres.sh
#   ./scripts/ops/backup-postgres.sh --dry-run

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
cd "${REPO_ROOT}"

# Load credentials from .env.backup or .env.local without hardcoding secrets
if [[ -f "${REPO_ROOT}/.env.backup" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "${REPO_ROOT}/.env.backup"
  set +a
elif [[ -f "${REPO_ROOT}/.env.local" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "${REPO_ROOT}/.env.local"
  set +a
fi

CONTAINER_NAME="${PG_CONTAINER:-staged-postgres}"
PG_USER="${PGUSER:-openbackstage}"
PG_DB="${PGDATABASE:-openbackstage}"
TIMESTAMP_UTC="$(date -u +%Y-%m-%d-%H%M)"
TMP_FILE="/tmp/staged-pg-${TIMESTAMP_UTC}.sql.gz"

cleanup() {
  rm -f "${TMP_FILE}"
}
trap cleanup EXIT

echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] Starting PostgreSQL backup from container '${CONTAINER_NAME}'..."

docker exec "${CONTAINER_NAME}" \
  pg_dump -U "${PG_USER}" -d "${PG_DB}" --no-owner --no-acl \
  | gzip -9 > "${TMP_FILE}"

if [[ ! -s "${TMP_FILE}" ]]; then
  echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] ERROR: Dump file ${TMP_FILE} is empty." >&2
  exit 1
fi

npx tsx "${REPO_ROOT}/scripts/ops/upload-backup.ts" --file "${TMP_FILE}" "$@"

echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] Backup complete."
