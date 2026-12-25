# Lifecycle scenario test harness

Phase A adds throwaway tenant scenarios that work in two ways:

1. Automated Playwright journeys (`tests/e2e/scenarios-phase-a.spec.ts`)
2. Human entry at `/test-scenarios` ("Create & enter as …")

Each scenario creates a hidden tenant `scn-<name>-<shortid>` with fake people (`@<tenant>.scn.test`), a production, and a frozen clock stored on the organization. Nothing here uses real patron data or minors' media.

## Scenarios

| Name | Builds on | Fake clock | What is ready |
| --- | --- | --- | --- |
| `auditions-open` | — | 2027-02-01 | Auditionees checked in, empty cast |
| `callbacks` | auditions-open | 2027-02-08 | Casey Cue and Riley Read called back |
| `casting-night` | callbacks | 2027-02-15 | Draft assignments, unpublished cast list |
| `rehearsals-week-1` | casting-night | 2027-02-22 | Published cast, first rehearsal |
| `rehearsals-week-5` | rehearsals-week-1 | 2027-03-22 | Week 5 rehearsal on the calendar |
| `tech-week` | rehearsals-week-5 | 2027-05-12 | Tech rehearsal, opening in 3 days |
| `volunteer-check-in` | tech-week | 2027-05-15 | Opening-day call + Lobby Usher shift |
| `tickets-on-sale` | tech-week | 2027-04-20 | Performances on sale |
| `ticket-purchased` | tickets-on-sale | 2027-04-21 | Paid fake customer order |

## Personas

Each tenant gets:

- **Director** — `director@<tenant>.scn.test` (`Director`)
- **Artistic Team** — `artistic@<tenant>.scn.test` (`Staff`, Music Director)
- **Volunteer Coordinator** — `coordinator@<tenant>.scn.test` (`Production Coordinator`)
- **Check-In Volunteer** — `checkin@<tenant>.scn.test` (`Check In Team`)
- **Parent / Family** — `parent@<tenant>.scn.test` (`Parent/Guardian`)
- **Ticket Customer** — `customer@<tenant>.scn.test`

Passwords are generated per tenant and returned only to the test runner / API caller. Human entry uses the existing signed handoff (`/api/auth/handoff`) instead of showing the password.

## Enable on QA / preview (never Production)

Set these on the Vercel **Preview** environment (and QA if it is a preview/non-production deployment):

- `ENABLE_TEST_SCENARIOS=true`
- `TEST_SCENARIOS_TOKEN` — a long random secret used by API clients outside the browser picker

Do **not** set these on the main project’s Vercel Production environment. Even if the flag is present, Production stays 404 unless the deployment is the dedicated demo project described in `docs/demo-site.md`.

The family demo at `demo.open-backstage.org` is a separate environment. See `docs/demo-site.md`. Do not point demo visitors at QA.

The picker page uses server actions and does not need the token in the browser. External callers (`POST /api/test/scenarios`, list, delete, enter, cleanup) must send `x-test-scenarios-token` or `Authorization: Bearer …`.

## Human entry

1. Open `/test-scenarios` on a non-production host (for example `https://qa.open-backstage.org/test-scenarios` after the preview env vars are set).
2. Click **Create & enter as Director** (or another persona) on a scenario card.
3. The app creates the tenant, issues a short-lived handoff token, and signs you in on `scn-….…`.
4. A banner shows the scenario name and fake date while you click around.

## Run automated tests

Local / CI (ephemeral Postgres, same job as the existing Playwright smoke suite):

```bash
# App + DB must be migrated. For CI this is already done in playwright.yml.
ENABLE_TEST_SCENARIOS=true TEST_SCENARIOS_TOKEN=local-scenario-token npm run test:e2e:scenarios
```

The `scenario` fixture writes through Drizzle when `DATABASE_URL` is loopback. Against a deployed preview it calls the gated API.

Phase A journeys:

1. Director scores an auditionee while auditions are open
2. Director adds a remaining auditionee during callbacks
3. Check-in volunteer taps a cast member in on opening day
4. Artistic team publishes the draft cast list on casting night

## Add a scenario

1. Add the name to `SCENARIO_NAMES` and a catalog row in `lib/test-scenarios/catalog.ts`, including `buildsOn` and `clockNow`.
2. Extend `reached()` / `createScenario()` in `lib/test-scenarios/builders.ts` so the new state writes through Drizzle using the existing tables.
3. If a screen depends on "today", route that date through `now()` / `todayIso()` in `app/lib/scenario-clock.ts`.
4. Add a Playwright journey if the scenario is in the current phase.
5. Keep data obviously fake.

## Cleanup

Scenario tenants store `expiresAt` 24 hours after creation.

```bash
npm run db:cleanup-scenarios
```

Or `POST` / `GET /api/test/scenarios/cleanup` with the scenario token. Cleanup only deletes `scn-` tenants that carry `settings.testScenario`. Creating a scenario and loading the demo landing page also delete expired scenario tenants.

## Phase B (not in this PR)

- Rehearsal scheduling journeys for week 1, week 5, and tech week
- Customer buys a ticket
- Customer refunds a ticket (payment provider test mode / webhook fixtures)
