# Component Refactoring Hit List & Build Agent Guide

> **DEVELOPER & BUILD AGENT DIRECTIVE:**
> This document serves as the authoritative hit list for decomposing monolithic UI components (>700 LOC) across the codebase.
> To prevent token exhaustion, burst-rate errors, and session timeouts, build agents **must execute refactoring in bounded, single-file increments** following the protocol below.

---

## 🛠️ Build Agent Operating Protocol (Single-Component SOP)

When assigned a component from this hit list, the build agent must follow these sequential phases:

### Phase 1: State & Logic Extraction
- Identify all `useState`, `useMemo`, `useCallback`, `useRef`, and custom business handlers.
- Extract these into a standalone custom hook file adjacent to the component or under `/app/hooks/` (e.g., `use<ComponentName>State.ts`).
- Export a clean interface representing state variables and action dispatchers.

### Phase 2: Atomic Presentation Decomposition
- Break down the JSX render tree into 2–4 cohesive presentation subcomponents under an adjacent directory (e.g., `/app/components/<domain>/parts/` or `components/`).
- Pass typed data and action callbacks down from the parent container.
- Isolate heavy third-party subtrees (e.g., Three.js canvases, audio synthesizers, sheet music score viewports) using `next/dynamic(..., { ssr: false })` with lightweight skeleton loaders.

### Phase 3: Parent Container Refactoring
- Keep the main entry component under **250 LOC**.
- Ensure all original props and exports remain 100% backward-compatible.

### Phase 4: Validation Gate
- Run `npm run typecheck` to guarantee zero TypeScript regressions.
- Run `npm run test` or relevant unit tests to verify behavior.
- Commit the refactored component and prompt for the next item.

---

## 📋 Standardized Prompt Template for Build Agents

Use this prompt template when initiating a refactoring job:

```markdown
You are in Build Mode. Please refactor this single component:
File: <INSERT FILE PATH HERE>

Instructions:
1. Extract state management, event handlers, and data transformations into a dedicated hook (e.g., `use<ComponentName>State.ts`).
2. Extract self-contained UI sections into 2–3 modular subcomponents under an adjacent subdirectory.
3. Keep the main entry component under 250 LOC without altering existing props or external functionality.
4. Run `npm run typecheck` to verify that no TypeScript errors or regressions were introduced.
```

---

## 🎯 Prioritized 28-Component Refactoring Queue (>700 LOC)

| Rank | File Path | Line Count | Primary Role & Complexity | Status |
|---|---|---|---|---|
| **1** | `/workspace/app/components/production/CostumePullSheet.tsx` | 179 LOC (was 1,315 LOC) | Barcode/QR tag generator, measurement comparisons, rack sorting logic, print stylesheets | Completed |
| **2** | `/workspace/app/[tenant]/(main)/(staff)/present/plan/WorshipPresenterClient.tsx` | 108 LOC (was ~1,420 LOC) | Liturgy plan builder, CCLI license tracker, dual-display canvas coordinator | Completed |
| **3** | `/workspace/app/components/ComplianceDashboard.tsx` | 213 LOC (was 1,341 LOC) | Multi-form compliance tracker, verification modal dispatchers, filtering states | Completed |
| **4** | `/workspace/app/[tenant]/(main)/(staff)/season-planner/SeasonPlannerClient.tsx` | ~1,280 LOC | Production calendar, venue lease conflict solver, budget calculator | Pending |
| **5** | `/workspace/app/[tenant]/(main)/rentals/customers/RentalCustomersClient.tsx` | 1,127 LOC | CRM client, customer billing balances, security deposits, contracts | Pending |
| **6** | `/workspace/app/[tenant]/(main)/production/[id]/blocking/BlockingStage2D.tsx` | 1,025 LOC | Stage vector renderer, SVG performer node dragging, multi-point keyframe interpolation | Pending |
| **7** | `/workspace/app/[tenant]/(main)/(staff)/reports/ledgers/FamilyLedgersClient.tsx` | 1,022 LOC | Accounting ledger, Stripe transaction sync, family balance adjustments | Pending |
| **8** | `/workspace/app/components/schedule/SchedulerClient.tsx` | 994 LOC | Rehearsal scheduler, conflict matrix overlays, multi-track timeline grid | Pending |
| **9** | `/workspace/app/[tenant]/(main)/production/[id]/volunteers/VolunteerShiftsClient.tsx` | 988 LOC | Shift assignment matrix, background check status tracking, check-in state | Pending |
| **10** | `/workspace/app/components/education/ClassPlanner.tsx` | 926 LOC | Multi-week curriculum outline, syllabus manager, instructor payouts | Pending |
| **11** | `/workspace/app/components/inventory/EquipmentInventoryClient.tsx` | 905 LOC | Audio/lighting asset registry, maintenance tickets, kit check-out and barcode logging | Pending |
| **12** | `/workspace/app/components/script/ScriptVocalPracticePlayer.tsx` | ~880 LOC | Web Audio API player, MIDI track mixer, pitch detection, A-B loop visualizer | Pending |
| **13** | `/workspace/app/[tenant]/(main)/inventory/props/PropInventoryClient.tsx` | 847 LOC | Prop storage locator, show check-out logs, repair status toggles, photo galleries | Pending |
| **14** | `/workspace/app/demo/choreo-harness/ChoreoHarnessClient.tsx` | 832 LOC | Three.js WebGL canvas wrapper, dance choreography parser, playback timeline scrubber | Pending |
| **15** | `/workspace/app/components/venues/VenueSpacesLeaseDrawer.tsx` | 816 LOC | Venue rate modeler, lease agreement editor, payment schedules, load-in/out windows | Pending |
| **16** | `/workspace/app/components/schedule/AutoSchedulerModal.tsx` | 810 LOC | Constraint-satisfaction heuristic solver, rehearsal schedule generator, conflict optimizer | Pending |
| **17** | `/workspace/app/[tenant]/(main)/production/[id]/playbill/PlaybillManagerClient.tsx` | 764 LOC | Headshot grid layout, cast bio editor, page imposition calculator, print exporter | Pending |
| **18** | `/workspace/app/components/education/ClassManagerModal.tsx` | 763 LOC | Semester class enrollment manager, tuition tier selector, student attendance logs | Pending |
| **19** | `/workspace/app/components/script/ScriptPdfUploadDropzone.tsx` | 757 LOC | Multi-page PDF renderer (`pdfjs-dist`), script OCR line parser, text token reconciler | Pending |
| **20** | `/workspace/app/[tenant]/(main)/production/[id]/blocking/BlockingBoardClient.tsx` | 752 LOC | Line-by-line script sync, cue firing triggers, multi-track audio playback engine | Pending |
| **21** | `/workspace/app/components/intercom/IntercomMiniBar.tsx` | ~750 LOC | LiveKit WebRTC channel switcher, push-to-talk (PTT) audio monitor, crew member roster | Pending |
| **22** | `/workspace/app/[tenant]/(main)/stage-feed/broadcast/BroadcasterClient.tsx` | ~740 LOC | WebRTC video streamer, camera/mic selector, connection quality analyzer | Pending |
| **23** | `/workspace/app/[tenant]/(main)/(staff)/present/operator/OperatorConsoleClient.tsx` | ~735 LOC | Dual-window display projector, blackout hotkeys, lower-third graphic switcher | Pending |
| **24** | `/workspace/app/[tenant]/(main)/production/[id]/foh/FohControlClient.tsx` | ~730 LOC | Digital lobby display controller, kiosk mode locks, slide rotation timing controls | Pending |
| **25** | `/workspace/app/[tenant]/audition-form/AuditionWizardClient.tsx` | 727 LOC | Multi-step candidate registration, photo capture modal, monologue/music attachment | Pending |
| **26** | `/workspace/app/[tenant]/(main)/education/EducationGrid.tsx` | 710 LOC | Class roster grid, instructor hiring workflows, student capacity meters | Pending |
| **27** | `/workspace/app/components/ActorProfileModal.tsx` | 706 LOC | Headshot modal, audition rubric history, conflict matrix, measurements editor | Pending |
| **28** | `/workspace/app/[tenant]/(main)/production/[id]/daily-call/DailyCallClient.tsx` | 705 LOC | Daily rehearsal callboard, automated text notification dispatcher, scene runner logs | Pending |
