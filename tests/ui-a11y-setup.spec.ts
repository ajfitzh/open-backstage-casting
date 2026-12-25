import { expect, test } from "@playwright/test";
import { QA_ORIGIN } from "./helpers/playwright-origin.ts";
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
});
