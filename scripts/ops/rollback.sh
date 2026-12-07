#!/usr/bin/env bash
# scripts/ops/rollback.sh
# One-command rollback script for the 4 GB DigitalOcean droplet.
# Reads .last-known-good-release (or accepts an explicit image/tag argument),
# restores the previous app container, verifies /api/health returns 200,
# and dispatches a notification to OPS_ALERT_WEBHOOK_URL.
#
# Usage:
#   ./scripts/ops/rollback.sh
#   ./scripts/ops/rollback.sh <image-or-tag>
#   ./scripts/ops/rollback.sh --dry-run [image-or-tag]

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
cd "${REPO_ROOT}"

DRY_RUN=false
EXPLICIT_TARGET=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)
      DRY_RUN=true
      shift
      ;;
    -h|--help)
      echo "Usage: $0 [--dry-run] [image-or-tag]"
      exit 0
      ;;
    -*)
      echo "Unknown option: $1" >&2
      exit 2
      ;;
    *)
      if [[ -n "${EXPLICIT_TARGET}" ]]; then
        echo "ERROR: Unexpected extra argument: $1" >&2
        exit 2
      fi
      EXPLICIT_TARGET="$1"
      shift
      ;;
  esac
done

# Load environment variables from .env.ops / .env.local if present
for env_candidate in "${REPO_ROOT}/.env.ops" "${REPO_ROOT}/.env.local"; do
  if [[ -f "${env_candidate}" ]]; then
    set -a
    # shellcheck disable=SC1090
    source "${env_candidate}"
    set +a
  fi
done

APP_CONTAINER="${APP_CONTAINER:-staged-app}"
APP_IMAGE="${APP_IMAGE:-staged-app}"
APP_PORT="${APP_PORT:-3000}"
CONTAINER_PORT="${CONTAINER_PORT:-3000}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:${APP_PORT}/api/health}"
HEALTH_TIMEOUT_SEC="${HEALTH_TIMEOUT_SEC:-60}"
HEALTH_INTERVAL_SEC="${HEALTH_INTERVAL_SEC:-2}"
STATE_FILE="${DEPLOY_STATE_FILE:-${REPO_ROOT}/.last-known-good-release}"
LOCK_FILE="${DEPLOY_LOCK_FILE:-/tmp/staged-deploy.lock}"
ENV_FILE="${DEPLOY_ENV_FILE:-${REPO_ROOT}/.env.local}"
COMPOSE_SERVICE="${COMPOSE_SERVICE:-app}"
COMPOSE_FILE="${COMPOSE_FILE:-}"
DOCKER_NETWORK="${DOCKER_NETWORK:-}"
HOSTNAME_LABEL="${DROPLET_LABEL:-$(hostname -s 2>/dev/null || hostname)}"

if [[ -z "${COMPOSE_FILE}" ]]; then
  for candidate in "${REPO_ROOT}/docker-compose.prod.yml" "${REPO_ROOT}/docker-compose.yml" "${REPO_ROOT}/compose.yml"; do
    if [[ -f "${candidate}" ]]; then
      COMPOSE_FILE="${candidate}"
      break
    fi
  done
fi

log() {
  echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] $*"
}

json_escape() {
  local raw="$1"
  raw="${raw//\\/\\\\}"
  raw="${raw//\"/\\\"}"
  raw="${raw//$'\n'/\\n}"
  raw="${raw//$'\r'/}"
  raw="${raw//$'\t'/\\t}"
  printf '%s' "${raw}"
}

send_webhook_alert() {
  local severity="$1"
  local title="$2"
  local details="$3"
  local now_utc
  now_utc="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

  local message="[${severity}] [rollback] ${title}
${details}
Host: ${HOSTNAME_LABEL} | Time: ${now_utc}"

  if [[ "${DRY_RUN}" == "true" ]]; then
    log "[dry-run] Would send webhook alert: ${title}"
    return 0
  fi

  if [[ -z "${OPS_ALERT_WEBHOOK_URL:-}" ]]; then
    return 0
  fi

  local escaped
  escaped="$(json_escape "${message}")"
  local payload="{\"content\":\"${escaped}\",\"text\":\"${escaped}\"}"
  curl -fsS -m 10 --retry 3 \
    -H "Content-Type: application/json" \
    -d "${payload}" \
    "${OPS_ALERT_WEBHOOK_URL}" >/dev/null 2>&1 || true
}

run_cmd() {
  if [[ "${DRY_RUN}" == "true" ]]; then
    log "[dry-run] $*"
    return 0
  fi
  "$@"
}

poll_health() {
  if [[ "${DRY_RUN}" == "true" ]]; then
    log "[dry-run] Would poll ${HEALTH_URL} for up to ${HEALTH_TIMEOUT_SEC}s expecting HTTP 200"
    return 0
  fi

  local deadline=$(( $(date +%s) + HEALTH_TIMEOUT_SEC ))
  local status_code="000"

  log "Polling ${HEALTH_URL} for up to ${HEALTH_TIMEOUT_SEC}s..."
  while (( $(date +%s) < deadline )); do
    status_code="$(curl -sS -m 5 -o /dev/null -w '%{http_code}' "${HEALTH_URL}" 2>/dev/null || echo "000")"
    if [[ "${status_code}" == "200" ]]; then
      log "Rollback health check passed (HTTP 200 from ${HEALTH_URL})."
      return 0
    fi
    sleep "${HEALTH_INTERVAL_SEC}"
  done

  log "ERROR: Rollback health check failed after ${HEALTH_TIMEOUT_SEC}s (last HTTP status: ${status_code})." >&2
  return 1
}

# Acquire exclusive lock unless invoked from deploy.sh which already holds it
if [[ "${ROLLBACK_INNER:-0}" != "1" ]]; then
  exec 9>"${LOCK_FILE}"
  if ! flock -n 9; then
    log "ERROR: Another deploy or rollback is already in progress (lock: ${LOCK_FILE})." >&2
    exit 1
  fi
fi

# Resolve target image from explicit arg or .last-known-good-release
RAW_TARGET="${EXPLICIT_TARGET}"
if [[ -z "${RAW_TARGET}" ]]; then
  if [[ -f "${STATE_FILE}" ]]; then
    RAW_TARGET="$(tr -d '[:space:]' < "${STATE_FILE}")"
  elif [[ "${DRY_RUN}" == "true" ]]; then
    RAW_TARGET="${APP_IMAGE}:previous-release"
    log "[dry-run] ${STATE_FILE} not found; simulating with '${RAW_TARGET}'."
  else
    log "ERROR: No target tag provided and state file '${STATE_FILE}' does not exist." >&2
    exit 1
  fi
fi

if [[ -z "${RAW_TARGET}" ]]; then
  log "ERROR: Rollback target is empty." >&2
  exit 1
fi

if [[ "${RAW_TARGET}" == *:* || "${RAW_TARGET}" == */* ]]; then
  TARGET_IMAGE="${RAW_TARGET}"
else
  TARGET_IMAGE="${APP_IMAGE}:${RAW_TARGET}"
fi

log "Starting rollback (container=${APP_CONTAINER}, target=${TARGET_IMAGE}, port=${APP_PORT}, dry_run=${DRY_RUN})"

if [[ "${DRY_RUN}" != "true" ]]; then
  if ! docker image inspect "${TARGET_IMAGE}" >/dev/null 2>&1; then
    log "ERROR: Target Docker image '${TARGET_IMAGE}' not found locally." >&2
    send_webhook_alert \
      "ERROR" \
      "Rollback failed — target image missing" \
      "Container: ${APP_CONTAINER} | Target: ${TARGET_IMAGE}"
    exit 1
  fi
fi

if [[ -z "${DOCKER_NETWORK}" ]] && command -v docker >/dev/null 2>&1; then
  DOCKER_NETWORK="$(docker inspect --format '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "${APP_CONTAINER}" 2>/dev/null | awk '{print $1}' || true)"
fi

# Restore container with target image
if [[ -n "${COMPOSE_FILE}" ]]; then
  run_cmd env APP_IMAGE="${TARGET_IMAGE}" docker compose -f "${COMPOSE_FILE}" up -d --no-deps --force-recreate "${COMPOSE_SERVICE}"
else
  run_cmd docker rm -f "${APP_CONTAINER}" >/dev/null 2>&1 || true

  DOCKER_RUN_ARGS=(
    docker run -d
    --name "${APP_CONTAINER}"
    --restart unless-stopped
    -p "127.0.0.1:${APP_PORT}:${CONTAINER_PORT}"
    --log-driver json-file
    --log-opt max-size=10m
    --log-opt max-file=3
  )
  if [[ -f "${ENV_FILE}" ]]; then
    DOCKER_RUN_ARGS+=(--env-file "${ENV_FILE}")
  fi
  if [[ -n "${DOCKER_NETWORK}" ]]; then
    DOCKER_RUN_ARGS+=(--network "${DOCKER_NETWORK}")
  fi
  DOCKER_RUN_ARGS+=("${TARGET_IMAGE}")

  run_cmd "${DOCKER_RUN_ARGS[@]}"
fi

if ! poll_health; then
  send_webhook_alert \
    "ERROR" \
    "Rollback health check failed" \
    "Container: ${APP_CONTAINER} | Target: ${TARGET_IMAGE} | Health URL: ${HEALTH_URL}"
  exit 1
fi

# Avoid duplicate alerts when deploy.sh itself sends the combined auto-rollback alert
if [[ "${ROLLBACK_INNER:-0}" != "1" ]]; then
  send_webhook_alert \
    "WARN" \
    "Rollback succeeded (${TARGET_IMAGE})" \
    "Container: ${APP_CONTAINER} | Restored image: ${TARGET_IMAGE} | Health: 200 OK"
fi

log "Rollback complete and healthy: ${TARGET_IMAGE}"
