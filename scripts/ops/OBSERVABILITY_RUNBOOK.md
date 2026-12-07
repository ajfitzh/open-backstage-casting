# Staged Production Observability, Alerting & Droplet Guardrails Runbook

Operational guardrails for the 4 GB DigitalOcean Droplet (`143.198.7.15`) running Staged and `staged-postgres`.

---

## 1. Docker `json-file` Log Rotation

Unbounded Docker container logs are the #1 cause of sudden 100% disk exhaustion on a 4 GB droplet. Configure Docker daemon-wide log rotation in `/etc/docker/daemon.json`:

```bash
cat > /etc/docker/daemon.json <<'EOF'
{
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "10m",
    "max-file": "3"
  }
}
EOF
```

Apply the configuration and verify:

```bash
systemctl restart docker
docker info --format '{{.LoggingDriver}}'
```

> **Note:** Existing containers keep the logging options they were created with. Recreate containers (e.g., during the next deploy) so every container inherits `max-size: "10m"` and `max-file: "3"` (capped at 30 MB per container).

---

## 2. 4 GB Droplet Swap Verification

With 4 GB RAM shared across Next.js, PostgreSQL, and build steps, a 2 GB swapfile prevents sudden OOM kills during traffic spikes or deployments.

Verify current memory and swap:

```bash
free -h
swapon --show
```

If no swap is active, provision a persistent 2 GB swapfile:

```bash
fallocate -l 2G /swapfile
chmod 600 /swapfile
mkswap /swapfile
swapon /swapfile
grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
sysctl vm.swappiness=10
grep -q '^vm.swappiness=' /etc/sysctl.conf || echo 'vm.swappiness=10' >> /etc/sysctl.conf
```

---

## 3. Deep `/api/health` Endpoint & External Uptime Monitoring

`GET /api/health` runs a live `SELECT 1` against PostgreSQL with a 3-second timeout and returns:

- **HTTP `200`** when healthy (`Cache-Control: no-store`):
  ```json
  {
    "status": "ok",
    "ok": true,
    "db": "up",
    "backend": "postgres",
    "dbLatencyMs": 4,
    "uptimeSec": 86400,
    "timestamp": "2026-12-06T12:00:00.000Z"
  }
  ```
- **HTTP `503`** when degraded (`status: "degraded"`, `db: "down"`). No secrets or internal hostnames are exposed.

### UptimeRobot / Better Stack Setup

1. Create a new **HTTP(S) Keyword Monitor**:
   - **URL:** `https://open-backstage.org/api/health` (and optionally `https://qa.open-backstage.org/api/health`)
   - **Check interval:** `60s` (Better Stack) or `5m` (UptimeRobot free tier)
   - **HTTP Method:** `GET`
   - **Expected Status Code:** `200`
   - **Keyword / JSON body match:** `"status":"ok"` (or `"db":"up"`)
   - **Timeout:** `10s`
2. Attach your notification channel (email / SMS / Discord / Slack webhook).

---

## 4. Backup Dead-Man's Switch (`BACKUP_HEARTBEAT_URL` / Healthchecks.io)

`scripts/ops/backup-postgres.sh` supports an optional `BACKUP_HEARTBEAT_URL` environment variable:

- Pings `${BACKUP_HEARTBEAT_URL}/start` when the backup starts.
- Pings `${BACKUP_HEARTBEAT_URL}` on success.
- Pings `${BACKUP_HEARTBEAT_URL}/fail` in the exit/error trap on any failure.
- Uses `curl -fsS -m 10 --retry 3` and is a safe no-op if `BACKUP_HEARTBEAT_URL` is unset.

### Healthchecks.io Setup

1. Create a new check in [Healthchecks.io](https://healthchecks.io/) named `staged-postgres-daily-backup`.
2. Set **Period:** `1 day` and **Grace Time:** `1 hour` (matching the `0 8 * * *` daily cron schedule).
3. Copy the ping URL (e.g., `https://hc-ping.com/<uuid>`) and add it to `/root/open-backstage-casting/.env.backup`:
   ```bash
   BACKUP_HEARTBEAT_URL=https://hc-ping.com/<your-uuid>
   ```
4. Test with a dry run or manual backup and verify the check turns green in Healthchecks.io.

---

## 5. Application & Webhook Error Alerting (`OPS_ALERT_WEBHOOK_URL`)

The app dispatches rate-limited JSON alerts (compatible with both **Discord** and **Slack** incoming webhooks) whenever:

- Next.js catches an unhandled 500 request error (`instrumentation.ts` → `onRequestError`).
- Stripe webhook fulfillment or conflict auto-refund encounters a processing error (`app/api/webhooks/stripe/route.ts`).
- The droplet resource watchdog detects disk, memory, or swap pressure (`scripts/ops/check-droplet-health.sh`).

Configure `OPS_ALERT_WEBHOOK_URL` in your production environment (`.env.local` and/or `.env.ops` / `.env.backup`):

```bash
OPS_ALERT_WEBHOOK_URL=https://discord.com/api/webhooks/<id>/<token>
# or Slack Incoming Webhook URL:
# OPS_ALERT_WEBHOOK_URL=https://hooks.slack.com/services/<workspace-id>/<channel-id>/<token>
```

When `OPS_ALERT_WEBHOOK_URL` is unset, alerting cleanly no-ops without failing requests or scripts.

---

## 6. Droplet Resource Watchdog Crontab

`scripts/ops/check-droplet-health.sh` checks:

- Root filesystem (`/`) usage `> 80%` (`DISK_THRESHOLD_PCT`)
- Memory pressure `> 85%` (`MEM_THRESHOLD_PCT`)
- Swap usage `> 85%` (`SWAP_THRESHOLD_PCT`, when swap is enabled)

Verify locally first:

```bash
/root/open-backstage-casting/scripts/ops/check-droplet-health.sh --dry-run
```

Install in root's crontab (`crontab -e`) to run every 15 minutes:

```cron
*/15 * * * * /root/open-backstage-casting/scripts/ops/check-droplet-health.sh >> /var/log/staged-droplet-health.log 2>&1
```

Inspect recent watchdog output:

```bash
tail -n 50 /var/log/staged-droplet-health.log
```
