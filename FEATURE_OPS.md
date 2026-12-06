# Staged — Production Hardening & Operations Plan (`FEATURES_OPS.md`)

Goal: Harden Staged for real-world Sunday church services and CYT Fredericksburg productions without adding unnecessary UI surface area.

---

## Milestone Ops-1: Automated Playwright E2E Smoke Suite

Verify critical theater and worship workflows automatically on every push instead of relying on manual click-testing.

### Deliverables
1. **Playwright Smoke Suite (`tests/e2e/smoke.spec.ts`)**:
   - **Health & Auth**: Verify `/api/health` returns `200 { ok: true }`, and verify login works for `admin@qa.test` and `parent@qa.test`.
   - **Theater Core**: Verify `/tickets`, Family Hub (`/family`), and the Audition Wizard load cleanly with zero console/page errors and enforce role guards (parent cannot access staff routes).
   - **Worship Presenter Live Sync**: Open `/present/operator` and `/present/live` in two tabs within the same browser context, click **Load Service for Booth**, advance a slide in Operator, and assert `/present/live` updates via `BroadcastChannel` within `<500ms`. Test panic buttons (`Clear Text`, `Black Screen`, `Logo Screen`) and Nursery Alert banner visibility.
2. **Scripts & CI**:
   - Add `"test:e2e:smoke": "playwright test tests/e2e/smoke.spec.ts"` to `package.json`.
   - Add `.github/workflows/e2e-smoke.yml` to run the smoke suite against `https://qa.open-backstage.org` on `workflow_dispatch` and nightly cron (and optionally on push to `main`).

### Verification
- `npx tsc --noEmit` passes.
- `PLAYWRIGHT_BASE_URL=https://qa.open-backstage.org npm run test:e2e:smoke` passes 100%.
- Commit & push: `test(e2e): add automated Playwright smoke suite for theater and worship presenter`.

---

## Milestone Ops-2: Automated Droplet Postgres Backups (DigitalOcean Spaces)

Prevent data loss on `143.198.7.15` (`staged-postgres`) with automated encrypted/compressed daily backups to your existing DigitalOcean Spaces bucket.

### Deliverables
1. **Backup Script (`scripts/ops/backup-postgres.sh`)**:
   - Runs `docker exec staged-postgres pg_dump -U openbackstage -d openbackstage | gzip` to a timestamped archive (`staged-pg-YYYY-MM-DD-HHMM.sql.gz`).
   - Uploads the archive to DigitalOcean Spaces (`s3://$DO_SPACES_BUCKET/backups/postgres/`) using `aws-cli` or a lightweight Node/tsx S3 uploader (`scripts/ops/upload-backup.ts`) reusing existing `@aws-sdk/client-s3` + `DO_SPACES_*` env vars.
   - Prunes remote backups older than **30 days** and cleans up local temp files.
2. **Droplet Cron Setup & Restore Runbook (`scripts/ops/BACKUP_RUNBOOK.md`)**:
   - Document the exact `crontab -e` entry (e.g., `0 3 * * *` daily at 3:00 AM EST) and exact single-command restore procedure (`gunzip -c ... | docker exec -i staged-postgres psql -U openbackstage -d openbackstage`).
   - Add a unit test (`tests/unit/ops-backup-retention.test.ts`) verifying the 30-day retention pruning logic.

### Verification
- `npx tsc --noEmit` and `node --test tests/unit/ops-backup-retention.test.ts` pass.
- Dry-run backup script against `staged-postgres` succeeds and confirms the `.sql.gz` object exists in DigitalOcean Spaces.
- Commit & push: `ops(db): add automated daily Postgres backup to DigitalOcean Spaces and restore runbook`.

---

## Milestone Ops-3: Idempotent Production Tenant Provisioning

Spin up real production tenants (e.g., `cytfred` and the church subdomain) cleanly on the droplet database without touching `qa` or risking duplicate records.

### Deliverables
1. **CLI Provisioning Script (`scripts/provision-tenant.ts`)**:
   - Accepts CLI flags: `--slug`, `--name`, `--mode` (`theater` | `church` | `hybrid`), `--admin-email`, `--admin-password`, and optional `--primary-color`.
   - Idempotent: if the tenant slug already exists, updates metadata safely without wiping productions, songs, or users.
   - Seeds default `OrganizationSettings` (enabling Worship Presenter defaults for `church`/`hybrid` tenants) and creates/updates the initial Admin user with hashed credentials.
   - Prints a clean summary of the provisioned URL (`https://<slug>.open-backstage.org`) and login details.
2. **Unit Tests (`tests/unit/provision-tenant.test.ts`)**:
   - Test slug validation/normalization, mode-based default settings generation, and idempotent upsert payload construction.

### Verification
- `npx tsc --noEmit` and `node --test tests/unit/provision-tenant.test.ts` pass.
- Commit & push: `feat(ops): add idempotent production tenant provisioning script`.

---

## Optional Appendix — Track I: Local Booth Bridge (`booth-bridge/`)

*Execute only when you need offline multi-device LAN sync (iPad → Booth PC without internet) or local hardware cues (OSC to digital mixer / Art-Net DMX).*

### Deliverables
1. **Lightweight Local Bridge (`booth-bridge/`)**:
   - Minimal Go or Rust system-tray binary that binds `ws://127.0.0.1:41900` (local browser auto-attach) and `ws://0.0.0.0:41901` (LAN iPad/confidence monitor relay), plus an optional UDP/OSC forwarder for mixer/lighting cues.
2. **Web App Auto-Attach (`app/lib/use-booth-bridge.ts`)**:
   - Operator Console silently probes `ws://127.0.0.1:41900`; if connected, displays a green **Local Bridge Connected** badge and mirrors `BroadcastChannel` slide/panic events to the LAN relay.
3. **Automated Cross-Platform Builds (`.github/workflows/release-bridge.yml`)**:
   - On tag push (`bridge-v*`), builds Windows `.exe` and macOS `.dmg` binaries via GitHub Actions and attaches them to a GitHub Release for one-click booth installation.
