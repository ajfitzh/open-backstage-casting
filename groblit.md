# Groblit handoff

Handoff for the hardening and QA sprint on `feature/script-reader-step1` in `ajfitzh/open-backstage-casting`. Grey did PRs #2–#5. Shakespeare did PRs #1, #6, and #7. GitHub records the merges as Austin James Fitzhugh, with Cursor Agent as co-author.

Checked against `git log` on `feature/script-reader-step1` and the files named below.

## Where the branch stands

| Ref | SHA | State |
| --- | --- | --- |
| `feature/script-reader-step1` | `0555a90` | Tip. Merge of PR #6. Includes merged PRs #1–#6. |
| `main` | `ec4231f` | Does not contain this sprint. |
| PR #7 head | `87d5ab24` | Open. Not merged. Parent is `03a3f18` (PR #4), so that branch does not contain #5 or #6. |

This branch also has the earlier script-reader commits that landed before PR #1. Those are outside this sprint. The six merges that are this sprint:

- `f642a4c` — PR #1
- `09504aa` — PR #2
- `72ca34f` — PR #3
- `03a3f18` — PR #4
- `cd0f275` — PR #5
- `0555a90` — PR #6

## 1. Required production database migration

Run this before, or as part of, deploying a build that includes this branch (including when that build reaches `main`). The Drizzle schema on this branch already has both columns. `main` at `ec4231f` does not have the migration.

Source file: `drizzle/0002_promo_code_and_attendance_updated_at.sql`. Journal entry idx 2 in `drizzle/meta/_journal.json` (`tag`: `0002_promo_code_and_attendance_updated_at`), with snapshot `drizzle/meta/0002_snapshot.json`. The two SQL statements are:

```sql
ALTER TABLE "ticket_orders" ADD COLUMN "promo_code_id" integer;
ALTER TABLE "attendance" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;
```

In the file they are separated by Drizzle's `--> statement-breakpoint` token. That token is not SQL. Do not paste it into the Neon SQL editor.

Schema counterparts:

- `ticketOrders.promoCodeId` in `db/schema/productions.ts` (`integer("promo_code_id")`, nullable).
- `attendance.updatedAt` in `db/schema/operations.ts` (`timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()`).

How to apply:

- `npm run db:push` (`drizzle-kit push`). This diffs `db/schema` against the live database. A column that already matches is left alone, so it is safe if either column already exists. It can also apply any other schema drift, not only these two columns.
- `npm run db:migrate` (`drizzle-kit migrate`). Applies journaled SQL that is not yet recorded, including `0002`. The statements are plain `ADD COLUMN` with no `IF NOT EXISTS`, so this fails if the column is already present and the journal does not already show `0002` as applied.
- Neon SQL editor: run the two `ALTER TABLE` statements above. Same non-idempotent `ADD COLUMN` behavior.

Vercel does not apply this. There is no `vercel.json`. `package.json` `"build"` is `next build` only. A Vercel build does not run `db:push` or `db:migrate`.

`attendance.updated_at` is what the offline check-in replay guard compares. `ticket_orders.promo_code_id` is what paid fulfillment reads when it increments promo `currentUses`. Shipping the app code without these columns will break those paths.

## 2. Summary of changes (PRs #1–#7)

### PR #1 — Playwright P0 CI blockers (Shakespeare)

Merged: https://github.com/ajfitzh/open-backstage-casting/pull/1 (`f642a4c`).

- Login placeholder selectors now match the tenant login page (`/Email or Username|Email Address/i`) in `tests/ui-smoke.spec.ts`, `tests/ui-staff-dashboard.spec.ts`, and `tests/auth.setup.ts`. `tests/auth.setup.ts` still signs the `chromium` project in with password `dev-mode-bypass`.
- `tests/ui-show-week-rbac.spec.ts` asserts that unauthenticated `POST /api/intercom/token` calls return 401 or 403 and that the JSON body has no `token` field.
- `.github/workflows/playwright.yml` runs idempotent `npm run db:seed-qa` before the smoke suite. The workflow comment says not to pass `--reset`: other tenants already in `DATABASE_URL` stay untouched.

### PR #2 — Intercom token auth order (Grey)

Merged: https://github.com/ajfitzh/open-backstage-casting/pull/2 (`09504aa`).

- `POST /api/intercom/token` authenticates and authorizes before it reads `LIVEKIT_*`. Implementation is `app/api/intercom/token/handle-post.ts`, called from `app/api/intercom/token/route.ts`.
- No signed-in user returns `403` `Forbidden` with no token. A session that is not authorized for that tenant also returns `403`. `503` (`Intercom is not configured on this server.`) is only returned after those checks pass.
- Invalid `tenantSlug`, `channel`, or `feedKey` still returns `400` before the auth check.
- Coverage: `tests/unit/intercom-token-route.test.ts`.

### PR #3 — P0 auth and tenant isolation (Grey)

Merged: https://github.com/ajfitzh/open-backstage-casting/pull/3 (`72ca34f`). New helper module: `app/lib/p0-auth.ts`. Tests: `tests/unit/p0-auth.test.ts`.

- Closed public password overwrite on `setAccountPassword` and `upgradeGuestToUser`. A write now needs a 30-minute single-use setup token (`SETUP_TOKEN_TTL_MS = 30 * 60 * 1000` in `app/lib/db/core-repo.ts`), a reset token, or a matching signed-in session. Passwords must be at least 8 characters (`app/lib/phase1-helpers.ts`).
- Audition staff mutations and the production roster page require `manage_casting` in the target tenant. Parent audition actions require household ownership.
- Family medical profiles (`getFamilyMembers`, `updateStudentMasterProfile`, and the related family actions) require a session plus a household-or-authorized-staff check.
- `requirePermission`, `requireStaffAccess`, and `requireAdminAccess` no longer treat a session `Admin` or `Executive Director` as a pass into another tenant. `isPlatformAdminRole` is `SuperAdmin` only (`app/lib/permissions.ts`). Call sites updated with that rule include billing checkout and portal, QR labels (`app/api/inventory/labels/pdf/route.ts` returns 401/403 before the Postgres `503`), intercom token, live-state, and the staff/admin server actions touched in this PR.

### PR #4 — P1 hardening and remaining tenant fallbacks (Grey)

Merged: https://github.com/ajfitzh/open-backstage-casting/pull/4 (`03a3f18`). Tests: `tests/unit/p1-hardening.test.ts`.

- `GET /api/calendar` requires a signed token: `401` when it is missing, `403` when the signature is invalid (`app/api/calendar/route.ts`). Server-minted `buildCalendarFeedPath` links are wired through Family Hub, Scheduler, Callboard, and call-sheet emails.
- All 6 blocking/script mutations in `app/actions/blocking.ts` call `requirePermission(tenant, "manage_casting", productionId)`: `saveSceneBlockingAction`, `bulkImportSceneScript`, `saveLineBlocking`, `upsertScriptLine`, `deleteScriptLine`, `reorderScriptLines`. The production role `Stage Manager` still has `manage_casting` (`app/lib/permissions.ts`). `Contractor` has only `view_cast_list`. `Parent/Guardian` has only `view_billing`. `Student` has no `manage_casting` grant. Those three cannot write.
- Promo `currentUses` is no longer incremented when Stripe checkout or a PaymentIntent is created. `fulfillTicketOrderPg` increments it on idempotent paid fulfillment (`app/lib/db/tickets-repo.ts`). Free comps still increment immediately.
- Offline check-in flush (`app/components/production/CheckInKioskClient.tsx` and `toggleAttendancePg`) clears the queue after an online success, collapses a flush to the latest tap per person, and ignores a stale replay that would overwrite a newer attendance row. This is why `attendance.updated_at` must exist.
- Removed the remaining cross-tenant session-`Admin` fallbacks in `app/actions/show-week.ts`, the stage-feed monitor and broadcast pages, the intercom bridge page, the creative production page, and `canSimulate` flags.

### PR #5 — Cleanup, error boundaries, CI triggers, migration, smoke login (Grey)

Merged: https://github.com/ajfitzh/open-backstage-casting/pull/5 (`cd0f275`).

- Deleted verified dead files `app/lib/schema-e2e.ts` and `app/components/globalappheader/index.tsx`. Neither path exists on this branch.
- Added 4 App Router error boundaries: `app/error.tsx`, `app/global-error.tsx`, `app/[tenant]/error.tsx`, and `app/[tenant]/(main)/error.tsx`. They share `app/components/RouteErrorScreen.tsx`. The screen renders the digest only (`Reference {error.digest}`), not the error message or stack. The full error is `console.error`'d.
- Push triggers in `.github/workflows/ci.yml` and `.github/workflows/playwright.yml` include `feature/script-reader-step1` (along with `main` and `master`).
- Generated `drizzle/0002_promo_code_and_attendance_updated_at.sql` plus `drizzle/meta/0002_snapshot.json` and the journal entry.
- `tests/ui-script-viewer.spec.ts` and `tests/ui-show-week-rbac.spec.ts` sign into `qa.localhost` as seeded `admin@qa.test` instead of the `cytfred` dev-bypass. The dev-bypass session has no people profile, so tenant-scoped auth treated it as a guest and the staff UI checks never ran.

### PR #6 — Unit coverage and `feature/**` CI triggers (Shakespeare)

Merged: https://github.com/ajfitzh/open-backstage-casting/pull/6 (`0555a90`).

- Added `npm run test:coverage`. It is the existing `node --test tests/unit/*.test.ts` suite plus `--experimental-test-coverage`, restricted to `app/**`. Excludes `tests/`, `.next/`, `node_modules/`, declaration files, `coverage/`, and `drizzle/`. It prints a summary and does not write a coverage directory. No threshold is enforced.
- CI `verify` runs that command and appends the `all files` line totals to the job summary. Node version in both workflows is 24.
- `pull_request` triggers on `.github/workflows/ci.yml` and `.github/workflows/playwright.yml` are `main`, `master`, and `feature/**`. Push triggers are still only `main`, `master`, and `feature/script-reader-step1`.
- Counted on this branch: 337 `test(` / `it(` cases across 48 files in `tests/unit/`. PR #6 reported the Node 24 CI baseline as **90.76% lines, 69.84% branches, 90.48% functions** across 56 files under `app/`. The same command on Node 22.23.4 (the version in this environment) was reported as 90.57% lines, 69.84% branches, 92.31% functions. Branch coverage matched. Line and function totals differ by V8 version. Use the Node 24 numbers as the CI baseline.

### PR #7 — New Playwright smoke specs (Shakespeare)

Open, not merged: https://github.com/ajfitzh/open-backstage-casting/pull/7. Head `87d5ab24` on `cursor/e2e-auditions-blocking-checkin-5def`. One commit, 5 files, +818 / −2. Those files are not on `feature/script-reader-step1` until this PR merges.

- `tests/ui-auditions-casting.spec.ts` (5 tests)
- `tests/ui-blocking-board.spec.ts` (3 tests)
- `tests/ui-offline-checkin.spec.ts` (3 tests)
- `tests/helpers/qa-tenant.ts` (shared `qa.localhost` login and active-production lookup)
- Additive idempotent fixtures in `scripts/seed-qa-tenant.ts`: Maya Tester's callback, five Scene 1 cue lines including an explicit `{ tokens: [] }` keyframe, and the Kiosk Probe cast assignment.

11 new smoke tests. The PR body records `npx playwright test --project=smoke` on those three files as 11 passed (27.4s) and again 11 passed (32.8s) against a local server and a seeded `qa` database. `package.json` and the workflows were not changed. The `smoke` project already matches `ui-*.spec.ts`, so a merge pulls these into `npm run test:e2e:smoke` with no workflow edit.

## 3. Repo guardrails and verification commands

`docs/BACKLOG.md` guardrail, quoted from the top of that file: all items in that backlog are **DEFERRED**. Do not implement them unless a specific item is explicitly promoted.

`npm run test:e2e:smoke` is Playwright project `smoke`, which matches `tests/ui-*.spec.ts` only. On this branch, before PR #7 merges, that set is:

- `tests/ui-smoke.spec.ts`
- `tests/ui-staff-dashboard.spec.ts`
- `tests/ui-show-week-rbac.spec.ts`
- `tests/ui-script-viewer.spec.ts`
- `tests/ui-script-reader-step1.spec.ts`
- `tests/ui-workspaces.spec.ts`
- `tests/ui-api-security.spec.ts`
- `tests/ui-auth-security.spec.ts`
- `tests/ui-authenticated-upload-security.spec.ts`
- `tests/ui-public-upload-security.spec.ts`

Project `chromium` ignores `ui-*.spec.ts`, depends on `tests/auth.setup.ts`, and still runs `tests/auditions.spec.ts`, `tests/director-scoring.spec.ts`, and `tests/public-auditions.spec.ts`. `tests/public-auditions.spec.ts` still describes a submit to Baserow. CI Playwright runs only the smoke project.

Commands used to validate this sprint:

```bash
npm run typecheck
npm run lint -- --quiet
npm test
npm run test:coverage
npm run build
npm run test:e2e:smoke
```

`npm test` is `node --test tests/unit/*.test.ts`. CI `verify` runs unit tests, coverage, typecheck, quiet lint, and `npm run build`, in that order. It does not run Playwright. Playwright is the separate workflow.

### CI status when this note was written

On tip `0555a90`:

- `verify` — success (finished 2026-12-02T02:04:18Z). https://github.com/ajfitzh/open-backstage-casting/actions/runs/46791856060
  The coverage step on Node 24 logged `tests 337`, `pass 337`, `fail 0`, and `all files | 90.76 | 69.84 | 90.48` across 56 `app/` files. Typecheck, `eslint app tests --quiet`, and `next build` then completed in the same job.
- Playwright `test` — still in progress at 2026-12-02T02:04Z. https://github.com/ajfitzh/open-backstage-casting/actions/runs/46791856059
- Vercel Preview Comments — success (no feedback thread).

Re-check the Playwright run before treating smoke CI as green.

## 4. Suggested next steps

1. Apply section 1 to the production Neon database before deploying this branch. Confirm `ticket_orders.promo_code_id` and `attendance.updated_at` exist. If you use `npm run db:migrate`, confirm Drizzle's migrations journal records `0002` so a later migrate does not try to add the columns again.
2. Merge PR #7, then re-run `npm run test:e2e:smoke`. It was cut from `03a3f18`, so resolve it against current `feature/script-reader-step1` (`0555a90`) if GitHub reports a conflict. The new specs assume the seed fixtures from that PR.
3. Remaining Playwright smoke backlog, still unwritten: ticket and class purchase flow, auth lifecycle, and a live RBAC matrix. Retire or rewrite the stale `chromium` specs (`tests/auditions.spec.ts`, `tests/director-scoring.spec.ts`, `tests/public-auditions.spec.ts`), which still depend on `auth.setup.ts` and the `dev-mode-bypass` password. `tests/public-auditions.spec.ts` still targets Baserow.
4. Round-2 code audit, not done in this sprint: Stripe webhooks, DigitalOcean Spaces / file uploads, LiveKit feeds, and the MusicXML player.
5. Leave `docs/BACKLOG.md` alone unless an item is explicitly promoted.
