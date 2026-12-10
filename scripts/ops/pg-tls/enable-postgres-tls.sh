#!/usr/bin/env bash
# scripts/ops/pg-tls/enable-postgres-tls.sh
# Turns on TLS in the Dockerized Postgres (`staged-postgres`) WITHOUT a restart.
# Run on the droplet as root (or anyone in the docker group).
#
#   ./enable-postgres-tls.sh --cert-dir /root/pg-tls --dry-run   # show what would happen
#   ./enable-postgres-tls.sh --cert-dir /root/pg-tls             # apply
#   ./enable-postgres-tls.sh --rollback                          # ssl back to off
#
# --cert-dir must contain server.crt and server.key (from generate-certs.sh).
#
# What it does (all reversible, no downtime, existing connections are untouched):
#   1. Sanity-checks the files (key matches cert, cert not expired).
#   2. Copies server.crt/server.key into PGDATA (a Docker volume, so it survives
#      container restarts) as owner postgres, key mode 0600.
#   3. ALTER SYSTEM SET ssl = on  (stored in PGDATA/postgresql.auto.conf) and reloads.
#      `ssl` only needs a reload, not a restart. If the certificate cannot be loaded,
#      Postgres logs an error on reload and KEEPS RUNNING with ssl unchanged.
#   4. Verifies the server now answers an SSLRequest with "S".
#
# Clients that do not ask for TLS keep working until pg_hba.conf is tightened
# (see pg_hba.hardened.conf); this script does NOT touch pg_hba.conf.
set -euo pipefail

CONTAINER="${PG_CONTAINER:-staged-postgres}"
PG_USER="${PGUSER:-openbackstage}"
CERT_DIR=""
DRY_RUN=false
ROLLBACK=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --cert-dir) CERT_DIR="$2"; shift 2 ;;
    --container) CONTAINER="$2"; shift 2 ;;
    --dry-run) DRY_RUN=true; shift ;;
    --rollback) ROLLBACK=true; shift ;;
    -h|--help) sed -n 2,24p "$0"; exit 0 ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done

psql_su() { docker exec -u postgres "$CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$PG_USER" -d postgres -Atc "$1"; }
run() { if $DRY_RUN; then echo "DRY-RUN: $*"; else "$@"; fi; }
log() { echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] $*"; }

docker inspect -f '{{.State.Running}}' "$CONTAINER" 2>/dev/null | grep -q true \
  || { echo "Container $CONTAINER is not running" >&2; exit 1; }

PGDATA="$(psql_su 'show data_directory')"
log "Container=$CONTAINER PGDATA=$PGDATA current ssl=$(psql_su 'show ssl')"

if $ROLLBACK; then
  run docker exec -u postgres "$CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$PG_USER" -d postgres \
    -c "ALTER SYSTEM RESET ssl" -c "SELECT pg_reload_conf()"
  $DRY_RUN || { sleep 1; log "ssl is now: $(psql_su 'show ssl')"; }
  log "Rolled back. (Cert files left in PGDATA; harmless while ssl=off.)"
  exit 0
fi

[[ -n "$CERT_DIR" ]] || { echo "--cert-dir is required" >&2; exit 2; }
[[ -f "$CERT_DIR/server.crt" && -f "$CERT_DIR/server.key" ]] \
  || { echo "Missing $CERT_DIR/server.crt or server.key" >&2; exit 1; }

# 1. Sanity checks
cert_pub="$(openssl x509 -in "$CERT_DIR/server.crt" -noout -pubkey | openssl sha256)"
key_pub="$(openssl pkey -in "$CERT_DIR/server.key" -pubout | openssl sha256)"
[[ "$cert_pub" == "$key_pub" ]] || { echo "server.key does not match server.crt" >&2; exit 1; }
openssl x509 -in "$CERT_DIR/server.crt" -noout -checkend $((30*86400)) >/dev/null \
  || { echo "server.crt expires within 30 days (or already expired)" >&2; exit 1; }
log "Certificate and key match; $(openssl x509 -in "$CERT_DIR/server.crt" -noout -enddate)"

# 2. Install into PGDATA (default ssl_cert_file/ssl_key_file are server.crt/server.key relative to PGDATA)
run docker cp "$CERT_DIR/server.crt" "$CONTAINER:$PGDATA/server.crt"
run docker cp "$CERT_DIR/server.key" "$CONTAINER:$PGDATA/server.key"
run docker exec -u root "$CONTAINER" chown postgres:postgres "$PGDATA/server.crt" "$PGDATA/server.key"
run docker exec -u root "$CONTAINER" chmod 644 "$PGDATA/server.crt"
run docker exec -u root "$CONTAINER" chmod 600 "$PGDATA/server.key"

# 3. Enable + reload
run docker exec -u postgres "$CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$PG_USER" -d postgres \
  -c "ALTER SYSTEM SET ssl = 'on'" -c "SELECT pg_reload_conf()"

if $DRY_RUN; then log "Dry run complete; nothing changed."; exit 0; fi

# 4. Verify
sleep 1
state="$(psql_su 'show ssl')"
if [[ "$state" != "on" ]]; then
  echo "ssl is '$state' after reload - the certificate was not accepted. Check: docker logs --tail 30 $CONTAINER" >&2
  echo "Postgres is still running normally. Fix the files and re-run, or run with --rollback." >&2
  exit 1
fi
reply="$(python3 - <<'PY'
import socket, struct
s = socket.create_connection(("127.0.0.1", 5432), timeout=5)
s.sendall(struct.pack("!II", 8, 80877103))
print(s.recv(1).decode())
PY
)"
log "ssl=on; SSLRequest reply on 127.0.0.1:5432 = '$reply' (S means TLS offered)"
[[ "$reply" == "S" ]] || { echo "Unexpected SSLRequest reply" >&2; exit 1; }
log "Done."
