# Family demo sandbox

`demo.open-backstage.org` is a permanent practice site for non-technical visitors. It is separate from QA (`qa.open-backstage.org`), which Playwright uses.

Each landing-page button builds a throwaway tenant `scn-<name>-<shortid>` with fake people, then signs the visitor in through the existing handoff. Scenario tenants expire after 24 hours.

## What a visitor sees

1. Open `https://demo.open-backstage.org` (the same landing is also at `/demo-site`).
2. Enter the 4-digit demo code (numeric keypad on phones).
3. Tap a large button such as **Try check-in in a fresh theater**.
4. The practice theater stays on `demo.open-backstage.org`. A signed HTTP-only cookie selects the current `scn-…` tenant.
5. Inside the practice theater, use the banner to start over, switch roles, or go back to demo home.
6. After logging out, pick a role again. No generated password is shown.

The demo host login page also has **Try it in a fresh theater**, which returns to the landing page.

## Why the demo stays on one host

Production already owns `*.open-backstage.org`, so a hop to `scn-….open-backstage.org` would land on the main Production project, where scenario routes are 404.

Hobby Preview deployments are also behind Vercel Authentication, and Cloudflare cannot issue a certificate for `*.demo.open-backstage.org`. The demo therefore runs as the **Production** deployment of a separate Vercel project whose production branch is `demo`, and practice theaters stay on `demo.open-backstage.org`.

The tenant cookie is accepted only in demo mode, only on the demo landing host, and only for an unexpired `scn-…` tenant that still exists. Subdomain tenant routing is unchanged everywhere else.

## Gate

Demo pages and actions run only when `DEMO_MODE=true` and `ENABLE_TEST_SCENARIOS=true`.

On Vercel Production they also require `DEMO_VERCEL_PROJECT_ID` to equal the deployment’s `VERCEL_PROJECT_ID`. The main project never sets `DEMO_VERCEL_PROJECT_ID`, so Production stays 404 for `/demo-site`, `/test-scenarios`, and `/api/test/scenarios` even if `DEMO_MODE` leaked there.

Preview behavior is unchanged: a non-production deployment can enable the sandbox with the existing flags alone.

Creating a practice theater from the landing page also requires the shared demo code in `DEMO_PASSCODE`. The code is never stored in git. After a correct entry, a signed cookie remembers access for two weeks. Wrong codes are rate-limited per IP. Scenario creation is also capped per IP, and the demo refuses new theaters when too many unexpired scenario tenants already exist.

If `STRIPE_SECRET_KEY` starts with `sk_live_`, demo mode refuses real payment calls and shows that payments are simulated. Prefer a test-mode Stripe key anyway.

## Cleanup

Expired `scn-` tenants that carry `settings.testScenario` are deleted:

- when a new scenario is created
- when the demo landing page loads
- by `POST` or `GET /api/test/scenarios/cleanup` with `TEST_SCENARIOS_TOKEN` or `CRON_SECRET`

On the dedicated demo project, Vercel Cron can run against that project’s Production deployment. Cleanup still also happens when visitors open the landing page or start a new theater.

## Infra checklist

Do not put secret values in git.

### Database

- Use a database used only by the demo.
- Point the demo project `DATABASE_URL` / `DATABASE_URL_UNPOOLED` at that database.
- Do not reuse the Production or QA database.
- `scripts/migrate-on-vercel.mjs` does not auto-migrate when `DEMO_MODE=true`. Migrate the demo database manually with `npm run db:migrate` against the demo `DATABASE_URL` whenever new migrations land.

### Vercel project

Create a separate Vercel project, for example `open-backstage-demo`:

- Production branch: `demo`
- Attach `demo.open-backstage.org` to that project
- Do not attach `demo.open-backstage.org` to the main Production project
- A wildcard `*.demo.open-backstage.org` is not required

The GitHub Actions workflow fast-forwards `demo` to `main` on every push to `main`.

### DNS

At the `open-backstage.org` DNS host:

- `demo` → the demo project’s Vercel target

Leave `qa`, `www`, apex, and `*.open-backstage.org` on the main Production project.

### Environment variables

Set these on the **demo Vercel project** only:

- `DEMO_MODE`
- `DEMO_PASSCODE` (4-digit numeric code)
- `DEMO_VERCEL_PROJECT_ID` (must equal that project’s `VERCEL_PROJECT_ID`)
- `ENABLE_TEST_SCENARIOS`
- `TEST_SCENARIOS_TOKEN`
- `DATABASE_URL`
- `DATABASE_URL_UNPOOLED`
- `NEXTAUTH_SECRET` or `AUTH_SECRET` (use a demo-only secret, not the Production secret)
- `CRON_SECRET` (optional)

`VERCEL_PROJECT_ID` is provided by Vercel. Do not invent it.

Do **not** set `DEMO_MODE`, `DEMO_PASSCODE`, `DEMO_VERCEL_PROJECT_ID`, `ENABLE_TEST_SCENARIOS`, or `TEST_SCENARIOS_TOKEN` on the main project’s Production environment.

Copy the other runtime secrets the app already needs onto the demo project as appropriate. Prefer test-mode payment keys.

### Cron

`vercel.json` schedules a daily `GET /api/test/scenarios/cleanup`. On the dedicated demo project that cron can run because the project’s Production deployment is allowed to open the scenario gate. Demo cleanup still happens when visitors open the landing page or start a new theater.

## Local / CI

```bash
DEMO_MODE=true ENABLE_TEST_SCENARIOS=true DEMO_PASSCODE="$DEMO_PASSCODE" npm run dev
```

Open `http://demo.localhost:3001`. Practice theaters stay on that host.

Playwright CI sets `DEMO_MODE=true` and reads `DEMO_PASSCODE` from the environment.
