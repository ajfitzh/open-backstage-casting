# Family demo sandbox

`demo.open-backstage.org` is a permanent practice site for non-technical visitors. It is separate from QA (`qa.open-backstage.org`), which Playwright uses.

Each landing-page button builds a throwaway tenant `scn-<name>-<shortid>` with fake people, then signs the visitor in through the existing handoff. Scenario tenants expire after 24 hours.

## What a visitor sees

1. Open `https://demo.open-backstage.org` (the same landing is also at `/demo-site`).
2. Enter the 4-digit demo code (numeric keypad on phones).
3. Tap a large button such as **Try check-in in a fresh theater**.
4. Inside the practice theater, use the banner to start over, switch roles, or go back to demo home.
5. After logging out, pick a role again. No generated password is shown.

The demo host login page also has **Try it in a fresh theater**, which returns to the landing page.

## Why nested demo subdomains

Production already owns `*.open-backstage.org`, so a hop to `scn-….open-backstage.org` would land on Production, where scenario routes are 404.

The demo keeps visitors on the demo deployment:

- Landing and login: `demo.open-backstage.org`
- Practice theater: `scn-….demo.open-backstage.org`

That needs a wildcard on the **demo** environment only. Do not attach `demo.open-backstage.org` or `*.demo.open-backstage.org` to Production.

## Gate

Demo pages and actions run only when all of these are true:

- `DEMO_MODE=true`
- `ENABLE_TEST_SCENARIOS=true`
- `VERCEL_ENV` is not `production`

Production stays 404 for `/demo-site`, `/test-scenarios`, and `/api/test/scenarios`.

Creating a practice theater from the landing page also requires the shared demo code in `DEMO_PASSCODE`. The code is never stored in git. After a correct entry, a signed cookie remembers access for two weeks. On the deployed demo host that cookie is scoped to `.demo.open-backstage.org` so nested practice theaters can see it. Wrong codes are rate-limited per IP. Scenario creation is also capped per IP, and the demo refuses new theaters when too many unexpired scenario tenants already exist.

## Cleanup

Expired `scn-` tenants that carry `settings.testScenario` are deleted:

- when a new scenario is created
- when the demo landing page loads
- by `POST` or `GET /api/test/scenarios/cleanup` with `TEST_SCENARIOS_TOKEN` or `CRON_SECRET`

Vercel Cron on this project runs against the Production deployment, where scenario routes stay 404. The demo environment therefore relies on opportunistic cleanup. If the demo later lives as Production on its own Vercel project, the daily cron in `vercel.json` can run there.

## Infra checklist

Do this after the PR is merged. Do not put secret values in git.

### Neon

- Create a Neon branch (or database) used only by the demo.
- Point the demo environment `DATABASE_URL` / `DATABASE_URL_UNPOOLED` at that branch.
- Do not reuse the Production or QA database.
- The Vercel build only migrates when `VERCEL_ENV=production`, so migrate the demo database manually with `npm run db:migrate` against the demo `DATABASE_URL` whenever new migrations land.

### Vercel environment

Vercel Hobby has no custom environments. Point the demo at the Preview deployment of the dedicated git branch `demo`. A GitHub Actions workflow fast-forwards `demo` to `main` on every push to `main`.

`VERCEL_ENV` must not be `production`. Attach these domains to **that** Preview deployment:

- `demo.open-backstage.org`
- `*.demo.open-backstage.org`

### DNS

At the `open-backstage.org` DNS host:

- `demo` → the demo environment’s Vercel target
- `*.demo` → the same demo environment target

Leave `qa`, `www`, apex, and `*.open-backstage.org` on Production.

### Environment variables

Set these on the **demo** environment only:

- `DEMO_MODE`
- `DEMO_PASSCODE` (4-digit numeric code)
- `ENABLE_TEST_SCENARIOS`
- `TEST_SCENARIOS_TOKEN`
- `DATABASE_URL`
- `DATABASE_URL_UNPOOLED`
- `NEXTAUTH_SECRET` or `AUTH_SECRET` (use a demo-only secret, not the Production secret)
- `CRON_SECRET` (optional; only useful if this environment actually receives cron)

Do **not** set `DEMO_MODE`, `DEMO_PASSCODE`, `ENABLE_TEST_SCENARIOS`, or `TEST_SCENARIOS_TOKEN` on Vercel Production.

Copy the other runtime secrets the app already needs (auth providers, Stripe test keys, mail, storage) onto the demo environment as appropriate. Prefer test-mode payment keys.

### Cron

`vercel.json` schedules a daily `GET /api/test/scenarios/cleanup` (Hobby plans only allow daily cron). On the current Production-owned project that cron hits Production and correctly 404s. Demo cleanup still happens when visitors open the landing page or start a new theater.

## Local / CI

```bash
DEMO_MODE=true ENABLE_TEST_SCENARIOS=true DEMO_PASSCODE="$DEMO_PASSCODE" npm run dev
```

Open `http://demo.localhost:3001`. Nested tenants use `http://scn-….demo.localhost:3001`.

Playwright CI sets `DEMO_MODE=true` and reads `DEMO_PASSCODE` from the environment.
