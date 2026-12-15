# Hermetic Local Playwright Smoke Harness (`npm run test:e2e:local`)

## Overview

`npm run test:e2e:local` provides a single-command, hermetic local Playwright smoke + RBAC/tenant-isolation harness. It supplements (and does not replace) remote QA (`npm run test:e2e:smoke`) and Vercel preview validation.

Every run provisions fresh disposable resources with a unique `runId`, never uses fixed ports (`3000`, `3001`, `3101`, `5432`, `55432`), never connects to remote databases or live third-party services, and cleans up all temporary processes, containers, and files on exit or `SIGINT`/`SIGTERM`.

---

## Commands

```bash
# Run the full hermetic local smoke suite
npm run test:e2e:local

# Show CLI options and prerequisites
npm run test:e2e:local -- --help

# Print the allocated resource plan without starting containers, DBs, or browsers
npm run test:e2e:local -- --dry-run

# List the selected Playwright tests without starting containers or servers
npm run test:e2e:local -- --list

# Retain /tmp evidence directory even when all tests pass
npm run test:e2e:local -- --keep-artifacts-on-success
```

---

## Selected Test Suite

1. **`tests/ui-smoke.spec.ts`**
   - Public marketing homepage (`/`) and navigation to `/login`.
   - Email workspace lookup (`/workspaces`) and new-organization onboarding request submission.
   - Subdomain authentication guard (`cytfred.localhost:<port>/settings` -> `/login`).
   - `/sandbox` gate redirect to `/sandbox/login`.
   - Public legal routes (`/privacy`, `/terms`).
2. **`tests/ui-rbac-tenant-matrix.spec.ts`**
   - Anonymous visitor login walls and HTTP `401` across production routes (`roster`, `schedule`, `blocking`, `auditions`, `callbacks`, `casting`) and protected APIs.
   - `parent@qa.test` read-only cast access (`Cast View`) and `403` denial on staff/billing APIs.
   - `admin@qa.test` full access across `qa.localhost:<port>` staff routes, PDF label generation, and signed calendar ICS feeds.
   - Host-bound cross-tenant isolation: `admin@qa.test` session cookies copied to `cytfred.localhost:<port>` and `?tenant=cytfred` API probes are denied (`403` / restricted UI) with zero cross-tenant data leakage.

---

## External Service Isolation

No tests in the local smoke suite contact live external services:

- **Stripe**: `ui-rbac-tenant-matrix.spec.ts` exercises `/api/billing/checkout` and `/api/billing/portal` strictly on pre-Stripe guard paths (`401` anonymous, `403` parent/foreign tenant, `400` starter plan or missing `stripeCustomerId`). `STRIPE_SECRET_KEY` is cleared in child processes.
- **Resend**: `ui-smoke.spec.ts` submits `submitOrganizationRequest`, which skips email dispatch when `RESEND_API_KEY` is empty. `RESEND_API_KEY` is cleared in child processes.
- **DigitalOcean Spaces / S3**: Attachment presign/download guards are tested on `401`/`403`/`400`/`404` paths; fallback local credentials (`DO_SPACES_ENDPOINT=http://127.0.0.1:9`) perform only local cryptographic signing if ever invoked.
- **LiveKit, Gemini, OAuth, Vercel, Neon**: Excluded and neutralized in the child environment (`GEMINI_API_KEY=""`, `LIVEKIT_API_KEY=""`, `PLAYWRIGHT_BASE_URL=""`).
- **Remote QA Smoke (`tests/e2e/smoke.spec.ts`)**: Kept separate under `npm run test:e2e:smoke` for deployed QA validation.

---

## Resource Lifecycle & Safety Guarantees

1. **Random Loopback Ports**: Allocates two distinct random ports on `127.0.0.1` while explicitly excluding fixed ports `3000`, `3001`, `3101`, `5432`, and `55432`.
2. **Disposable PostgreSQL 16 Container**:
   - Container name: `staged-pw-local-pg-<runId>`
   - Database name: `staged_pw_local_<runId>`
   - Bound strictly to `127.0.0.1:<dbPort>:5432`.
   - Schema initialized via `./node_modules/.bin/drizzle-kit migrate` and seeded exclusively with `./node_modules/.bin/tsx scripts/seed-qa-tenant.ts`.
3. **Isolated Next.js Build & TypeScript Config**:
   - Uses `NEXT_DIST_DIR=.next-playwright/local-<runId>` and `NEXT_TSCONFIG_PATH=.tsconfig-playwright-local-<runId>.json` so tracked `tsconfig.json` and `.next` are never mutated.
4. **Loopback & Remote Target Refusal**:
   - Rejects any non-loopback `DATABASE_URL` or `PLAYWRIGHT_BASE_URL` pointing to remote hosts, `.neon.tech`, or `open-backstage.org`.
5. **Cleanup Ownership**:
   - On success, failure, `SIGINT`, or `SIGTERM`, terminates only child processes and any escaped `next dev --port <appPort>` belonging to this repository and run port, removes `staged-pw-local-pg-<runId>`, deletes `.next-playwright/local-<runId>`, and deletes `.tsconfig-playwright-local-<runId>.json`.
   - Never runs broad `pkill`, `killall`, or `system prune`.
6. **Evidence Retention**:
   - Output and failure traces (`retain-on-failure`) are written under `/tmp/staged-playwright-local-<runId>/` and preserved automatically whenever a run fails.
   - Connection strings, database passwords, `AUTH_SECRET`, and session cookies are redacted from logs and summary output.

---

## Prerequisites & Failure Modes

1. **Container Runtime (`podman` or `docker`)**
   - Defaults to `podman` (with automatic fallback to `docker`, or override via `--runtime=docker` / `PLAYWRIGHT_PG_RUNTIME=docker`).
   - If neither is installed or reachable, the runner fails fast before creating artifacts.
2. **Playwright Chromium Binary**
   - Checks that the lockfile-matched Playwright Chromium executable (`chromium.executablePath()`) exists on disk.
   - Does **not** auto-download browsers or fall back to system Chrome.
   - If missing, run manually:
     ```bash
     ./node_modules/.bin/playwright install chromium
     ```
