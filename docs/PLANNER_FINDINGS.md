# Planner Findings — Open Backstage Casting

**Reviewed:** branch `main` (origin/main) at commit `140740ea7b103c7aceef3e962ffaeb505a31f792` ("docs(ralph): reconcile TASK-006", committed 2026-12-16 11:11 EST).
**Review date:** 2026-12-16. **Reviewer:** Grey (planner pass only; no code, test, config or ledger changes).
**PR #29 status:** not merged. `cursor/e2e-stability-406e` (head `1ec30c4`) is 2 commits ahead of and 6 commits behind main. Main CI still runs e2e against `next dev` with 1 CI worker (`playwright.config.ts` ~L40, ~L195).

## 0. How this review was done

### Checks actually run (fresh clone, Node 24.22.3, npm 11.21.1, DATABASE_URL unset)
| Check | Result |
|---|---|
| `npm ci` | OK |
| `npm run typecheck` (`tsc --noEmit`) | **Pass**, 0 errors |
| `npm test` (all `tests/unit/*.test.ts`) | **962 pass / 0 fail / 1 skipped** (963 tests, 261 suites). The skip is a rentals test that needs a local Postgres socket. |
| `npm run lint` | **0 errors, 48 warnings** (42 `@next/next/no-img-element`, 6 `react-hooks/exhaustive-deps`; 4 of those 6 are in blocking files: `BlockingExportModal.tsx` L683/L745/L828, `BlockingScriptDrawer.tsx` L340, `hooks/useBlockingChoreoAndMusic.ts` L340) |

### Not run
- **Playwright (any spec).** This box has no Docker, no local Postgres server, and no Playwright browsers, so the hermetic harness (`npm run test:e2e:local`) can't start. Nothing ran against live QA or production.
- No `next build`, no dev server, no browser or device testing. Every runtime behaviour below comes from **static inspection** unless it says otherwise. "Confirmed" means the code path is unambiguous from reading it. "Needs verification" means it depends on runtime data or timing.

### Coverage
- **Deep:** the main-app blocking/choreography route `app/[tenant]/(main)/production/[id]/blocking/` (page, board client, all hooks, 2D and 3D stage, playback, script drawer, persistence actions and repo), plus `app/lib/blocking-script.ts`, `app/actions/blocking.ts`, `app/lib/db/blocking-repo.ts`, and the blocking Playwright and unit specs.
- **Medium:** planning docs vs. git history, auth guard (`app/lib/auth-guard.ts`), middleware sandbox gate, check-in e2e specs, Playwright config, CI workflows.
- **Light or inventory only:** rentals, education, season planner, worship presenter, tickets/box office, playbill, intercom/LiveKit, stage feed, iOS/Capacitor (`ios/App`), Python scripts, migrations.
- **Not covered:** the iOS native shell, the LiveKit/WebRTC runtime, Stripe flows end to end, the OSC relay script, data-migration scripts, and visual/mobile layout on real devices.

### Main app vs. demos, prototypes and legacy
- **Main app:** `app/[tenant]/(main)/production/[id]/blocking/**` (route `/[tenant]/production/[id|active]/blocking`).
- **Demos (public via `/demo` in `middleware.ts`):** `app/demo/choreo-harness`, `app/demo/stage-mobile`, `app/demo/three-jolly-pigeons`. The in-board "She Stoops" demo fixture (`app/[tenant]/(main)/production/[id]/blocking/demo-she-stoops.ts`) is in-memory only.
- **Prototype bleed:** `app/[tenant]/(main)/production/[id]/blocking/page.tsx` ~L56 renders the demo `ChoreoHarnessClient` for any signed-in user who adds `?harness=choreo`, before any role check. It's low risk, but it is demo code inside a main route.
- **Separate tool, not the blocking board:** `app/components/ChoreoWorkspace.tsx` (508 LOC, used by `AuditionsClient`).
- **Legacy or sandbox:** `app/sandbox/*` (password-cookie gated), `app/python_scripts`, and `app/plan.md` (Jan 2026; still says Baserow backend, no in-app payments, emails out of scope; all of that is stale).

## 1. Executive summary

**Build first: make blocking playback trustworthy, starting with the facing pop at beat boundaries (TASK-007).** The choreography stack is feature-rich: 2D and 3D stages, POV camera (D1), MusicXML sync (D2), traffic heatmaps (D3), and procedural dance moves (D4). But the transport layer has several confirmed defects that show up as **jumps and drift**:

1. **Facing pop:** an actor whose facing wasn't set explicitly snaps to 0° at the start of every beat transition, in both 2D and 3D.
2. **Two sources of truth:** paused frames come from script-line keyframes, while playback interpolates the separate `beats[]` list, and edits only partly mirror between them. Pressing Play after editing on a line can visibly teleport actors.
3. **Line selection doesn't move the playhead:** selecting a script line leaves the playhead and beat where they were, and it doesn't stop beat audio.
4. **Dance counts free-run:** the dance-move clock runs independently of the playhead, so counts drift from the music after any seek.

All of this gets worse with every new choreography feature, so fixing it is the safest base for the next one. TASK-007 is a two-file pure-function fix you can demo in the She Stoops demo. It's covered by the existing math tests (behaviour is unchanged when the new parameter is omitted) and fits in one review.

**Run in the same session:** TASK-008, a confirmed authorization gap. `saveLineBlocking` and `deleteScriptLine` check permission against one production but update any line in the tenant.

**Strongest alternative to the first pick:** lead with **TASK-008 (line-mutation production scoping)**. It's a real security and data-integrity fix rather than a visual one. I put it second only because it isn't demoable and the exposure needs a production-scoped staff role, not a parent or the public. If you weight security over demoability, swap them; they're independent.

**Planning-doc hygiene matters for Ralph:**
- `docs/FEATURE_ROADMAP.md` shows D1–D3, E1–E3, F1–F3 and G1–G3 unchecked, but git shows all of them shipped. Commits: D1 `f2b2119`, D2 `29353e4`, D3 `4cd05b6`, E1 `0f39571`, E2 `5505ed4`, E3 `0292260`, F1 `ec40621`, F2 `e31e0c8`, F3 `eaa46f1`, G1 `caa6eef`, G2 `24df577`, G3 `07132ba`.
- `docs/COMPONENT_REFACTORING_HIT_LIST.md` rows 4–6 still say Pending, but the ledger marks TASK-004/005/006 done (`7262ae8`, `4c6792c`, `87a9c70`).
- A batch runner reading those docs would re-do shipped work. Reconcile them (Now #4) before handing Ralph any "next unchecked item" prompt.

## 2. What's shipped vs. stale vs. real gaps

| Plan item | Doc status | Evidence | Verdict |
|---|---|---|---|
| D1 POV "Sightline Check" | unchecked | `f2b2119`, `pov-camera-math.ts` (602 LOC) | Shipped; doc stale |
| D2 MusicXML measure sync | unchecked | `29353e4`, `MusicXmlSyncModal.tsx`, `app/lib/musicxml-sync.ts` | Shipped; doc stale |
| D3 Traffic heatmaps/collisions | unchecked | `4cd05b6`, `TrafficHeatmap3D.tsx`, `analyzeTrafficFlow` | Shipped; doc stale |
| E1–E3, F1–F3, G1–G3 | unchecked | commits listed above | Shipped; doc stale |
| Script-line selection → 3D position and facing | (prior work) | `useBlockingDerivedSceneState` L182–192 resolves line keyframes into `activePositions`. `buildStageActorMarkers` (`blocking-math.ts` L1232) feeds **the same markers** to 2D and 3D, with facing from `facingDeg` or the travel heading. Covered by `tests/ui-blocking-board.spec.ts` (2D). | **Shipped. Don't rebuild.** Gaps are in playback and sync, below. |
| BACKLOG 1.1 decomposition | "ACTIVE" | Ledger TASK-002…006 done, plus `47ccdbd` (CostumePullSheet) | Partly done; status stale |
| BACKLOG 2.1 sandbox HMAC | QUEUED | `middleware.ts` L37–49 and `app/api/checkout/route.ts` L23–25 still compare the `sandbox_access` cookie to plaintext `SANDBOX_PASSWORD` | **Still open (confirmed)** |
| BACKLOG 3.1 offline check-in | QUEUED | `2fceb2d` (offline check-in), `tests/ui-offline-checkin.spec.ts` | Check-in offline queue shipped; ticket-scan offline and the Capacitor shell need verification |
| `app/plan.md` | "Jan 2026" | Postgres/Drizzle, Stripe, Resend all in use | Stale; archive or rewrite |

**Recent CraneCode work accounted for:** ComplianceDashboard (`4470ba6`), RentalCustomersClient (`4c6792c`), BlockingStage2D (`87a9c70`; root is now 87 LOC, logic in `useBlockingStage2DState.ts` and `parts/`), SeasonPlanner (`7262ae8`), WorshipPresenter (`324f2b4`), CostumePullSheet (`47ccdbd`), auditions J07 (`7b41aa8`, `10f545a`), ledger and backlog docs (`962fbc7`, `41f88f9`). The BlockingStage2D refactor kept pointer capture, `onPointerCancel` and `touchAction: none` (`BlockingStage2D.tsx` L49–53), so mobile drag basics survived it.

## 3. Repository inventory (tracked files: 1,017)

| Area | Where | Notes |
|---|---|---|
| Tenant app routes | `app/[tenant]` (219 files; production 100, staff 34, rentals 18, education 12) | Main product surface |
| Shared components | `app/components` (209) | Many decomposed per hit list |
| Domain libs / repos | `app/lib` (157), `app/lib/db/*-repo.ts` | Drizzle on Postgres |
| Server actions / API | `app/actions` (40), `app/api` (39) | Zod schemas in `app/lib/action-schemas.ts` |
| Schema / migrations | `db/schema` (8 files, ~60 tables), `drizzle/` | Scene blocking is JSONB (`scenes.blocking_data`); line keyframes are JSONB (`scene_script_lines.blocking_state`) |
| Choreography (main) | `app/[tenant]/(main)/production/[id]/blocking` (~22k LOC) | Largest: `blocking-math.ts` 3,092 LOC, `StageCastAndSet3D.tsx` 1,185, `BlockingExportModal.tsx` 950 |
| Demos / sandbox | `app/demo`, `app/sandbox` | See §0 |
| Tests | `tests/unit` (120 files), 27 Playwright specs in `tests/` plus `tests/e2e/smoke.spec.ts` | Blocking: `ui-blocking-board.spec.ts`, `ui-blocking-stage-mobile.spec.ts` |
| CI | `.github/workflows/{ci,e2e-smoke,playwright}.yml` | PR #29 pending |
| Native | `ios/App` (Capacitor 8) | Not reviewed |
| Ops scripts | `scripts/`, `scripts/ops` | Not reviewed in depth |

## 4. Choreography deep dive

### 4.1 Data model and what gets saved
- **Scene blocking JSON** (`scenes.blocking_data`, type `SceneBlockingData`) holds `beats[]` (positions with optional `facingDeg`, `choreoMove`, lighting zones, audio URL, bpm, duration), plus set pieces, stage config, rig, mic assignments, `musicXmlSync` and `shareWithCast`. Saved **only on an explicit Save or Cmd/Ctrl+S** via `saveSceneBlockingAction` → `saveSceneBlockingDataPg` (`blocking-repo.ts` L624). That is a whole-document overwrite with no version check.
- **Line keyframes** (`scene_script_lines.blocking_state`, `ScriptLineBlockingState` tokens with x/y/facing) are saved **immediately** on drag end, place or remove via `persistActiveLineKeyframe` (`BlockingScriptDrawer.tsx` L298) → `saveLineBlocking` → `saveLineBlockingPg` (L837).
- So one gesture can produce an autosaved line keyframe plus an unsaved beat change. Users get two save semantics on one screen.

### 4.2 Playback, seek and resume flow
- **Playhead:** a RAF loop in `hooks/useBlockingPlayback.ts` L335–434 advances `playheadSec` and samples `sceneTimeline` (built from `beats[]`). On each beat change it sets `activeLineIndex = keyframeLineIndices[beatIndex]`, where the Nth keyframed script line is assumed to be the Nth beat.
- **Display:** `displayPositions` (`useBlockingDerivedSceneState.ts` L189) is the interpolated **beat** frame while playing, scrubbing or paused mid-transition. Otherwise it's the **line-resolved** keyframe (L182) when script lines exist.
- **Seek** (`jumpToTimeSec`, `jumpToBeat`, scrubber in `components/BlockingTransportBar.tsx` ~L270) pauses, stops audio and moves the playhead.
- **Dance counts:** `choreoBeatRef` is advanced by its own RAF (`hooks/useBlockingChoreoAndMusic.ts` L319–340). MusicXML audio is re-seeked to the playhead (L265–317).

### 4.3 Choreography findings (prioritised)

**C1. Facing snaps to 0° at the start of each beat transition (2D and 3D). Confirmed (static).**
- *Where:* `blocking-math.ts` `interpolateBlockingFrame` L567–570 (`fromFacing = prevPos.facingDeg ?? 0`). Compare `buildStageActorMarkers` L1266–1273, which shows the travel heading from the previous keyframe when paused.
- *Observed:* an actor without explicit facing who crossed into beat k shows that heading while paused at k. When playback enters k→k+1, the interpolated frame starts at 0°, so the actor pops toward 0° and then rotates. It happens at every boundary during continuous play. Most She Stoops demo positions have no explicit facing (4 `facingDeg` entries across ~55 positions), so the demo shows it.
- *Expected:* the facing at t=0 of segment k→k+1 equals the facing shown when paused on beat k.
- *Impact:* visible jitter on every transition; undermines trust in the 3D preview; makes choreography review harder.
- *Fix:* TASK-007.

**C2. Two sources of truth: beats vs. script-line keyframes drift, causing jumps on play and pause. Confirmed (static).**
- *Where:* `hooks/useBlockingBeatActorMutations.ts` `placeActorOnStage` L297–324 and `removeActorFromBeat` L326–350 (line mode writes **only** the line keyframe). `commitActorPositionUpdate` L410–459 mirrors a drag into `beats[]` only if the actor already exists in that beat, and does it via `setSceneDataMap` directly, **without marking the scene dirty**. `useBlockingPlayback.ts` L117–130 and L364–412 assume the keyframe-line ordinal equals the beat index.
- *Observed:*
  - After placing or removing an actor on a script line, playback (which interpolates `beats[]`) doesn't include that change. The stage teleports when Play starts and again when it stops.
  - Adding or clearing a keyframe on an earlier line shifts every later beat-to-line mapping, so the highlighted line during playback can be the wrong one.
  - The mirrored beat edit may never be saved, because the dirty flag isn't set.
- *Expected:* one canonical timeline. Either beats are derived from keyframed lines when a scene has a script, or each line keyframe stores a stable `beatId`. Playback and paused display should never disagree.
- *Impact:* this is the main cause of "jumps on seek/resume" for scripted scenes, and it's risky for any new choreography feature, which would have to pick a model.
- *Fix:* Next #1 (design and migration); not a one-sitting ticket.

**C3. Selecting a script line doesn't move the playhead or beat, and doesn't stop beat audio. Confirmed (static).**
- *Where:* `BlockingScriptDrawer.tsx` L146–153 and L213–217 (`setIsPlaying(false)` plus `setActiveLineIndex(idx)` only). The audio effect in `useBlockingPlayback.ts` L501–523 only pauses when `!el.paused && isPlaying`, which is false once `isPlaying` is false.
- *Observed:*
  - Pick line #23 while paused, then press Play: playback starts from the old playhead or beat, and the display switches from the line keyframe to beat interpolation (a jump).
  - Pick a line during playback of a beat with `audioUrl`: the timeline stops but the `<audio>` keeps playing. Only `togglePlayPause` and the seek helpers call `stopAudio()`.
- *Expected:* selecting a line seeks the transport to that line's moment and stops all audio.
- *Impact:* confusing for stage managers using the script as the primary navigator; audio bleeds into rehearsal.
- *Fix:* Now #2 (audio, small) and Next #1 (seek).

**C4. Beat audio restarts from 0 on resume and on unmute. Confirmed (static).**
- *Where:* `useBlockingPlayback.ts` L516 (`el.currentTime = 0` whenever `isPlaying` or `isMuted` changes).
- *Expected:* resume at `playheadSec − beat.startTimeSec`.
- *Impact:* audio and visual drift after any pause mid-beat.
- *Fix:* Now #2.

**C5. Dance-move count clock is independent of the playhead. Confirmed (static).**
- *Where:* `useBlockingChoreoAndMusic.ts` L319–340. `choreoBeatRef` is only ever incremented. Nothing in `jumpToTimeSec`, `jumpToBeat`, `resetPlayhead` or the scrubber resets or derives it.
- *Observed:* after a seek, a pause/resume, or a BPM change, the 1-2-3-4 count and mannequin pose phase continue from wherever they were, while MusicXML audio re-seeks to the playhead.
- *Expected:* while the timeline plays, the phrase beat is a pure function of the playhead (the sum of bpm × duration over earlier beats). It free-runs only in standalone "choreo preview" mode.
- *Impact:* dancers' counts don't line up with the music after scrubbing; it'll get worse as D4 moves are used more.
- *Fix:* Now #3.

**C6. Editing while paused mid-transition snaps the whole stage to the beat start. Confirmed (static).**
- *Where:* `snapContinuousTimelineToBeat` in `useBlockingBeatActorMutations.ts` L461–473.
- *Observed:* when you grab one actor while paused mid-transition, the other actors jump to the beat-start pose. That's intentional (edits apply to a beat), but there's no visual cue.
- *Expected:* at minimum, a toast or HUD hint ("Editing Beat N — snapped to beat start"). Better: disable drag and show "Snap to beat to edit".
- *Impact:* low; UX confusion.

**C7. Line-keyframe save responses can arrive out of order. Needs verification.**
- *Where:* `persistActiveLineKeyframe` (`BlockingScriptDrawer.tsx` L298–340). Each drag end fires `saveLineBlocking` and, on success, overwrites local state with `res.line`. There's no request sequencing.
- *Risk:* two quick drags on a slow network could leave the UI and DB on the older state.
- *Expected:* ignore stale responses (a per-line sequence number) or serialise saves per line.

**C8. No unsaved-changes guard on the blocking board. Confirmed (static).**
- *Where:* there's no `beforeunload` in `app/[tenant]/(main)/production/[id]/blocking`. `useScriptDraftLossWarning.ts` exists for the script editor but isn't used here. `isDirty` is only shown in the toolbar.
- *Impact:* beat, set-piece, lighting and mic edits are lost on navigation or reload. Mobile Safari tab eviction makes this worse.

**C9. Whole-document last-write-wins on scene blocking. Confirmed (static); impact needs verification.**
- *Where:* `saveSceneBlockingDataPg` L624–651 overwrites `blocking_data` with no `updatedAt` or version check.
- *Impact:* two staff editing the same scene silently clobber each other.

**C10. Playhead state at the board root re-renders the whole board every frame while playing. Needs verification (profiling).**
- *Where:* `setPlayheadSec` each RAF tick (`useBlockingPlayback.ts` L401–402) lives in `useBlockingBoardState` and is consumed by `BlockingBoardClient`, which renders toolbar, script drawer, transport and stage.
- *Risk:* frame drops on iPads and phones, especially in 3D.
- *Expected:* React Profiler on a mid-range iPad, then isolate playhead consumers if needed.

**Mobile / touch (static):**
- 2D drag uses pointer capture, `onPointerCancel` and `touchAction: none`. 3D uses window `pointerup`/`pointercancel` (`StageControls3D.tsx` L350–357). The cast tray has a tap-to-place fallback to HTML5 drag (`CastMicTrayPanel.tsx` L75–90, L172), which is good for iOS.
- Minor: the scrubber clears `isScrubbingTimeline` only on `onPointerUp` (`BlockingTransportBar.tsx` ~L282). Keyboard arrows or a `pointercancel` leave it true, which keeps MusicXML paused and the stage in interpolated mode until Play is pressed. **Confirmed (static), low.**

## 5. Stability findings outside choreography (prioritised)

**S1. `saveLineBlocking` and `deleteScriptLine` authorise against one production but act on any line in the tenant. Confirmed (static).**
- *Where:* `app/actions/blocking.ts` L134–171 and L218–253 call `requirePermission(tenant, "manage_casting", productionId)`. `saveLineBlockingPg` (`blocking-repo.ts` L837–889) and `deleteScriptLinePg` (L994–1016) filter only by `organizationId` and `lineId`.
- *Contrast:* `upsertScriptLinePg` and `reorderScriptLinesPg` correctly resolve production → scene first. `requirePermission` grants production-scoped roles (`app/lib/auth-guard.ts` L58–73).
- *Observed:* a Director or Stage Manager on production A can edit or delete script lines and keyframes of production B in the same tenant by passing B's line id.
- *Expected:* the line must belong to a scene of the authorised production.
- *Fix:* TASK-008.

**S2. Sandbox gate uses a plaintext shared password as the cookie value (BACKLOG 2.1). Confirmed (static), still open.**
- *Where:* `middleware.ts` L37–49 and `app/api/checkout/route.ts` L23–25. The comparison isn't constant-time.
- *Impact:* the cookie *is* the secret, so it leaks through logs or devtools. The sandbox cookie also authorises `/api/checkout`.
- *Fix:* HMAC-signed short-lived token (Later #1).

**S3. Check-in e2e flakes: shared "Kiosk Probe" row across files. Needs verification (root cause), confirmed (sharing).**
- *Where:* `tests/ui-checkin-adversarial.spec.ts` L96 and L261 (and L205), and `tests/ui-offline-checkin.spec.ts` (L26, L60, L99) all mutate the QA student "Kiosk Probe" attendance row.
- *Context:* `fullyParallel` defaults to true when not isolated (`scripts/playwright-shards-lib.ts` ~L85). PR #29 raises CI to 2 workers, so those tests can interleave across workers and files.
- *Expected:* each test owns its student (for example a per-test seeded "Kiosk Probe A/B/C"), or the two files run `test.describe.configure({ mode: "serial" })` under one project.
- *Note:* this needs `tests/` and possibly seed changes (`scripts/she-stoops-qa-seed.ts` / `scripts/seed-qa-tenant.ts`), so it isn't a Ralph-today ticket.

**S4. Home dashboard scans every scene's blocking JSON in the tenant. Confirmed (static); cost needs verification.**
- *Where:* `getSharedBlockingProductionIdsPg` (`blocking-repo.ts` L653–703) selects `blocking_data` for **all** scenes in the org to read one boolean. Called from `app/[tenant]/(main)/page.tsx` L232 on each dashboard load.
- *Expected:* filter by production ids in SQL and select only `blocking_data->'shareWithCast'`.
- *Impact:* grows with historical shows; slow first paint for parents.

**S5. Planning docs contradict git (see §2). Confirmed.**
- *Impact:* batch agents will redo shipped work, and humans can't see what's next.

**S6. PR #29 unmerged. Confirmed.**
- Main e2e still uses `next dev` in CI. Any new Playwright work should land after #29 so it's written against the production-build harness.

**S7. Lint warnings in blocking hooks. Confirmed (lint run).**
- Missing deps in `BlockingScriptDrawer.tsx` L340 and `useBlockingChoreoAndMusic.ts` L340 are setters and refs. They're harmless today, but they hide real stale-closure warnings. Fix opportunistically when touching those files; this isn't a cleanup ticket on its own.

### 5.1 Highest-value Playwright coverage (after PR #29 merges)
**Existing blocking-board spec checked:** `tests/ui-blocking-board.spec.ts` (151 lines, 3 tests) already covers line scrubbing in 2D, inherited keyframes (#3), Jump to Next Move (#23), the explicit empty keyframe (#79), parent read-only view, and unauthenticated redirect. `tests/ui-blocking-stage-mobile.spec.ts` covers mobile expand layout on `/demo/stage-mobile`. **Don't write a new blocking-board spec. Extend the existing file.**

Gaps, in value order:
1. **Transport round-trip:** Play → Pause mid-transition → Resume → seek via scrubber → select a script line → Play. Assert actor initials and positions don't jump between paused and playing frames (read the SVG `transform` of one actor before and after), and that `#N / 79` follows the playhead. This guards C1–C4.
2. **Line-keyframe persistence:** drag an actor on a line, reload, assert the position persisted. Also assert another production's line id is rejected (unit-level for S1).
3. **3D smoke:** switch to the 3D view in the She Stoops demo, assert the canvas renders without `pageerror` and the HUD facing readout matches the 2D actor after a line selection.
4. **Unsaved-changes guard (after C8 is fixed):** edit a beat, attempt navigation, assert the prompt appears.
5. **Check-in isolation (S3):** per-test student records.

## 6. Roadmap (Now / Next / Later)

### Now (next 1–2 weeks)
1. **TASK-007: Fix the facing pop at beat boundaries (C1).** *Outcome:* in the She Stoops demo, Play through Act 1 with no visible facing snap at beat changes in 2D or 3D; the paused facing equals the t=0 facing.
2. **Stop and resume beat audio correctly (C3 audio half, C4).** *Outcome:* selecting a script line or seeking always silences `<audio>`; resume continues from the playhead offset. (Source-only, `useBlockingPlayback.ts` only; a good next Ralph ticket after this session.)
3. **Derive the dance count from the playhead (C5).** *Outcome:* after any seek or pause, the 1-2-3-4 count shown in `BlockingChoreoPanel` matches the MusicXML measure position. Free-run stays only for standalone choreo preview.
4. **Reconcile planning docs (S5).** *Outcome:* `FEATURE_ROADMAP.md` D1–G3 checked with commit refs, hit-list rows 4–6 marked Completed, BACKLOG statuses updated, `app/plan.md` archived. This is docs-only; it can be a Ralph ticket once the wrapper's prompt allows `docs/` edits that aren't the ledger.
5. **TASK-008: Scope line mutations to the production (S1).** *Outcome:* cross-production line ids return "Script line not found."
6. **Merge PR #29**, then fix Kiosk Probe isolation (S3). *Outcome:* 0 flaky check-in tests across 5 consecutive CI runs.

### Next (choreography track, 2–6 weeks)
1. **One canonical blocking timeline (C2, C3 seek half).** Design note first, then implementation. Recommended: line keyframes carry a stable `beatId`. Scenes with a script derive `beats[]` order from keyframed lines, and line selection seeks to that beat's start time. *Outcome:* Play, Pause and line selection never change actor positions by themselves. The transport Playwright test (§5.1 #1) passes.
2. **Unsaved-changes guard plus single save model (C8, C9).** Reuse `useScriptDraftLossWarning`, and add an `updatedAt` optimistic-concurrency check to `saveSceneBlockingDataPg`. *Outcome:* navigation with dirty scenes prompts; a stale save returns "Scene changed by someone else — reload".
3. **Sequenced line-keyframe saves (C7).** *Outcome:* rapid drags on throttled network end with the last drag persisted.
4. **Playback performance on iPad (C10).** *Outcome:* profiled frame time under 16 ms in 3D during playback on the target device, or a documented hot spot.
5. **Edit-mode clarity while paused mid-transition (C6).** *Outcome:* a visible "snapped to Beat N" hint.

### Later
1. Sandbox HMAC session (S2 / BACKLOG 2.1).
2. Dashboard shared-blocking query narrowing (S4).
3. Relational normalisation of high-churn `organizations.settings` maps (BACKLOG 1.3), only for maps with real concurrent writers (mic plots first).
4. Remove the `?harness=choreo` branch from the main blocking route, or gate it to staff.

### Worthwhile features outside choreography (verify each isn't already built before scoping)
- **"My Track" actor/parent view:** per-actor blocking path through a scene, printable, from the shared-blocking data parents can already see (`resolveBlockingFocusForViewer` exists). This builds on shipped pieces.
- **Blocking change notices:** extend B4 "cut pages" notifications to blocking. When a shared scene's keyframes change, notify affected cast with a diff ("you now enter SL on #23").
- **Rehearsal report from timing data:** A2 already logs scene durations. Add a one-page post-rehearsal PDF (scenes run, overruns, notes) for directors.
- **Rentals e2e coverage:** rentals (C1–C4) has unit tests but no Playwright spec. A booking → invoice → return smoke test would protect a revenue path.

## 7. Proposed tickets for the next Ralph session (run order)

**ID check:** the committed ledger (`docs/CAMPAIGN_LEDGER.md` at `140740e`, plus its full git history across all fetched branches) contains only `[TASK-002]` through `[TASK-006]`. **TASK-007, TASK-008 and TASK-009 are unused.** Re-checked at 2026-12-16 ~12:00 EST after `git fetch origin`: origin/main is still `140740e`. A search for TASK ids across every remote branch (35 refs) returns only TASK-002 to TASK-006, so **TASK-010 through TASK-019 and TASK-021 through TASK-023 are unused** too. TASK-020 is deliberately skipped as a spare. TASK-001 is also absent, but I skipped it because hit-list #1 (CostumePullSheet, `47ccdbd`) was done before the ledger existed and may be informally referred to as 001.

**SOP note:** the ledger SOP (steps 2–4) is written for component decomposition. These are bug-fix tickets, so the wrapper should apply only SOP steps 1, 5 and 6: claim, run the exact verification, then commit locally and stop. No hook or parts extraction, and no 250-LOC rule.

### Ralph can run today (source-only, no `tests/` writes)

### [TASK-007] Keep incoming travel facing at beat boundaries during playback
- **Target Files** (only these two):
  - `app/[tenant]/(main)/production/[id]/blocking/blocking-math.ts`
  - `app/[tenant]/(main)/production/[id]/blocking/hooks/useBlockingDerivedSceneState.ts`
- **Exports to Preserve:** all existing exports of `blocking-math.ts`, and `interpolateBlockingFrame(prevBeat, nextBeat, progress)` with identical results when called with 3 arguments (the 3-argument call in `app/demo/three-jolly-pigeons/ThreeJollyPigeonsDemoClient.tsx` and the existing unit test must be unaffected).
- **Action:**
  1. In `blocking-math.ts`, add an optional 4th parameter `fromFacingHints?: Readonly<Record<string, number>> | null` to `interpolateBlockingFrame`. When `prevPos.facingDeg` is undefined, use `fromFacingHints?.[personId]` (normalised) before falling back to 0. This applies in both the "prev and next" branch and the "prev only" (exit) branch.
  2. Add an exported pure helper `resolveIncomingFacingHints(beats: ReadonlyArray<BlockingFrameLike>, beatIndex: number): Record<string, number>`. For each actor in `beats[beatIndex].positions` with no explicit `facingDeg`, it returns `computeFacingAngleDeg(prev, cur)` when the actor exists in `beats[beatIndex - 1]` and moved by at least 0.018 normalised units (same threshold as `buildStageActorMarkers`). Otherwise the actor is omitted.
  3. In `useBlockingDerivedSceneState.ts` (the `interpolatedBeatFrame` memo, ~L126–133), pass `resolveIncomingFacingHints(beats, timelineSample.beatIndex)` as the 4th argument.
- **Acceptance criteria:**
  - Typecheck passes and the existing blocking, script and choreo unit tests pass unchanged.
  - No other files changed.
  - Manual demo: open the blocking board, load the She Stoops demo, press Play. An actor who crossed into beat k keeps their heading at the start of k→k+1 instead of snapping to 0°, in both 2D and 3D. The paused facing on beat k equals the facing at the first frame of playback.
- **Dependencies:** none.
- **Verification:** `npm run typecheck && node --import tsx --test tests/unit/blocking-math.test.ts tests/unit/blocking-script.test.ts tests/unit/blocking-export.test.ts tests/unit/choreo-motion-d4.test.ts && npx eslint "app/[tenant]/(main)/production/[id]/blocking/blocking-math.ts" "app/[tenant]/(main)/production/[id]/blocking/hooks/useBlockingDerivedSceneState.ts"`
- **Commit:** `fix(blocking): keep incoming travel facing at beat boundaries during playback`
- **Status:** pending

### [TASK-008] Scope line keyframe saves and line deletes to the authorised production
- **Target Files** (only these two):
  - `app/lib/db/blocking-repo.ts`
  - `app/actions/blocking.ts`
- **Exports to Preserve:** `saveLineBlocking(tenant, productionId, lineId, blockingState)` and `deleteScriptLine(tenant, productionId, lineId)` client signatures (called from `BlockingScriptDrawer.tsx` L317 and L479). Repo function names stay the same.
- **Action:**
  1. Change `saveLineBlockingPg(tenantSlug, lineId, blockingState)` → `saveLineBlockingPg(tenantSlug, externalProdId, lineId, blockingState)` and `deleteScriptLinePg(tenantSlug, lineId)` → `deleteScriptLinePg(tenantSlug, externalProdId, lineId)`.
  2. In both, resolve `prod = await resolveProductionRow(org.id, externalProdId)` (return `"Production not found."` if missing). Require the line's scene to have `scenes.productionId = prod.id`: add `eq(schema.scenes.productionId, prod.id)` to the existing `innerJoin` lookup in save, and do the same select-with-join before deleting.
  3. Otherwise return the existing `"Script line not found."` error.
  4. Update the two call sites in `app/actions/blocking.ts` to pass `parsed.data.productionId`.
  5. Do **not** add or remove any `"manage_casting"` literal (`tests/unit/p1-hardening.test.ts` asserts exactly 6). Do not introduce an `or(eq(...baserowId...))` dual-ID query (`tests/unit/id-resolution.test.ts`).
- **Acceptance criteria:**
  - Typecheck and the listed tests pass.
  - A line id from another production in the same tenant can no longer be updated or deleted (code review of the WHERE clauses).
  - Same-production behaviour is unchanged.
- **Dependencies:** none (independent of TASK-007).
- **Verification:** `npm run typecheck && node --import tsx --test tests/unit/p1-hardening.test.ts tests/unit/id-resolution.test.ts tests/unit/cache-tags.test.ts tests/unit/action-schemas.test.ts tests/unit/blocking-script.test.ts && npx eslint app/lib/db/blocking-repo.ts app/actions/blocking.ts`
- **Commit:** `fix(blocking): scope line keyframe saves and deletes to the production`
- **Status:** pending

### Needs a wrapper change (writes `tests/`) plus a manual check (Playwright needs the QA/hermetic DB)

### [TASK-009] Add regression tests for TASK-007/008 and a blocking transport round-trip
- **Why it's not a Ralph-today ticket:** it writes under `tests/`, which the current wrapper blocks, and its Playwright half needs a seeded QA or hermetic database and browsers. It's listed so it isn't disguised as source work.
- **Target Files:**
  - `tests/unit/blocking-math.test.ts` (extend): a `resolveIncomingFacingHints` case, plus a 4-argument `interpolateBlockingFrame` case where prev has no facing and t=0 returns the hint.
  - `tests/unit/p1-hardening.test.ts` (extend): a source assertion that `saveLineBlockingPg` and `deleteScriptLinePg` filter by `schema.scenes.productionId`.
  - `tests/ui-blocking-board.spec.ts` (extend the existing file; **don't** create a new spec): one test that selects #3, reads one actor's SVG transform, presses Play, pauses after about 1 s, resumes, scrubs, and asserts no `pageerror`, that the `#N / 79` counter is consistent with the beat, and that the actor's facing readout doesn't reset to 0° at a beat boundary.
- **Acceptance criteria:** the unit tests pass under `npm test`. The new Playwright test passes 3/3 consecutive runs locally against the hermetic harness, and passes in CI after PR #29 merges.
- **Dependencies:** TASK-007, TASK-008, PR #29 merged, and a wrapper allow-list update for `tests/` (or a manual run).
- **Verification:** `npm run typecheck && node --import tsx --test tests/unit/blocking-math.test.ts tests/unit/p1-hardening.test.ts && npx playwright test tests/ui-blocking-board.spec.ts --repeat-each=3` (the Playwright part only where the QA/hermetic DB is available).
- **Commit:** `test(blocking): cover beat-boundary facing, line mutation scoping, and transport round-trip`
- **Status:** pending (blocked on wrapper change)

## 7b. Ten more tickets (TASK-010 – TASK-019), plus three wrapper-needed tickets

**Evidence basis:** static inspection of `140740e`, plus existing unit tests run locally (listed per ticket). Every finding cited below was re-read in the code for this follow-up.

**Recommended overall run order (source/docs-only first):**
1. TASK-007 (facing pop)
2. TASK-008 (line scoping)
3. TASK-010 (beat audio)
4. TASK-013 (edits during save)
5. TASK-016 (line-keyframe save order and failure)
6. TASK-011 (unsaved-changes warning)
7. TASK-012 (dance count)
8. TASK-014 (script replace/reorder transaction)
9. TASK-015 (dashboard query)
10. TASK-017 (season-planner error redaction)
11. TASK-018 (harness gating)
12. TASK-019 (docs reconciliation)

Then, once the wrapper allows `tests/` or someone runs them manually: TASK-009, TASK-021, TASK-022, TASK-023.

### Ralph can run today (source-only, no `tests/` writes)

### [TASK-010] Stop beat audio when playback stops from script navigation, and resume it from the playhead offset
- **Findings:** C3 (audio half) and C4.
- **Evidence:**
  - `app/[tenant]/(main)/production/[id]/blocking/hooks/useBlockingPlayback.ts` L505–516: when `!isPlaying || isMuted`, audio is paused only `if (!el.paused && isPlaying)`.
  - Script-line selection (`app/[tenant]/(main)/production/[id]/blocking/BlockingScriptDrawer.tsx` L147, L214) sets `setIsPlaying(false)` without calling `stopAudio()`, so beat audio keeps playing after a line click.
  - On every (re)start the effect runs `el.currentTime = 0` (L516), so resuming mid-beat restarts the clip.
- **Target Files** (only one): `app/[tenant]/(main)/production/[id]/blocking/hooks/useBlockingPlayback.ts`
- **Action:**
  1. In the audio effect, pause the element whenever `!isPlaying` (drop the `&& isPlaying` condition). Keep `isMuted` behaviour as is (the `<audio>` element has `muted={s.isMuted}`).
  2. When starting playback, set `el.currentTime = Math.max(0, playheadRef.current - (sceneTimeline.beats[safeBeatIndex]?.startTimeSec ?? 0))` instead of 0. When playback advances into a new beat, the playhead is at that beat's start, so the offset is ~0 and current behaviour is kept.
  3. Add `sceneTimeline.beats` to the dependency array if it is read.
- **Acceptance criteria:**
  - Clicking a script line or cue during beat-audio playback silences the audio.
  - Pausing mid-beat and pressing Play continues the audio from the paused position.
  - Seeking still stops audio as before (`jumpToTimeSec`/`jumpToBeat` call `stopAudio()`).
  - Typecheck, existing blocking unit tests and eslint pass; no other files changed.
- **Dependencies:** none (independent of TASK-007/008).
- **Verification:** `npm run typecheck && node --import tsx --test tests/unit/blocking-math.test.ts tests/unit/blocking-script.test.ts tests/unit/blocking-export.test.ts && npx eslint "app/[tenant]/(main)/production/[id]/blocking/hooks/useBlockingPlayback.ts"`
- **Manual check:** a beat with an audio URL: play, click a line, confirm silence; play, pause halfway, resume, confirm the audio continues rather than restarting.
- **Commit:** `fix(blocking): stop beat audio on script navigation and resume from playhead offset`
- **Status:** pending

### [TASK-011] Warn before leaving the blocking board with unsaved scene edits
- **Finding:** C8.
- **Evidence:**
  - No `beforeunload` handler exists anywhere under `app/[tenant]/(main)/production/[id]/blocking/`; the only ones are in intercom and `app/components/script/useScriptDraftLossWarning.ts`.
  - Scene edits (beats, set pieces, lighting, mics, `shareWithCast`) are saved only by explicit Save (`app/[tenant]/(main)/production/[id]/blocking/BlockingBoardClient.tsx` L173–209). The only indicator is the toolbar label `Save*` (`app/[tenant]/(main)/production/[id]/blocking/components/BlockingTopToolbar.tsx` L449).
- **Target Files:**
  - `app/[tenant]/(main)/production/[id]/blocking/BlockingBoardClient.tsx`
  - `app/components/script/useScriptDraftLossWarning.ts` (import only; do not modify)
- **Action:**
  1. In `BlockingBoardClient`, compute `hasUnsavedSceneEdits = !s.isDemoMode && Object.values(s.dirtySceneIds).some(Boolean)`.
  2. Call `useScriptDraftLossWarning(hasUnsavedSceneEdits)`. The hook is generic despite its name: it adds a `beforeunload` listener while its argument is true.
- **Acceptance criteria:**
  - With a dirty scene outside demo mode, reloading or closing the tab shows the browser's leave-site prompt.
  - After a successful Save, or in demo mode, no prompt appears.
  - Typecheck, unit tests and eslint pass; only `BlockingBoardClient.tsx` changes.
- **Known limit:** `beforeunload` does not fire on in-app client-side navigation (Next.js `<Link>`). Guarding in-app navigation is out of scope for this ticket.
- **Dependencies:** none.
- **Verification:** `npm run typecheck && node --import tsx --test tests/unit/blocking-math.test.ts tests/unit/blocking-script.test.ts && npx eslint "app/[tenant]/(main)/production/[id]/blocking/BlockingBoardClient.tsx"`
- **Commit:** `fix(blocking): warn before leaving with unsaved scene blocking edits`
- **Status:** pending

### [TASK-012] Drive the dance count and mannequin phrase beat from the timeline playhead while the timeline plays
- **Finding:** C5.
- **Evidence:**
  - `app/[tenant]/(main)/production/[id]/blocking/hooks/useBlockingChoreoAndMusic.ts` L319–340: `choreoBeatRef.current += dtSec * (bpm / 60)` in its own RAF loop. The ref is never reset or derived from the playhead.
  - Seek, scrub, reset and scene change all move `playheadSec`, and MusicXML audio re-seeks to the playhead (L283–303). The dance count does not follow.
  - `choreoBeatRef` is read by `StageCastAndSet3D.tsx` L408 to pose the mannequins, and drives `choreoActiveCount`.
- **Target Files:**
  - `app/[tenant]/(main)/production/[id]/blocking/blocking-math.ts` (new pure helper)
  - `app/[tenant]/(main)/production/[id]/blocking/hooks/useBlockingChoreoAndMusic.ts`
- **Exports to Preserve:** existing `blocking-math.ts` exports.
- **Action:**
  1. Add `export function resolvePhraseBeatAtPlayhead(beats, timeline, playheadSec): number`. It returns the sum over beats of `(seconds of that beat elapsed at playheadSec) × clampChoreoBpm(beat.bpm) / 60`, clamped to the timeline. `clampChoreoBpm` comes from `app/lib/choreo-motion-helpers.ts`.
  2. In the choreo clock effect (L319–340), when `isPlaying` is true, set `choreoBeatRef.current = resolvePhraseBeatAtPlayhead(beats, sceneTimeline, playheadRef.current)` on each tick instead of incrementing, then update `choreoActiveCount` as today. When `isPlaying` is false and `choreoIsPlaying` (standalone choreo preview) is true, keep the existing free-running increment.
  3. Add an effect that, while not playing, sets `choreoBeatRef.current` from `clampedPlayheadSec` after seeks or scrubs, so a paused pose matches the playhead.
- **Acceptance criteria:**
  - Play, seek to another point, and the 1-2-3-4 count in `BlockingChoreoPanel` continues from the count that belongs to the new playhead position.
  - Pause and resume keep the count continuous.
  - Standalone choreo preview still animates while the timeline is paused.
  - Typecheck and the existing choreo/blocking unit tests pass.
- **Dependencies:** TASK-007 (same `blocking-math.ts`); TASK-010 recommended first (both touch playback timing).
- **Verification:** `npm run typecheck && node --import tsx --test tests/unit/choreo-motion-d4.test.ts tests/unit/blocking-math.test.ts && npx eslint "app/[tenant]/(main)/production/[id]/blocking/blocking-math.ts" "app/[tenant]/(main)/production/[id]/blocking/hooks/useBlockingChoreoAndMusic.ts"`
- **Commit:** `fix(blocking): derive dance count from timeline playhead during playback`
- **Status:** pending

### [TASK-013] Keep edits made while a scene save is in flight
- **New finding (static, confirmed by reading):** `handleSave` in `app/[tenant]/(main)/production/[id]/blocking/BlockingBoardClient.tsx` L182–205 sends `d.currentData` and awaits `saveSceneBlockingAction`. On success it replaces the scene with `ensureInitialBeat(result.blockingData!)` (L198–202) and clears the dirty flag (L204).
- **Observed:** only the Save button is disabled while saving (`BlockingTopToolbar.tsx` L441). Dragging actors, moving set pieces or toggling Share still works. An edit made during the round trip is overwritten by the returned snapshot and marked clean, so it is silently lost.
- **Expected:** edits made after the save started stay in local state and keep the scene dirty.
- **Target Files** (only one): `app/[tenant]/(main)/production/[id]/blocking/BlockingBoardClient.tsx`
- **Action:**
  1. Keep a per-scene edit counter in a ref, incremented wherever that scene is marked dirty (`updateCurrentData`, L154–171).
  2. In `handleSave`, record the counter before awaiting. On success, if the counter changed, do **not** replace the scene data and do **not** clear the dirty flag. Show "Saved — newer edits are still unsaved".
- **Acceptance criteria:**
  - Editing during a slow save keeps the edit visible and shows `Save*`.
  - A save with no concurrent edits behaves exactly as before.
  - Typecheck and eslint pass.
- **Dependencies:** none.
- **Verification:** `npm run typecheck && node --import tsx --test tests/unit/blocking-math.test.ts tests/unit/blocking-export.test.ts && npx eslint "app/[tenant]/(main)/production/[id]/blocking/BlockingBoardClient.tsx"`
- **Commit:** `fix(blocking): preserve edits made while a scene save is in flight`
- **Status:** pending

### [TASK-014] Make script replace-import and line reorder atomic
- **New finding (static, confirmed by reading):**
  - `bulkImportSceneScriptPg` (`app/lib/db/blocking-repo.ts` L760–835) in `"replace"` mode runs `db.delete(...)` of all lines in the scene (L780–786) and then `db.insert(...)` (L811) as separate statements. If the insert fails (connection drop, constraint), the scene's script and all its line keyframes are already deleted.
  - `reorderScriptLinesPg` (L1018–1066) issues one `UPDATE` per line in a loop with no transaction, so a failure partway leaves duplicate or mixed `sortOrder` values.
- **Expected:** either all changes apply or none do.
- **Target Files** (only one): `app/lib/db/blocking-repo.ts`
- **Action:** wrap the delete+insert in `bulkImportSceneScriptPg` and the update loop in `reorderScriptLinesPg` in `db.transaction(async (tx) => { ... })`, using `tx` for those statements. `db` is `drizzle({ client: Pool })` (`db/index.ts` L90), which supports transactions; `app/lib/db/script-ingestion-repo.ts` L103 already uses `db.transaction`.
- **Acceptance criteria:**
  - Both functions run their writes inside one transaction.
  - Return shapes and error messages are unchanged.
  - Typecheck and listed tests pass. Do not add an `or(eq(...baserowId...))` dual-ID query.
- **Dependencies:** TASK-008 touches the same file; run after it.
- **Verification:** `npm run typecheck && node --import tsx --test tests/unit/id-resolution.test.ts tests/unit/cache-tags.test.ts tests/unit/blocking-script.test.ts tests/unit/p1-hardening.test.ts && npx eslint app/lib/db/blocking-repo.ts`
- **Commit:** `fix(blocking): make script replace-import and line reorder transactional`
- **Status:** pending

### [TASK-015] Narrow the dashboard shared-blocking lookup to the family's shows
- **Finding:** S4.
- **Evidence:** `getSharedBlockingProductionIdsPg` (`app/lib/db/blocking-repo.ts` L684–690) selects `blocking_data` for **every** scene in the organization, then filters in JS. It is called on each dashboard load (`app/[tenant]/(main)/page.tsx` L232).
- **Target Files** (only one): `app/lib/db/blocking-repo.ts`
- **Action:**
  1. Restrict the scene query with `inArray(schema.scenes.productionId, [...internalToExternal.keys()])`. `inArray` is already imported (L1).
  2. Select only the flag, e.g. a `sql` expression `(blocking_data ->> 'shareWithCast') = 'true'`, instead of the whole JSON document.
  3. Keep the returned external ids identical.
- **Acceptance criteria:** the same ids are returned as before; the query no longer reads blocking JSON for unrelated productions; typecheck and listed tests pass.
- **Dependencies:** TASK-008 and TASK-014 (same file).
- **Verification:** `npm run typecheck && node --import tsx --test tests/unit/id-resolution.test.ts tests/unit/cache-tags.test.ts && npx eslint app/lib/db/blocking-repo.ts`
- **Commit:** `perf(dashboard): limit shared-blocking lookup to the requested productions`
- **Status:** pending

### [TASK-016] Serialise line-keyframe saves and surface save failures
- **Finding:** C7, plus a related failure-handling gap.
- **Evidence:** `persistActiveLineKeyframe` (`app/[tenant]/(main)/production/[id]/blocking/BlockingScriptDrawer.tsx` L298–340):
  - It applies the new state optimistically, then awaits `saveLineBlocking`.
  - On `res.ok` it overwrites local state with `res.line`. There is no per-line sequencing, so an older response that arrives late can overwrite a newer drag (ordering risk: needs verification at runtime).
  - On `!res.ok` it shows an error toast but leaves the unsaved state on screen as if saved (confirmed).
  - There is no `catch`. If the server action rejects (network drop), the rejection is unhandled and there is no error toast (confirmed by reading).
- **Target Files** (only one): `app/[tenant]/(main)/production/[id]/blocking/BlockingScriptDrawer.tsx`
- **Action:**
  1. Keep a `Map<lineId, number>` sequence ref. Increment on each call and capture the sequence number; apply a response only if it is the latest for that line.
  2. Before the optimistic update, remember the line's previous `blockingState`.
  3. On `!res.ok`, or in a new `catch`, restore the previous state for that line **only if** this call is still the latest, and show the existing error toast (in `catch`, "Failed to save blocking keyframe.").
- **Acceptance criteria:**
  - Rapid successive drags on one line end with the last drag shown and saved.
  - A failed save reverts the line to its last saved keyframe and shows an error.
  - Typecheck and eslint pass.
- **Dependencies:** none.
- **Verification:** `npm run typecheck && node --import tsx --test tests/unit/blocking-script.test.ts tests/unit/blocking-math.test.ts && npx eslint "app/[tenant]/(main)/production/[id]/blocking/BlockingScriptDrawer.tsx"`
- **Commit:** `fix(blocking): serialise line keyframe saves and revert on failure`
- **Status:** pending

### [TASK-017] Stop returning raw internal error messages from season-planner actions
- **New finding (static, confirmed by reading):** `app/actions/season-planner.ts` returns `err instanceof Error ? err.message : ...` to the client in three catch blocks (L56–60, L82–86, L112–116). Database errors can include table, column or constraint details. Commit `580dbc4` ("fix(security): redact internal API error details") redacted API routes but not these server actions. The actions are staff-gated (`requireStaffAccess`), so exposure is limited to staff.
- **Target Files** (only one): `app/actions/season-planner.ts`
- **Action:** in the three catch blocks, `console.error("[SeasonPlanner] ...", err)` and return the existing generic fallback message ("Failed to assign show to slot.", "Failed to remove planned show.", "Failed to create planning season.").
- **Acceptance criteria:** no caught `err.message` is returned to the client from this file; validation messages are unchanged; typecheck and eslint pass.
- **Dependencies:** none.
- **Verification:** `npm run typecheck && npm test && npx eslint app/actions/season-planner.ts && ! grep -n "err instanceof Error ? err.message" app/actions/season-planner.ts`
- **Commit:** `fix(season-planner): redact internal errors from action responses`
- **Status:** pending

### [TASK-018] Gate the choreography harness on the blocking route to users who can edit blocking
- **Finding:** prototype bleed (§0).
- **Evidence:** `app/[tenant]/(main)/production/[id]/blocking/page.tsx` L56–58 returns `<ChoreoHarnessClient />` for `?harness=choreo` right after the sign-in check, before roles are resolved (role resolution starts ~L101; `canEdit` is computed at L136). Any signed-in tenant member, including parents and students, gets the developer harness in place of the board. The harness is client-side and fixture-driven (no DB writes found), so this is an exposure and confusion issue, not data loss.
- **Target Files** (only one): `app/[tenant]/(main)/production/[id]/blocking/page.tsx`
- **Action:** move the harness branch below the `canEdit` computation. Render the harness only when `canEdit` is true. Otherwise fall through to the normal board.
- **Acceptance criteria:**
  - Staff with `manage_casting` still see the harness with `?harness=choreo`.
  - A parent or student with that URL sees the normal blocking board.
  - Signed-out visitors are still redirected to `/login`.
- **Dependencies:** none.
- **Verification:** `npm run typecheck && node --import tsx --test tests/unit/p1-hardening.test.ts tests/unit/choreo-motion-d4.test.ts && npx eslint "app/[tenant]/(main)/production/[id]/blocking/page.tsx"`
- **Commit:** `fix(blocking): gate choreo harness query on blocking edit permission`
- **Status:** pending

### [TASK-019] Reconcile planning docs with shipped work
- **Finding:** S5.
- **Evidence:**
  - `docs/FEATURE_ROADMAP.md` leaves D1–D3, E1–E3, F1–F3 and G1–G3 unchecked, but git shows them shipped (commits listed in §2).
  - `docs/COMPONENT_REFACTORING_HIT_LIST.md` rows 4–6 say Pending, but ledger TASK-004/005/006 are done.
  - `docs/BACKLOG.md` 1.1 is "ACTIVE".
  - The roadmap's operational reminder says to apply migrations "to Neon", but production Postgres is on a DigitalOcean droplet.
  - `app/plan.md` still describes a Baserow backend; archiving it is left to A.
- **Target Files:**
  - `docs/FEATURE_ROADMAP.md`
  - `docs/BACKLOG.md`
  - `docs/COMPONENT_REFACTORING_HIT_LIST.md`
  - **Not** `docs/CAMPAIGN_LEDGER.md`.
- **Action:**
  1. Check off shipped roadmap items with their commit short SHAs.
  2. Mark hit-list rows 4–6 Completed.
  3. Update BACKLOG 1.1 status to reflect completed decompositions, and note that 2.1 is still open (plaintext sandbox cookie).
  4. Correct the Neon reminder to "the production Postgres database".
- **Acceptance criteria:** every `[x]` has a commit ref that exists in `git log`; no code changes; `docs/CAMPAIGN_LEDGER.md` untouched.
- **Dependencies:** none.
- **Verification:** `test "$(git status --porcelain | grep -v '^?? docs/PLANNER_FINDINGS.md$' | grep -vE 'docs/(FEATURE_ROADMAP|BACKLOG|COMPONENT_REFACTORING_HIT_LIST)\.md$' | wc -l)" = 0 && npm run typecheck && npm test`
- **Commit:** `docs: reconcile roadmap, backlog, and refactoring hit list with shipped work`
- **Status:** pending

### Needs a wrapper change (writes `tests/`) and/or a manual check

### [TASK-021] Replace the plaintext sandbox cookie with a signed, expiring token (BACKLOG 2.1)
- **Finding:** S2. **Why it isn't Ralph-today:** `tests/unit/delta-audit-hardening.test.ts` L248 and L258 send `sandbox_access=sandbox-test-pass`, the raw password. A correct fix makes that test fail, and updating it is a `tests/` write. It also needs a manual browser check of the sandbox login.
- **Evidence:**
  - `app/sandbox/login/page.tsx` L16 is a client component that sets `document.cookie = "sandbox_access=" + password`. The cookie is readable by any script and equals the shared secret.
  - `middleware.ts` L37–49 compares it to `process.env.SANDBOX_PASSWORD` with `!==`.
  - `app/api/checkout/route.ts` L23–25 accepts the same cookie in place of a session.
  - The sandbox pages use mock data (`app/sandbox/check-in/page.tsx`), which limits impact.
- **Target Files:**
  - `app/sandbox/login/page.tsx`
  - a new server action, e.g. `app/actions/sandbox-login.ts`
  - `middleware.ts`
  - `app/api/checkout/route.ts`
  - a small new helper, e.g. `app/lib/sandbox-session.ts` (Web Crypto HMAC-SHA256, since middleware runs on the Edge runtime)
  - follow-up test update in `tests/unit/delta-audit-hardening.test.ts`
- **Action:**
  1. The server action verifies the submitted password with a constant-time comparison, then sets an HttpOnly, Secure, SameSite=Strict cookie `sandbox_access = "<expiryMs>.<hmac>"`, signed with a server secret (for example `NEXTAUTH_SECRET`, which `.env.example` lists).
  2. Middleware and checkout verify the HMAC and expiry. The raw password is never stored in a cookie.
- **Acceptance criteria:**
  - The correct password logs in; a wrong password stays on `/sandbox/login` (existing e2e `tests/ui-staff-dashboard.spec.ts` L24).
  - A cookie equal to the password is rejected.
  - An expired token is rejected.
  - `/api/checkout` keeps its 401 for unauthenticated requests.
- **Dependencies:** wrapper allow-list for `tests/`, or a human updates the unit test.
- **Verification:** `npm run typecheck && node --import tsx --test tests/unit/delta-audit-hardening.test.ts && npx playwright test tests/ui-smoke.spec.ts tests/ui-staff-dashboard.spec.ts` (Playwright only where the hermetic harness runs).
- **Commit:** `fix(auth): use signed expiring sandbox session cookie`
- **Status:** pending (blocked on wrapper change / manual check)

### [TASK-022] Give each check-in e2e test its own attendance record (Kiosk Probe isolation)
- **Finding:** S3. **Why it isn't Ralph-today:** it writes `tests/`, and possibly seed scripts, and needs Playwright with a database.
- **Evidence:**
  - `tests/ui-checkin-adversarial.spec.ts` L96, L205 and L261 and `tests/ui-offline-checkin.spec.ts` (L26, L60, L99) reset and mutate the QA student "Kiosk Probe".
  - `playwright.config.ts` is fully parallel by default outside isolated mode (`scripts/playwright-shards-lib.ts` ~L85–93), and PR #29 raises CI to 2 workers, so tests in different files can interleave on the same rows.
- **Target Files:**
  - `tests/ui-checkin-adversarial.spec.ts`
  - `tests/ui-offline-checkin.spec.ts`
  - `tests/helpers/` (shared reset helper)
  - `scripts/seed-qa-tenant.ts` only if new QA students are needed
- **Action:** give each test a dedicated QA student (e.g. "Kiosk Probe A/B/C/D"), seeded additively, and point each test's reset and assertions at its own student. Prefer dedicated students over serialising, so parallelism is kept.
- **Acceptance criteria:** the check-in specs pass with `--workers=2` and `--repeat-each=5` with 0 flakes; no production data touched.
- **Dependencies:** PR #29 merged; wrapper change or manual run; hermetic DB.
- **Verification:** `npx playwright test tests/ui-checkin-adversarial.spec.ts tests/ui-offline-checkin.spec.ts --workers=2 --repeat-each=5`
- **Commit:** `test(e2e): isolate check-in specs onto per-test attendance records`
- **Status:** pending (blocked on wrapper change)

### [TASK-023] Add a rentals Playwright smoke spec
- **Why it isn't Ralph-today:** it is test authoring in `tests/`, and needs Playwright plus a seeded database.
- **Evidence:** rentals has unit tests only (`tests/unit/rental-billing.test.ts`, `rental-crm.test.ts`, `rental-orders.test.ts`, `rentals-migration.test.ts`, `rentals-schema.test.ts`). No `tests/*.spec.ts` references rentals. Routes: `app/[tenant]/(main)/rentals/customers` and `app/[tenant]/(main)/rentals/orders`.
- **Target Files:** new `tests/ui-rentals.spec.ts` (reuse `tests/helpers/`).
- **Action:** as QA admin, open the rentals customers and orders pages and assert they render. Create a synthetic customer and order with a unique run suffix and assert they appear; clean up afterwards. Assert a parent cannot reach the staff rentals pages.
- **Acceptance criteria:** the spec passes 3/3 locally on the hermetic harness and in CI after PR #29.
- **Dependencies:** PR #29 merged; wrapper change; hermetic DB.
- **Verification:** `npx playwright test tests/ui-rentals.spec.ts --repeat-each=3`
- **Commit:** `test(e2e): add rentals customers and orders smoke coverage`
- **Status:** pending (blocked on wrapper change)

**Not ticketed: C9 (optimistic concurrency for scene saves).** `scenes` has no `updated_at` column (`db/schema/operations.ts` L212–244), and `normalizeBlockingData` (`app/lib/db/blocking-repo.ts` L101+) rebuilds the JSON from known keys, so a revision stored in `blocking_data` would be dropped. Either approach needs a design decision, and the first needs a migration. Keep it as a Next-roadmap design item.

**Summary of this batch:**
- **Runnable today (source or docs only):** TASK-010, TASK-011, TASK-012, TASK-013, TASK-014, TASK-015, TASK-016, TASK-017, TASK-018, TASK-019.
- **Wrapper change / manual check:** TASK-021, TASK-022, TASK-023.

**Best first ticket: TASK-007.** It's two files, demoable in under a minute, and removes a jump that every later choreography feature would inherit.

---
*Static-inspection findings are labelled. No secrets, logs or production records are included. Only this file was changed.*
