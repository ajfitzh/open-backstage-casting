# Staged Safe Deploy & One-Command Rollback Runbook

Operational guide for deploying and rolling back Staged on the 4 GB DigitalOcean Droplet (`143.198.7.15`).

---

## 1. Configuration & Defaults

Both `scripts/ops/deploy.sh` and `scripts/ops/rollback.sh` automatically source `.env.ops` and `.env.local` (if present) and support overriding container/network settings via environment variables:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `APP_CONTAINER` | `staged-app` | Docker container name for the Next.js app |
| `APP_IMAGE` | `staged-app` | Base Docker image repository name |
| `APP_PORT` | `3000` | Host loopback port (`127.0.0.1:<port>`) behind reverse proxy |
| `CONTAINER_PORT` | `3000` | Port exposed inside the app container |
| `DOCKER_NETWORK` | *(auto-detected)* | Docker network shared with `staged-postgres` (auto-detected from running container) |
| `COMPOSE_FILE` | *(auto-detected)* | Optional `docker-compose.prod.yml` / `docker-compose.yml` / `compose.yml` |
| `COMPOSE_SERVICE` | `app` | Service name when using Docker Compose |
| `DOCKERFILE_PATH` | `./Dockerfile` | Dockerfile path when not using Docker Compose |
| `DEPLOY_STATE_FILE` | `./.last-known-good-release` | State file storing the previous image tag for rollback |
| `DEPLOY_LOCK_FILE` | `/tmp/staged-deploy.lock` | `flock` lockfile preventing overlapping deploys/rollbacks |
| `OPS_ALERT_WEBHOOK_URL` | *(unset)* | Optional Discord/Slack webhook URL for deploy & rollback notifications |

---

## 2. Standard Deploy Procedure

1. **Pull the latest verified commit** on the droplet:
   ```bash
   cd /root/open-backstage-casting
   git pull origin main
   ```

2. **Optional dry run** to preview every step without mutating containers, DB, or state files:
   ```bash
   ./scripts/ops/deploy.sh --dry-run
   ```

3. **Run the production deploy:**
   ```bash
   ./scripts/ops/deploy.sh
   ```

   What `deploy.sh` does automatically:
   1. Acquires an exclusive `flock` lock (`/tmp/staged-deploy.lock`) so two operators/cron jobs cannot deploy concurrently.
   2. Records the currently running container's image tag into `.last-known-good-release`.
   3. Runs `scripts/ops/backup-postgres.sh` before touching the database or app container (pass `--skip-backup` only if you just ran a verified backup minutes earlier).
   4. Builds and tags the new Docker image (`staged-app:<git-sha>-<timestamp>`).
   5. Runs `npm run db:migrate`.
   6. Swaps/restarts `staged-app` with Docker `json-file` log rotation (`max-size=10m`, `max-file=3`).
   7. Polls `http://127.0.0.1:<APP_PORT>/api/health` for up to **60 seconds**:
      - **HTTP 200:** Sends a deploy-success summary to `OPS_ALERT_WEBHOOK_URL`.
      - **Failure / timeout:** Automatically invokes `scripts/ops/rollback.sh` to restore the previous image tag and posts a failure alert to `OPS_ALERT_WEBHOOK_URL`.

---

## 3. Emergency One-Command Rollback

If a release passes `/api/health` but exhibits a runtime regression after launch:

### Roll back to the last known-good release
```bash
cd /root/open-backstage-casting
./scripts/ops/rollback.sh
```

### Roll back to a specific local image tag
List available local images first if needed:
```bash
docker images staged-app
./scripts/ops/rollback.sh <tag-or-full-image-name>
```

### Preview a rollback safely
```bash
./scripts/ops/rollback.sh --dry-run
```

`rollback.sh` restores the previous container image, waits up to 60 seconds for `GET /api/health` to return `200`, and sends a rollback notification to `OPS_ALERT_WEBHOOK_URL`.

---

## 4. When to Pair a Code Rollback with a Postgres Restore

Because `deploy.sh` runs `scripts/ops/backup-postgres.sh` immediately before `npm run db:migrate`, you always have a fresh pre-deploy snapshot in DigitalOcean Spaces.

### Code Rollback Alone Is Safe When:
- The deploy had **no database migrations**, OR
- The migrations were **strictly additive / backward-compatible** (e.g., adding a new table, adding a nullable column or column with a default, adding an index). The previous app container can safely ignore the new column/table.

### Pair with a Postgres Restore (`BACKUP_RUNBOOK.md`) When:
- A migration **dropped or renamed** a column/table that the previous release still queries.
- A migration **changed column types or constraints** incompatibly with the previous release.
- A deploy introduced a **data-corruption bug or bad backfill** that wrote invalid rows.

### Coordinated Rollback + DB Restore Sequence
1. **Stop the app container** to halt writes immediately:
   ```bash
   docker stop "${APP_CONTAINER:-staged-app}"
   ```
2. **Restore the pre-deploy backup** into `staged-postgres` following Section 4 of [`scripts/ops/BACKUP_RUNBOOK.md`](./BACKUP_RUNBOOK.md):
   ```bash
   docker exec staged-postgres psql -U openbackstage -d postgres \
     -c "DROP DATABASE IF EXISTS openbackstage; CREATE DATABASE openbackstage OWNER openbackstage;"
   gunzip -c staged-pg-<YYYY-MM-DD-HHMM>.sql.gz | docker exec -i staged-postgres psql -U openbackstage -d openbackstage
   ```
3. **Restore the previous app image** and verify `/api/health`:
   ```bash
   ./scripts/ops/rollback.sh
   ```
4. **Confirm live health** externally (`https://open-backstage.org/api/health`) and verify recent logs (`docker logs --tail 100 staged-app`).
