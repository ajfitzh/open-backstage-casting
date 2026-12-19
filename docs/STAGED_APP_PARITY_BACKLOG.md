# Staged parity backlog — Batches 3–10

**Planning draft:** 100 proposed tickets, TASK-052 through TASK-151. This is not the runnable campaign ledger, a record of implementation, or authorization to publish. IDs, dependencies, migration numbers, and scope are subject to review against current `main`.

## Intake and sequencing

- Check for ID collisions and existing implementations before opening tickets or adding ledger cards. Approved, scoped work can be promoted into `docs/CAMPAIGN_LEDGER.md` individually. Do not mark this backlog `pending` en masse or ask Ralph to run it from this file.
- Treat TASK-051 as the proposed Batch 2 release boundary. The dependencies shown below are **proposed** and list specific likely prerequisites, not a complete release or security gate. A dash means no ticket dependency was proposed here, not that the work can start immediately.
- Before promoting a card, confirm exact writable files, the existing test harness, the check to run, and any manual acceptance. The current web launcher should not be assumed to support API, migration, Swift, signing, or App Store work automatically.
- Start with a review of TASK-052’s existing schema, migration history, and authorization model. If those checks agree, promote that narrow slice before handing over the whole station/intercom batch. Shared Swift package tests can run in a suitable Linux toolchain; iOS/tvOS runtime, signing, and export require the appropriate Apple environment.
- Use synthetic people, media, and fixtures for verification. Review access, field minimization, audit retention, and logging before enabling check-in, profiles, compliance, media, or export paths. Add baseline authorization, rate limits, and replay/concurrency safeguards to writes when they are introduced; do not defer them all to TASK-147.

## Open decisions before promotion

| Decision | Affected tickets |
|---|---|
| Confirm migration sequence and split cross-layer changes if they cannot be reviewed in one pass. | 052, 056, 058, 065 |
| Agree on minimum roster badge fields, who can view them, and audit retention. | 058–060, 074, 080–081, 118, 150 |
| Review the existing iOS no-LiveKit guard before intentionally adding intercom. Keep the exception scoped. | 049, 065 |
| Confirm the draft-save client path and check-off write contracts. TASK-138 is read-only and does not implement TASK-139 writes. | 068, 070, 072, 126–127, 138–139 |
| Confirm approval and rollback for bundle identity, push environment, distribution, and legacy retirement; none is authorized by this plan. | 151 |
| Confirm whether Season Planning needs a separate card. The overview names it, but the supplied 100 items do not define a dedicated Season Planning workflow. Do not infer its scope or renumber this backlog. | Roadmap coverage |

## One-month working plan

**Goal:** work through the complete 100-ticket backlog in reviewable chunks. On a four-week, five-day schedule, finishing all 100 would average five reviewed tickets per working day. Treat that as a throughput target, not a release promise. Track actual closures, time lost to prerequisites or review, and Apple verification separately. Narrow or split a ticket when the stated slice does not fit one review; keep a cross-reference rather than silently widening its scope.

| Week | Planning window | Aim for the week | Do not count as done |
|---|---|---|---|
| 1 | TASK-052–076 (25 cards) | Agree on the station/shift data model and prove a disposable migration. Move from backend contracts to shared Swift only as fixtures land. Scope casting and agreement slices while contracts are reviewed. | A candidate migration number, an unverified auth rule, or Apple source that has not been built. |
| 2 | TASK-077–101 (25 cards) | Work from accepted casting/profile and mailbox contracts. Prioritize privacy projections, short-lived media authorization and notification preferences before dependent UI. | Client-only saves, staged but unverified push behavior, or a missing fixture treated as a pass. |
| 3 | TASK-102–126 (25 cards) | Land box office reads, then proven hold/scan behavior; keep payments sandbox-only. Move to authorized staff read/write slices and record live-state regressions. | A local checkout redirect, a synthetic success counted as payment, or a staff write lacking authorization/concurrency evidence. |
| 4 | TASK-127–151 (25 cards) | Finish the read-only feature slices, resolve remaining write-contract decisions, and bring testing and accessibility evidence together. Prepare the cutover decision; keep deployment separate. | A checklist marked as a distribution or a simulator run presented as device, signing, or release approval. |

The ranges are review windows, not a priority lock. Pull forward an independent ready slice if the week’s critical path is waiting. Do not start dependent implementation merely because its number appears in the current week. Keep **one active writer** and at most three implementation-ready cards in the short queue. Reserve review/build time before filling more slots. If the real pace is lower, keep the backlog intact and roll unfinished cards into the next window with their blockers recorded.

### First workstream: stations and shift operations

1. **First reviewed build:** TASK-052 (station schema/migration). In parallel, it is reasonable to **plan** TASK-056 (shift grants), but sequence migrations; do not reserve `0016` and `0017` based on filenames alone.
2. **Next backend gates:** TASK-053/054 after 052; TASK-055 after both. TASK-057 after 056; TASK-058 after 052 and 056; TASK-059 after 057; TASK-060 after 054/057/058; TASK-061 after 057.
3. **Apple handoff:** TASK-062 follows accepted station and shift contracts, then TASK-063/064 consume them. TASK-065 has an explicit dependency/authorization review and may need separate backend, dependency and UI review slices.
4. **Decide before promoting TASK-052:** exact source/metadata files, foreign-key/nullability and revocation semantics, next migration number against the journal and unmerged work, and the disposable database verification command. At discovery snapshot `7f63eacd6e46`, `db/schema/operations.ts` was a candidate based on `tvDevicePairings` and `apnsDeviceTokens`; `0016` was a filename hint after `0015`. Recheck both against the current base. Do not use discovery hits as write authorization.

### One folder, two ways to work

- **One folder is workable; one permanent task branch is not the default Ralph workflow.** Keep the backlog in the Open Backstage repository so it follows the work. Use a short-lived branch per reviewable slice. For OpenCode, pick the task branch before entering Build. For Ralph, use a clean, provisioned standalone checkout and let its existing launcher select its own review branch from verified `main` only for a supported card. Do not point the launcher at a dirty branch to force it to continue.
- **Switch tools only at a clean handoff.** Record the task ID, branch, base commit, files changed, checks run and first unresolved issue. Have one tool stop writing before the other starts. Preserve unfinished edits; do not reset, delete a lock, or run a second writer to clear a blockage. For an Apple handoff, record static checks and the separate Xcode/device check state accurately.
- **DB/API work:** scope and verify in OpenCode or the normal reviewed engineering workflow until a dedicated Ralph profile supports the exact routes/migrations and tests. No production database, deployment, or secret-bearing configuration is needed for initial verification.
- **Swift package work:** use the reviewed Linux or Mac toolchain when appropriate and include the committed contract fixtures. An isolated mount must preserve repo-relative paths required by the package tests. **iOS/tvOS:** package/source checks are not app build, signing, device behavior, or export. Use Xcode and authorized test accounts/devices for the applicable acceptance checks.
- **What this file does not do:** it does not open issues, update the ledger, authorize a migration, change runner rules, select a deployment, or enable auto-merge.

### Definition of ready and definition of done

**Ready for implementation** means the owner has checked the current base for existing work and ID collisions; resolved the blocking product/security decisions; confirmed dependencies; and approved exact writable files, verification command/runtime, acceptance checks, and commit subject. Promote only that card to `docs/CAMPAIGN_LEDGER.md` if the chosen runner supports it. A field marked “proposed” or “to confirm” is not ready by itself.

**Ready for human review** means the scoped diff, commit/base, and passed/failed/not-run checks are recorded. Run cheap checks first when the harness supports them. If native app checks are pending, label the handoff accordingly. **Done** means acceptance evidence is complete for the slice and the reviewed change and ledger update have landed. A successful publish, draft PR, static check or package compile is not by itself that finish line.

Use this pickup note for either tool (fill it from the current inspection, not guesses):

```text
Ticket / intended outcome:
Base commit and working branch:
Confirmed dependencies and open decisions:
Exact writable files:
Approved runtime and test command(s):
Positive case / denial or failure case / regression case:
Explicitly out of scope:
Evidence required before review or ledger close:
```

## Story points and daily progress

**Initial sizing — 18 December 2026.** Points estimate relative implementation, review, and verification effort for the written scope. They are not hours, priority, or a confidence score. Assume an agreed contract and an available test environment; record external wait time (such as a Mac, review, or a prerequisite) separately. Re-estimate before starting if the actual scope or test harness differs. Use accepted points, not the one-month plan's ticket-count target, to calibrate your pace.

| Points | What it usually means here |
|---:|---|
| 1 | Tiny, already understood change or verification slice. No full card in this baseline is sized at 1. |
| 2 | Small change on a known surface with one focused verification path. |
| 3 | Bounded schema change, endpoint, or screen with established patterns and clear acceptance. |
| 5 | Several states or files, or a narrow feature that needs substantive integration or device verification. |
| 8 | Several related flows, shared authorization, concurrency, or a substantial device test matrix. Identify checkpoints before starting. |
| 13 | Too broad or uncertain for one review. Split into smaller, independently verifiable slices first. |

**Baseline by batch** (all 100 cards, not a remaining-work count):

| Batch | Tickets | Cards | Estimated points |
|---:|---|---:|---:|
| 3 | TASK-052–TASK-065 | 14 | 88 |
| 4 | TASK-066–TASK-079 | 14 | 69 |
| 5 | TASK-080–TASK-091 | 12 | 59 |
| 6 | TASK-092–TASK-101 | 10 | 59 |
| 7 | TASK-102–TASK-113 | 12 | 66 |
| 8 | TASK-114–TASK-127 | 14 | 84 |
| 9 | TASK-128–TASK-139 | 12 | 61 |
| 10 | TASK-140–TASK-151 | 12 | 97 |
| **Total** | **TASK-052–TASK-151** | **100** | **583** |

### How to track the day

- **Accepted points:** Record the full estimate once, after the stated acceptance checks are complete and the reviewed change has landed. A code push, passing static check, or an OpenCode turn is not a closure. For Apple work, count the required build/device evidence for that scope, not just a Swift package pass.
- **Progress on unfinished work:** Record one verifiable checkpoint and the next check or blocker. Use short stages such as in progress, verified locally, awaiting review, blocked, and landed. These notes show progress without claiming partial points.
- **Forecast:** After five workdays, look at the total accepted points over those days and update the rolling five-workday total at each check-in. Use it to plan the next week, not to impose a daily quota; call out review or device-access delays separately. Forecast against the selected milestone's remaining scope, not the entire parity total.
- **Split without double counting:** If an 8- or 13-point card is too large, estimate the new slices before counting them and link them back to the parent. Count each accepted child once, not both children and parent. Keep the original estimate as a baseline and record any change separately.

Copy this into a local daily log. The example is illustrative, not a claim about the current TASK-053 checkout.

| Date | Accepted tickets / points today | Work in progress / evidence | Next check or blocker |
|---|---|---|---|
| Example | None / 0 | TASK-053 (8): approval denial test passed locally | Verify two concurrent polls cannot both redeem the approval |
| YYYY-MM-DD |  |  |  |

**iPhone milestone:** Keep first-phone-build and family-beta work separate from full parity. If an early device smoke check is a smaller slice than TASK-149, size and track it separately; do not close the full smoke-suite card on that evidence alone.

## Batch index

| Batch | Tickets | Focus |
|---:|---|---|
| 3 | TASK-052–TASK-065 | Stations, Duty Mode & Crew Intercom |
| 4 | TASK-066–TASK-079 | Casting, Auditions & Agreements Parity |
| 5 | TASK-080–TASK-091 | Family Profile, Media & Calendar Sync |
| 6 | TASK-092–TASK-101 | Full Mailbox, Sign-Ups & Notifications |
| 7 | TASK-102–TASK-113 | Box Office, Tickets, Playbill & FOH |
| 8 | TASK-114–TASK-127 | Staff Operations, Daily Call & Stage Tools |
| 9 | TASK-128–TASK-139 | Selective Blocking, Education, Worship & Rentals |
| 10 | TASK-140–TASK-151 | Platform, Security, Testing & Release Hardening |

## Batch 3 — Stations, Duty Mode & Crew Intercom


### [TASK-052] Station device schema and migration

- **Area:** DB
- **Story points:** 3
- **Sizing rationale:** One additive table and its migration metadata; the main verification work is a disposable bootstrap and upgrade.
- **Proposed dependencies:** —
- **Scope:** Add the Drizzle `station_devices` schema and a migration for room ID, label, capabilities, token hash, override PIN hash, and heartbeat fields.
- **Acceptance / verification to confirm:** A disposable database migrates cleanly, existing rows remain intact, and no plaintext token or PIN is stored. Confirm `0016` is still the next available migration before naming it.
- **Implementation steps (proposed):** Confirm where the existing device tables are exported. Model the station identity, room relationship, label and capabilities, hashed credentials, heartbeat fields, and the lifecycle data needed by TASK-054; settle nullability, uniqueness and revocation semantics against existing conventions. Pair the schema with one additive migration and any metadata required by the repo’s migration workflow.
- **Do not change:** Schema and migration only. No pairing routes, token or PIN issuance, device UI, backfill, or changes to existing TV/APNs tables.
- **Review evidence (proposed):** Prove clean bootstrap and upgrade on disposable data, including preservation of an existing TV or APNs row. Verify constraints with a synthetic station; no plaintext secrets. Candidate reference: `db/schema/operations.ts`. Treat `0016` as a hint until the current plan confirms the file, journal and disposable test command.
- **Read-only starting point:** Discovery lead: `db/schema/operations.ts` (TV and APNs device examples) and `drizzle.config.ts`. Confirm the schema entry point and journal location with the current tree.

### [TASK-053] Pair and approve station devices

- **Area:** API
- **Story points:** 8
- **Sizing rationale:** Three endpoints share one pairing lifecycle; approval scope, expiry, rate limits, and concurrent one-time redemption all need evidence.
- **Proposed dependencies:** TASK-052
- **Scope:** Implement `/api/v1/stations/pair/{start,approve,poll}` using the existing six-digit code and hashed `pollToken` pattern.
- **Acceptance / verification to confirm:** Synthetic tests cover authorized approval, expiry, rate limiting, cross-tenant rejection, and one-time redemption without revealing whether a code exists to an unauthorized caller.
- **Implementation steps (proposed):** Define separate start, authorized approval and poll responses. Bind a pending request to the target tenant and room, use the existing six-digit code plus hashed poll credential pattern, and atomically consume successful redemption. Document expiry, denial and retry behavior.
- **Do not change:** No station UI, heartbeat, staff override-PIN flow, or broadening of TV pairing access. Do not copy TV authorization assumptions without review.
- **Review evidence (proposed):** Test unapproved/expired requests, invalid poll credentials, and concurrent redemption with synthetic stations. One approval produces at most one credential; outputs and logs omit raw codes, poll credentials and device secrets except the intended issuance response.
- **Read-only starting point:** Discovery lead: `app/api/v1/tv/pair/start/route.ts`, `app/api/v1/tv/pair/poll/route.ts`, and `app/lib/db/tv-pairing-repo.ts` are analogues, not authorized write paths.

### [TASK-054] Add station bearer scope and revocation

- **Area:** API
- **Story points:** 5
- **Sizing rationale:** A shared bearer guard changes; verify current revocation and regressions across existing client scopes.
- **Proposed dependencies:** TASK-052
- **Scope:** Extend `requireMobileBearer` with `station` scope and a current database check for `revokedAt`.
- **Acceptance / verification to confirm:** An active station can use station-allowed routes only; revoked, wrong-tenant, wrong-purpose, and wrong-scope tokens are denied without changing other clients' behavior.
- **Implementation steps (proposed):** Trace existing `requireMobileBearer` call sites, add a distinct station scope, and confirm the lookup and revocation source at request time. Define the permitted station routes and fail closed when the station record cannot be checked.
- **Do not change:** No route rollout or weakening of existing family, staff, or display authorization. No fallback from a failed station check to another role.
- **Review evidence (proposed):** Regression-test current scopes. Show that active stations pass only intended station checks and that a revoked record fails the next protected request, including wrong-tenant and wrong-purpose cases.
- **Read-only starting point:** Discovery lead: `app/api/v1/devices/apns/route.ts` is a current call site for `requireMobileBearer`. Find and review the actual guard definition and its tests before editing.

### [TASK-055] Station heartbeat and staff revoke

- **Area:** API
- **Story points:** 5
- **Sizing rationale:** Two different authorization models, repeat-safe revocation, and contract fixtures make this more than endpoint wiring.
- **Proposed dependencies:** TASK-053, TASK-054
- **Scope:** Add `POST /api/v1/stations/heartbeat` and cookie-gated `POST /api/v1/stations/[id]/revoke`; add a contract fixture.
- **Acceptance / verification to confirm:** Heartbeat updates the caller's own station. Only authorized staff can revoke a same-tenant station; revoked credentials fail the next protected request. Use synthetic fixture data.
- **Implementation steps (proposed):** Validate heartbeat data and update only the authenticated station’s own row. Reuse established cookie-based staff authorization for the same-tenant revoke endpoint, with an explicitly reviewed repeat-revoke response. Add the positive and denial fixtures.
- **Do not change:** No station enrollment or UI. No ability for a station to revoke arbitrary devices.
- **Review evidence (proposed):** Exercise heartbeat before and after revoke; check wrong-station and wrong-tenant requests. Verify server timestamps and that repeat revocation cannot reactivate a credential.

### [TASK-056] Shift grant schema and migration

- **Area:** DB
- **Story points:** 5
- **Sizing rationale:** Multiple relationships, optional bindings, and validity rules need agreement plus migration checks.
- **Proposed dependencies:** —
- **Scope:** Add Drizzle `shift_grants` with `personId`, `eventId`, `productionId`, `role`, `startsAt`, `expiresAt`, `acceptedAt`, and `droppedAt`.
- **Acceptance / verification to confirm:** A disposable migration verifies the fields and time/nullability rules without changing existing data. Confirm availability of proposed migration `0017`.
- **Implementation steps (proposed):** Confirm how people, events and productions are related in the current schema. Model shift identity, role, validity interval, acceptance and drop state. Decide handling for optional event/production bindings, overlaps and timezone semantics before writing the migration.
- **Do not change:** No grant assignment UI or authorization changes. Leave existing attendance and role models intact.
- **Review evidence (proposed):** On a disposable database, check fresh migration and upgrade from the current main snapshot. Validate time and nullability constraints with synthetic cases, including invalid intervals and missing parents where required.

### [TASK-057] List, accept, and drop shifts

- **Area:** API
- **Story points:** 5
- **Sizing rationale:** List, accept, and drop share ownership and expiry rules, with transition and replay cases to verify.
- **Proposed dependencies:** TASK-056
- **Scope:** Add `GET /api/v1/shifts`, `POST /api/v1/shifts/[grantId]/{accept,drop}`, and `resolveActiveShiftGrants`.
- **Acceptance / verification to confirm:** Tests cover the caller's own grants, acceptance/drop transitions, expired or dropped grants, and other-tenant or other-user rejection.
- **Implementation steps (proposed):** Specify what is listed to a caller, then reuse the same validity and actor rules in list, accept, drop and `resolveActiveShiftGrants`. Identify the source of time and define behavior for duplicate actions and concurrent state changes.
- **Do not change:** No policy that turns a shift into an unrestricted staff role. No roster or check-in implementation yet.
- **Review evidence (proposed):** Use a fixed clock to test future, active, expired, accepted and dropped grants. Verify actions on someone else’s grant do not alter state or leak it.

### [TASK-058] Immutable check-in audit schema

- **Area:** DB
- **Story points:** 5
- **Sizing rationale:** The additive audit model needs well-defined actor relationships and undo references before migration verification.
- **Proposed dependencies:** TASK-052, TASK-056
- **Scope:** Add Drizzle `check_in_audit_log` and a migration for `check_in`, `check_out`, and `undo`, with `actorPersonId`, `stationDeviceId`, and `shiftGrantId`.
- **Acceptance / verification to confirm:** A disposable migration verifies audit row structure and relevant relationships; no destructive data change. Confirm availability of proposed migration `0018`.
- **Implementation steps (proposed):** Design the append-only event shape and expected actor/station/grant combinations; link each audit event to its event and tenant context via approved relationships. Confirm how an undo references a prior event without replacing it.
- **Do not change:** Migration and schema only. No check-in endpoints, historical reconstruction, deletion operation or access to actual safety data.
- **Review evidence (proposed):** Run the migration on a disposable database. Test valid rows, missing required references and preserved existing rows; document which later code must enforce append-only behavior.
- **Read-only starting point:** Discovery lead: `app/api/foh/check-in/route.ts`, `app/lib/db/operations-repo.ts`, and `tests/unit/show-week.test.ts` show existing check-in references, not a confirmed audit table.

### [TASK-059] Shift-scoped roster projection

- **Area:** API
- **Story points:** 5
- **Sizing rationale:** The read route is small, but roster field minimization and role/event isolation drive review and tests.
- **Proposed dependencies:** TASK-057
- **Scope:** Add shift-gated `GET /api/v1/shifts/roster` with only authorized safety, allergy, and pickup badges and a strict field allowlist.
- **Acceptance / verification to confirm:** Use synthetic cases to prove a valid grant gives only the minimum projection for its event; no medical notes, contact details, or other-tenant records leak. Review who may see each badge before enabling it.
- **Implementation steps (proposed):** Define a field-by-field projection with the data owner: badge purpose, eligible roles, event scope, whether coarse flags are sufficient, and how absence is represented. Apply actor/tenant/event filters before mapping allowed fields.
- **Do not change:** No raw allergy or medical records, pickup notes, household contact details, or general roster export. No real sensitive data in tests or logs.
- **Review evidence (proposed):** Use synthetic fixtures to assert exact response keys on allowed requests and safe denial for unrelated events, dropped grants and wrong tenants. Test that omitted fields stay absent, not merely null.

### [TASK-060] Single-tap check-in and undo

- **Area:** API
- **Story points:** 8
- **Sizing rationale:** Three attendance actions, two credential paths, concurrent/repeated requests, and immutable undo evidence must align.
- **Proposed dependencies:** TASK-054, TASK-057, TASK-058
- **Scope:** Add `POST /api/v1/shifts/check-in` for check-in, check-out, and undo, recording immutable audit rows.
- **Acceptance / verification to confirm:** Authorized station or shift actions respect event and tenant scope. Repeated requests do not duplicate check-ins; undo appends evidence rather than erasing history.
- **Implementation steps (proposed):** Resolve the allowed station or shift actor first, then validate subject and event. Define idempotency, concurrency handling and undo windows against current check-in behavior. Record the transition and immutable audit evidence together using the repo’s normal consistency mechanism.
- **Do not change:** No roster UI changes or unaudited check-in. Undo may not erase the original row or affect a different event.
- **Review evidence (proposed):** Simulate duplicate and concurrent actions, an unauthorized undo, and partial failure. Verify the final attendance state and audit chain agree without deleting prior events.

### [TASK-061] Runner alerts and acknowledgements

- **Area:** API
- **Story points:** 5
- **Sizing rationale:** Scoped retrieval and acknowledgement must agree on active state and duplicates without changing TV payloads.
- **Proposed dependencies:** TASK-057
- **Scope:** Add `GET/POST /api/v1/live-state/alerts` for active runner alerts and acknowledgements, separate from TV payloads.
- **Acceptance / verification to confirm:** Authorized runners see and acknowledge only their scoped active alerts; repeated acknowledgements are handled safely and no alerts appear in TV payloads.
- **Implementation steps (proposed):** Define which runners can see an alert, how an alert is active/expired, and how acknowledgement is identified and stored. Reuse the smallest existing live-state abstraction without widening TV data.
- **Do not change:** No TV-display payload change and no new notification transport unless separately approved.
- **Review evidence (proposed):** Test active versus expired alerts, role/tenant checks, repeated acknowledgements and the TV payload shape before and after the change.

### [TASK-062] Core station, shift, and alert contracts

- **Area:** Core
- **Story points:** 5
- **Sizing rationale:** Several approved contracts need Swift methods, fixture decoding, and shared request/error verification.
- **Proposed dependencies:** TASK-055, TASK-057, TASK-059, TASK-060, TASK-061
- **Scope:** Add OpenBackstageCore data-transfer objects (DTOs) and `APIClient` methods for stations, shifts, roster, check-in, and runner alerts.
- **Acceptance / verification to confirm:** Swift package tests decode the approved fixtures and verify request paths, authorization behavior, and error handling without live data.
- **Implementation steps (proposed):** Use the merged endpoint contracts and synthetic fixtures to define typed models and client calls. Map auth, malformed response, revocation and expiry errors consistently with the shared client; add package tests in the existing harness.
- **Do not change:** No iOS UI, Apple-only imports into the portable package, new package dependency, or live endpoint calls by tests.
- **Review evidence (proposed):** Build and run Swift package tests in the approved runtime, preserving repo-relative fixture availability. Verify paths, methods, encoding, decoding and typed failures without inferring a route from a name match.

### [TASK-063] Station mode screen

- **Area:** iOS
- **Story points:** 8
- **Sizing rationale:** Navigation, foreground/background heartbeat, revocation, and a server-verified PIN require device evidence; confirm the PIN contract first.
- **Proposed dependencies:** TASK-062
- **Scope:** Build `StationModeView` with room label, scoped tabs, 60-second battery/heartbeat timer, and four-digit PIN override prompt.
- **Acceptance / verification to confirm:** An Xcode build and device smoke test cover heartbeat lifecycle and scoped navigation. PIN attempts are checked by the authorized backend and rate-limited; the client never treats an unchecked PIN as authorization.
- **Implementation steps (proposed):** Wire the verified station client into one screen with room identity and server-approved navigation. Define timer start, suspension, resume and exit; display expired/revoked states. Use the approved PIN-verification contract rather than local privilege elevation.
- **Do not change:** No new PIN storage or offline authorization bypass. Do not invent a PIN endpoint if the contract is missing; leave the UI disabled and flag it.
- **Review evidence (proposed):** Build in Xcode and exercise pairing-to-mode, 60-second heartbeat, revoked device and wrong PIN with synthetic data and an authorized test device. Confirm battery or wake behavior on the supported target.

### [TASK-064] Duty mode, roster, and runner alerts

- **Area:** iOS
- **Story points:** 8
- **Sizing rationale:** Several coordinated screens must track shift expiry, server-confirmed check-in/undo, and scoped alerts.
- **Proposed dependencies:** TASK-062
- **Scope:** Build `DutyModeBanner`, `ShiftRosterView` with single-tap actions and Undo toast, and `RunnerAlertsView`.
- **Acceptance / verification to confirm:** An authorized test shift shows only its roster and alerts; check-in and undo update correctly, and leaving or expiring the shift removes access.
- **Implementation steps (proposed):** Compose the duty banner, roster action and alert list using the released contracts. Bind screen state to the active grant; use server-confirmed outcomes for check-in and Undo and refresh after expiry or drop.
- **Do not change:** No local-only claim that a write succeeded. No exposure of full roster records or raw safety notes.
- **Review evidence (proposed):** Exercise active and expired shifts, duplicate taps, late or failed undo, and alert acknowledgement. Verify leaving the shift hides stale protected data and clears action affordances.

### [TASK-065] Mobile crew intercom

- **Area:** API+iOS
- **Story points:** 13
- **Sizing rationale:** Separate room/token authorization, iOS dependency review, and microphone lifecycle/device behavior before implementation.
- **Proposed dependencies:** TASK-054, TASK-057, TASK-062
- **Scope:** Add `POST /api/v1/intercom/mobile-token`, pin the reviewed LiveKit dependency for iOS, and build `IntercomPTTView` for push-to-talk.
- **Acceptance / verification to confirm:** Validate authorized room grants, short-lived credentials, mic permission, and transmit only while speaking via push-to-talk. Keep TV and unrelated package behavior unchanged. Review the intentional exception to the earlier no-LiveKit-in-iOS check before intake.
- **Implementation steps (proposed):** Sequence three review slices: approved room/token claims, iOS-only pinned dependency/configuration, then push-to-talk UI. Confirm role, room binding and token expiry with the owner before implementing. Define mic permission, reconnect and end-of-transmission states.
- **Do not change:** No TV credential reuse, always-on transmission, unrelated package upgrade or weakening of earlier no-LiveKit checks outside the scoped iOS exception.
- **Review evidence (proposed):** Verify auth and room scoping with synthetic fixtures, then build and test press/release, interruption, disconnect and mic denial on authorized devices. Stop if the LiveKit exception or permission boundary is unreviewed.


## Batch 4 — Casting, Auditions & Agreements Parity


### [TASK-066] Auditions listing and availability

- **Area:** API
- **Story points:** 3
- **Sizing rationale:** One household-scoped read with availability and submission projections; fixtures cover closed, full, and unrelated records.
- **Proposed dependencies:** —
- **Scope:** Add `GET /api/v1/auditions` for open productions, the caller's submissions, and slot availability.
- **Acceptance / verification to confirm:** Fixtures distinguish available and full slots and prove one household cannot read another household's submissions.
- **Implementation steps (proposed):** Reuse the current audition listing semantics. Define which productions are visible, what submission summary belongs to the caller and how availability is computed. Freeze empty, unavailable and closed states before wiring clients.
- **Do not change:** No booking writes, full household export, or disclosure of other candidates’ calendars/submissions.
- **Review evidence (proposed):** Verify open/closed productions, caller-owned submissions and concurrent availability with controlled fixtures; assert the minimum privacy-safe response shape.

### [TASK-067] Book, cancel, and reschedule audition slots

- **Area:** API
- **Story points:** 8
- **Sizing rationale:** Competing bookings, cancellation, and preserving the old slot on a failed reschedule require transactional verification.
- **Proposed dependencies:** TASK-066
- **Scope:** Add `POST /api/v1/auditions/slots/[slotId]/book` and `DELETE` for cancellation/rescheduling.
- **Acceptance / verification to confirm:** Test ownership checks, concurrent booking, and the intended reschedule behavior so a failed reschedule does not silently lose the existing booking.
- **Implementation steps (proposed):** Resolve the slot and caller before changing bookings. Define the atomic unit for a reschedule and behavior when the new slot is unavailable, along with replay/conflict handling.
- **Do not change:** No implicit release of the existing slot on a failed reschedule. No admin override or unrelated scheduling refactor.
- **Review evidence (proposed):** Simulate two callers attempting one slot, duplicate requests, and a failed reschedule; confirm one booking wins and an existing booking survives failure.

### [TASK-068] Save audition wizard drafts

- **Area:** API
- **Story points:** 5
- **Sizing rationale:** Draft ownership, validation, and safe resume are several server states; do not conflate draft save with final submission.
- **Proposed dependencies:** TASK-066
- **Scope:** Add `POST /api/v1/auditions/draft` to save step-by-step progress server-side.
- **Acceptance / verification to confirm:** An authorized user can save and resume a draft without submitting it; other households cannot read or overwrite it.
- **Implementation steps (proposed):** Define the draft key, allowed fields, step validation and update/versioning behavior. Separate draft persistence from final submission and name the client contract needed by TASK-072.
- **Do not change:** No automatic submission, publish or transition to a decision state. No editing another person’s draft.
- **Review evidence (proposed):** Test save/resume, empty draft, stale update and attempts to read or overwrite another household’s draft. Check that final submission remains a distinct user action.

### [TASK-069] Audition conflict lock contract

- **Area:** API
- **Story points:** 3
- **Sizing rationale:** A narrow read projection; the main work is confirming and testing required/optional flag semantics.
- **Proposed dependencies:** TASK-066
- **Scope:** Add `GET /api/v1/auditions/conflicts` exposing `events.conflictAllowed` and `isRequired`.
- **Acceptance / verification to confirm:** Synthetic required and optional events return accurate lock flags in the authorized production; unrelated event data is not returned.
- **Implementation steps (proposed):** Identify the authoritative event policy fields and confirm how defaults are handled. Return a minimal list of event IDs and the two lock flags for an authorized production.
- **Do not change:** No event editing or inference that an optional event is required based on the UI.
- **Review evidence (proposed):** Check all supported flag combinations and omitted/default values; assert unrelated events and staff-only fields don’t appear.

### [TASK-070] Core audition contracts and client calls

- **Area:** Core
- **Story points:** 5
- **Sizing rationale:** Several client calls and error paths need fixture coverage; confirm the separate draft-save client boundary.
- **Proposed dependencies:** TASK-066, TASK-067, TASK-069
- **Scope:** Add OpenBackstageCore DTOs and `APIClient` methods for auditions, slot booking, and conflict locks.
- **Acceptance / verification to confirm:** Package tests decode the agreed fixtures and cover request and error mapping. Confirm whether draft-save needs its own client method before enabling TASK-072.
- **Implementation steps (proposed):** Pin versions of the listings, booking and conflict fixtures. Add distinct DTOs and client methods for read and write actions and map server conflicts consistently. Record whether the draft-save contract will extend this slice.
- **Do not change:** No UI, app signing or use of live audition data. If TASK-068 needs a separate Swift write method, scope it explicitly rather than assuming it exists.
- **Review evidence (proposed):** Run package fixtures for success, malformed payload, unavailable slot and required conflict policies; assert outgoing routes and encoding.

### [TASK-071] Auditions list and slot picker

- **Area:** iOS
- **Story points:** 5
- **Sizing rationale:** Two linked views and booking/cancel states must handle stale availability and verify real confirmation on iOS.
- **Proposed dependencies:** TASK-070
- **Scope:** Build `AuditionsListView` and `AuditionSlotPickerView`.
- **Acceptance / verification to confirm:** The iOS build renders bookable and unavailable slots, confirms booking/cancellation, and handles a slot becoming unavailable without a false success.
- **Implementation steps (proposed):** Use the typed auditions contract to render list and slot states. Handle booking, cancel and a confirmed reschedule via the approved API and refresh stale availability after a conflict.
- **Do not change:** No audition form authoring or optimistic representation of an unconfirmed booking.
- **Review evidence (proposed):** Build in Xcode; check empty listings, unavailable times, tap repetition, conflict handling and booking confirmation from synthetic cases.

### [TASK-072] Step-by-step audition wizard

- **Area:** iOS
- **Story points:** 8
- **Sizing rationale:** Multi-step validation, resume, locked conflicts, and separation of draft and submit make this a larger UI slice.
- **Proposed dependencies:** TASK-068, TASK-070
- **Scope:** Build `AuditionWizardView` for actor information, vocal range, preferred roles, and conflict selection.
- **Acceptance / verification to confirm:** On an authorized test account, resume a draft where supported and enforce required-event conflict restrictions; no accidental final submission during draft save.
- **Implementation steps (proposed):** Define wizard step order, which values save at each step, roles and vocal-range input constraints. Wire conflict locks and the reviewed draft-save API; keep final submit distinct from resume/autosave.
- **Do not change:** Do not add submission behavior not covered by the agreed contract. No silent conversion of blocked conflicts into accepted selections.
- **Review evidence (proposed):** Verify navigation and resume, validation on bad input, locked conflicts, and no accidental submission on dismissal. Split the remaining steps if acceptance cannot be demonstrated in one review.

### [TASK-073] Household agreement listing

- **Area:** API
- **Story points:** 3
- **Sizing rationale:** A single scoped read with per-student agreement state and cross-household denial fixtures.
- **Proposed dependencies:** —
- **Scope:** Add `GET /api/v1/agreements` for pending and signed agreements per student in the caller's household.
- **Acceptance / verification to confirm:** Fixtures cover pending/signed documents and deny access to another household's student or agreement.
- **Implementation steps (proposed):** Decide a minimal per-student list contract with agreement identity/version and pending/signed state. Resolve household membership before selecting rows and reference existing document delivery behavior.
- **Do not change:** No signing, bulk export, public PDF links or agreements for other households.
- **Review evidence (proposed):** Fixture-test mixed statuses, empty household and inaccessible student records; verify only permitted metadata is returned.

### [TASK-074] Sign an agreement with audit evidence

- **Area:** API
- **Story points:** 8
- **Sizing rationale:** Signer eligibility, document versions, repeat/concurrent signing, and audit retention require coordinated decisions and tests.
- **Proposed dependencies:** TASK-073
- **Scope:** Add `POST /api/v1/agreements/[id]/sign` for a typed signature, timestamp, and an approved IP/device audit record.
- **Acceptance / verification to confirm:** Only an eligible signer can sign the intended agreement/version. Repeats and audit visibility are handled deliberately; confirm approved retention and avoid logging signature or device data outside the audit store.
- **Implementation steps (proposed):** Confirm signer eligibility, document/version binding, timestamp source and audit retention with the owner. Handle a duplicate request explicitly while preserving the original signature and audit data.
- **Do not change:** No signing on behalf of another person unless an approved rule already exists. No signature, IP or device fields in general logs.
- **Review evidence (proposed):** Test valid signing, two concurrent submissions, wrong agreement version and another household’s signer. Verify audit output is restricted to the intended storage and access path.

### [TASK-075] View and sign agreements

- **Area:** iOS
- **Story points:** 5
- **Sizing rationale:** Document viewing, explicit signature confirmation, and failure/version-change handling need Apple-side verification.
- **Proposed dependencies:** TASK-073, TASK-074
- **Scope:** Build `AgreementsListView` and `AgreementSignSheet` with PDF/text viewer.
- **Acceptance / verification to confirm:** The app shows the intended agreement and signature state, clearly confirms signing, and handles failed submissions without displaying them as signed.
- **Implementation steps (proposed):** Show the agreement identity and content before collecting the typed signature. Bind the signing action to the displayed agreement/version and refresh the response on conflict or failure.
- **Do not change:** No local sign-off as a substitute for the server action. No unauthenticated fallback document source.
- **Review evidence (proposed):** Use permitted PDF/text fixtures and exercise cancel, failure, version change and confirmed signature state. Check accessibility of the viewer and confirmation.

### [TASK-076] Compliance status summary

- **Area:** API
- **Story points:** 3
- **Sizing rationale:** One role-gated status projection with a narrow output and checks that raw records stay private.
- **Proposed dependencies:** —
- **Scope:** Add `GET /api/v1/compliance/status` for staff/volunteer clearance and expiration summaries.
- **Acceptance / verification to confirm:** Only permitted clearance status and expiration fields are shown to authorized users; no underlying clearance documents are returned.
- **Implementation steps (proposed):** Confirm which role may see each status and expiration field. Derive the allowed summary from current clearance data and document empty and expired treatments.
- **Do not change:** No underlying background check documents, notes, or unrelated volunteer/person records.
- **Review evidence (proposed):** Verify authorized, expiring and denied cases with synthetic accounts. Assert the exact projection, not just whether a response was returned.

### [TASK-077] Compliance status screen

- **Area:** iOS
- **Story points:** 3
- **Sizing rationale:** One screen with known lifecycle states; verify expired/empty states and unauthorized navigation with the frozen contract.
- **Proposed dependencies:** TASK-076
- **Scope:** Build `ComplianceStatusView` with expiring clearances and checklist status.
- **Acceptance / verification to confirm:** Test pending, valid, expiring, and expired states and verify an unauthorized role cannot open the feature.
- **Implementation steps (proposed):** Map approved compliance states to the screen and use the server dates for expiring labels. Make restricted and missing states distinct from cleared.
- **Do not change:** No compliance certification, upload or access expansion. Don’t guess a status from a missing field.
- **Review evidence (proposed):** Build on iOS and run a synthetic status matrix including read denial and failed fetch. Check labels and expiration display in accessibility settings.

### [TASK-078] Callback notices and acknowledgement

- **Area:** API
- **Story points:** 5
- **Sizing rationale:** Recipient-scoped listing and durable, repeat-safe acknowledgement need both positive and denial evidence.
- **Proposed dependencies:** —
- **Scope:** Add `GET /api/v1/callbacks` and `POST /api/v1/callbacks/[id]/ack`.
- **Acceptance / verification to confirm:** An authorized recipient sees and acknowledges their callback; repeats are safe, and other recipients' notices are not exposed.
- **Implementation steps (proposed):** Define the callback query by recipient and authorized production. Make acknowledgement an idempotent transition and settle whether expired notices can still be acknowledged.
- **Do not change:** No callback sending or access to another candidate’s acknowledgement history.
- **Review evidence (proposed):** Test empty/expired/active cases, repeats and a cross-user request; prove acknowledgement is recorded for the right notice.

### [TASK-079] Callbacks and notification routing

- **Area:** iOS
- **Story points:** 5
- **Sizing rationale:** An in-app list plus notification routing requires wrong-account/expired-link tests and Apple push verification for that scope.
- **Proposed dependencies:** TASK-049, TASK-078
- **Scope:** Build `CallbacksView` and push-notification routing for callback invitations.
- **Acceptance / verification to confirm:** Test that a callback link opens the intended authorized notice, and an expired, invalid, or wrong-account link falls back safely.
- **Implementation steps (proposed):** Route callback notifications into the existing app notification router only after authorization is known. Define fallback behavior for expired links and a mismatched login or tenant.
- **Do not change:** No callback dispatch backend changes or disclosure of notice content in payloads beyond the approved minimum.
- **Review evidence (proposed):** Test foreground and cold-launch routes with synthetic notices, wrong tenant and expired identifiers, with Mac/device verification recorded separately from source checks.


## Batch 5 — Family Profile, Media & Calendar Sync


### [TASK-080] Edit the current household profile

- **Area:** API
- **Story points:** 5
- **Sizing rationale:** Household read/write validation and sensitive field handling require explicit output and denial checks.
- **Proposed dependencies:** —
- **Scope:** Add `GET/PATCH /api/v1/family/profile` for contacts, emergency contact, and pickup notes, with a strict self-only gate.
- **Acceptance / verification to confirm:** Use synthetic records to prove an authorized user can edit the right household and cannot read or update another household; avoid exposing these fields in logs.
- **Implementation steps (proposed):** Map permitted read/write fields for contacts, emergency contacts and pickup notes by role. Validate nullable and partial updates against the established household membership source before applying them.
- **Do not change:** No directory-wide profile edits, health details, unrelated roster changes or request payloads in logs.
- **Review evidence (proposed):** Check exact response keys and omitted fields, self-only authorization, no-op patch, invalid field and cross-household rejection using synthetic records.

### [TASK-081] Update a household member

- **Area:** API
- **Story points:** 8
- **Sizing rationale:** Routine member edits and the separate sensitive-change request need a defined policy and distinct persistence/authorization tests.
- **Proposed dependencies:** TASK-080
- **Scope:** Add `PATCH /api/v1/family/members/[personId]` for nickname, pronouns, and allergy/medical update requests.
- **Acceptance / verification to confirm:** Prove household authorization and allowed-field validation. Sensitive updates follow the approved request path, not an unrestricted write; test with synthetic data only.
- **Implementation steps (proposed):** Map nickname/pronouns to approved member fields. Define the handling and review path for sensitive update requests before enabling them; differentiate a request receipt from committed medical data.
- **Do not change:** No unrestricted medical/pickup writes, broad record projection or use of actual student data.
- **Review evidence (proposed):** Test authorized field changes, disallowed keys, malformed request, and cross-household IDs. Verify sensitive updates follow the approved request state, not immediate direct writes.

### [TASK-082] Core family profile contracts

- **Area:** Core
- **Story points:** 3
- **Sizing rationale:** Two related DTO and client updates with partial-payload fixtures, assuming the upstream contracts are stable.
- **Proposed dependencies:** TASK-080, TASK-081
- **Scope:** Add OpenBackstageCore DTOs and `APIClient` methods for household and member profile edits.
- **Acceptance / verification to confirm:** Swift package tests verify decoding, partial update payloads, and authorization/error handling with synthetic content.
- **Implementation steps (proposed):** Create package DTOs for profile reads, household patch and authorized member changes, including response distinctions between applied updates and review requests. Reuse existing error mapping.
- **Do not change:** No Apple-only imports, novel package dependencies, or UI behavior.
- **Review evidence (proposed):** Test absent optional fields, partial patch encoding and error cases with synthetic family fixtures in the shared Swift runtime.

### [TASK-083] Family profile and member editor

- **Area:** iOS
- **Story points:** 5
- **Sizing rationale:** The profile and member editor must distinguish validation errors, confirmed updates, and pending requests.
- **Proposed dependencies:** TASK-082
- **Scope:** Build `FamilyProfileView` and `EditMemberSheet`.
- **Acceptance / verification to confirm:** A test family can edit its allowed fields, see validation errors, and distinguish an update request from an accepted profile change.
- **Implementation steps (proposed):** Render only approved fields and separate edit screens for household and member. Preserve intentional partial updates, and display request pending versus saved states explicitly.
- **Do not change:** No extra capability just because a field comes down in a payload. No local copy of real profiles in diagnostics.
- **Review evidence (proposed):** Test saved, pending, unauthorized and validation-error states with synthetic households; verify local state doesn’t falsely report an approved request.

### [TASK-084] Authorize short-lived media uploads

- **Area:** API
- **Story points:** 5
- **Sizing rationale:** Purpose, owner, type, size, key, and URL expiry checks span authorization and storage fixtures.
- **Proposed dependencies:** —
- **Scope:** Add `POST /api/v1/media/presign` for student headshots and audition clips.
- **Acceptance / verification to confirm:** Validate uploader authorization, allowed media types and sizes, intended key and expiration; deny uploads for other households and use synthetic media.
- **Implementation steps (proposed):** Bind a request to the authorized upload purpose and owner before signing. Specify file types, cap size according to approved policy, lifetime, storage-key ownership and expected completion/cleanup behavior.
- **Do not change:** No public permanent URL, broad upload permission, or live student media for testing.
- **Review evidence (proposed):** Use synthetic files to verify authorized constrained URL issuance and rejection of invalid type, oversize request, wrong owner and expired upload. Keep signed URLs out of logs.

### [TASK-085] Capture, preview, and upload a headshot

- **Area:** iOS
- **Story points:** 8
- **Sizing rationale:** Camera/library permissions, crop, cancellable upload, retry, and device verification create several failure paths.
- **Proposed dependencies:** TASK-084
- **Scope:** Build `HeadshotCaptureView` with camera/library selection, crop preview, and upload progress.
- **Acceptance / verification to confirm:** Verify denied permissions, cancel/retry, and successful upload using synthetic images and short-lived authorized URLs.
- **Implementation steps (proposed):** Keep capture and library selection within platform permission flows. Support preview/crop, explicit submit, progress, cancel and recoverable upload failure; correlate progress to the authorized media slot.
- **Do not change:** No uploads when permission is denied or no valid upload authorization exists. No implicit publish or new gallery workflow.
- **Review evidence (proposed):** Use synthetic images to build and test denied permission, cancel before upload, expired URL retry and completion without exposing private storage details.

### [TASK-086] Approved show gallery metadata

- **Area:** API
- **Story points:** 3
- **Sizing rationale:** A narrow metadata read with publication/production filters and signed thumbnails; assumes a reusable signing path.
- **Proposed dependencies:** —
- **Scope:** Add `GET /api/v1/gallery?productionId=` for approved show gallery metadata and signed thumbnail URLs.
- **Acceptance / verification to confirm:** Only approved images for an authorized production are returned; unapproved items and other-tenant production IDs are rejected.
- **Implementation steps (proposed):** Define the approved gallery projection and production visibility rules before signing thumbnails. Keep an explicit association between the approved image, production and thumbnail lifetime.
- **Do not change:** No unapproved gallery drafts, original media URLs unless specifically authorized, or private uploader data.
- **Review evidence (proposed):** Verify a mixed approved/unapproved gallery, expired thumbnail handling, empty gallery and wrong-tenant rejection with synthetic media.

### [TASK-087] Show gallery and photo lightbox

- **Area:** iOS
- **Story points:** 5
- **Sizing rationale:** Gallery navigation and native zoom/swipe need device checks plus expiry and empty-state handling.
- **Proposed dependencies:** TASK-086
- **Scope:** Build iOS `ShowGalleryView` and full-screen `PhotoLightboxView` with pinch-zoom and swipe.
- **Acceptance / verification to confirm:** Test empty galleries, expired thumbnail links, swiping and zooming, and that only authorized gallery content is presented.
- **Implementation steps (proposed):** Bind the gallery to the selected production, use the approved thumbnail/review contract and handle preview expiry. Define selection and transition behavior for swipe/zoom and accessibility.
- **Do not change:** No authoring, upload or unapproved image caching. No preview of content outside the authorized gallery.
- **Review evidence (proposed):** Build on iOS; verify zoom, swipe, empty/expired images, and proper fallback instead of displaying content from the previous production.

### [TASK-088] Token-scoped calendar subscription

- **Area:** API
- **Story points:** 5
- **Sizing rationale:** Calendar serialization and timezone behavior must agree with scoped, revocable feed access and safe logging.
- **Proposed dependencies:** —
- **Scope:** Add `GET /api/v1/calendar/feed.ics` for rehearsal/call subscriptions.
- **Acceptance / verification to confirm:** The feed contains only authorized events, parses as iCalendar, and rejects invalid or revoked tokens. Treat the subscription URL as a credential and keep it out of logs.
- **Implementation steps (proposed):** Define which authorized events go into iCalendar, stable event IDs and timezone/date behavior. Decide subscription token issuance/revocation and redact query credentials from logging.
- **Do not change:** No household contacts, private notes or credentials in the calendar body. No unauthenticated unscoped feed.
- **Review evidence (proposed):** Parse a synthetic calendar, verify recurring or changed event behavior under the approved contract and test wrong/revoked tokens and cross-tenant visibility.

### [TASK-089] Subscribe in Apple Calendar

- **Area:** iOS
- **Story points:** 2
- **Sizing rationale:** A focused handoff in an existing view; prove subscription/copy and error states on Apple once the feed lands.
- **Proposed dependencies:** TASK-088
- **Scope:** Add the Apple Calendar subscription deep link and copy-feed-URL control in `ScheduleView`.
- **Acceptance / verification to confirm:** An authorized user can subscribe or copy the correct scoped feed URL; invalid or unavailable feeds produce a useful error without logging the URL.
- **Implementation steps (proposed):** Use the approved scoped feed URL with a deliberate subscribe or copy action. Handle unavailable calendar apps and invalid subscription without reusing a different account’s URL.
- **Do not change:** No write access to someone’s calendar beyond platform handoff. Do not paste feed URLs into diagnostics.
- **Review evidence (proposed):** Build and exercise subscribe, copy and cancellation on an authorized Apple target; check clipboard content uses the intended account’s feed and no private URL appears in reports.

### [TASK-090] Filter family views by child

- **Area:** iOS
- **Story points:** 5
- **Sizing rationale:** Shared filter state crosses three screens and needs account-switch/reset and accessibility checks.
- **Proposed dependencies:** —
- **Scope:** Add multi-child filter pills across `FamilyHubView`, `ScheduleView`, and `ConflictsView`.
- **Acceptance / verification to confirm:** Verify one-child and multi-child selection against synthetic household data, with no display of children outside the active household.
- **Implementation steps (proposed):** Define a shared child-selection state and when it resets on account or tenant changes. Apply the same filter to hub, schedule and conflicts; guard empty selection and mixed-child events.
- **Do not change:** No backend authorization substitution. Don’t use client filtering to hide records that should never have been returned.
- **Review evidence (proposed):** Verify one child, multiple children, none and household switch using synthetic data. Check consistency across screens and accessibility of filter controls.

### [TASK-091] Family dashboard summary

- **Area:** API
- **Story points:** 5
- **Sizing rationale:** Household aggregation needs accurate projections and comparable measurements before claiming a speedup.
- **Proposed dependencies:** —
- **Scope:** Add `GET /api/v1/family/dashboard-summary` for aggregated badges and next-call data to improve widget/app launch speed.
- **Acceptance / verification to confirm:** Return a minimal household-scoped summary with correct empty states and counts; measure against existing calls before claiming a speedup.
- **Implementation steps (proposed):** Choose the minimum badge counts and next-call projection from approved existing sources. Define trimming and empty states; record what other calls can be removed or deferred only after comparison.
- **Do not change:** No implementation of a widget or new roster exposure; do not cache across tenants/accounts.
- **Review evidence (proposed):** Use fixtures to verify counts, no-call and unauthorized cases. Record before/after request count or latency on comparable data before claiming a performance improvement.


## Batch 6 — Full Mailbox, Sign-Ups & Notifications


### [TASK-092] Mailbox mute and unmute

- **Area:** API
- **Story points:** 3
- **Sizing rationale:** Two narrow mutations share one participant-state model; verify membership and repeat safety.
- **Proposed dependencies:** —
- **Scope:** Add `POST /api/v1/mailbox/[threadId]/mute` and `unmute`, persisted in `message_thread_participants.isMuted`.
- **Acceptance / verification to confirm:** Only the caller's participant row changes. Repeat calls are safe and nonparticipants cannot mute or unmute the thread.
- **Implementation steps (proposed):** Define toggle semantics and resolve the caller’s participant row before writing. Keep participant state distinct from thread-wide state and settle repeat/no-op behavior.
- **Do not change:** No mute for another participant or global thread notification changes beyond the caller’s preference.
- **Review evidence (proposed):** Test repeated actions, absent participant and wrong tenant. Confirm mass notification behavior does not select muted participants once the preference is consumed.

### [TASK-093] Explicit mailbox read state

- **Area:** API
- **Story points:** 3
- **Sizing rationale:** A focused participant read-state change with count consistency and new-message/repeat checks.
- **Proposed dependencies:** —
- **Scope:** Add `POST /api/v1/mailbox/threads/[threadId]/mark-read` and `mark-unread`.
- **Acceptance / verification to confirm:** One participant's change updates their own read state and expected counts without affecting other participants or tenants.
- **Implementation steps (proposed):** Define how explicit read/unread interacts with existing read timestamps and unread counters, then update only the requesting participant’s record.
- **Do not change:** No marking another account’s messages and no unintended notification-count resets.
- **Review evidence (proposed):** Cover repeated toggles, new message arriving around the change, and nonparticipant rejection. Verify updated counts follow the established unread semantics.

### [TASK-094] Mailbox attachment upload and metadata

- **Area:** API
- **Story points:** 8
- **Sizing rationale:** Upload signing and thread-detail projection span storage and authorization; define safe metadata and expiry behavior.
- **Proposed dependencies:** —
- **Scope:** Add `POST /api/v1/mailbox/attachments/presign` and an explicit safe attachment metadata allowlist on thread detail.
- **Acceptance / verification to confirm:** Verify thread membership, short URL lifetime, media/size constraints, and that responses expose no private storage keys beyond authorized access.
- **Implementation steps (proposed):** Define attachment owner, thread membership, permitted upload media and maximum size. Sign only a scoped key with expiry; limit returned metadata to what a participant needs for an authorized preview.
- **Do not change:** No public object listing, permanent storage URLs, or raw keys in logs.
- **Review evidence (proposed):** Verify wrong-thread rejection, unsupported/oversized files, expired authorization and that allowed metadata feeds the participant-only detail view.

### [TASK-095] Mailbox attachment picker and preview

- **Area:** iOS
- **Story points:** 8
- **Sizing rationale:** Compose and preview changes span multiple views, cancellation, file permissions, and expired authorized URLs.
- **Proposed dependencies:** TASK-049, TASK-094
- **Scope:** Build attachment selection and Quick Look preview in `MailboxView` and `ComposeMailboxSheet`.
- **Acceptance / verification to confirm:** Test authorized attachments, canceled uploads, unsupported file types, and safe handling of expired or unavailable previews.
- **Implementation steps (proposed):** Use the approved presign and metadata contracts to pick/upload authorized attachments and preview existing ones. Define pending, failed and expired states and avoid committing an incomplete attachment to compose state.
- **Do not change:** No preview or upload of unauthorized files and no keeping a signed link in diagnostics.
- **Review evidence (proposed):** Build in Xcode; test public-vs-private file selection through synthetic fixtures, cancel/retry, preview denied/expired, and unchanged compose behavior without attachments.
- **Read-only starting point:** Discovery lead: `apple/Apps/iOS/MailboxView.swift` and `apple/Apps/iOS/ComposeMailboxSheet.swift` appear in the snapshot. Presence does not establish that attachment behavior or TASK-049 acceptance is complete.

### [TASK-096] Staff signup sheet and slot authoring

- **Area:** API
- **Story points:** 8
- **Sizing rationale:** Sheet and slot authoring involves related writes, staff/thread scope, validation, and concurrency with claims.
- **Proposed dependencies:** —
- **Scope:** Add `POST /api/v1/mailbox/threads/[threadId]/signup-sheets` for staff create/edit of signup sheets and slots.
- **Acceptance / verification to confirm:** Only authorized staff for the target thread can create/edit sheets; slot validation and unauthorized/cross-tenant cases are covered.
- **Implementation steps (proposed):** Define create/edit operations for sheet plus slots, privilege scope, validations and how existing claims behave after an edit. Use established transaction/consistency patterns for sheet and slot changes.
- **Do not change:** No privilege added to ordinary participants. Do not silently erase existing claims or invent replacement endpoints.
- **Review evidence (proposed):** Test authorized staff, wrong tenant/thread, invalid slots, and updates on sheets with existing claims. Document the client-visible conflict behavior.

### [TASK-097] Staff signup sheet builder

- **Area:** iOS
- **Story points:** 5
- **Sizing rationale:** A builder form and claim confirmation need validation and a clear distinction between local and confirmed state.
- **Proposed dependencies:** TASK-096
- **Scope:** Build `SignupSheetBuilderSheet` and improve slot-claim confirmations.
- **Acceptance / verification to confirm:** An authorized staff user can save a valid sheet; claim confirmations reflect server state, including a concurrent or failed claim.
- **Implementation steps (proposed):** Build an editor around the approved sheet/slot contract. Validate input before sending and distinguish local draft state from saved/claimed state; show confirmations only after server acknowledgement.
- **Do not change:** No staff action in unauthorized sessions or optimistic double-claim behavior.
- **Review evidence (proposed):** On a supported iOS target, test editor save, existing claims, competing or failed claim, and permission loss while the screen is open.

### [TASK-098] Push alerts for signup and shift events

- **Area:** API
- **Story points:** 8
- **Sizing rationale:** Several alert triggers must share recipient scoping and deduplication; test the preferences boundary as well.
- **Proposed dependencies:** TASK-056, TASK-057, TASK-096
- **Scope:** Add Apple Push Notification service (APNs) dispatch triggers for signup slot claimed/unclaimed and shift grant assigned/expiring.
- **Acceptance / verification to confirm:** Stub dispatch verifies correct, authorized recipients, event deduplication, and no private payload fields. Apply notification preferences once the preference contract is available.
- **Implementation steps (proposed):** Map each signup/shift event to eligible recipients and minimal payload. Confirm trigger key and idempotency; exercise assignment/expiration without depending on nondeterministic real timers. Connect preference checks as the relevant contract lands.
- **Do not change:** No dispatch against production users from dev/test and no real device tokens or private details in logs or fixtures.
- **Review evidence (proposed):** Stub dispatch to test recipient selection, repeated events, new/expired grants and muted category behavior. Validate actual delivery separately with authorized test devices.

### [TASK-099] Push notification preferences

- **Area:** API
- **Story points:** 5
- **Sizing rationale:** Persisted category preferences need caller scoping and evidence the applicable dispatch paths honor them.
- **Proposed dependencies:** —
- **Scope:** Add `GET/PATCH /api/v1/notifications/preferences` for mailbox, call board, conflicts, and shifts.
- **Acceptance / verification to confirm:** Preferences are scoped to the caller, survive reload, and are honored by applicable dispatch paths; unsupported categories are rejected.
- **Implementation steps (proposed):** Define defaults and migrations, recognized category keys and partial update behavior. Validate caller, apply persistence, and declare which dispatch paths consume which flag.
- **Do not change:** No global settings override or changes to other accounts. Don’t claim dispatch enforcement until the consuming path is tested.
- **Review evidence (proposed):** Use synthetic accounts to prove saved preferences, invalid-category rejection, and a dispatch stub check for each supported category.

### [TASK-100] Notification preferences screen

- **Area:** iOS
- **Story points:** 3
- **Sizing rationale:** One settings screen over a stable contract; verify persisted toggles and clear failure behavior on iOS.
- **Proposed dependencies:** TASK-099
- **Scope:** Build `NotificationPreferencesView` in Settings.
- **Acceptance / verification to confirm:** Toggle authorized categories, verify saved state after reopening, and show errors without falsely updating a failed setting.
- **Implementation steps (proposed):** Render the current server settings first. Make per-category save, spinner, retry and error behavior explicit and avoid overwriting changes made by another session where supported.
- **Do not change:** No client-only checkbox represented as persisted and no expansion of category list outside the API contract.
- **Review evidence (proposed):** Build on iOS and verify load, save/reload, unauthorized request and recoverable failure using fixture responses.

### [TASK-101] Next Call Home Screen widget

- **Area:** iOS
- **Story points:** 8
- **Sizing rationale:** A separate WidgetKit target, shared cache lifecycle, sign-out isolation, and Apple build checks are needed.
- **Proposed dependencies:** TASK-048, TASK-050
- **Scope:** Add a WidgetKit extension that displays the next call from cached `OfflineStore` data.
- **Acceptance / verification to confirm:** Build the app and widget targets. Verify empty/expired cache and account or tenant changes do not show the previous user's information.
- **Implementation steps (proposed):** Confirm what minimal next-call data can safely be shared with WidgetKit and how cache invalidation works across sign-out/workspace switch. Define fallback for stale or absent cached data.
- **Do not change:** No sensitive roster or mailbox data in the widget and no assumptions about background refresh timing.
- **Review evidence (proposed):** Build both targets; verify empty, populated, stale and switched-account scenarios with synthetic schedule data and no old-account information shown.
- **Read-only starting point:** Discovery lead: `OfflineStore.swift` and its tests appear under OpenBackstageCore. This does not verify shared widget configuration or production cache behavior.


## Batch 7 — Box Office, Tickets, Playbill & FOH


### [TASK-102] Box office shows and seating availability

- **Area:** API
- **Story points:** 5
- **Sizing rationale:** Two read projections must agree on public/authorized fields and accurate seat availability without purchaser data.
- **Proposed dependencies:** —
- **Scope:** Add `GET /api/v1/tickets/shows` and `GET /api/v1/tickets/performances/[id]/seats`.
- **Acceptance / verification to confirm:** Show listings and seat maps reflect authorized/public availability without exposing purchaser information; invalid performance IDs fail safely.
- **Implementation steps (proposed):** Define which shows and performance seat states can be public and how availability and empty/unlisted states are represented. Reuse existing box-office read logic where appropriate.
- **Do not change:** No buyer identity, purchase history or write access in the catalog or seat map response.
- **Review evidence (proposed):** Fixture-test available/reserved/sold seating, invalid performance and unlisted shows. Verify the allowed response shape before wiring iOS.

### [TASK-103] Create and release seat holds

- **Area:** API
- **Story points:** 8
- **Sizing rationale:** Competing holds, expiry, release ownership, and repeat safety need database-level and route verification.
- **Proposed dependencies:** TASK-102
- **Scope:** Add `POST /api/v1/tickets/hold` and `POST /api/v1/tickets/release` for the seat hold lifecycle.
- **Acceptance / verification to confirm:** Test temporary expiry, competing holds, repeated releases, and prevention of another caller releasing a hold. Rate-limit the write paths from initial release.
- **Implementation steps (proposed):** Confirm owner/purpose of a hold, server clock and expiration, then define atomic acquisition/release and safe retries. Align with current seat constraints and checkout handoff.
- **Do not change:** No actual payment or fulfillment and no release of another customer’s hold. Do not bypass existing concurrency constraints.
- **Review evidence (proposed):** Use synthetic seats to test simultaneous acquisition, expiry, replay and wrong-owner release. Include abuse limits at release of these write endpoints.

### [TASK-104] Core box office client contracts

- **Area:** Core
- **Story points:** 5
- **Sizing rationale:** Seat map fixtures plus hold/release clients require mapping of several error and availability states.
- **Proposed dependencies:** TASK-102, TASK-103
- **Scope:** Add OpenBackstageCore DTOs and `APIClient` methods for public box office reads and holds.
- **Acceptance / verification to confirm:** Package tests decode seat maps and cover hold/release requests and concurrent availability errors using fixtures.
- **Implementation steps (proposed):** Map approved show, performance, seat-state, hold and release contracts into typed shared models. Specify cancellation and unsupported states without confusing hold with sale.
- **Do not change:** No payment APIs and no dependency changes to the shared package unless separately reviewed.
- **Review evidence (proposed):** Run Swift package fixtures for seat maps, two hold outcomes, release and expiry/error decoding. Check exact request constraints from published contracts.

### [TASK-105] Box office and seat picker

- **Area:** iOS
- **Story points:** 8
- **Sizing rationale:** Seat-selection UI, hold lifecycle, and approved web checkout handoff need realistic device and failure-state verification.
- **Proposed dependencies:** TASK-104
- **Scope:** Build `BoxOfficeView` and `SeatPickerView` with a Stripe/Apple Pay web checkout handoff for v1.
- **Acceptance / verification to confirm:** A test buyer can select seats, handle hold expiry, and reach the approved web checkout. The app must not treat a redirect as proof of payment.
- **Implementation steps (proposed):** Wire selected performance/seat state to hold lifecycle and expose an explicit checkout handoff. Model expiration, cancellation and return-from-web states without guessing payment status.
- **Do not change:** No in-app payment implementation for v1 and no real checkout with test credentials.
- **Review evidence (proposed):** Build in Xcode; simulate hold contention, expired hold and web checkout return in the approved sandbox. Verify no QR or confirmation is shown solely based on redirect.

### [TASK-106] Current-user ticket wallet orders

- **Area:** API
- **Story points:** 3
- **Sizing rationale:** One current-user order projection, with QR minimization and strict wrong-account fixtures.
- **Proposed dependencies:** —
- **Scope:** Add `GET /api/v1/tickets/my-orders` for logged-in families and their QR ticket wallet.
- **Acceptance / verification to confirm:** Use synthetic orders to prove only the caller's eligible tickets are returned; QR values are not logged.
- **Implementation steps (proposed):** Define the eligible ticket wallet projection, caller-only order lookup and valid QR representation. Decide how revoked, refunded or transferred tickets are represented through existing semantics.
- **Do not change:** No other purchasers’ details or unrestricted raw QR values in logs or monitoring.
- **Review evidence (proposed):** Test caller-owned, revoked and wrong-household orders with synthetic tickets and confirm the minimal response fields.

### [TASK-107] QR ticket wallet

- **Area:** iOS
- **Story points:** 5
- **Sizing rationale:** QR display and brightness lifecycle need device checks, especially on navigation and invalid ticket state.
- **Proposed dependencies:** TASK-106
- **Scope:** Build `TicketWalletView` with QR display and brightness boost at the door.
- **Acceptance / verification to confirm:** An authorized user can display the correct ticket QR; brightness is restored after leaving and revoked or inaccessible tickets are not shown as valid.
- **Implementation steps (proposed):** Display only eligible tickets for the current account. Tie brightness boost to screen lifecycle and check offline/cached validity against the approved display policy.
- **Do not change:** No QR enumeration or a valid badge on a revoked ticket. No leaking QR content in screenshots used as evidence.
- **Review evidence (proposed):** Verify display brightness restoration, switching tickets/accounts, revoked state and recoverable errors using test QR values on a supported Apple target.

### [TASK-108] Station or shift-gated ticket validation

- **Area:** API
- **Story points:** 8
- **Sizing rationale:** Redemption must be atomic across concurrent scans and respect show, station, and shift authorization.
- **Proposed dependencies:** TASK-054, TASK-057, TASK-106
- **Scope:** Add `POST /api/v1/tickets/scan` for valid, already-used, and wrong-show results.
- **Acceptance / verification to confirm:** A permitted scanner can validate the intended show. Concurrent scans cannot redeem one ticket twice; unauthorized callers and unrelated shows are rejected without dumping QR data.
- **Implementation steps (proposed):** Resolve scanner authorization and event scope first. Define validation outcomes and atomic redemption so the same QR cannot be consumed twice. Keep audit details minimal and bounded.
- **Do not change:** No fallback that lets any caller scan or redeems a ticket for the wrong performance. No raw QR logging.
- **Review evidence (proposed):** Test simultaneous scans, valid/already-used/wrong-show results, wrong scanner scope and invalid input. Include safe rate limits from launch, not just at the later audit.

### [TASK-109] Lobby ticket scanner

- **Area:** iOS
- **Story points:** 8
- **Sizing rationale:** Camera permission, scanner lifecycle, duplicate suppression, and distinct server outcomes need device testing.
- **Proposed dependencies:** TASK-108
- **Scope:** Build `TicketScannerView` using `AVCaptureSession` for QR scanning.
- **Acceptance / verification to confirm:** Use approved test tickets and device/simulator capabilities to verify camera denial, repeated scans, and valid/already-used/wrong-show results.
- **Implementation steps (proposed):** Wire camera permission and QR detection to the scoped validation API. Bound repeat reads and map outcome feedback to server responses, including timeout and camera denied states.
- **Do not change:** No local redemption without backend confirmation. No live ticket codes in debug output or verification screenshots.
- **Review evidence (proposed):** Build on iOS and test camera denial, repeated detection and valid/wrong-show/already-used outcomes with approved synthetic tickets.

### [TASK-110] Public digital playbill contract

- **Area:** API
- **Story points:** 3
- **Sizing rationale:** One approved-public projection with exclusions for drafts and private cast content.
- **Proposed dependencies:** —
- **Scope:** Add `GET /api/v1/playbill/[productionId]` for cast bios, synopsis, sponsor cards, and organization branding.
- **Acceptance / verification to confirm:** Only approved public playbill fields are returned, including approved bios; private cast data and drafts stay out of responses.
- **Implementation steps (proposed):** Agree on the public playbill fields and publication filter. Reuse approved bios/sponsors/branding and handle events without a published playbill as an explicit state.
- **Do not change:** No private artist contact details, unapproved content or edit contracts in the read route.
- **Review evidence (proposed):** Verify public approved vs draft show cases, empty sections and tenant/production binding using synthetic data.

### [TASK-111] Digital playbill and cast bio sheet

- **Area:** iOS
- **Story points:** 3
- **Sizing rationale:** Read-only view and bio sheet over a frozen contract; verify correct branding and graceful empty states.
- **Proposed dependencies:** TASK-110
- **Scope:** Build `DigitalPlaybillView` and a cast bio sheet.
- **Acceptance / verification to confirm:** Verify the correct production and branding, approved bios, and graceful empty/unavailable states.
- **Implementation steps (proposed):** Use the published playbill response, render scope and branding, and open a selected cast bio sheet without fetching private fields.
- **Do not change:** No authoring, unpublished draft previews, or new public data exposure.
- **Review evidence (proposed):** Build on iOS and verify empty/unavailable playbills, correct production switch, bio sheet semantics and readable branding.

### [TASK-112] Staff lobby announcements

- **Area:** API
- **Story points:** 5
- **Sizing rationale:** Scoped editing and the published display projection must be validated together.
- **Proposed dependencies:** —
- **Scope:** Add staff-only `GET/PATCH /api/v1/foh/lobby/announcements` for live announcement editing.
- **Acceptance / verification to confirm:** Only authorized staff can change their lobby's announcements, with validation and tenant isolation; public displays receive only intended published content.
- **Implementation steps (proposed):** Define validation and publication state for announcements, and separate staff edit access from display projection. Preserve existing display role and production constraints.
- **Do not change:** No remote TV takeover/general display admin, or public exposure of draft staff messages.
- **Review evidence (proposed):** Test staff authorized/unauthorized edits, invalid or oversized text and same-tenant publication visibility. Check the public TV data contract for leakage.

### [TASK-113] Lobby announcement controls

- **Area:** iOS
- **Story points:** 5
- **Sizing rationale:** Editing, publication feedback, and display preview require device checks for correct lobby and failed updates.
- **Proposed dependencies:** TASK-112
- **Scope:** Build `LobbyControlView` to edit lobby TV announcements and preview display status.
- **Acceptance / verification to confirm:** Test publication, error states, and preview consistency for an authorized lobby without mutating another production's display.
- **Implementation steps (proposed):** Show the approved lobby state and editor for users with permission. Make preview and published state visibly distinct and surface conflicts or save failures.
- **Do not change:** No publish while editing a preview unless explicitly confirmed. No bypass of staff access in UI or fallback.
- **Review evidence (proposed):** Build and verify preview vs publish, stale version, wrong-production rejection and correct display status with synthetic announcements.


## Batch 8 — Staff Operations, Daily Call & Stage Tools


### [TASK-114] Bearer daily call bundle

- **Area:** API
- **Story points:** 3
- **Sizing rationale:** A bounded bearer read adapting a known daily-call reference, with date and production/role tests.
- **Proposed dependencies:** —
- **Scope:** Add `GET /api/v1/staff/daily-call?productionId=&date=` using the existing `getDailyCallBundleAction` behavior as reference.
- **Acceptance / verification to confirm:** Compare an authorized mobile response to the approved daily-call fields and deny other productions or unsupported dates/roles.
- **Implementation steps (proposed):** Compare existing daily call bundle logic to the mobile projection. Confirm date parsing, timezone and production/role scoping before reusing or wrapping the existing action.
- **Do not change:** No edit methods, unrelated attendance data, or internal action-only fields exposed to mobile.
- **Review evidence (proposed):** Fixture-test same permitted fields as existing view, empty date, invalid date and wrong production/role access.

### [TASK-115] Mobile staff event editing

- **Area:** API
- **Story points:** 8
- **Sizing rationale:** Create/edit/delete touch several state paths; deletion and audit policy are required before scope is ready.
- **Proposed dependencies:** TASK-114
- **Scope:** Add `POST/PATCH/DELETE /api/v1/staff/events` for call-board events.
- **Acceptance / verification to confirm:** Verify authorized create, edit, and delete operations, input validation, and denial across roles or productions. Confirm deletion/audit expectations before enabling it.
- **Implementation steps (proposed):** Define allowed fields and method semantics for add, edit and delete using current event models. Review concurrency, authorization, deletion/audit and shared call-board impacts.
- **Do not change:** No cross-production event management, bulk deletes or quiet removal of audit evidence.
- **Review evidence (proposed):** Exercise successful changes plus malformed dates, conflicting updates and denial across scoped roles. Verify delete changes only the intended event and approved linked state.

### [TASK-116] Edit event conflict policy

- **Area:** API
- **Story points:** 3
- **Sizing rationale:** One scoped write over two flags with focused validation and read-back verification.
- **Proposed dependencies:** TASK-115
- **Scope:** Add `PATCH /api/v1/staff/events/[id]/conflict-policy` to toggle `conflictAllowed` and `isRequired`.
- **Acceptance / verification to confirm:** Only authorized staff can update an event; verify valid flag combinations and that updated conflict policy is reflected in the read contract.
- **Implementation steps (proposed):** Review valid combinations of `conflictAllowed` and `isRequired` and the role allowed to change them. Map writes to the same event the read endpoints expose.
- **Do not change:** No dropping required status without authorized action, or rewriting past conflict decisions unless separately scoped.
- **Review evidence (proposed):** Verify role and production access, legal flags, stale changes and consistency with conflict reads after update.

### [TASK-117] Staff daily call and event editor

- **Area:** iOS
- **Story points:** 8
- **Sizing rationale:** The daily-call view and editor join several mutations and permission states; stale/failure handling needs Apple checks.
- **Proposed dependencies:** TASK-114, TASK-115, TASK-116
- **Scope:** Build `StaffDailyCallView` and `EditEventSheet`, including conflict lock toggles.
- **Acceptance / verification to confirm:** Test authorized edits and updated list state, including conflicts and failed requests; users without write access must not perform edits.
- **Implementation steps (proposed):** Bind daily-call state to production/date and wire only approved event actions, with conflict-policy toggles separate from broad destructive controls.
- **Do not change:** No UI guarantee for unauthorized edits or successful deletes that were not acknowledged.
- **Review evidence (proposed):** Build on iOS and exercise create/edit/delete and flag changes, permission denial, stale record and network failure using test productions.

### [TASK-118] Attendance summary and CSV access

- **Area:** API
- **Story points:** 5
- **Sizing rationale:** A summary plus authorized CSV export requires field review, link expiry, and spreadsheet-safe output tests.
- **Proposed dependencies:** —
- **Scope:** Add `GET /api/v1/staff/attendance/summary` and a CSV export link generator.
- **Acceptance / verification to confirm:** Exports are authorized, limited to the requested production and approved fields, and protected against spreadsheet formula injection. No permanent public link.
- **Implementation steps (proposed):** Define report scope, permitted fields and short-lived export-link authorization. Apply the same scoping to export as to summary and neutralize spreadsheet formula prefix injection.
- **Do not change:** No full personal-data dump or public permanent export link. No real roster export in test artifacts.
- **Review evidence (proposed):** Verify wrong-role/tenant denial, expired URL and a sentinel payload that would be interpreted as a formula without neutralization; check header allowlist.

### [TASK-119] Staff live-state read and update

- **Area:** API
- **Story points:** 8
- **Sizing rationale:** Several staff-controlled live fields change together; conflicting edits, timer validity, and production scope raise review cost.
- **Proposed dependencies:** —
- **Scope:** Add `GET/PATCH /api/v1/staff/live-state` for current scene, on-deck scene, stage clock, and callouts.
- **Acceptance / verification to confirm:** Validate role/production scope, scene and timer data, and behavior under conflicting updates.
- **Implementation steps (proposed):** Define validated scene identifiers and timer/callout bounds. Make update semantics and stale-state handling explicit for one production, with an auditable staff write path.
- **Do not change:** No display credential escalation, unrelated scene editing or cross-production writes.
- **Review evidence (proposed):** Test roles, invalid timers/scenes, conflicting writers and error responses; ensure readback and downstream intended display state agree.

### [TASK-120] Stage caller remote

- **Area:** iOS
- **Story points:** 8
- **Sizing rationale:** Live controls must not report incorrect cues after repeats, conflicts, or failed updates; prove this on device.
- **Proposed dependencies:** TASK-119
- **Scope:** Build `StageCallerRemoteView` with large scene advance controls, countdown clock, and urgent Green Room callout.
- **Acceptance / verification to confirm:** Verify updates land in the right production and duplicate taps or failed requests do not produce false stage cues.
- **Implementation steps (proposed):** Design scene advance and countdown controls around confirmed backend state; handle refresh, repeat taps and sending the urgent callout deliberately.
- **Do not change:** No implicit actuation on reconnect and no automatic callouts when a network request fails.
- **Review evidence (proposed):** On an approved target exercise stale display, duplicate taps, invalid scope and error feedback against synthetic scene data. Confirm visual countdown accuracy in agreed cases.

### [TASK-121] Staff conflict review

- **Area:** API
- **Story points:** 5
- **Sizing rationale:** Queue visibility and the recorded review decision share role/production rules and stale-state handling.
- **Proposed dependencies:** —
- **Scope:** Add `GET /api/v1/staff/conflicts/queue` and `POST /api/v1/staff/conflicts/[id]/review` for decisions and notes.
- **Acceptance / verification to confirm:** Only authorized reviewers can approve or note conflicts in their production, with a traceable decision and no unrelated records returned.
- **Implementation steps (proposed):** Define reviewer roles, queue filtering and approved decision/note fields. Bind decisions to current conflict version and persist a review record where the existing model supports it.
- **Do not change:** No cross-role/production review or bulk approval. Do not expose sensitive note text to unintended recipients.
- **Review evidence (proposed):** Test approved action, note only, already decided/stale item, invalid note and unauthorized role. Use synthetic conflict records for screenshots/tests.

### [TASK-122] Stage manager conflict queue

- **Area:** iOS
- **Story points:** 5
- **Sizing rationale:** Read queue plus approve/note interactions need focused checks for stale entries and failed requests.
- **Proposed dependencies:** TASK-121
- **Scope:** Build `ConflictReviewQueueView`.
- **Acceptance / verification to confirm:** Test approve and note actions, stale items, and failed requests; verify queue updates reflect confirmed server decisions.
- **Implementation steps (proposed):** Render queue kinds and per-item actions with loading, chosen note or approve controls, and an updated result after confirmed save.
- **Do not change:** No inferred approval on dismiss or failed save. No background mass review.
- **Review evidence (proposed):** Build and test stale item, network failure, note-only result and unauthorized access. Compare queue against backend state after refresh.

### [TASK-123] Script revision history

- **Area:** API
- **Story points:** 5
- **Sizing rationale:** Even a read-only revision list needs a safe summary boundary that does not disclose protected script content.
- **Proposed dependencies:** —
- **Scope:** Add `GET /api/v1/scripts/[productionId]/revisions` for revision list and diff summaries.
- **Acceptance / verification to confirm:** The route enforces script access and returns limited revision summaries without leaking protected script material to unauthorized roles.
- **Implementation steps (proposed):** Define revision IDs, ordering and summarized changes. Confirm authorized script access and what is safe to disclose in a summary before assembling the response.
- **Do not change:** No full protected text or previous restricted revisions in a diff summary. No edit capability.
- **Review evidence (proposed):** Use synthetic revision sequences with missing/bad IDs, wrong production/role denial and correct order/minimum fields.

### [TASK-124] Licensed practice-audio URL

- **Area:** API
- **Story points:** 5
- **Sizing rationale:** License checks and short-lived audio URL handling need authorization, expiry, and safe logging evidence.
- **Proposed dependencies:** —
- **Scope:** Add license-gated `GET /api/v1/scripts/[productionId]/audio-url` for approved tracks.
- **Acceptance / verification to confirm:** Issue only authorized, short-lived URLs and reject expired or missing licenses. Do not log signed URLs or return unrelated tracks.
- **Implementation steps (proposed):** Confirm the authoritative license and selected track, then issue only a narrowly scoped signed URL with documented expiry. Define denial and refresh behavior without caching access past expiry.
- **Do not change:** No public redistributing URL, live track download in tests, or exposing signed tokens in logs.
- **Review evidence (proposed):** Use stubbed signing to test licensed, unlicensed, expired rights and wrong production. Verify URLs target only the authorized track.

### [TASK-125] Script revisions and practice audio

- **Area:** iOS
- **Story points:** 8
- **Sizing rationale:** Two native surfaces plus audio lifecycle and revocation/cache behavior require device-level verification.
- **Proposed dependencies:** TASK-050, TASK-123, TASK-124
- **Scope:** Build `ScriptRevisionsView` and an inline practice-audio player in `PracticeCompanionView`.
- **Acceptance / verification to confirm:** Verify revision display, authorized playback, expired links, and no playback or cached exposure after access is revoked.
- **Implementation steps (proposed):** Use revision contract for list/summary, request practice playback authorization on demand and handle expired links. Avoid exposing cached playback after loss of rights.
- **Do not change:** No unauthorized offline retention or audio authoring/editor.
- **Review evidence (proposed):** Build on iOS and verify empty or unauthorized revisions, playback success with synthetic audio, expiry and sign-out/revocation behavior.

### [TASK-126] Staff committee tasks

- **Area:** API
- **Story points:** 5
- **Sizing rationale:** Two staff routes, committee scope, and budget-field minimization need targeted integration tests.
- **Proposed dependencies:** —
- **Scope:** Add `GET /api/v1/staff/committees` and `POST /api/v1/staff/committees/[id]/tasks`.
- **Acceptance / verification to confirm:** Test committee/role scoping, task creation, allowed budget fields, and denial of unrelated committee data.
- **Implementation steps (proposed):** Map committee roles to readable budget/task fields and define creation on the approved committee. Identify existing check-off writes separately if they are not included by this create route.
- **Do not change:** No unrestricted budget disclosure, accounting changes or implied new check-off endpoint.
- **Review evidence (proposed):** Test chair/co-chair permissions, unauthorized access, valid/invalid task creation and response field allowlist with synthetic records.

### [TASK-127] Committee task and budget view

- **Area:** iOS
- **Story points:** 8
- **Sizing rationale:** Several scoped UI states plus an unresolved check-off contract; re-size read-only delivery separately if writes are deferred.
- **Proposed dependencies:** TASK-126
- **Scope:** Build `CommitteesView` for chair/co-chair budget snapshot and task check-offs.
- **Acceptance / verification to confirm:** Show only authorized committee data and reflect confirmed task updates. Confirm the write contract for check-offs if TASK-126 implements creation only.
- **Implementation steps (proposed):** Show committee-specific tasks and permissible budget data. Use a reviewed check-off contract if it exists; otherwise expose read-only behavior and record the missing write decision.
- **Do not change:** Do not silently invent a toggle endpoint or persist check-offs to another committee. No budgeting or approval workflow expansion.
- **Review evidence (proposed):** Build and verify correct role visibility and stale/failed task actions. If writes are not approved, verify the UI is clearly read-only rather than claiming persistence.


## Batch 9 — Selective Blocking, Education, Worship & Rentals


### [TASK-128] Read-only blocking beats

- **Area:** API
- **Story points:** 5
- **Sizing rationale:** Normalize ordered positions/facing and scope notes consistently across fixtures; no editing is included.
- **Proposed dependencies:** —
- **Scope:** Add `GET /api/v1/blocking/[productionId]/beats` for normalized positions, facing, and notes per beat.
- **Acceptance / verification to confirm:** Return ordered, normalized beats only to authorized viewers; no editing or disclosure of unrelated rehearsal notes.
- **Implementation steps (proposed):** Normalize current beat order, coordinate system, character facing and permitted notes into an authorized read contract. Define missing positions/unavailable beat behavior.
- **Do not change:** No blocking changes, actor movement writes or disclosure of private notes to unauthorized roles.
- **Review evidence (proposed):** Use synthetic beat fixtures for order/normalization and empty poses; prove unrelated productions cannot query another show’s stage data.

### [TASK-129] Top-down blocking playback

- **Area:** iOS
- **Story points:** 8
- **Sizing rationale:** Coordinate rendering, playback, and synchronization with script lines need supported Apple-target checks.
- **Proposed dependencies:** TASK-128
- **Scope:** Build read-only iOS/iPadOS `BlockingViewer2D` with script-line synchronization.
- **Acceptance / verification to confirm:** Verify position/facing rendering, timeline navigation, and script-line sync on an approved fixture without write controls.
- **Implementation steps (proposed):** Map normalized beat/position/facing into a top-down read-only viewer. Use an explicit script line–beat mapping and specify handling for missing sync links.
- **Do not change:** No drag-to-edit, release controls, or authoring. Preserve existing web-only editing.
- **Review evidence (proposed):** Build on iOS/iPadOS and exercise scrub, facing rendering and missing mapping fallback. Verify viewer does not issue edit requests.

### [TASK-130] Blocking cue timeline

- **Area:** API
- **Story points:** 3
- **Sizing rationale:** A narrow read tied to the established beat contract, with ordering and missing-beat behavior to verify.
- **Proposed dependencies:** TASK-128
- **Scope:** Add `GET /api/v1/blocking/[productionId]/cues` synchronized to beats.
- **Acceptance / verification to confirm:** Cue order and identifiers align to the authorized beat contract; missing or deleted beats have defined behavior.
- **Implementation steps (proposed):** Define cue ordering and identifiers tied to existing beat timeline. Specify how cues attached to absent or deleted beats are handled in authorized reads.
- **Do not change:** No cue edits or lighting-control commands; no leakage of cues from other productions.
- **Review evidence (proposed):** Use synthetic mixed cue sequences to verify ordering, unknown beat handling and scoped denial.

### [TASK-131] Large-format cue monitor

- **Area:** tvOS+iPadOS
- **Story points:** 5
- **Sizing rationale:** One read-only monitor across two Apple targets; disconnected states and distance readability drive validation.
- **Proposed dependencies:** TASK-130
- **Scope:** Build `CueMonitorView` for upcoming blocking/lighting cues on tvOS/iPadOS.
- **Acceptance / verification to confirm:** On supported Apple targets, verify next/active cues, disconnected state, and readable large-format display without editing controls.
- **Implementation steps (proposed):** Visualize active/next cues with predictable large-format/high-contrast layout for tvOS/iPadOS. Define empty, stale and disconnected displays without implying a command was sent.
- **Do not change:** No stage control writes or edits; mute any unrelated data on the monitor.
- **Review evidence (proposed):** Build and review on applicable targets, including synchronized cue order, reachability/focus, disconnected recovery and readability at the intended distance.

### [TASK-132] Class catalog and enrollment

- **Area:** API
- **Story points:** 8
- **Sizing rationale:** Catalog disclosure and enrollment eligibility differ; capacity and duplicate submissions require transactional checks.
- **Proposed dependencies:** —
- **Scope:** Add `GET /api/v1/education/classes` and `POST /api/v1/education/enroll` for catalog/enrollment.
- **Acceptance / verification to confirm:** Only intended catalog fields are public. Enrollment checks caller eligibility, capacity, and duplicate requests with synthetic data.
- **Implementation steps (proposed):** Define public catalog projection, enrollment eligibility and capacity/concurrency rules. Confirm account requirements before writing enrollment and preserve existing class policies.
- **Do not change:** No private class rosters, billing or duplicate enrollment on retries. No auto-enrollment without an explicit user action.
- **Review evidence (proposed):** Use disposable enrollment fixtures to verify full classes, simultaneous enrollment, repeats, unauthorized accounts and correct public metadata.

### [TASK-133] Class catalog and enrollment confirmation

- **Area:** iOS
- **Story points:** 5
- **Sizing rationale:** Catalog and enrollment confirmation need device verification for capacity conflicts and failed submissions.
- **Proposed dependencies:** TASK-132
- **Scope:** Build `ClassesCatalogView` and an enrollment confirmation sheet.
- **Acceptance / verification to confirm:** Verify catalog states, explicit confirmation, and no false success on capacity or enrollment errors.
- **Implementation steps (proposed):** Render the catalog and enrollment eligibility, require explicit confirmation, then show result based on the server response. Refresh capacity when an attempt fails as full.
- **Do not change:** No success on timeout or local state alone; no payment or staff roster views.
- **Review evidence (proposed):** Build on iOS and simulate empty catalog, sign-in requirement, full class, duplicate attempt and confirmed enrollment.

### [TASK-134] Teacher attendance endpoints

- **Area:** API
- **Story points:** 5
- **Sizing rationale:** Teacher-assignment scope, roster reads, and repeat-safe attendance writes need integration fixtures.
- **Proposed dependencies:** —
- **Scope:** Add `GET` and `POST /api/v1/education/attendance` for mobile roll call.
- **Acceptance / verification to confirm:** An assigned teacher can read and mark only their class's roster; updates are validated and repeated submissions handled safely.
- **Implementation steps (proposed):** Tie mobile roll call scope to the assigned teacher and specific class/session. Define allowed attendance statuses and write replay/collision behavior.
- **Do not change:** No other classes’ rosters or arbitrary student record edits. No production student data for tests.
- **Review evidence (proposed):** Test authorized/unauthorized reads and writes, repeated input and a class session mismatch using synthetic roster fixtures.

### [TASK-135] Teacher roll call

- **Area:** iOS
- **Story points:** 5
- **Sizing rationale:** Roll-call confirmation, failure recovery, and assigned-class isolation need native checks with a stable contract.
- **Proposed dependencies:** TASK-134
- **Scope:** Build `TeacherRollCallView` for academy classes.
- **Acceptance / verification to confirm:** An authorized teacher can mark and confirm attendance, recover from failures, and see only assigned classes.
- **Implementation steps (proposed):** Show assigned classes and allow confirmed attendance updates. Refresh when membership or authorization changes and distinguish failed writes from recorded presence.
- **Do not change:** No broad report export, enrollment changes or check marks shown as saved without acknowledgement.
- **Review evidence (proposed):** Build and exercise unloaded roster, duplicate tap, unauthorized class and retry after network failure with synthetic data.

### [TASK-136] Read-only worship service plans

- **Area:** API
- **Story points:** 3
- **Sizing rationale:** A read-only plan projection with clear exclusions for restricted material and no authoring.
- **Proposed dependencies:** —
- **Scope:** Add `GET /api/v1/present/plans` for service plans and song order for booth/band use.
- **Acceptance / verification to confirm:** The response exposes the authorized plan and cue order without adding authoring or returning restricted song material.
- **Implementation steps (proposed):** Choose a read-only service projection for authorized booth/band roles. Preserve plan ordering and only approved worship/song information, including usage restrictions.
- **Do not change:** No authoring, restricted lyric/media distribution, or unrelated staff data.
- **Review evidence (proposed):** Verify order, empty/unpublished state and authorization against synthetic plans; assert restricted material isn’t included.

### [TASK-137] Read-only service plan reader

- **Area:** iOS
- **Story points:** 3
- **Sizing rationale:** A read-only native reader with cue ordering, approved summary, and accessibility/empty-state checks.
- **Proposed dependencies:** TASK-136
- **Scope:** Build `ServicePlanReaderView` for cues and a Christian Copyright Licensing International (CCLI) summary; authoring remains on web.
- **Acceptance / verification to confirm:** The intended users can read the cue order and approved licensing summary; edit operations are absent.
- **Implementation steps (proposed):** Render the approved cue order and CCLI summary in a viewer with readable empty/offline states. Use only fields and text authorized for mobile display.
- **Do not change:** No editing, new entitlement to lyrics/media, or change to web authoring.
- **Review evidence (proposed):** Build on iOS and check cue ordering, permission denial, empty plan and correct approved licensing summary with fixtures.

### [TASK-138] Read rental pickup/return orders

- **Area:** API
- **Story points:** 3
- **Sizing rationale:** A scoped read-only checklist; verify warehouse role and minimum returned fields.
- **Proposed dependencies:** —
- **Scope:** Add `GET /api/v1/rentals/orders` for warehouse staff to read the pickup/return checklist.
- **Acceptance / verification to confirm:** Only authorized warehouse staff can retrieve scoped orders and minimum checklist data; billing and CRM fields remain excluded.
- **Implementation steps (proposed):** Define a read-only order and checklist projection for authorized warehouse staff. Use stable identifiers and view-only status; keep pickup/return date handling consistent with existing rental operations.
- **Do not change:** No status-write path, billing or customer-management fields. No implied write support for TASK-139.
- **Review evidence (proposed):** Use synthetic orders to demonstrate authorized reads, incorrect warehouse role or unrelated tenant denial, and exact limited response fields.

### [TASK-139] Rental pickup and return checklist

- **Area:** iOS
- **Story points:** 8
- **Sizing rationale:** An unresolved write contract plus confirmed checklist state make this larger than a reader; re-size any read-only interim slice.
- **Proposed dependencies:** TASK-138
- **Scope:** Build `RentalChecklistView` to mark items pulled or returned while leaving billing and customer relationship management on web.
- **Acceptance / verification to confirm:** Display the authorized checklist and confirm the write contract before enabling check-offs. TASK-138 is read-only; do not silently invent a write endpoint or claim server persistence.
- **Implementation steps (proposed):** Use the released orders read contract. Before enabling pulled/returned updates, get a reviewed server write contract defining actor, item eligibility, persistence, audit and conflict handling; otherwise deliver a clearly read-only interim view.
- **Do not change:** No invented undocumented endpoint, apparent persisted local checkmarks, or inclusion of bills/CRM.
- **Review evidence (proposed):** Test viewing and empty/access-denied states now. If writes are approved, verify idempotent acknowledgment, stale/ineligible items and retry; record which acceptance path was selected.


## Batch 10 — Platform, Security, Testing & Release Hardening


### [TASK-140] List and switch authorized workspaces

- **Area:** API
- **Story points:** 8
- **Sizing rationale:** Tenant switching touches entitlement, token issuance, and role isolation; prove it cannot carry context across workspaces.
- **Proposed dependencies:** —
- **Scope:** Add `GET /api/v1/auth/workspaces` and `POST /api/v1/auth/switch-tenant` for multi-organization users.
- **Acceptance / verification to confirm:** Only entitled workspaces appear. Switching validates membership and issues only the target tenant context, without carrying roles or credentials from the previous tenant.
- **Implementation steps (proposed):** List only active eligible memberships. Bind switch authorization to the intended tenant, derive its role independently and define refreshed credential/session behavior without transferring old-tenant permissions.
- **Do not change:** No membership provisioning during switch or accepting arbitrary tenant identifiers. No raw tokens in logs or fixtures.
- **Review evidence (proposed):** Using synthetic accounts, verify allowed list/switch, suspended/wrong tenant denial and rejected old-tenant scope or role carryover.

### [TASK-141] Workspace switcher and cache isolation

- **Area:** iOS
- **Story points:** 8
- **Sizing rationale:** A switcher must coordinate sessions, caches, queued edits, and late responses across account changes.
- **Proposed dependencies:** TASK-140
- **Scope:** Build `WorkspaceSwitcherView` and clear tenant-scoped caches on switch.
- **Acceptance / verification to confirm:** Use synthetic multi-tenant accounts to verify the old workspace's cached items, queued edits, and visible state cannot bleed into the new workspace.
- **Implementation steps (proposed):** Use the scoped workspace list and switch result, then define when in-memory models, caches, background operations and queued offline writes are cleared or segregated.
- **Do not change:** No carrying old-account records or queued requests into new-tenant context; don’t make a second independent authorization decision in the UI.
- **Review evidence (proposed):** Build on iOS and simulate rapid and failed switches, offline state and background responses from the old tenant. Confirm no data bleed after change.

### [TASK-142] List sessions and sign out remotely

- **Area:** API
- **Story points:** 8
- **Sizing rationale:** Session visibility and broad revocation require a precise caller scope and follow-up token/refresh tests.
- **Proposed dependencies:** —
- **Scope:** Add `GET /api/v1/auth/sessions` and `POST /api/v1/auth/revoke-all` for remote sign-out across devices.
- **Acceptance / verification to confirm:** Return minimal session metadata only to the owning account; verify the intended revocation scope and subsequent token/refresh behavior without exposing secrets.
- **Implementation steps (proposed):** Design minimal session metadata, ownership checks and explicitly decide whether the caller’s current session is included in revoke-all. Use the established revocation storage and verify downstream token/refresh behavior.
- **Do not change:** No listing secrets or revoking another account’s sessions without an approved role. No actual production session operations in tests.
- **Review evidence (proposed):** Stub several synthetic sessions and verify only the intended owner and scope are revoked, with safe repeat behavior and unusable revoked refresh credentials.

### [TASK-143] Recover from offline sync conflicts

- **Area:** Core+iOS
- **Story points:** 13
- **Sizing rationale:** Separate offline state/conflict handling, native retry/discard UI, and cross-account and replay regression checks.
- **Proposed dependencies:** TASK-048, TASK-050
- **Scope:** Add conflict-resolution handling in `OfflineStore` and iOS `SyncQueueView` for inspecting, retrying, and discarding failed queued edits.
- **Acceptance / verification to confirm:** Test conflict visibility, explicit retry/discard, correct tenant/account isolation, and no duplicate or silent overwriting of server updates.
- **Implementation steps (proposed):** Represent queued edits by status, scope and stable retry identity. Surface server conflicts instead of overwriting; define discard and retry confirmation and how the queue behaves on sign-out or tenant change.
- **Do not change:** No blind background retries that override failed conflict resolution, no silent merge or disclosure of old-account queued content.
- **Review evidence (proposed):** Run package state-transition tests; on an iOS target verify inspect/retry/discard, concurrent update failure and idempotent successful retry using synthetic fixtures.
- **Read-only starting point:** Discovery lead: the existing `OfflineStore.swift` and `OfflineStoreTests.swift` provide queue/storage references; `SyncQueueView` did not match in the scan.

### [TASK-144] Background schedule and mailbox refresh

- **Area:** iOS
- **Story points:** 5
- **Sizing rationale:** Background registration and cache behavior require cancellation, sign-out, and best-effort checks on Apple.
- **Proposed dependencies:** TASK-050
- **Scope:** Add `BGAppRefreshTask` scheduling for low-battery-aware schedule/mailbox cache warmups.
- **Acceptance / verification to confirm:** On a supported Apple target, verify registration and best-effort refresh without assuming iOS guarantees a background schedule; respect account and energy constraints.
- **Implementation steps (proposed):** Review the app’s task-registration and scheduling policy. Add the minimum schedule/mailbox cache refresh under platform and energy constraints; handle cancellation and sign-out while a job is pending.
- **Do not change:** No assumption that background times are guaranteed. No broad synchronization or fetching data after logout.
- **Review evidence (proposed):** Build on an approved target and exercise task registration, simulated execution, cancellation and cache expiry; record actual behavior without claiming guaranteed refresh timing.

### [TASK-145] Core tab accessibility audit

- **Area:** iOS
- **Story points:** 8
- **Sizing rationale:** The audit spans multiple tabs and assistive settings; size remediation separately if defects are widespread.
- **Proposed dependencies:** —
- **Scope:** Audit and remediate Dynamic Type, VoiceOver labels, and high contrast across iOS core tabs.
- **Acceptance / verification to confirm:** Record an agreed matrix of tabs and accessibility checks; verify critical paths with assistive settings and split remediation if broader than one reviewable change.
- **Implementation steps (proposed):** Inventory core tabs and rank blockers affecting primary actions. Review Dynamic Type scaling, VoiceOver labels/order, contrast and non-color-only error cues. Track each remaining defect as a named remediation item.
- **Do not change:** No sweeping rebrand or claiming full compliance from a visual-only check. Split widespread fixes rather than touching unrelated screens.
- **Review evidence (proposed):** Use a tab-by-setting acceptance matrix and record checks on an approved iOS target, including high text size and VoiceOver for critical tasks.

### [TASK-146] TV focus and distance readability

- **Area:** tvOS
- **Story points:** 5
- **Sizing rationale:** Several tvOS surfaces need real focus, navigation, and distance-readability review, not only static checks.
- **Proposed dependencies:** TASK-131
- **Scope:** Audit focus navigation and 10-foot contrast on `PairingView`, `GreenRoomView`, and `CueMonitorView`.
- **Acceptance / verification to confirm:** Review on tvOS for visible focus, predictable directional navigation, and readable text/controls at intended viewing distance.
- **Implementation steps (proposed):** Audit directional focus, restored focus after returning and visual contrast on Pairing, Green Room and Cue Monitor. Document test conditions for viewing distance and obvious focus states.
- **Do not change:** No app feature redesign, cue commands or changing role permissions.
- **Review evidence (proposed):** On tvOS, step through the expected remote navigation path, verify no focus traps, and review contrast/readability at the intended viewing distance.

### [TASK-147] Cross-route write rate-limit hardening

- **Area:** API
- **Story points:** 8
- **Sizing rationale:** Cross-route hardening needs a route inventory and deterministic quota/isolation tests; split by route family if needed.
- **Proposed dependencies:** TASK-055, TASK-057, TASK-060, TASK-103, TASK-108
- **Scope:** Review server-side rate limits for newly added `/api/v1/*` writes, including stations, shifts, check-in, and tickets.
- **Acceptance / verification to confirm:** Inventory endpoints, verify route-specific tests and sensible rate-limit responses, and prevent one tenant from exhausting another's budget. Initial builds still need baseline abuse controls.
- **Implementation steps (proposed):** Inventory write routes and compare their initial rate controls against agreed per-route and per-tenant policy. Fix gaps in consistent response semantics, visibility and isolation using the established limiter.
- **Do not change:** No invention of unreviewed thresholds or weakening of app authorization. Base protections are required in each earlier route, not postponed to this audit.
- **Review evidence (proposed):** Exercise configured boundary, reset windows and separate tenant budgets with deterministic time/fixtures. Record covered routes and any exceptions for owner review.

### [TASK-148] Batch 3–9 integration and contract coverage

- **Area:** Core+QA
- **Story points:** 13
- **Sizing rationale:** Coverage spans seven backlog batches; stabilize the fixture inventory and split by contract family before starting.
- **Proposed dependencies:** —
- **Scope:** Add automated OpenBackstageCore integration/contract coverage for every approved Batch 3–9 fixture.
- **Acceptance / verification to confirm:** Map each agreed fixture to a passing test or explicit gap; use synthetic/offline fixtures where possible. Intake after the fixture inventory for Batches 3–9 stabilizes.
- **Implementation steps (proposed):** Build a checked inventory of approved fixtures for Batches 3–9 and map each to package decode/request assertion cases. Preserve repo-relative fixture layout and isolate external calls with the existing test harness.
- **Do not change:** No live integration credentials, production network calls, or claiming coverage for missing fixtures.
- **Review evidence (proposed):** Run the complete package suite at a pinned commit with all approved fixtures available; record pass and agreed exceptions explicitly by fixture/route.
- **Read-only starting point:** Discovery lead: `docs/api-contracts/` and `ContractDecodingTests.swift`. Preserve the fixture layout when using a read-only package container.

### [TASK-149] iOS XCUITest smoke suite

- **Area:** iOS+QA
- **Story points:** 8
- **Sizing rationale:** One repeatable XCUITest harness and several core flows need isolated fixtures; a family-only smoke subset is smaller.
- **Proposed dependencies:** TASK-050, TASK-063, TASK-064
- **Scope:** Add XCUITest coverage for Sign In, Family Hub, Duty Mode accept/drop, single-tap check-in, and the Offline banner.
- **Acceptance / verification to confirm:** Run on an approved Mac test target with isolated accounts/fixtures; demonstrate repeatable pass/failure reporting without using real student or staff records.
- **Implementation steps (proposed):** Define a repeatable XCUITest fixture setup for Sign In, Family Hub, duty-mode accept/drop, single-tap check-in and offline banner. Ensure setup and resets do not depend on real accounts or data.
- **Do not change:** No unattended testing against production, new release signing paths, or broad UI refactoring to satisfy tests.
- **Review evidence (proposed):** Run on approved Apple targets. Report per-flow results and reproduce any flaky or gated scenario rather than counting skipped checks as passes.

### [TASK-150] Privacy-minimized API observability

- **Area:** Platform
- **Story points:** 8
- **Sizing rationale:** Cross-cutting logs require an allowlist, leakage tests, and a retention/access decision; no production rollout assumed.
- **Proposed dependencies:** —
- **Scope:** Add structured error and latency logging for `/api/v1/*` with no personal data, credentials, signed URLs, or request bodies in logs.
- **Acceptance / verification to confirm:** Test an explicit allowlist of log fields and redaction with sentinel data. Review retention/access and report leakage tests rather than claiming absolute proof of zero leakage.
- **Implementation steps (proposed):** Define an allowlist of structured route, status/error class, timing and approved correlation metadata. Set retention/access with the owner and strip payloads, secrets, credential-bearing URLs and personal data by construction.
- **Do not change:** No raw request/response capture, secret values or real personal data in logging tests. No absolute assurance from a spot check.
- **Review evidence (proposed):** Use synthetic canaries in headers, query, queue and error payloads to test nonappearance in configured logs, including failure paths. Document remaining gaps and ownership.

### [TASK-151] App Store and TestFlight cutover checklist

- **Area:** Release
- **Story points:** 5
- **Sizing rationale:** This is a checklist and review, not the cutover itself; signing, validation, approvals, and rollback must be reconciled.
- **Proposed dependencies:** TASK-145, TASK-146, TASK-148, TASK-149, TASK-150
- **Scope:** Draft the cutover checklist for `org.openbackstage.app`, `APNS_BUNDLE_ID`, and retirement of the legacy Capacitor `ios/` path.
- **Acceptance / verification to confirm:** Include signing and push-environment checks, tester validation, approvals, and rollback. No bundle-ID swap, distribution, secret change, or legacy deletion is authorized by this planning ticket alone.
- **Implementation steps (proposed):** Prepare a decision-ready checklist for bundle ID, push environment, provisioning, TestFlight, tester acceptance, phased switch, legacy-retirement prerequisites and rollback. Attach the exact tested build/reference to each required checkpoint when available.
- **Do not change:** Checklist only. No actual identity swap, secret edit, app upload, distribution or removal of the legacy folder without separate authorization.
- **Review evidence (proposed):** Review checklist on an approved Mac and service context with named approvers, go/no-go criteria and retained rollback options. Record distribution as pending until explicitly approved and observed.
