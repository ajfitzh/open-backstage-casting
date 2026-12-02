# Groblit handoff

Handoff for the security follow-up on `ajfitzh/open-backstage-casting`. Checked against `main` at `94601b6` and the audit on this branch.

`docs/BACKLOG.md` is unchanged. Every item in that file is still **DEFERRED**.

## Where main stands

| Ref | SHA | State |
| --- | --- | --- |
| `main` before this branch | `94601b6` | `fix(casting): guard dashboard before loading data` |
| PR #10 | `8e614c0` | Merge of `feature/script-reader-step1` into `main` |
| PR #7 | `e703f48` | Shakespeare's Playwright specs, merged through PR #10 |

PR #7 is on `main`. It is not an open branch. The merge came in with PR #10 (`8e614c0`), commit `e703f48` (`Add Playwright smoke coverage for auditions, blocking, and offline check-in`).

Austin's eight follow-up commits are on `main`, oldest first:

| SHA | Subject |
| --- | --- |
| `47a7b0d` | `fix(security): fail closed when sandbox password is unset` |
| `13689f5` | `fix(upload): validate requests before storage configuration` |
| `0cc51ea` | `test(playwright): add offline upload signing defaults` |
| `57941c4` | `test(playwright): make workspace directory fixture hermetic` |
| `0507f32` | `test(playwright): make offline storage reads fail fast` |
| `18fc41b` | `fix(auth): reject setup tokens in password reset flow` |
| `50ba603` | `fix(auth): consume password reset tokens atomically` |
| `94601b6` | `fix(casting): guard dashboard before loading data` |

The earlier sprint note that described `feature/script-reader-step1` at `0555a90`, with PR #7 still open and `main` at `ec4231f`, is out of date. PRs #1–#6 are inside the PR #10 merge. The `0002` promo-code and attendance migration is already on `main`.

## Item 1 — page guards and setup-token atomicity

### What was already safe

- `production/[id]/casting/page.tsx` (`94601b6`) and `production/[id]/roster/page.tsx` call `requirePermission` before roster, role, and assignment reads. Unauthenticated visitors redirect to `/login`.
- `completePasswordResetAction` (`18fc41b`, `50ba603`) accepts only `reset` and `invite` tokens and claims them with `isNull(usedAt)`, `gt(expiresAt, claimedAt)`, and `.returning()` inside `db.transaction`. A failed account update throws and rolls the claim back.
- Show script pages call `loadShowScriptPageData`, which returns `unauthenticated` before it resolves the script document.
- Tenant middleware still redirects anonymous users on a tenant host. That does not stop a signed-in user with the wrong role, and a layout redirect does not cancel a page that has already started reading. The page itself has to check first.

### Bugs fixed

Staff and production pages were loading sensitive rows before `requirePermission` / `requireStaffAccess`, or they trusted `session.user.role` (the cross-tenant Admin hole closed for actions in PR #3). Each fixed page now checks the tenant-scoped permission, redirects anonymous users to `/login`, and only then reads the data. The permission matches the nav gate.

| Surface | Permission | What was loading too early |
| --- | --- | --- |
| Conflicts, costumes, schedule, show hub, compliance hub, season planner, inventory, venues | `view_cast_list` | Rosters, conflicts, measurements, signed calendar feed, equipment and people, household ZIP counts |
| Nightly report, show calibration, cast grid, callbacks | `manage_casting` | Attendance, cast email, scenes, callback deck. Callbacks previously allowed any `view_auditions` session role |
| Auditions | `view_auditions` | Audition deck. The old check used the session role |
| Audition check-in, rehearsal check-in, box office | `view_checkin` | Auditionees, attendance, ticket orders |
| Committees and weekly reports | `manage_committees` | Volunteer contacts, compliance rows, spend and blockers |
| Reports, playbill, analytics | `view_financials` | Fees, playbill cast export, sales |
| Academy manager, hiring, proposals, planner | `edit_compliance` | Classes, applicants, proposals. The planner also printed the live database role |
| Faculty portal | `requireStaffAccess` | Every class, then a name filter |
| `(staff)` layout | `requireStaffAccess` | Session `Admin` from another tenant was treated as staff |
| Stage feed, broadcast, intercom bridge | existing tenant role check | Anonymous visitors now `redirect("/login")` before profile and production lookups |
| Team page and cast/team modals | signed-in, then staff or admin | Full people directory waited on `isAdminRole`. Cast emails and phones are blank unless `requireStaffAccess` passes |
| Settings billing | tenant admin | Stripe customer id was loaded for every signed-in member |
| `getEquipmentInventoryWithQr`, `getEquipmentCheckoutOptions`, `lookupEquipmentBySku`, `getGarmentInventoryWithQr` | `view_cast_list` | These server actions were readable without a page visit |

Blocking stays available to a signed-in viewer who does not have `view_cast_list`. That matches the existing mutation test. Anonymous visitors redirect before the board loads. Unshared scenes, including their script lines, are queried only when `manage_casting` is actually granted (`sharedOnly`).

`setAccountPassword` and `upgradeGuestToUser` accepted `reset` and `invite` tokens, and `commitAuthorizedPasswordChangePg` updated the password and then marked the token used as two separate statements. A reset or invite token is now rejected in that flow. A setup token is claimed inside `db.transaction` with `purpose = "setup"`, `isNull(usedAt)`, `gt(expiresAt, claimedAt)`, and `.returning()`. If the account update does not change exactly one row, the transaction throws and the claim rolls back. A signed-in user can still change their own password without a token.

## Item 2 — Stripe webhook and uploads

### What was already safe

- `POST /api/webhooks/stripe` reads `req.text()` and verifies `stripe-signature` with `constructEvent` before any fulfillment. A bad or missing signature is 400. A missing webhook secret is 500.
- Ticket fulfillment already used `UPDATE ... WHERE status = 'pending' RETURNING` so a second delivery did not mint a second set of tickets. Promo `currentUses` was already incremented only on that first claim (`paid_fulfillment`), not when checkout or a PaymentIntent was created.
- `POST /api/auditions/upload` checks host tenant, a signed intent, the open production, MIME, size, and a `content-length-range` condition. The object key is `tenants/{tenant}/auditions/{productionId}/...`.
- Mailbox download resolves an authorized attachment before it signs a 60-second GET. Mailbox presign already rejects students and unsafe types, including SVG.

### Bugs fixed

- The paid transition, promo increment, seats-sold increment, and ticket insert now run in one `db.transaction`. If ticket minting throws, the order stays `pending` and Stripe can retry. Previously a crash after `status = 'paid'` left a paid order with no tickets, and the retry treated it as already fulfilled.
- Fulfillment rejects a payment whose production id, performance id, or amount does not match the order. Both the webhook and the ticket confirmation page pass the Stripe amount. A checkout with no `amount_total` is acknowledged and skipped (`ticket_amount_missing`) instead of marking the order paid. A permanent mismatch is also acknowledged (`ticket_payment_mismatch`) so Stripe does not retry it forever. Transient database errors still return 500.
- A later webhook delivery sends the ticket email when `emailSentAt` is still null. The first attempt used to be the only chance to send it.
- Class checkout compares `amount_total` with enrollment metadata and skips on mismatch. A duplicate delivery that loses the insert race on `class_enrollments_org_class_student_uidx` is treated as success instead of a 500.
- `POST /api/upload` now requires `sizeBytes`, runs `validateUploadSize`, and signs `ContentLength` so the PUT cannot be larger than the declared size. Folder prefixes are limited to `uploads`, `gallery`, `blocking-audio`, `auditions`, `headshots`, and `posters`. The key stays `tenants/{hostTenant}/{folder}/{nonce}-file`.
- `validateUploadRequest` rejects `image/svg+xml` and filenames whose extension does not match the media kind (`.svg`, `.html`, `.js`, and similar are blocked even if the stated MIME is `image/png`). Callers that PUT to `/api/upload` send `sizeBytes`.
- Mailbox presign signs `ContentLength` from the validated size.

## Item 3 — this note

This file replaces the sprint note that still described an unmerged PR #7 and a `main` SHA of `ec4231f`.

## Verification

On this branch:

- `npm test` — 382 passed, 0 failed
- `npx tsc --noEmit` — passed
- `npx eslint app tests --quiet` — passed

Playwright was not executed here. This environment has no `DATABASE_URL` and no local Postgres, so the smoke project cannot sign in to `qa.localhost`. New or updated specs for CI:

- `tests/ui-schedule-page-rbac.spec.ts` — anonymous redirect, parent sees `Schedule Access Restricted` and not the roster, admin sees `QA Test Show: Active`
- `tests/ui-authenticated-upload-security.spec.ts` — the accepted signing request now includes `sizeBytes`

Unit coverage for the same behavior lives in `tests/unit/page-permission-guards.test.ts`, `tests/unit/password-setup-atomicity.test.ts`, `tests/unit/stripe-webhook-audit.test.ts`, and `tests/unit/upload-validation.test.ts`.

## Worth a look next

- LiveKit feed token routes and the MusicXML player. The stage-feed pages now require a session before they resolve the production; the token-minting routes were not part of this pass.
- The family hub (`app/[tenant]/(main)/page.tsx`) still builds a wide production payload for any signed-in member. It is not a staff page, and household actions already check ownership.
- `loadShowScriptPageData` reads assignments and the roster in order to decide whether the viewer is cast. The script document is returned only after that decision.
- General and audition uploads are still `public-read`. The route comments already call that a separate migration.
- `docs/BACKLOG.md` stays deferred until a specific item is promoted.
