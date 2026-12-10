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
ENC_FILE="${TMP_FILE}.gpg"
# Passphrase file (chmod 600, NOT in the repo). Backups are refused if it is missing.
GPG_PASSPHRASE_FILE="${BACKUP_GPG_PASSPHRASE_FILE:-/root/.backup-gpg-passphrase}"
BACKUP_SUCCEEDED=false

ping_heartbeat() {
  local suffix="${1:-}"
  if [[ -z "${BACKUP_HEARTBEAT_URL:-}" ]]; then
    return 0
  fi
  local base_url="${BACKUP_HEARTBEAT_URL%/}"
  curl -fsS -m 10 --retry 3 "${base_url}${suffix}" >/dev/null 2>&1 || true
}

cleanup() {
  local exit_code=$?
  rm -f "${TMP_FILE}" "${ENC_FILE}"
  if [[ "${exit_code}" -ne 0 || "${BACKUP_SUCCEEDED}" != "true" ]]; then
    ping_heartbeat "/fail"
  fi
}
trap cleanup EXIT
trap 'exit 1' INT TERM

ping_heartbeat "/start"

echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] Starting PostgreSQL backup from container '${CONTAINER_NAME}'..."

docker exec "${CONTAINER_NAME}" \
  pg_dump -U "${PG_USER}" -d "${PG_DB}" --no-owner --no-acl \
  | gzip -9 > "${TMP_FILE}"

if [[ ! -s "${TMP_FILE}" ]]; then
  echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] ERROR: Dump file ${TMP_FILE} is empty." >&2
  exit 1
fi

if [[ ! -s "${GPG_PASSPHRASE_FILE}" ]]; then
  echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] ERROR: passphrase file ${GPG_PASSPHRASE_FILE} missing/empty; refusing to upload an unencrypted dump." >&2
  exit 1
fi
gpg --batch --yes --quiet --symmetric --cipher-algo AES256 \
  --passphrase-file "${GPG_PASSPHRASE_FILE}" -o "${ENC_FILE}" "${TMP_FILE}"
# Prove the ciphertext decrypts and is a valid gzip stream before uploading
gpg --batch --quiet --passphrase-file "${GPG_PASSPHRASE_FILE}" -d "${ENC_FILE}" | gzip -t

npx tsx "${REPO_ROOT}/scripts/ops/upload-backup.ts" --file "${ENC_FILE}" "$@"

BACKUP_SUCCEEDED=true
ping_heartbeat ""

echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] Backup complete."
