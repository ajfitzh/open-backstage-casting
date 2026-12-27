import { expect, test } from "@playwright/test";
import { loginAsQaParent, QA_ORIGIN } from "./helpers/qa-tenant.ts";
import {
  assertAgainstBaseline,
  runAxe,
  writeBaseline,
} from "./helpers/a11y.ts";

const PARENT_ROUTES: Array<{ pageId: string; path: string }> = [
  { pageId: "parent-home", path: "/" },
  { pageId: "parent-settings-family", path: "/settings/family" },
  { pageId: "parent-audition-form", path: "/audition-form" },
  { pageId: "parent-settings", path: "/settings" },
];

test.describe("Accessibility sweep: parent and family pages (WCAG 2.2 AA)", () => {
  test("parent routes match a11y baseline", async ({ page }) => {
    test.setTimeout(120_000);
    await loginAsQaParent(page);

    const failures: string[] = [];
    for (const route of PARENT_ROUTES) {
      await test.step(route.pageId, async () => {
        await page.goto(`${QA_ORIGIN}${route.path}`, {
          waitUntil: "domcontentloaded",
        });
        await page.waitForLoadState("load").catch(() => undefined);
        if (route.pageId === "parent-settings") {
          await expect(page.locator('input[value="Pat Parent"]')).toBeVisible({
            timeout: 15_000,
          });
        } else {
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
        }
        expect(page.url()).not.toContain("/login");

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
