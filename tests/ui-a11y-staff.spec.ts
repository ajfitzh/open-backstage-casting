import { test } from "@playwright/test";
import {
  loginAsQaAdmin,
  QA_ORIGIN,
  resolveActiveProductionId,
} from "./helpers/qa-tenant.ts";
import {
  assertAgainstBaseline,
  runAxe,
  writeBaseline,
} from "./helpers/a11y.ts";

const WORKSPACE_ROUTES: Array<{ pageId: string; path: string }> = [
  { pageId: "staff-home", path: "/" },
  { pageId: "staff-settings", path: "/settings" },
  { pageId: "staff-box-office", path: "/box-office" },
  { pageId: "staff-messages", path: "/messages" },
  { pageId: "staff-analytics", path: "/analytics" },
  { pageId: "staff-donations", path: "/donations" },
  { pageId: "staff-venues", path: "/venues" },
  { pageId: "staff-inventory", path: "/inventory" },
  { pageId: "staff-reports", path: "/reports" },
  { pageId: "staff-reports-ledgers", path: "/reports/ledgers" },
];

const PRODUCTION_ROUTES: Array<{ pageId: string; suffix: string }> = [
  { pageId: "staff-production-home", suffix: "" },
  { pageId: "staff-production-roster", suffix: "/roster" },
  { pageId: "staff-production-schedule", suffix: "/schedule" },
  { pageId: "staff-production-daily-call", suffix: "/daily-call" },
  { pageId: "staff-production-foh", suffix: "/foh" },
  { pageId: "staff-production-volunteers", suffix: "/volunteers" },
  { pageId: "staff-production-report", suffix: "/report" },
];

test.describe("Accessibility sweep: director and staff pages (WCAG 2.2 AA)", () => {
  test("staff workspace routes match a11y baseline", async ({ page }) => {
    test.setTimeout(120_000);
    await loginAsQaAdmin(page);

    const failures: string[] = [];
    for (const route of WORKSPACE_ROUTES) {
      await test.step(route.pageId, async () => {
        await page.goto(`${QA_ORIGIN}${route.path}`, {
          waitUntil: "domcontentloaded",
        });
        await page.waitForLoadState("load").catch(() => undefined);
        await page
          .locator("main .animate-pulse")
          .first()
          .waitFor({ state: "detached", timeout: 15_000 })
          .catch(() => undefined);
        await page
          .locator("h1, h2")
          .first()
          .waitFor({ state: "visible", timeout: 15_000 })
          .catch(() => undefined);

        const violations = await runAxe(page);
        if (process.env.A11Y_UPDATE_BASELINE === "1") {
          writeBaseline(route.pageId, violations);
        }
        try {
          assertAgainstBaseline(route.pageId, violations);
        } catch (err) {
          failures.push(
            `${route.pageId}: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      });
    }

    if (failures.length > 0) {
      throw new Error(failures.join("\n\n"));
    }
  });

  test("staff production routes match a11y baseline", async ({ page }) => {
    test.setTimeout(120_000);
    await loginAsQaAdmin(page);
    const productionId = await resolveActiveProductionId(page);

    const failures: string[] = [];
    for (const route of PRODUCTION_ROUTES) {
      await test.step(route.pageId, async () => {
        await page.goto(
          `${QA_ORIGIN}/production/${productionId}${route.suffix}`,
          { waitUntil: "domcontentloaded" }
        );
        await page.waitForLoadState("load").catch(() => undefined);
        await page
          .locator("main .animate-pulse")
          .first()
          .waitFor({ state: "detached", timeout: 15_000 })
          .catch(() => undefined);
        await page
          .locator("h1, h2")
          .first()
          .waitFor({ state: "visible", timeout: 15_000 })
          .catch(() => undefined);

        const violations = await runAxe(page);
        if (process.env.A11Y_UPDATE_BASELINE === "1") {
          writeBaseline(route.pageId, violations);
        }
        try {
          assertAgainstBaseline(route.pageId, violations);
        } catch (err) {
          failures.push(
            `${route.pageId}: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      });
    }

    if (failures.length > 0) {
      throw new Error(failures.join("\n\n"));
    }
  });
});
