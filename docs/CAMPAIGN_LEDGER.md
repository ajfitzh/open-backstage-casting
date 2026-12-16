# All-A Quality Campaign Ledger

## Builder Standard Operating Procedure (SOP)
1. Claim the first task below with `Status: pending`.
2. Extract `useState`, `useMemo`, `useCallback`, `useRef`, and handlers into an adjacent `use<ComponentName>State.ts` hook.
3. Split JSX into 2–4 presentation subcomponents in an adjacent `parts/` directory; wrap heavy 3D/audio/PDF subtrees in `next/dynamic(..., { ssr: false })` where applicable.
4. Keep the entry component **under 250 LOC** and preserve 100% of existing props and named/default exports.
5. Run the task's exact **Verification** command. Fix any errors before proceeding.
6. Update the task's `Status` to `completed`, create one local Git commit using the **Commit** message (do NOT push unless explicitly instructed by the user), and **STOP IMMEDIATELY**.

---

### [TASK-002] Refactor WorshipPresenterClient (Hit List #2 — ~1,420 LOC)
- **Target File**: `app/[tenant]/(main)/(staff)/present/plan/WorshipPresenterClient.tsx`
- **Exports to Preserve**: `default function WorshipPresenterClient({ initialDashboard }: Props)`
- **Action**: Extract liturgy builder, CCLI tracking, and dual-display state into `useWorshipPresenterState.ts`; split plan editor, CCLI tracker, and preview panes into `./parts/`. Keep root `<250 LOC`.
- **Verification**: `npm run typecheck && node --import tsx --test tests/unit/worship-presenter-h1.test.ts tests/unit/worship-presenter-h2.test.ts tests/unit/worship-presenter-h3.test.ts tests/unit/worship-presenter-h4.test.ts`
- **Commit**: `refactor(present): decompose WorshipPresenterClient into hook and parts`
- **Status**: completed

### [TASK-003] Refactor ComplianceDashboard (Hit List #3 — 1,341 LOC)
- **Target File**: `app/components/ComplianceDashboard.tsx`
- **Exports to Preserve**: `export interface AdultVolunteerClearance`, `export interface Student`, and `default function ComplianceDashboard`
- **Action**: Move types to `complianceTypes.ts` (re-exporting `AdultVolunteerClearance` and `Student` from `ComplianceDashboard.tsx`), extract filter/modal state to `useComplianceDashboardState.ts`, and split tables/modals into `./parts/`. Keep root `<250 LOC`.
- **Verification**: `npm run typecheck && node --import tsx --test tests/unit/committee-compliance-budgets.test.ts`
- **Commit**: `refactor(compliance): decompose ComplianceDashboard into hook and parts`
- **Status**: completed
- **Verification Evidence**: `npm run typecheck && node --import tsx --test tests/unit/committee-compliance-budgets.test.ts` passed (5/5 tests passing, 0 TypeScript errors, root LOC reduced from 1,341 to 239).

### [TASK-004] Refactor SeasonPlannerClient (Hit List #4 — ~1,280 LOC)
- **Target File**: `app/[tenant]/(main)/(staff)/season-planner/SeasonPlannerClient.tsx`
- **Exports to Preserve**: `default function SeasonPlannerClient`
- **Action**: Extract calendar, venue lease conflict solver, and budget state into `useSeasonPlannerState.ts`; split calendar view, conflict panel, and budget calculator into `./parts/`. Keep root `<250 LOC`.
- **Verification**: `npm run typecheck && node --import tsx --test tests/unit/season-planner.test.ts`
- **Commit**: `refactor(season-planner): decompose SeasonPlannerClient into hook and parts`
- **Status**: done
- **Ralph Evidence**: implementation `7262ae86a6637c98afad68fdf0612d3c7cd1b61d`; 2 ledger verification commands passed in `/workspace` at `e14999f86a35bac5821076962bf4b5ed393cf653`.

### [TASK-005] Refactor RentalCustomersClient (Hit List #5 — 1,127 LOC)
- **Target File**: `app/[tenant]/(main)/rentals/customers/RentalCustomersClient.tsx`
- **Exports to Preserve**: `default function RentalCustomersClient`
- **Action**: Extract CRM filters, billing balances, deposit state, and contract handlers into `useRentalCustomersState.ts`; split customer table, balance drawer, and contract views into `./parts/`. Keep root `<250 LOC`.
- **Verification**: `npm run typecheck && node --import tsx --test tests/unit/rental-crm.test.ts tests/unit/rental-billing.test.ts tests/unit/rental-orders.test.ts`
- **Commit**: `refactor(rentals): decompose RentalCustomersClient into hook and parts`
- **Status**: done
- **Ralph Evidence**: implementation `4c6792ca2977c48d1d0a6efc5c74f295e83d76c0`; 2 ledger verification commands passed in `/workspace` at `7262ae86a6637c98afad68fdf0612d3c7cd1b61d`.

### [TASK-006] Refactor BlockingStage2D (Hit List #6 — 1,025 LOC)
- **Target File**: `app/[tenant]/(main)/production/[id]/blocking/BlockingStage2D.tsx`
- **Exports to Preserve**: `default function BlockingStage2D`
- **Action**: Extract SVG performer drag math and keyframe interpolation state into `useBlockingStage2DState.ts`; split stage SVG canvas, performer nodes, and toolbar overlays into `./parts/`. Keep root `<250 LOC`.
- **Verification**: `npm run typecheck && node --import tsx --test tests/unit/blocking-math.test.ts tests/unit/blocking-script.test.ts tests/unit/blocking-export.test.ts`
- **Commit**: `refactor(blocking): decompose BlockingStage2D into hook and parts`
- **Status**: done
- **Ralph Evidence**: implementation `87a9c7001a0a3b7b7c7deecf176df6e5b5e479fb`; 2 ledger verification commands passed in `/workspace` at `d6c6ac6d7078ef319ae71ce6c4c74085e8a08509`.

### [TASK-007] Keep incoming travel facing at beat boundaries during playback
- **Status**: done
- **Ralph Evidence**: implementation `226f7dfb538805eb7a3ece5aff67a839b5cd22c4`; 2 ledger verification commands passed in `/workspace` at `226f7dfb538805eb7a3ece5aff67a839b5cd22c4`. Operator confirmed applicable manual acceptance checks.
- **Ralph Scope**: `app/[tenant]/(main)/production/[id]/blocking/blocking-math.ts`, `app/[tenant]/(main)/production/[id]/blocking/hooks/useBlockingDerivedSceneState.ts`
- **Action**: Add an optional fourth `fromFacingHints` parameter to `interpolateBlockingFrame`. In both the prev-and-next and exit branches, prefer explicit previous facing, then a normalized hint, then the existing zero fallback. Preserve all existing exports and identical behavior for three-argument calls.
  Add the pure exported `resolveIncomingFacingHints(beats, beatIndex)` helper. For an actor with no explicit facing on the current beat, use `computeFacingAngleDeg` from the prior position only if that actor exists in both beats and moved at least 0.018 normalized units. Omit other actors. Pass the hints into the `interpolatedBeatFrame` memo using `timelineSample.beatIndex`.
- **Acceptance Criteria**: Only the two scoped files change. Existing tests pass unchanged. In the She Stoops demo, an actor who crossed into a beat and has no explicit facing keeps the incoming heading at the start of the next transition in both 2D and 3D. Paused facing on that beat matches the first playback frame.
- **Verification**: `npm run typecheck && node --import tsx --test tests/unit/blocking-math.test.ts tests/unit/blocking-script.test.ts tests/unit/blocking-export.test.ts tests/unit/choreo-motion-d4.test.ts`
- **Commit**: `fix(blocking): keep incoming travel facing at beat boundaries during playback`

### [TASK-010] Stop beat audio on script navigation and resume from the playhead
- **Status**: done
- **Ralph Evidence**: implementation `9610df5223152addd5974f1370d48a9e74dd6941`; 2 ledger verification commands passed in `/workspace` at `9610df5223152addd5974f1370d48a9e74dd6941`. Operator confirmed applicable manual acceptance checks.
- **Ralph Scope**: `app/[tenant]/(main)/production/[id]/blocking/hooks/useBlockingPlayback.ts`
- **Action**: Pause beat audio when timeline playback stops, including on script-line or cue selection. On playback start or resume, use the nonnegative offset from the active beat's timeline start rather than resetting the clip to zero. Preserve mute and seek-stop behavior. Keep effect dependencies correct without restarting audio on every playhead tick.
- **Acceptance Criteria**: With a beat that has audio, clicking a script line or cue silences it; pausing and resuming mid-beat continues from the paused offset; seeking still stops audio. Only the scoped file changes.
- **Verification**: `npm run typecheck && node --import tsx --test tests/unit/blocking-math.test.ts tests/unit/blocking-script.test.ts tests/unit/blocking-export.test.ts`
- **Commit**: `fix(blocking): stop beat audio on script navigation and resume from playhead offset`

### [TASK-012] Drive dance timing from the timeline playhead
- **Debugging brief**: Inspect the SceneTimeline type and the existing clock effect first; do not repeat a repo-wide scan. The hook already receives playheadRef, clampedPlayheadSec, and sceneTimeline, and already imports clampChoreoBpm. During timeline playback derive phase from playheadRef.current without multiplying by playback speed again. On a paused seek sync the pose and displayed count without continually resetting standalone preview. Keep all edits in the two scoped files. If a local check fails, spend one focused pass diagnosing and correcting it within scope. Stop on a real or uncertain permission blocker; do not change tools, configuration, or permissions to get around it.
- **Status**: done
- **Ralph Evidence**: implementation `9b04b13a208e63f7ec456782fdefb8629cafdaa7`; 2 ledger verification commands passed in `/workspace` at `9b04b13a208e63f7ec456782fdefb8629cafdaa7`. Operator confirmed applicable manual acceptance checks.
- **Depends On**: TASK-007, TASK-010
- **Ralph Scope**: `app/[tenant]/(main)/production/[id]/blocking/blocking-math.ts`, `app/[tenant]/(main)/production/[id]/blocking/hooks/useBlockingChoreoAndMusic.ts`
- **Action**: Add the pure exported `resolvePhraseBeatAtPlayhead` helper. Sum elapsed seconds per beat times `clampChoreoBpm(beat.bpm) / 60`, clamped to the timeline. During timeline playback, derive the mannequin phase and dance count from the playhead. Sync the paused pose on seek or scrub, without repeatedly resetting the standalone preview clock. Preserve existing math exports and the standalone preview's free-running behavior.
- **Acceptance Criteria**: The dance count and pose match the new timeline position after seeking. Pause and resume keep the count continuous. Standalone choreography still animates with the timeline paused. Only the two scoped files change.
- **Verification**: `npm run typecheck && node --import tsx --test tests/unit/choreo-motion-d4.test.ts tests/unit/blocking-math.test.ts`
- **Commit**: `fix(blocking): derive dance count from timeline playhead during playback`
