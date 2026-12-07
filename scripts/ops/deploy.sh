#!/usr/bin/env bash
# scripts/ops/deploy.sh
# Safe, lock-protected deploy script for the 4 GB DigitalOcean droplet.
#
# Flow:
#   1. Acquire exclusive flock lockfile to prevent overlapping deploys
#   2. Record currently running image/commit tag to .last-known-good-release
#   3. Run scripts/ops/backup-postgres.sh (unless --skip-backup)
#   4. Build new Docker image & run `npm run db:migrate`
#   5. Swap/restart app container
#   6. Poll http://127.0.0.1:<port>/api/health for up to 60s
#      - On 200: send deploy-success summary to OPS_ALERT_WEBHOOK_URL
#      - On failure: automatically roll back to previous image tag & alert
#
# Usage:
#   ./scripts/ops/deploy.sh
#   ./scripts/ops/deploy.sh --dry-run
#   ./scripts/ops/deploy.sh --skip-backup
#   ./scripts/ops/deploy.sh --tag v2026.12.06

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
cd "${REPO_ROOT}"

DRY_RUN=false
SKIP_BACKUP=false
CUSTOM_TAG=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)
      DRY_RUN=true
      shift
      ;;
    --skip-backup)
      SKIP_BACKUP=true
      shift
      ;;
    --tag)
      if [[ $# -lt 2 ]]; then
        echo "ERROR: --tag requires a value." >&2
        exit 2
      fi
      CUSTOM_TAG="$2"
      shift 2
      ;;
    -h|--help)
      echo "Usage: $0 [--dry-run] [--skip-backup] [--tag <release-tag>]"
      exit 0
      ;;
    *)
      echo "Unknown argument: $1" >&2
      exit 2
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
DOCKERFILE_PATH="${DOCKERFILE_PATH:-${REPO_ROOT}/Dockerfile}"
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

  local message="[${severity}] [deploy] ${title}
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
      log "Health check passed (HTTP 200 from ${HEALTH_URL})."
      return 0
    fi
    sleep "${HEALTH_INTERVAL_SEC}"
  done

  log "ERROR: Health check failed after ${HEALTH_TIMEOUT_SEC}s (last HTTP status: ${status_code})." >&2
  return 1
}

# 1. Acquire exclusive flock lockfile to prevent overlapping deploys
exec 9>"${LOCK_FILE}"
if ! flock -n 9; then
  log "ERROR: Another deploy or rollback is already in progress (lock: ${LOCK_FILE})." >&2
  exit 1
fi

GIT_SHA="$(git rev-parse --short HEAD 2>/dev/null || echo "unknown")"
RELEASE_TAG="${CUSTOM_TAG:-${GIT_SHA}-$(date -u +%Y%m%d%H%M%S)}"
NEW_IMAGE="${APP_IMAGE}:${RELEASE_TAG}"

log "Starting deploy (container=${APP_CONTAINER}, image=${NEW_IMAGE}, port=${APP_PORT}, dry_run=${DRY_RUN}, skip_backup=${SKIP_BACKUP})"

# 2. Detect currently running image & network, and record to .last-known-good-release
PREVIOUS_IMAGE=""
if command -v docker >/dev/null 2>&1; then
  PREVIOUS_IMAGE="$(docker inspect --format '{{.Config.Image}}' "${APP_CONTAINER}" 2>/dev/null || true)"
  if [[ -z "${DOCKER_NETWORK}" ]]; then
    DOCKER_NETWORK="$(docker inspect --format '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "${APP_CONTAINER}" 2>/dev/null | awk '{print $1}' || true)"
  fi
fi

if [[ -z "${PREVIOUS_IMAGE}" && -f "${STATE_FILE}" ]]; then
  PREVIOUS_IMAGE="$(tr -d '[:space:]' < "${STATE_FILE}")"
fi

if [[ -n "${PREVIOUS_IMAGE}" ]]; then
  if [[ "${DRY_RUN}" == "true" ]]; then
    log "[dry-run] Would record previous release '${PREVIOUS_IMAGE}' to ${STATE_FILE}"
  else
    printf '%s\n' "${PREVIOUS_IMAGE}" > "${STATE_FILE}"
    log "Recorded previous release '${PREVIOUS_IMAGE}' to ${STATE_FILE}."
  fi
else
  log "No currently running '${APP_CONTAINER}' container detected; previous release state unavailable."
fi

# 3. Pre-deploy Postgres backup
if [[ "${SKIP_BACKUP}" == "true" ]]; then
  log "Skipping pre-deploy Postgres backup (--skip-backup)."
else
  log "Running pre-deploy Postgres backup..."
  run_cmd "${SCRIPT_DIR}/backup-postgres.sh"
fi

# 4. Build new image
log "Building Docker image '${NEW_IMAGE}'..."
if [[ -n "${COMPOSE_FILE}" ]]; then
  run_cmd docker compose -f "${COMPOSE_FILE}" build "${COMPOSE_SERVICE}"
  COMPOSE_BUILT_IMAGE="$(docker compose -f "${COMPOSE_FILE}" config --images 2>/dev/null | head -n 1 || true)"
  if [[ -n "${COMPOSE_BUILT_IMAGE}" && "${COMPOSE_BUILT_IMAGE}" != "${NEW_IMAGE}" ]]; then
    run_cmd docker tag "${COMPOSE_BUILT_IMAGE}" "${NEW_IMAGE}"
    run_cmd docker tag "${COMPOSE_BUILT_IMAGE}" "${APP_IMAGE}:latest"
  fi
else
  if [[ "${DRY_RUN}" != "true" && ! -f "${DOCKERFILE_PATH}" ]]; then
    log "ERROR: Dockerfile not found at '${DOCKERFILE_PATH}' and no docker-compose file detected." >&2
    log "Set DOCKERFILE_PATH or COMPOSE_FILE in .env.ops or environment." >&2
    exit 1
  fi
  run_cmd docker build -f "${DOCKERFILE_PATH}" -t "${NEW_IMAGE}" -t "${APP_IMAGE}:latest" "${REPO_ROOT}"
fi

# 5. Run database migrations
log "Running database migrations (npm run db:migrate)..."
run_cmd npm run db:migrate

# 6. Restart/swap app container
log "Swapping app container '${APP_CONTAINER}' to '${NEW_IMAGE}'..."
if [[ -n "${COMPOSE_FILE}" ]]; then
  run_cmd env APP_IMAGE="${NEW_IMAGE}" docker compose -f "${COMPOSE_FILE}" up -d --no-deps --force-recreate "${COMPOSE_SERVICE}"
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
  DOCKER_RUN_ARGS+=("${NEW_IMAGE}")

  run_cmd "${DOCKER_RUN_ARGS[@]}"
fi

# 7. Verify /api/health returns HTTP 200 within 60s; auto-rollback on failure
if ! poll_health; then
  log "Deploy health check failed for '${NEW_IMAGE}'! Initiating automatic rollback..."
  if [[ -n "${PREVIOUS_IMAGE}" ]]; then
    ROLLBACK_STATUS="failed"
    if ROLLBACK_INNER=1 "${SCRIPT_DIR}/rollback.sh" "${PREVIOUS_IMAGE}"; then
      ROLLBACK_STATUS="succeeded"
    fi
    send_webhook_alert \
      "ERROR" \
      "Deploy failed — auto-rollback ${ROLLBACK_STATUS}" \
      "Failed release: ${NEW_IMAGE} (git ${GIT_SHA}) | Restored target: ${PREVIOUS_IMAGE} | Health URL: ${HEALTH_URL}"
  else
    send_webhook_alert \
      "ERROR" \
      "Deploy failed — no previous release available for auto-rollback" \
      "Failed release: ${NEW_IMAGE} (git ${GIT_SHA}) | Health URL: ${HEALTH_URL}"
  fi
  exit 1
fi

# 8. Notify success
send_webhook_alert \
  "INFO" \
  "Deploy succeeded (${RELEASE_TAG})" \
  "Container: ${APP_CONTAINER} | Image: ${NEW_IMAGE} | Git: ${GIT_SHA} | Previous: ${PREVIOUS_IMAGE:-none} | Health: 200 OK"

log "Deploy complete and healthy: ${NEW_IMAGE}"
