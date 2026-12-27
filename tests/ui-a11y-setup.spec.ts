import { expect, test } from "@playwright/test";
import { loginAsQaAdmin, QA_ORIGIN } from "./helpers/qa-tenant.ts";
import {
  assertAgainstBaseline,
  runAxe,
  writeBaseline,
} from "./helpers/a11y.ts";

test.describe("Accessibility setup (WCAG 2.2 AA)", () => {
  test("tenant login matches a11y baseline", async ({ page }) => {
    await page.goto(`${QA_ORIGIN}/login`);
    await expect(
      page.getByPlaceholder(/Email or Username|Email Address/i)
    ).toBeVisible();

    const violations = await runAxe(page);
    if (process.env.A11Y_UPDATE_BASELINE === "1") {
      writeBaseline("qa-login", violations);
    }
    assertAgainstBaseline("qa-login", violations);
  });

  test("skip-to-content link moves focus to main on login and app shell", async ({
    page,
  }) => {
    await page.goto(`${QA_ORIGIN}/login`, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load").catch(() => undefined);

    await page.keyboard.press("Tab");
    const loginSkipLink = page.locator('a[href="#main-content"]');
    await expect(loginSkipLink).toBeFocused();
    await expect(loginSkipLink).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.locator("main#main-content")).toBeFocused();

    await loginAsQaAdmin(page);
    await page.goto(`${QA_ORIGIN}/`, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load").catch(() => undefined);

    await page.keyboard.press("Tab");
    const shellSkipLink = page.locator('a[href="#main-content"]');
    await expect(shellSkipLink).toBeFocused();
    await expect(shellSkipLink).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.locator("main#main-content")).toBeFocused();
  });
});
