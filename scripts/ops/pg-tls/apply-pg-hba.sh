#!/usr/bin/env bash
# scripts/ops/pg-tls/apply-pg-hba.sh
# Installs a pg_hba.conf into `staged-postgres` with a timestamped backup and a
# validate-before-reload step. No restart. Existing sessions are NOT dropped.
#
#   ./apply-pg-hba.sh --file ./pg_hba.hardened.conf --dry-run
#   ./apply-pg-hba.sh --file ./pg_hba.hardened.conf
#   ./apply-pg-hba.sh --rollback          # restores the newest backup
#
# Safety: the new file is checked with pg_hba_file_rules (syntax errors are shown
# and nothing is reloaded) and the script refuses to apply if it would lock out
# the local admin path used by backups (local socket / docker exec).
set -euo pipefail

CONTAINER="${PG_CONTAINER:-staged-postgres}"
PG_USER="${PGUSER:-openbackstage}"
FILE=""; DRY_RUN=false; ROLLBACK=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --file) FILE="$2"; shift 2 ;;
    --container) CONTAINER="$2"; shift 2 ;;
    --dry-run) DRY_RUN=true; shift ;;
    --rollback) ROLLBACK=true; shift ;;
    -h|--help) sed -n 2,14p "$0"; exit 0 ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done

psql_su() { docker exec -u postgres "$CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$PG_USER" -d postgres -Atc "$1"; }
log() { echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] $*"; }

HBA="$(psql_su 'show hba_file')"
STAMP="$(date -u +%Y%m%d-%H%M%S)"

if $ROLLBACK; then
  LATEST="$(docker exec "$CONTAINER" sh -c "ls -1t '${HBA}'.bak-* 2>/dev/null | head -1")"
  [[ -n "$LATEST" ]] || { echo "No backup found next to $HBA" >&2; exit 1; }
  log "Restoring $LATEST"
  $DRY_RUN || { docker exec -u postgres "$CONTAINER" cp "$LATEST" "$HBA"; psql_su "select pg_reload_conf()" >/dev/null; }
  log "Done."; exit 0
fi

[[ -f "$FILE" ]] || { echo "--file is required and must exist" >&2; exit 2; }
grep -Eq '^local[[:space:]]+all[[:space:]]+all[[:space:]]+trust' "$FILE" \
  || { echo "Refusing: file has no 'local all all trust' line (backups use the local socket)" >&2; exit 1; }

log "Current rules:"; psql_su "select line_number, type, database, user_name, address, auth_method from pg_hba_file_rules order by line_number" | sed 's/^/    /'
if $DRY_RUN; then log "Dry run: would back up $HBA to $HBA.bak-$STAMP and install $FILE"; exit 0; fi

docker exec -u postgres "$CONTAINER" cp "$HBA" "$HBA.bak-$STAMP"
docker cp "$FILE" "$CONTAINER:/tmp/pg_hba.new"
docker exec -u root "$CONTAINER" sh -c "chown postgres:postgres /tmp/pg_hba.new && chmod 600 /tmp/pg_hba.new"
docker exec -u postgres "$CONTAINER" cp /tmp/pg_hba.new "$HBA"
docker exec -u root "$CONTAINER" rm -f /tmp/pg_hba.new

# Validate the file Postgres will actually read; roll back immediately on any error.
errs="$(psql_su "select count(*) from pg_hba_file_rules where error is not null")"
if [[ "$errs" != "0" ]]; then
  echo "pg_hba.conf has $errs error line(s); restoring backup. Nothing was reloaded." >&2
  docker exec -u postgres "$CONTAINER" cp "$HBA.bak-$STAMP" "$HBA"
  exit 1
fi
psql_su "select pg_reload_conf()" >/dev/null
sleep 1
log "Reloaded. New rules:"; psql_su "select line_number, type, database, user_name, address, auth_method from pg_hba_file_rules order by line_number" | sed 's/^/    /'
log "Backup kept at $HBA.bak-$STAMP (inside the container volume). Rollback: $0 --rollback"
