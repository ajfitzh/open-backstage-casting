# Antigravity quality tickets: a11y, phone UX, keyboard, money/permission branches

Baseline on `main` @ `36fc6b7`, Node 24, `npm run test:coverage`: **94.31% lines, 77.26% branches, 90.14% functions**.

Floors today: lines 80, branches 65, functions 75 in `package.json` `test:coverage`, `scripts/check-coverage.ts` `DEFAULT_THRESHOLDS`, `.github/workflows/ci.yml`, and `tests/unit/check-coverage.test.ts`.

Paste one ticket at a time. Each ticket is self-contained. Run tickets in order. Later tickets assume earlier ones may already have landed, but each ticket still names its own files.

One ticket = one branch = one PR named `quality/ticket-NN-<slug>`. Do not merge. Do not skip tests or add coverage ignores to make numbers pass. Fake data only (`@qa.test`, `@<tenant>.scn.test`). No real people, no minors' media.

CI jobs that must stay green: **Typecheck & Unit Tests**, **verify**, **Playwright test**. Playwright CI currently runs `npx playwright test --project=smoke --project=scenarios`. New UI specs must match `tests/ui-*.spec.ts` (project `smoke`) or `tests/e2e/scenarios*.spec.ts` (project `scenarios`). If a ticket adds a Playwright project, it must also add that project to `.github/workflows/playwright.yml`.

## Shared harness (read once)

- App: Next.js tenant routes under `app/[tenant]/...`. Local Playwright origin is `http://qa.localhost:<port>` via `QA_ORIGIN` in `tests/helpers/playwright-origin.ts`.
- QA seed (`npm run db:seed-qa`): `admin@qa.test`, `director@qa.test`, `music@qa.test` (Staff / Music Director), `checkin@qa.test` (Check In Team), `parent@qa.test` (Parent/Guardian). Password helper: `QA_PASSWORD` in `tests/helpers/qa-tenant.ts`. Login helper: `loginAsQaUser` / `loginAsQaAdmin` / `loginAsQaParent`. Active production: `resolveActiveProductionId`.
- Auth setup file `tests/auth.setup.ts` is for the `chromium` project (`e2e-sandbox`), which CI does **not** run. Prefer QA helpers or the scenario fixture.
- Scenario harness: `docs/testing-scenarios.md`, fixture `createScenario` + `enterScenarioAs` in `tests/helpers/scenario.ts`, journeys in `tests/e2e/scenarios-phase-a.spec.ts`. Personas: `director`, `artistic`, `volunteerCoordinator`, `checkin`, `parent`, `customer`. Fake clock via `page.clock.install`. Scenarios used here: `auditions-open`, `volunteer-check-in`, `tickets-on-sale`, `ticket-purchased`. Enable with `ENABLE_TEST_SCENARIOS=true`. Never set that on Production.
- Dark theme: `app/layout.tsx` (`bg-zinc-950`), staff shell `app/[tenant]/(main)/layout.tsx`, parent surfaces `data-theme-surface="parent"` (`app/globals.css`).
- Unit tests: `node --import tsx --test tests/unit/<file>.test.ts`. Postgres: `installDbCache` from `tests/unit/helpers/db-cache-mock.ts`. Stripe: `installStripeHttpStub` from `tests/unit/helpers/stripe-stub.ts`. Restore env in `afterEach`.
- Node coverage only counts modules a test **imports**. Files missing from the coverage table are 0% until imported.

If a ticket's paths, roles, or helpers do not match the code, stop and report. Do not invent routes.

---

## Area 1 — Accessibility sweep (WCAG 2.2 AA)

### Ticket 01 — Axe setup, shared helper, and baseline

**ID:** 01  
**Title:** Add `@axe-core/playwright`, shared helper, and a burn-down baseline  
**Why:** Existing violations must be listed and fixed over later tickets without failing CI on day one.  
**Size:** M  
**Depends on:** none  
**Branch / PR:** `quality/ticket-01-axe-setup`

**Files to touch:**
- `package.json`, `package-lock.json` (add `@axe-core/playwright` as a devDependency)
- `tests/helpers/a11y.ts` (new)
- `tests/a11y-baseline.json` (new)
- `tests/ui-a11y-setup.spec.ts` (new)
- `playwright.config.ts` only if a dedicated project is required; prefer matching `ui-*.spec.ts` so project `smoke` picks it up

**Pattern to copy:** `tests/ui-smoke.spec.ts` for public navigation; `tests/helpers/qa-tenant.ts` for login.

**Steps:**
1. Install `@axe-core/playwright`.
2. In `tests/helpers/a11y.ts` export `runAxe(page, { include?, disableRules? })` that runs axe with WCAG 2.2 AA tags (`wcag2a`, `wcag2aa`, `wcag21aa`, `wcag22aa`) and returns violations `{ id, impact, nodes[].target, help }`.
3. Export `assertAgainstBaseline(pageId, violations)` that loads `tests/a11y-baseline.json`. Fail only when a violation fingerprint (`pageId + rule id + target`) is **absent** from the baseline. Existing fingerprints pass.
4. Export `writeBaseline` used only when `A11Y_UPDATE_BASELINE=1`. Default CI path never rewrites the file.
5. Add `tests/ui-a11y-setup.spec.ts` that opens `QA_ORIGIN + "/login"`, runs the helper, and asserts against the baseline. Seed the baseline from that first run (commit the JSON).
6. Do **not** fail CI on baseline violations. Do **not** add the sweep as blocking yet (ticket 28).

**Verify:**
```bash
npx playwright test tests/ui-a11y-setup.spec.ts --project=smoke
```

**Done:** Package installed; helper + baseline exist; setup spec passes on CI smoke; new violations would fail; known login violations are listed in the baseline JSON.

---

### Ticket 02 — Sweep: login and public pages

**ID:** 02  
**Title:** Axe sweep of login, marketing, legal, and workspace pages  
**Why:** Unauthenticated visitors hit these pages first.  
**Size:** S  
**Depends on:** 01  
**Branch / PR:** `quality/ticket-02-a11y-public`

**Files to touch:** `tests/ui-a11y-public.spec.ts`, `tests/a11y-baseline.json`

**Pattern to copy:** `tests/ui-smoke.spec.ts`, `tests/ui-a11y-setup.spec.ts`

**Pages (real routes):**
- `/` on the marketing host (`app/home/page.tsx`) and `/login` (`app/home/login/page.tsx`), `/workspaces` (`app/home/workspaces/page.tsx`)
- `/privacy`, `/terms`
- Tenant: `qa` `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/audition-form`, `/tickets`, `/lobby`, `/playbill`, `/archive`, `/classes`

**Steps:** Visit each page (no login except where the route redirects). Run `runAxe`. Merge fingerprints into the baseline. Keep the spec green via the baseline.

**Verify:** `npx playwright test tests/ui-a11y-public.spec.ts --project=smoke`

**Done:** Spec covers every listed route; baseline lists current violations; CI smoke stays green.

---

### Ticket 03 — Sweep: director / staff

**ID:** 03  
**Title:** Axe sweep of director and staff workspace pages  
**Why:** Staff run the season from these screens on a dark theme.  
**Size:** M  
**Depends on:** 01  
**Branch / PR:** `quality/ticket-03-a11y-staff`

**Files to touch:** `tests/ui-a11y-staff.spec.ts`, `tests/a11y-baseline.json`

**Pattern to copy:** `tests/ui-staff-dashboard.spec.ts`, `loginAsQaAdmin`, `resolveActiveProductionId`

**Login:** `admin@qa.test` (also open `/` as `director@qa.test` if the staff home differs).

**Pages:** `/` staff home, `/settings`, `/box-office`, `/messages`, `/analytics`, `/donations`, `/venues`, `/inventory`, `/reports`, `/reports/ledgers`, `/production/<id>`, `/production/<id>/roster`, `/production/<id>/schedule`, `/production/<id>/daily-call`, `/production/<id>/foh`, `/production/<id>/volunteers`, `/production/<id>/report`

**Steps:** Log in, resolve production id, visit each path, axe + baseline.

**Verify:** `npx playwright test tests/ui-a11y-staff.spec.ts --project=smoke`

**Done:** All listed staff routes scanned; baseline updated; smoke green.

---

### Ticket 04 — Sweep: artistic team

**ID:** 04  
**Title:** Axe sweep of artistic / casting pages  
**Why:** Audition scoring and cast publish are high-stakes staff flows.  
**Size:** S  
**Depends on:** 01  
**Branch / PR:** `quality/ticket-04-a11y-artistic`

**Files to touch:** `tests/ui-a11y-artistic.spec.ts` and/or `tests/e2e/scenarios-a11y-artistic.spec.ts`, `tests/a11y-baseline.json`

**Pattern to copy:** `tests/e2e/scenarios-phase-a.spec.ts` (director scores; artistic publishes)

**Login:** QA `music@qa.test` and/or scenario persona `artistic`. Prefer scenario `auditions-open` for `/production/<id>/auditions` and `casting-night` for `/production/<id>/casting`.

**Pages:** `/production/<id>/auditions`, `/callbacks`, `/casting`, `/cast`, `/team`, `/script`, `/production` (creative hub `app/[tenant]/(main)/(creative)/production/page.tsx`)

**Steps:** Enter as artistic/staff, open each page, run `runAxe`, merge fingerprints into the baseline. Prefer one spec file: `tests/e2e/scenarios-a11y-artistic.spec.ts` if using the scenario fixture.

**Verify:** `npx playwright test tests/ui-a11y-artistic.spec.ts --project=smoke`  
If the spec uses the scenario fixture, name it `tests/e2e/scenarios-a11y-artistic.spec.ts` and run `--project=scenarios`.

**Done:** Artistic routes scanned under a real artistic/staff login; baseline updated.

---

### Ticket 05 — Sweep: check-in volunteer

**ID:** 05  
**Title:** Axe sweep of check-in kiosk and audition check-in  
**Why:** Volunteers use these screens on show day, often on a phone.  
**Size:** S  
**Depends on:** 01  
**Branch / PR:** `quality/ticket-05-a11y-checkin`

**Files to touch:** `tests/e2e/scenarios-a11y-checkin.spec.ts`, `tests/a11y-baseline.json`

**Pattern to copy:** scenario journey “check-in volunteer can tap a cast member in” in `tests/e2e/scenarios-phase-a.spec.ts`

**Login:** scenario `volunteer-check-in` as `checkin`. Also QA `checkin@qa.test` on `/production/<id>/rehearsal-check-in?kiosk=1` if the scenario job is unavailable locally.

**Pages:** `/production/<id>/rehearsal-check-in?kiosk=1`, `/production/<id>/audition-check-in`, `/box-office` (door scan lives on `BoxOfficeClient`)

**Steps:** Create `volunteer-check-in`, enter as `checkin`, visit each page, axe + baseline.

**Verify:** `npx playwright test tests/e2e/scenarios-a11y-checkin.spec.ts --project=scenarios`

**Done:** Check-in routes scanned as Check In Team; baseline updated; scenarios project green.

---

### Ticket 06 — Sweep: parent / family

**ID:** 06  
**Title:** Axe sweep of Family Hub and family settings  
**Why:** Parents use these pages for schedule, conflicts, and student profiles.  
**Size:** S  
**Depends on:** 01  
**Branch / PR:** `quality/ticket-06-a11y-parent`

**Files to touch:** `tests/ui-a11y-parent.spec.ts`, `tests/a11y-baseline.json`

**Pattern to copy:** parent path in `tests/e2e/smoke.spec.ts` (`/` and `/settings/family`)

**Login:** `parent@qa.test`. Optional scenario `rehearsals-week-1` as `parent`.

**Pages:** `/` (Family Hub, `app/[tenant]/(main)/page.tsx`), `/settings/family`, `/audition-form`, `/settings`

**Steps:** Log in as parent, visit each page, axe + baseline.

**Verify:** `npx playwright test tests/ui-a11y-parent.spec.ts --project=smoke`

**Done:** Parent routes scanned; baseline updated.

---

### Ticket 07 — Sweep: public ticket buyer

**ID:** 07  
**Title:** Axe sweep of public ticket purchase and order confirmation  
**Why:** Buyers complete checkout without a staff login.  
**Size:** S  
**Depends on:** 01  
**Branch / PR:** `quality/ticket-07-a11y-tickets`

**Files to touch:** `tests/e2e/scenarios-a11y-tickets.spec.ts`, `tests/a11y-baseline.json`

**Pattern to copy:** `tests/e2e/tickets-and-donations.spec.ts` (mock Stripe; never call stripe.com), scenario `tickets-on-sale` / `ticket-purchased`

**Pages:** `/tickets`, `/tickets?show=<id>`, `/tickets/order/<sessionId>` using the seeded QA confirmed session in `tests/ui-tickets-checkout.spec.ts` (`qa_e2e_confirmed_session`) or scenario `ticket-purchased`.

**Steps:** Open each public ticket route, mock Stripe, axe + baseline. Do not complete a live payment.

**Verify:** `npx playwright test tests/e2e/scenarios-a11y-tickets.spec.ts --project=scenarios`

**Done:** Public ticket routes scanned; Stripe mocked; baseline updated.

---

### Ticket 08 — Fix: color contrast on public and login (dark theme)

**ID:** 08  
**Title:** Burn down `color-contrast` on login and public pages  
**Why:** The default chrome is `bg-zinc-950` with muted zinc text.  
**Size:** M  
**Depends on:** 02  
**Branch / PR:** `quality/ticket-08-contrast-public`

**Files to touch:** only components reported by the sweep for ticket 02 pages. Likely: `app/[tenant]/login/LoginClient.tsx`, `app/home/login/page.tsx`, `app/home/layout.tsx`, `app/privacy/page.tsx`, `app/terms/page.tsx`, `app/components/tickets/PublicBoxOfficeClient.tsx`. Confirm with the sweep; do not edit unrelated files.

**How to find:** run ticket 02's spec (or `A11Y_UPDATE_BASELINE=1` locally) and filter baseline / axe output for `color-contrast` on public page ids.

**Pattern to copy:** existing muted-but-passing text such as `text-zinc-100` on `bg-zinc-950` in `app/layout.tsx`. Keep the dark theme.

**Steps:** Raise contrast to WCAG AA (4.5:1 body, 3:1 large text). Re-run the public sweep. Remove fixed fingerprints from `tests/a11y-baseline.json`. Do not disable the `color-contrast` rule.

**Verify:** `npx playwright test tests/ui-a11y-public.spec.ts --project=smoke`

**Done:** No remaining `color-contrast` baseline entries for ticket 02 page ids; public sweep green.

---

### Ticket 09 — Fix: color contrast on staff, parent, and check-in

**ID:** 09  
**Title:** Burn down `color-contrast` on authenticated dark and parent surfaces  
**Why:** Staff zinc-500 labels and parent cream/dark surfaces fail contrast most often.  
**Size:** M  
**Depends on:** 03, 05, 06  
**Branch / PR:** `quality/ticket-09-contrast-app`

**Files to touch:** only files named by remaining `color-contrast` nodes from tickets 03–06. Likely: `app/components/StaffSidebar.tsx`, `app/components/production/CheckInKioskClient.tsx`, `app/components/settings/FamilyProfileClient.tsx`, `app/[tenant]/(main)/layout.tsx`. Confirm with the sweep.

**How to find:** re-run staff, check-in, and parent a11y specs; filter `color-contrast`.

**Pattern to copy:** ticket 08 contrast fixes.

**Steps:** Fix remaining contrast on those page ids. Shrink the baseline. Parent light theme (`data-theme-surface="parent"`) must still pass.

**Verify:** `npx playwright test tests/ui-a11y-staff.spec.ts tests/ui-a11y-parent.spec.ts --project=smoke` and the check-in scenarios spec.

**Done:** No remaining `color-contrast` baseline entries for staff/parent/check-in page ids from tickets 03, 05, 06.

---

### Ticket 10 — Fix: accessible names on login, tickets, and check-in

**ID:** 10  
**Title:** Give buttons, icons, and inputs accessible names on public and check-in forms  
**Why:** Several key fields use placeholder-only names; icon buttons can be unnamed.  
**Size:** M  
**Depends on:** 02, 05, 07  
**Branch / PR:** `quality/ticket-10-names-public-checkin`

**Files to touch:** confirm with axe rules `button-name`, `link-name`, `label`, `input-button-name`, `select-name`. Known suspects:
- `app/[tenant]/login/LoginClient.tsx` — email/password inputs have placeholders and no `<label>` / `aria-label`
- `app/components/production/CheckInKioskClient.tsx` — search placeholder `Search student name...`; Tap In / Tap Out need a name that includes the student
- `app/components/tickets/PublicBoxOfficeClient.tsx` — quantity is labeled; confirm buyer inputs stay labeled
- `app/components/SidebarShell.tsx` — collapse control has `title` only

**How to find:** run tickets 02, 05, 07 sweeps; filter those axe ids.

**Pattern to copy:** `PublicBoxOfficeClient` quantity buttons (`aria-label="Decrease quantity"`).

**Steps:** Add visible labels or `aria-label`s. Keep existing Playwright placeholders working (`getByPlaceholder(/Email or Username|Email Address/i)` in `tests/helpers/qa-tenant.ts`). Shrink the baseline.

**Verify:** `npx playwright test tests/ui-a11y-public.spec.ts tests/ui-a11y-setup.spec.ts --project=smoke` plus the check-in and tickets a11y specs.

**Done:** Those axe rules are gone from the baseline for the pages in tickets 02, 05, and 07.

---

### Ticket 11 — Fix: accessible names on staff, artistic, and family chrome

**ID:** 11  
**Title:** Name icon buttons and unlabeled controls on staff, artistic, and Family Hub  
**Why:** Dense production UIs use icon-only actions.  
**Size:** M  
**Depends on:** 03, 04, 06  
**Branch / PR:** `quality/ticket-11-names-staff-family`

**Files to touch:** only files reported by `button-name` / `link-name` / `label` on tickets 03, 04, 06. Likely: `app/components/StaffSidebar.tsx`, `app/components/globalappheader/client.tsx`, `app/components/casting/FamilyHubStudentCard.tsx`, `app/components/auditions/ScoringSidebar.tsx`, `app/components/casting/FamilyConflictModal.tsx`.

**How to find:** re-run staff, artistic, and parent a11y specs.

**Pattern to copy:** Staff sidebar Quick Jump already has `aria-label="Open Quick Jump"`.

**Steps:** Re-run the staff, artistic, and parent sweeps. Add names/labels only on reported nodes. Shrink the baseline.

**Verify:** staff + parent smoke a11y specs and the artistic a11y spec.

**Done:** Name/label violations cleared from the baseline for tickets 03, 04, and 06 page ids.

---

### Ticket 12 — Fix: heading order

**ID:** 12  
**Title:** Repair heading order on swept pages  
**Why:** Skipped or missing `h1`s break screen-reader page structure.  
**Size:** M  
**Depends on:** 02–07  
**Branch / PR:** `quality/ticket-12-heading-order`

**Files to touch:** pages/components with axe `heading-order` or missing `h1`. Known structure:
- Login has `<h1>Portal Login</h1>` in `LoginClient.tsx`
- Public tickets has `<h1>` in `PublicBoxOfficeClient.tsx`
- Check-in kiosk uses `<h1>{event.name}</h1>` then student `<h3>` in `CheckInKioskClient.tsx`
- Family conflict modal uses `<h3>` with no dialog heading role

**How to find:** re-run all a11y specs; filter `heading-order` and `page-has-heading-one`.

**Pattern to copy:** one `h1` per page, then sequential `h2`/`h3`.

**Steps:** Fix only reported pages. Shrink the baseline.

**Verify:** all `tests/ui-a11y-*.spec.ts --project=smoke` and `tests/e2e/scenarios-a11y-*.spec.ts --project=scenarios`

**Done:** No remaining heading-order / page-has-heading-one baseline entries for swept page ids.

---

### Ticket 13 — Fix: landmarks and skip-to-content

**ID:** 13  
**Title:** Add skip link and unique landmarks on the app shell and public pages  
**Why:** There is no skip-to-content link today; staff `<main>` wraps a nested production layout; public pages often lack landmarks.  
**Size:** M  
**Depends on:** 02, 03, 06  
**Branch / PR:** `quality/ticket-13-landmarks-skip`

**Files to touch:**
- `app/layout.tsx` or `app/[tenant]/(main)/layout.tsx` — skip link to the existing `<main data-app-scroll-root="">`
- `app/components/StaffSidebar.tsx` already has `<nav aria-label="Primary Navigation">`
- `app/components/SidebarShell.tsx` `<aside>`
- `app/components/globalappheader/client.tsx` `<header>`
- Public layouts: `app/home/layout.tsx`, login/tickets/audition-form wrappers
- `tests/ui-a11y-*.spec.ts` baselines for `landmark-*`, `region`, `bypass`

**How to find:** axe ids `bypass`, `landmark-one-main`, `landmark-unique`, `region`.

**Pattern to copy:** existing `<nav aria-label="Primary Navigation">` and `<main data-app-scroll-root="">`.

**Steps:** Add a visible-on-focus “Skip to content” link as the first focusable element. Ensure one `main`, named `nav`, and `header` where the chrome exists. Nested `<main>` in production pages (for example `roster/page.tsx`) should become a `div` or `section` if the shell already has `main`. Shrink the baseline.

**Verify:** `npx playwright test tests/ui-a11y-setup.spec.ts tests/ui-a11y-public.spec.ts tests/ui-a11y-staff.spec.ts tests/ui-a11y-parent.spec.ts --project=smoke`

**Done:** Skip link exists and moves focus to `main`; landmark violations for swept shells are gone from the baseline.

---

## Area 2 — Phone-viewport journeys

Add project `phone` in `playwright.config.ts` using `devices["iPhone 13"]` (390×844) matching `tests/ui-phone-*.spec.ts`. Ticket 14 adds the project and CI wiring; later phone tickets reuse it.

Target size: **goal 44×44 CSS px**; **hard floor 24×24** (WCAG 2.5.8). Fail the test if any primary control is under 24. Prefer 44 for Tap In, checkout, and door-sale submit. Also assert `document.documentElement.scrollWidth <= viewport width` and that the primary action is in view without zoom.

Known small targets today: public ticket quantity buttons are `w-9 h-9` (36px) in `PublicBoxOfficeClient.tsx`.

### Ticket 14 — Phone: volunteer check-in on show day

**ID:** 14  
**Title:** iPhone journey for volunteer check-in  
**Why:** Show-day check-in is done on a phone at the door.  
**Size:** M  
**Depends on:** none (harness already exists); 05 if you want axe names first  
**Branch / PR:** `quality/ticket-14-phone-checkin`

**Files to touch:** `playwright.config.ts`, `.github/workflows/playwright.yml` (add `--project=phone`), `tests/ui-phone-checkin.spec.ts`, and UI only if assertions fail (`CheckInKioskClient.tsx`)

**Pattern to copy:** `tests/e2e/scenarios-phase-a.spec.ts` check-in journey; `tests/e2e/day1-auth.spec.ts` already uses 390×844

**Steps:** Create scenario `volunteer-check-in`, enter as `checkin`, open `/production/<id>/rehearsal-check-in?kiosk=1`. Assert search, Scan QR, Tap In ≥24 (goal 44), no horizontal overflow, Tap In visible. Tap the fake cast member in.

**Verify:** `npx playwright test tests/ui-phone-checkin.spec.ts --project=phone`

**Done:** Phone project exists and runs in Playwright CI; check-in journey passes the three assertions.

---

### Ticket 15 — Phone: door sales

**ID:** 15  
**Title:** iPhone journey for walk-up door sales  
**Why:** Box office sells tickets on a phone in the lobby.  
**Size:** M  
**Depends on:** 14  
**Branch / PR:** `quality/ticket-15-phone-door-sales`

**Files to touch:** `tests/ui-phone-door-sales.spec.ts`, `app/components/tickets/BoxOfficeOpsPanel.tsx` / `BoxOfficeClient.tsx` if targets or overflow fail

**Pattern to copy:** `loginAsQaAdmin`, `QA_ORIGIN`, `/box-office`. Form heading: `Walk-Up Door Sale / Comp Issue`.

**Steps:** Log in as `admin@qa.test` or scenario `tickets-on-sale` as `director`. Open `/box-office`. Assert performance select, buyer, quantity, payment, and submit meet the target-size rules; no horizontal scroll; submit visible. Use fake buyer `Walk-Up Guest`. Do not use real payment hardware.

**Verify:** `npx playwright test tests/ui-phone-door-sales.spec.ts --project=phone`

**Done:** Door-sale form usable at iPhone size with the assertions above.

---

### Ticket 16 — Phone: parent / family hub

**ID:** 16  
**Title:** iPhone journey for Family Hub  
**Why:** Parents check schedule and conflicts from a phone.  
**Size:** S  
**Depends on:** 14  
**Branch / PR:** `quality/ticket-16-phone-family`

**Files to touch:** `tests/ui-phone-family.spec.ts`, family hub components if assertions fail

**Pattern to copy:** `loginAsQaParent`, smoke parent paths `/` and `/settings/family`

**Steps:** Log in as `parent@qa.test`. Open `/` and `/settings/family`. Assert primary actions (theme toggle, Report Rehearsal Conflict, profile save) meet target size; no horizontal overflow; primary action visible. Fake family only (Sam Tester / Maya Tester).

**Verify:** `npx playwright test tests/ui-phone-family.spec.ts --project=phone`

**Done:** Family Hub and family settings pass the phone assertions.

---

### Ticket 17 — Phone: buying a ticket

**ID:** 17  
**Title:** iPhone journey for public ticket purchase  
**Why:** Buyers purchase from a phone; quantity buttons are currently 36px.  
**Size:** M  
**Depends on:** 14  
**Branch / PR:** `quality/ticket-17-phone-tickets`

**Files to touch:** `tests/ui-phone-tickets.spec.ts`, `app/components/tickets/PublicBoxOfficeClient.tsx` (raise quantity controls toward 44px)

**Pattern to copy:** `tests/e2e/tickets-and-donations.spec.ts` (mock `/api/tickets/checkout` and abort Stripe). Scenario `tickets-on-sale` optional.

**Steps:** Open `QA_ORIGIN/tickets`. Pick a performance, set quantity, fill fake buyer `Alex Buyer` / `alex@qa.test`. Assert quantity +/-, checkout CTA ≥24 (goal 44), no horizontal overflow, checkout visible without zoom. Stop at the mocked Stripe handoff.

**Verify:** `npx playwright test tests/ui-phone-tickets.spec.ts --project=phone`

**Done:** Purchase form passes phone assertions; quantity buttons at least 24px and preferably 44px.

---

## Area 3 — Keyboard and focus

Global focus CSS already exists: `app/globals.css` `:focus-visible { outline: 2px solid ... }`. Many inputs use `outline-none` and only a border color change. Tests must tab and assert a visible focus indicator (outline or equivalent 2px ring). `outline-none` without a replacement fails.

### Ticket 18 — Keyboard: login and skip link

**ID:** 18  
**Title:** Tab order and visible focus on tenant login  
**Why:** Login is the first authenticated step; skip link must be reachable.  
**Size:** S  
**Depends on:** 13  
**Branch / PR:** `quality/ticket-18-keyboard-login`

**Files to touch:** `tests/ui-keyboard-login.spec.ts`, `app/[tenant]/login/LoginClient.tsx` if focus is invisible

**Pattern to copy:** `tests/helpers/qa-tenant.ts` login sequence

**Steps:** Open `/login`. Tab through email, password, Forgot password, Enter Dashboard. Assert each focused control has a visible indicator. After ticket 13, first Tab on an authenticated page lands on Skip to content.

**Verify:** `npx playwright test tests/ui-keyboard-login.spec.ts --project=smoke`

**Done:** Login tab order is usable; focus is visible; skip link works if ticket 13 landed.

---

### Ticket 19 — Keyboard: audition sign-up and scoring

**ID:** 19  
**Title:** Keyboard path through audition form and scoring ballot  
**Why:** Families register and judges score without a mouse.  
**Size:** M  
**Depends on:** 18  
**Branch / PR:** `quality/ticket-19-keyboard-auditions`

**Files to touch:** `tests/ui-keyboard-auditions.spec.ts` and/or `tests/e2e/scenarios-keyboard-auditions.spec.ts`, `app/[tenant]/audition-form/AuditionWizardClient.tsx`, `app/components/auditions/ScoringSidebar.tsx` as needed

**Pattern to copy:** parent `/audition-form` in `tests/e2e/smoke.spec.ts`; director scoring in `scenarios-phase-a.spec.ts`

**Steps:** Tab the public/parent audition wizard first step. Then scenario `auditions-open` as `director`: open Audition Deck, tab to Save Ballot, confirm visible focus. Do not submit a real payment.

**Verify:** the new spec on `--project=smoke` or `--project=scenarios`

**Done:** Both forms are fully keyboard reachable with visible focus.

---

### Ticket 20 — Keyboard: ticket checkout

**ID:** 20  
**Title:** Keyboard path through public ticket checkout  
**Why:** Buyers must complete purchase without a pointer.  
**Size:** S  
**Depends on:** 18  
**Branch / PR:** `quality/ticket-20-keyboard-checkout`

**Files to touch:** `tests/ui-keyboard-checkout.spec.ts`, `PublicBoxOfficeClient.tsx` if needed

**Pattern to copy:** `tests/e2e/tickets-and-donations.spec.ts`

**Steps:** Open `/tickets`, tab performance → quantity → name → email → checkout. Visible focus on each. Mock Stripe.

**Verify:** `npx playwright test tests/ui-keyboard-checkout.spec.ts --project=smoke`

**Done:** Checkout is keyboard complete through the mocked handoff.

---

### Ticket 21 — Keyboard: check-in

**ID:** 21  
**Title:** Keyboard path through the check-in kiosk  
**Why:** A volunteer may not have a working pointer on a shared device.  
**Size:** S  
**Depends on:** 18  
**Branch / PR:** `quality/ticket-21-keyboard-checkin`

**Files to touch:** `tests/e2e/scenarios-keyboard-checkin.spec.ts`, `CheckInKioskClient.tsx` if needed

**Pattern to copy:** scenarios-phase-a check-in journey

**Steps:** Scenario `volunteer-check-in` as `checkin`. Tab to search, Scan QR, Tap In. Visible focus. Activate Tap In with Enter/Space.

**Verify:** `npx playwright test tests/e2e/scenarios-keyboard-checkin.spec.ts --project=scenarios`

**Done:** Check-in primary actions work from the keyboard.

---

### Ticket 22 — Keyboard: dialogs (focus trap, Escape, restore)

**ID:** 22  
**Title:** Dialog focus moves in, Escape closes, focus returns to the trigger  
**Why:** Several dialogs lack `role="dialog"` or Escape handling.  
**Size:** M  
**Depends on:** 18  
**Branch / PR:** `quality/ticket-22-keyboard-dialogs`

**Files to touch:** `tests/ui-keyboard-dialogs.spec.ts`, and the dialogs under test:
- `app/components/QuickJumpPalette.tsx` — already `role="dialog"`, Escape closes; confirm focus return
- `app/components/casting/FamilyConflictModal.tsx` — overlay form, **no** `role="dialog"`, **no** Escape
- `app/components/auditions/CallbackInviteModal.tsx` — has `role="dialog"`
- `app/[tenant]/(main)/production/[id]/blocking/PasteScriptModal.tsx` if reachable as staff

**Pattern to copy:** `PersonProfileModal.tsx` Escape listener; Quick Jump palette

**Steps:** Open each dialog from its trigger. Assert focus moves inside. Escape closes. Focus returns to the trigger. Add `role="dialog"`, `aria-modal="true"`, and Escape where missing. Keep scope to these dialogs.

**Verify:** `npx playwright test tests/ui-keyboard-dialogs.spec.ts --project=smoke`

**Done:** Listed dialogs trap/restore focus and close on Escape.

---

## Area 4 — Branch coverage on money and permissions

Tests only. Copy `tests/unit/tickets-repo-orders.test.ts`, `tests/unit/phase2-repo-boxoffice.test.ts`, `tests/unit/family-ledgers.test.ts`, `tests/unit/p0-auth.test.ts`, `tests/unit/auth-guard.test.ts`. Use `installDbCache`. No real DB, no live Stripe.

Measured on Node 24 (`npm run test:coverage`). “~uncovered branches” is `(100 - branch%) ×` rough branch-site count (`if` / `else` / `case` / `?:` / `&&` / `||` / `??`). Re-measure before coding; previous tickets may have moved the numbers.

| File | Line % | Branch % | ~uncovered branches | Notes |
| --- | ---: | ---: | ---: | --- |
| `app/lib/db/tickets-repo.ts` | 93.09 | 61.67 | ~71 | orders, fulfill, door scan |
| `app/api/tickets/checkout/route.ts` | — | — | ~54 | **not imported** by unit tests |
| `app/api/tickets/apple-pay-intent/route.ts` | 77.33 | 60.00 | ~13 | |
| `app/lib/ticketing-helpers.ts` | 92.86 | 77.27 | ~8 | |
| `app/lib/ticketing-integrity.ts` | 84.38 | 92.65 | ~2 | |
| `app/lib/db/phase2-repo.ts` | 93.38 | 66.88 | ~73 | door sales + refunds live here |
| `app/api/webhooks/stripe/route.ts` | — | — | ~78 | source-read only today |
| `app/lib/db/family-ledgers-repo.ts` | — | — | ~87 | **not imported**; helpers tests only read source |
| `app/lib/family-ledger-helpers.ts` | 82.91 | 85.88 | ~25 | |
| `app/actions/family-ledgers.ts` | — | — | ~63 | not imported |
| `app/api/checkout/route.ts` | 86.67 | 65.45 | ~12 | audition/production checkout |
| `app/api/billing/checkout/route.ts` | 66.28 | 50.00 | ~9 | |
| `app/api/classes/checkout/route.ts` | 64.49 | 53.33 | ~14 | |
| `app/lib/auth-guard.ts` | 99.12 | 77.08 | ~7 | line 53 uncovered |
| `app/lib/p0-auth.ts` | 94.52 | 90.71 | ~7 | |
| `app/lib/permissions.ts` | 95.53 | 98.13 | ~1 | |
| `app/lib/mobile-bearer.ts` | 87.47 | 70.65 | ~38 | |
| `app/lib/page-access.tsx` | — | — | ~13 | not in table |
| `app/lib/tenant-utils.ts` | 97.11 | 83.16 | ~10 | |
| `app/lib/family-profile.ts` | 93.83 | 64.29 | ~7 | |
| `app/lib/household-eligibility.ts` | 98.14 | 69.77 | ~34 | |

### Ticket 23 — Branches: ticket orders and public checkout

**ID:** 23  
**Title:** Cover ticket order, fulfillment, and `/api/tickets/checkout` branches  
**Why:** Paid orders are the public money path; checkout route is absent from the coverage table.  
**Size:** M  
**Depends on:** none  
**Branch / PR:** `quality/ticket-23-branches-ticket-orders`

**Files to touch:** `tests/unit/tickets-checkout-route.test.ts` (new), extend `tests/unit/tickets-repo-orders.test.ts`

**Pattern to copy:** `tests/unit/checkout-success-paths.test.ts` + `installStripeHttpStub` + `installDbCache`

**Steps:** Import the checkout route and tickets-repo in unit tests. Add the missing if/else cases below. Re-run coverage and confirm the route appears in the table.

**Cover:**
- `createPendingTicketOrderPg`, `fulfillTicketOrderPg` mismatch branches (production, performance, amount) around `tickets-repo.ts` 670–780
- `getTicketOrderBySessionIdPg` tenant miss
- `POST` `app/api/tickets/checkout/route.ts`: Postgres off, oversized body, invalid JSON, missing tenant/performance, 404 performance, validation failure, seat conflicts, donation bounds. Mock Stripe. Fake buyer only.

**Verify:** `node --import tsx --test tests/unit/tickets-checkout-route.test.ts tests/unit/tickets-repo-orders.test.ts` then `npm run test:coverage`

**Done:** Checkout route appears in the coverage table; `tickets-repo.ts` branch % rises; no ignores.

---

### Ticket 24 — Branches: refunds and cancel

**ID:** 24  
**Title:** Cover ticket cancel/refund and Stripe conflict auto-refund branches  
**Why:** Refunds change inventory and payment state.  
**Size:** M  
**Depends on:** 23  
**Branch / PR:** `quality/ticket-24-branches-refunds`

**Files to touch:** extend `tests/unit/phase2-repo-boxoffice.test.ts`, new `tests/unit/stripe-webhook-refunds.test.ts`

**Pattern to copy:** existing `cancelTicketOrderPg` cases in `phase2-repo-boxoffice.test.ts`; `tests/unit/stripe-webhook-audit.test.ts` (today it only reads source)

**Steps:** Extend cancel/refund unit cases. Import the Stripe webhook route and stub Stripe. Cover the branches below.

**Cover:**
- `cancelTicketOrderPg`: missing org, missing order, already `refunded`/`canceled`, success restores seats (`phase2-repo.ts` ~200–239)
- Import `app/api/webhooks/stripe/route.ts` and cover `issueConflictAutoRefund` missing payment_intent, success, Stripe throw. Stub Stripe. Fake ids only.

**Verify:** `node --import tsx --test tests/unit/phase2-repo-boxoffice.test.ts tests/unit/stripe-webhook-refunds.test.ts`

**Done:** Refund/cancel branches executed; webhook module appears in coverage; no live Stripe.

---

### Ticket 25 — Branches: door sales and promo codes

**ID:** 25  
**Title:** Cover remaining `sellDoorTicketsPg` and promo branches  
**Why:** Door sales write paid/comp orders and seat inventory.  
**Size:** M  
**Depends on:** 23  
**Branch / PR:** `quality/ticket-25-branches-door-sales`

**Files to touch:** extend `tests/unit/phase2-repo-boxoffice.test.ts`

**Pattern to copy:** the same file’s cash/comp/sold-out/duplicate-seat cases

**Steps:** Add unit cases for the uncovered door-sale and promo branches listed below. Keep using `installDbCache`.

**Cover remaining `phase2-repo.ts` ranges that belong to door sales/promos:** seat rows 108–137, 141, 164, 184–191; promo 283–285, 319–320, 371–375; plus `validatePromoCodePg` / `createPromoCodePg` error paths. Keep `card_terminal` and empty buyer defaults (`Walk-Up Guest`, `walkup@boxoffice.local`).

**Verify:** `node --import tsx --test tests/unit/phase2-repo-boxoffice.test.ts`

**Done:** Those door-sale/promo uncovered ranges shrink; branch % on `phase2-repo.ts` rises.

---

### Ticket 26 — Branches: family ledger and payments

**ID:** 26  
**Title:** Import and cover `family-ledgers-repo` plus leftover helper branches  
**Why:** Ledgers record tuition, payments, and refunds; the repo is currently unimported (0% table).  
**Size:** M  
**Depends on:** none  
**Branch / PR:** `quality/ticket-26-branches-ledgers`

**Files to touch:** `tests/unit/family-ledgers-repo.test.ts` (new), extend `tests/unit/family-ledgers.test.ts`

**Pattern to copy:** `tests/unit/phase2-repo-family.test.ts` + `installDbCache`

**Steps:** Import `family-ledgers-repo.ts` through `installDbCache`. Cover every export and the helper leftovers below. Re-run coverage so the repo appears in the table.

**Cover:** all exports in `app/lib/db/family-ledgers-repo.ts` (`getFamilyLedgersDashboardPg` missing org / postgres off, add/delete entry, issue/redeem/restore/revoke season pass, sibling discount). Helper leftovers in `family-ledger-helpers.ts` lines 467–595, 602–616. Optional: import `app/actions/family-ledgers.ts` behind `requirePermission` mocks. Fake family names only.

**Verify:** `node --import tsx --test tests/unit/family-ledgers-repo.test.ts tests/unit/family-ledgers.test.ts`

**Done:** `family-ledgers-repo.ts` appears in the coverage table with executed branches; helper line/branch % rises.

---

### Ticket 27 — Branches: auth, tenant, and role isolation

**ID:** 27  
**Title:** Cover remaining auth-guard, tenant, and role isolation branches  
**Why:** A user of one tenant or role must not read or change another’s data.  
**Size:** M  
**Depends on:** none  
**Branch / PR:** `quality/ticket-27-branches-auth-isolation`

**Files to touch:** extend `tests/unit/auth-guard.test.ts`, `tests/unit/p0-auth.test.ts`, and add `tests/unit/tenant-isolation-branches.test.ts` (new). If a nearby unit file already imports `app/lib/mobile-bearer.ts`, extend that file instead of duplicating the import.

**Pattern to copy:** `tests/unit/auth-guard.test.ts` (`withRequestContext`, `sessionCookie`); `tests/unit/station-bearer-auth.test.ts` for `mobile-bearer.ts`; `tests/ui-rbac-tenant-matrix.spec.ts` for the isolation cases to mirror in unit form

**Steps:** Add deny-path unit cases for the isolation matrix below. Restore request context and DB cache in `afterEach`.

**Cover:**
- `requirePermission` line 53 path and production-role lookup (`auth-guard.ts` ~59–70)
- `p0-auth.ts` uncovered lines 52–53, 95–97, 137–138, 220–221, 291–300
- `permissions.ts` 39, 129–133, 264–271
- `mobile-bearer.ts` uncovered ranges (branch 70.65%)
- `family-profile.ts` / `household-eligibility.ts` deny paths
- Import `app/lib/page-access.tsx` if the runner can load it; otherwise cover `requirePermission` decisions only
- Cases: anonymous; parent vs staff; `checkin@qa.test` vs financials; tenant A session vs tenant B slug; platform admin vs tenant admin

**Verify:** `node --import tsx --test tests/unit/auth-guard.test.ts tests/unit/p0-auth.test.ts tests/unit/tenant-isolation-branches.test.ts`

**Done:** Isolation deny branches executed; listed files’ branch % rises; no skipped tests.

---

## Area 5 — Make the gates real

### Ticket 28 — Blocking a11y sweep and higher coverage floors

**ID:** 28  
**Title:** Make the axe sweep blocking and raise coverage floors under measured values  
**Why:** After burn-down, CI should keep the gains.  
**Size:** S  
**Depends on:** 01–27  
**Branch / PR:** `quality/ticket-28-blocking-gates`

**Files to touch:**
- `tests/a11y-baseline.json` — set remaining allowed fingerprints to zero for every page id whose fix tickets landed; leftover entries only for pages never swept
- `tests/helpers/a11y.ts` — fail on any violation for zero-baseline pages
- `package.json` `test:coverage` floors
- `scripts/check-coverage.ts` `DEFAULT_THRESHOLDS`
- `.github/workflows/ci.yml` summary text
- `tests/unit/check-coverage.test.ts`

**Pattern to copy:** coverage pack ticket 42 in `docs/coverage-tickets/antigravity-100.md`

**Steps:**
1. Re-run every a11y spec. If a swept page still has violations, stop and report; do not empty that page’s baseline.
2. For clean pages, require zero violations.
3. Run `npm run test:coverage`. Set floors to the highest whole numbers **strictly below** the measured values (example: measured 94.31 / 77.26 / 90.14 → floors 94 / 77 / 90). Never set a floor above the measurement.
4. Update all four floor locations so they agree.

**Verify:**
```bash
npx playwright test --project=smoke --project=scenarios --project=phone
npm run test:coverage
npm run test:coverage:check
```

**Done:** Axe fails CI on new violations for cleaned pages; coverage floors sit just under the new measurements; all CI jobs green.

---

## Ticket count

| Area | Tickets | Count |
| --- | --- | ---: |
| A11y setup + sweeps | 01–07 | 7 |
| A11y fixes | 08–13 | 6 |
| Phone journeys | 14–17 | 4 |
| Keyboard and focus | 18–22 | 5 |
| Money / permission branches | 23–27 | 5 |
| Blocking gates | 28 | 1 |
| **Total** | | **28** |

---

## Starter prompt for Antigravity

```
You are working in the GitHub repo ajfitzh/open-backstage-casting (clone it if needed). Read docs/quality-tickets/antigravity-a11y-ux.md in full before changing anything.

Work the tickets in numeric order, one ticket at a time. For each ticket:
1. Create a branch named quality/ticket-NN-<slug> from the latest main (example: quality/ticket-01-axe-setup).
2. Implement only that ticket. Do not start the next ticket on the same branch.
3. Run the ticket's verify command.
4. Before opening the PR, run the repo's full checks: npx tsc --noEmit, npm test, npm run test:coverage, npm run test:coverage:check, npm run lint -- --quiet, and npx playwright test --project=smoke --project=scenarios (also --project=phone after that project exists). Use Node 24.
5. Open a pull request against main titled with the ticket id and title. Put the verify output summary in the body.
6. Never merge your own PRs. Never enable auto-merge. Never commit secrets, real DATABASE_URL values, or real patron data. Use only seeded fake accounts (@qa.test, @<tenant>.scn.test).

If a ticket's file paths, routes, roles, helpers, or coverage numbers do not match the code, stop and report the mismatch. Do not invent routes or skip tests to force a green build. Do not add coverage ignores.

Start with ticket 01.
```
