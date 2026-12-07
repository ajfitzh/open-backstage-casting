#!/usr/bin/env bash
# scripts/ops/check-droplet-health.sh
# Resource watchdog for the 4 GB DigitalOcean droplet.
# Checks root disk usage (>80%), memory pressure (>85%), and swap usage (>85%),
# posting an alert to OPS_ALERT_WEBHOOK_URL (Discord/Slack compatible) if breached.
#
# Usage:
#   ./scripts/ops/check-droplet-health.sh
#   ./scripts/ops/check-droplet-health.sh --dry-run

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"

DRY_RUN=false
for arg in "$@"; do
  case "${arg}" in
    --dry-run)
      DRY_RUN=true
      ;;
    -h|--help)
      echo "Usage: $0 [--dry-run]"
      exit 0
      ;;
    *)
      echo "Unknown argument: ${arg}" >&2
      exit 2
      ;;
  esac
done

# Load optional env file if OPS_ALERT_WEBHOOK_URL is not already exported
if [[ -z "${OPS_ALERT_WEBHOOK_URL:-}" ]]; then
  for env_file in "${REPO_ROOT}/.env.ops" "${REPO_ROOT}/.env.backup" "${REPO_ROOT}/.env.local"; do
    if [[ -f "${env_file}" ]]; then
      set -a
      # shellcheck disable=SC1090
      source "${env_file}"
      set +a
      if [[ -n "${OPS_ALERT_WEBHOOK_URL:-}" ]]; then
        break
      fi
    fi
  done
fi

DISK_MOUNT="${DISK_MOUNT:-/}"
DISK_THRESHOLD_PCT="${DISK_THRESHOLD_PCT:-80}"
MEM_THRESHOLD_PCT="${MEM_THRESHOLD_PCT:-85}"
SWAP_THRESHOLD_PCT="${SWAP_THRESHOLD_PCT:-85}"
HOSTNAME_LABEL="${DROPLET_LABEL:-$(hostname -s 2>/dev/null || hostname)}"
TIMESTAMP_UTC="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

# 1. Disk usage percentage on DISK_MOUNT
DISK_PCT="$(df -P "${DISK_MOUNT}" | awk 'NR==2 {gsub(/%/, "", $5); print int($5)}')"

# 2. Memory pressure percentage: (total - available) / total * 100
MEM_STATS="$(free -m | awk '/^Mem:/ {
  total=$2;
  avail=($7 != "" ? $7 : $4);
  if (total > 0) {
    used_eff = total - avail;
    pct = int((used_eff * 100) / total);
    printf "%d %d %d\n", pct, used_eff, total;
  } else {
    print "0 0 0";
  }
}')"
read -r MEM_PCT MEM_USED_MB MEM_TOTAL_MB <<< "${MEM_STATS}"

# 3. Swap usage percentage (0 if no swap configured)
SWAP_STATS="$(free -m | awk '/^Swap:/ {
  total=$2;
  used=$3;
  if (total > 0) {
    pct = int((used * 100) / total);
    printf "%d %d %d\n", pct, used, total;
  } else {
    print "0 0 0";
  }
}')"
read -r SWAP_PCT SWAP_USED_MB SWAP_TOTAL_MB <<< "${SWAP_STATS}"

ALERTS=()
if (( DISK_PCT > DISK_THRESHOLD_PCT )); then
  ALERTS+=("Disk ${DISK_MOUNT} at ${DISK_PCT}% (threshold >${DISK_THRESHOLD_PCT}%)")
fi
if (( MEM_PCT > MEM_THRESHOLD_PCT )); then
  ALERTS+=("Memory at ${MEM_PCT}% (${MEM_USED_MB}MiB/${MEM_TOTAL_MB}MiB, threshold >${MEM_THRESHOLD_PCT}%)")
fi
if (( SWAP_TOTAL_MB > 0 && SWAP_PCT > SWAP_THRESHOLD_PCT )); then
  ALERTS+=("Swap at ${SWAP_PCT}% (${SWAP_USED_MB}MiB/${SWAP_TOTAL_MB}MiB, threshold >${SWAP_THRESHOLD_PCT}%)")
fi

SUMMARY="host=${HOSTNAME_LABEL} disk=${DISK_PCT}% mem=${MEM_PCT}% (${MEM_USED_MB}/${MEM_TOTAL_MB}MiB) swap=${SWAP_PCT}% (${SWAP_USED_MB}/${SWAP_TOTAL_MB}MiB)"

if (( ${#ALERTS[@]} == 0 )); then
  echo "[${TIMESTAMP_UTC}] OK: ${SUMMARY}"
  exit 0
fi

BREACH_DETAILS="$(printf '%s; ' "${ALERTS[@]}")"
BREACH_DETAILS="${BREACH_DETAILS%; }"
ALERT_TEXT="[WARN] [droplet-watchdog] Resource threshold breached on ${HOSTNAME_LABEL}
${BREACH_DETAILS}
Snapshot: ${SUMMARY}
Time: ${TIMESTAMP_UTC}"

echo "[${TIMESTAMP_UTC}] ALERT: ${BREACH_DETAILS} (${SUMMARY})" >&2

if [[ "${DRY_RUN}" == "true" ]]; then
  echo "[${TIMESTAMP_UTC}] [dry-run] Would post alert to OPS_ALERT_WEBHOOK_URL:"
  echo "${ALERT_TEXT}"
  exit 0
fi

if [[ -z "${OPS_ALERT_WEBHOOK_URL:-}" ]]; then
  echo "[${TIMESTAMP_UTC}] OPS_ALERT_WEBHOOK_URL is unset; skipping webhook dispatch." >&2
  exit 0
fi

json_escape() {
  local raw="$1"
  raw="${raw//\\/\\\\}"
  raw="${raw//\"/\\\"}"
  raw="${raw//$'\n'/\\n}"
  raw="${raw//$'\r'/}"
  raw="${raw//$'\t'/\\t}"
  printf '%s' "${raw}"
}

ESCAPED_TEXT="$(json_escape "${ALERT_TEXT}")"
PAYLOAD="{\"content\":\"${ESCAPED_TEXT}\",\"text\":\"${ESCAPED_TEXT}\"}"

curl -fsS -m 10 --retry 3 \
  -H "Content-Type: application/json" \
  -d "${PAYLOAD}" \
  "${OPS_ALERT_WEBHOOK_URL}" >/dev/null

echo "[${TIMESTAMP_UTC}] Alert dispatched to OPS_ALERT_WEBHOOK_URL."
