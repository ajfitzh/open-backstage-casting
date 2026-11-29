# Open Backstage — Product Backlog (Back Burner)

> **AGENT / DEVELOPER GUARDRAIL:** All items in this backlog are **DEFERRED** while we harden existing production features (Live Show-Week Control Plane, Multi-Cam LiveKit Feeds, Line-by-Line Blocking Board, Crew Intercom, and Offline Check-In). Do **not** implement items from this file unless explicitly instructed to promote a specific item.

---

## Priority Tier 1: High-Impact Post-Hardening Features
*Items that directly save director/volunteer time or build on existing schemas without cluttering the sidebar.*

### 1. Native iOS Feel, Haptics & Test Speed Guardrails
- **Scope:** Install `@capacitor/haptics` (`app/lib/haptics.ts`) for subtle tactile feedback on PTT press, Check-In taps, and Blocking cue snaps; lock `overscroll-behavior-y: none` and `select-none` on interactive controls; add route `loading.tsx` skeletons; add `performance.now()` timing logs and soft latency budgets to `npm test`.
- **Why Deferred:** Execute immediately as our primary hardening pass.

### 2. Automated Nightly Rehearsal & Show Reports
- **Scope:** One-click **"Generate Nightly Report"** button in Show Caller / Check-In that auto-compiles tonight's attendance/late arrivals, scenes run (`currentSceneLabel` / `onDeckSceneLabel` history), and tech/runner notes into a clean email/summary sent via Resend to Director, Music Director, Production Coordinator, and Executive Director.
- **Competitive Gap:** Matches CueCall's standout stage-management feature using data we already capture.

### 3. Season Planner: Versioned Script Library & Past-Show Archive
- **Scope:** Add a `[ Season Grid | Script Library & Archives ]` sub-tab inside Season Planner (zero new sidebar links). Store versioned scripts (`script_works`, `script_versions`, `script_version_lines` — e.g., `v1.0 (1972 Original)`, `v1.1 - Rehearsal Cuts`), export formatted `.txt` / printable PDF contractor copies immediately upon licensing, and archive past production runtimes, structured Props & Sets lists, and reusable blocking snapshots.

### 4. Cast "My Script" Line-Study Browser & Practice Mode
- **Scope:** Read-only drawer on `FamilyHubStudentCard.tsx` (gated by `productions.castScriptAccessEnabled`) highlighting the student's assigned character lines, flagging the immediately preceding cue line (`CUE`), displaying `Stage Move` badges where blocking keyframes exist, and providing a tap-to-reveal **Practice Mode** (plus optional zero-cloud-storage browser TTS cue reader and local `IndexedDB` self-recording clips).

---

## Priority Tier 2: Nice-to-Have Operational Enhancements
*Useful improvements once Tier 1 is shipped and battle-tested.*

### 5. Lobby Audition Queue Display (TV / Holding Room View)
- **Scope:** Public/lobby-safe read-only monitor showing `NOW IN SANCTUARY: Group X` and `ON DECK AT DOOR: Group Y` using First Name + Last Initial only (explicitly **omitting** headshots to reduce performer anxiety in the room).

### 6. UDM Pro / UniFi Protect RTSP-to-LiveKit Bridge Script
- **Scope:** Lightweight FFmpeg / Node ingest script running on the booth M1 MacBook Pro to pipe permanent UDM Pro UniFi Protect RTSP streams (`Lobby` and `Exterior` doors) into `${tenantSlug}-feed-lobby` and `${tenantSlug}-feed-exterior` without needing spare iPads.

### 7. Rehearsal Reference Track Links on Lyric Lines
- **Scope:** Allow Music Director to attach an unlisted YouTube or DigitalOcean Spaces MP3 reference link to `lyric` lines in `scene_script_lines` so cast can hear vocal parts in `CastScriptDrawer` without per-student audio uploads.

### 8. New Works & Staged Reading / Table Read Mode (One-Act Play Festival)
- **Scope:** Extend `scene_script_lines` and `production_live_state` to support live table reads and staged readings of original student/local one-act plays:
  - **Live "Follow the Room" Sync:** Stage manager or playwright taps **Next Line** on their controller and every cast member's music-stand tablet/phone auto-scrolls to the active line with their character highlighted so performers never lose their place.
  - **Rainbow-Page Revision Badges (`REV 2`):** Highlight lines changed since the previous script version in soft blue so actors see rewrites immediately without reprinting binders.
  - **Stage Directions Reader Flag:** Mark stage directions as **`Read Aloud`** (for a designated narrator/stage manager) vs. **`Silent / Actor Note`** so performers never stumble over whether to speak parentheticals.
  - **Line-Anchored Playwright Notes:** Tap any line during a table read to record a timestamped pacing/rewrite note and export a clean revision summary afterward.
  - **Festival Weekend Anthology Grouping:** Group 4–6 short one-act plays sharing one weekend, check-in desk, and overlapping cast so **Show Caller** rolls seamlessly from one play to the next.

---

## Priority Tier 3: Icebox / Explicitly Out of Scope (For Now)
*Avoid building unless organizational needs change:*
- **Full Client-Side SQLite Sync Engine:** Unnecessary complexity and multi-user conflict risk; lightweight `localStorage` + `IndexedDB` + optimistic React updates cover all offline church-basement needs.
- **Unmonitored Cast Direct Messaging:** Youth safety / COPPA risk; keep communications parent-linked and broadcast-oriented.
- **Full Production Accounting / Receipt Tracking:** Already handled externally by organizational accounting.
- **3D / CAD Stage Lighting Plots:** Over-engineered for youth/community theater workflows.
