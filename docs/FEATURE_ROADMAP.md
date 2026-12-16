# Staged — Master Feature Roadmap (Tracks A–G)

**Baseline:** Commit `d85757d` (`627` passing unit tests, 4 Playwright E2E suites).
**Operational Reminder:** Ensure Drizzle migrations `0007_class_syllabus_url.sql`, `0008_audition_callback_notified_at.sql`, `0009_people_background_check_date.sql`, `0010_production_stage_clock.sql`, `0011_production_run_timings.sql`, and `0012_production_live_captions.sql` are applied to Neon before live testing those columns.

---

## Track A: Live Show-Control & Booth Hardware Parity
*Target parity: OnTime, TheatreMix, Cue View, PromptBook, Chataigne.*
- [x] **A1. Green Room & Backstage Countdown Clock (`/stage-clock`):** Full-screen lobby/green-room timer ("5 min to Places", "Intermission"), hold alerts, and instant talent callouts synced across booth and backstage iPads.
- [x] **A2. Live Run-of-Show Stopwatch & Act/Scene Timer:** Performance-week timer logging actual scene durations vs. rehearsal averages, cumulative over/under pace, and post-show timing reports.
- [x] **A3. Wireless Mic & DCA Scene Plotter:** Per-scene wireless mic matrix flagging back-to-back mic swaps and exporting X32/Wing channel/DCA scene sheets.
- [x] **A4. Inline Script Cue Margin Flags (`LX`, `SQ`, `FLY`, `WARN`):** Cue badges anchored to dialogue lines in Script Reader/Teleprompter with one-tap `GO` advancement.
- [x] **A5. Projector Surtitles & Audience Captions View (`/captions`):** High-contrast captions view driven by the stage manager's live line scrubber.
- [x] **A6. Local OSC / MIDI Companion Relay Bridge:** Local WebSocket-to-UDP/OSC relay translating live `GO` presses into QLab and ETCnomad/EOS triggers.

## Track B: Stage Management Paperwork & Deck Automation
*Target parity: BackstageOS, Stagekeep, Scriptation.*
- [x] **B1. Automated Daily Call & Conflict Cross-Checker:** Cross-references scheduled scenes against cast assignments and approved family conflicts, flagging overlaps before publishing call sheets.
- [x] **B2. Scene-by-Scene Prop & Furniture Preset Deck Sheets:** Auto-generated preset checklists ("Before Act I Scene 3 — SL Prop Table") from 2D/3D Blocking Board placements.
- [x] **B3. Timed Quick-Change & Dresser Track Calculator:** Scans consecutive scenes + costume plots to flag turnarounds under 90 seconds for dresser assignment.
- [x] **B4. Script Revision Diffing & "Cut Pages" Distribution:** Script versioning highlighting changed/cut lines and notifying affected cast members.
- [x] **B5. Tech Week Shift & Booth Duty Roster:** Dedicated schedule grid for sound, spotlight, deck, and fly/curtain assignments per performance.

## Track C: Outbound Prop, Costume & Tech Rentals Business
*Built on existing `db/schema/rentals.ts` tables.*
- [x] **C1. Prop & Tech Inventory Catalog UI (`/inventory/props`):** CRUD catalog and QR labeling for props, set pieces, and AV gear.
- [x] **C2. External Renter & Sister-Theater CRM:** Directory of local schools, churches, and theater groups (`rental_customers`) with tax-exempt and deposit history.
- [x] **C3. Rental Order Builder & Availability Calendar:** Date-range booking (`rental_orders`, `rental_item_rates`) preventing double-booking across productions and external rentals.
- [x] **C4. Rental Invoices, Deposits & Return Inspection:** Automated Stripe/invoice billing, deposit hold/release, and return condition check-in.

## Track D: Director & Choreography Creative Tools
- [x] **D0. Audition Deck Filtering, Callback Compare & Promotion (J07):** Multi-role audition deck filtering, side-by-side callback comparisons, and candidate promotion workflows (`/auditions`, `/callbacks`).
- [ ] **D1. 3D Actor Eye-Level POV ("Sightline Check"):** Camera toggle in `BlockingStage3D` at actor height (`people.heightInches`) or front-row house seats.
- [ ] **D2. MusicXML Measure-to-Script & Rehearsal Track Sync:** Link MusicXML scores and vocal guide tracks to musical-number beats in Script Reader.
- [ ] **D3. Traffic-Flow Heatmaps & Collision Warnings:** Movement path overlays across consecutive beats in 2D/3D Blocking.

## Track E: Actor Line-Memorization & Practice Companion
*Target parity: Rehearsal Pro, ColdRead, LineLearner.*
- [ ] **E1. "Blackout / Peekaboo" Line-Memorization Mode:** Progressive 25/50/75/100% line hiding in `My Lines` with tap-to-peek while keeping cue lines visible.
- [ ] **E2. AI/TTS Scene Partner ("ColdRead" Mode):** Web Speech/TTS reading other characters' cue lines aloud with adjustable pauses and scene loops.
- [ ] **E3. Vocal Practice Player with A-B Looping & Speed Control:** Inline Script Reader audio player with 0.75x/1.0x tempo and A-B measure loops.

## Track F: Audience Playbill / Digital Program & Front-of-House
*Target parity: Playbillder, OnStage.*
- [ ] **F1. Auto-Generated Mobile Digital Playbill (`/program` + QR Poster):** Public mobile program pulling live cast rosters, bios, congrats ads, musical numbers, and credits.
- [ ] **F2. Print-Ready Playbill PDF Export:** Multi-page booklet layout generator (Cover, Director's Note, Cast & Bios, Musical Numbers, Congrats Ads, Credits).
- [ ] **F3. Front-of-House Lobby Display & Patron Check-In:** Ticket QR door-scanner mode plus lobby slideshow rotating headshots and congrats ads.

## Track G: Youth & School Theater Ops
*Target parity: SignUpGenius, Ludus, StageManager.tech.*
- [ ] **G1. Background-Check-Gated Volunteer Shift Sign-Ups:** Performance-night and load-in/strike shift board gated by volunteer background-check clearance status.
- [ ] **G2. Multi-Show Season Pass & Family Household Ledger:** Unified family billing across shows, classes, tickets, and ads with sibling discounts and scholarships.
- [ ] **G3. End-of-Run "Show Archive & Reuse Pack":** One-click archive bundling final blocking JSON, cue sheets, costume plot, timings, and program for future revivals.

---

## Prompt-Readiness Template (Expand Right Before Implementing Any Item)
When starting any milestone above, expand it with:
1. **File & Schema Anchors:** Exact existing routes, components, repos, and `db/schema/` tables to extend (avoid duplicate tables/components).
2. **Guardrails:** Required `requirePermission(...)` gate, Zod schema in `app/lib/action-schemas.ts`, cache invalidation (`revalidateCacheTag` / `revalidatePath`), and whether a Drizzle migration is required.
3. **Done Criteria:** New unit tests in `tests/unit/` (plus Playwright E2E if user-facing), `npx tsc --noEmit && npm test` passing, and checking off `[x]` in `docs/FEATURE_ROADMAP.md` in the same commit.
