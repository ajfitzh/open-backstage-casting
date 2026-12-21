import { expect, test } from "@playwright/test";

// [TEST-04] Daily Call & Schedule Read Path (390x844 mobile)
test.use({ viewport: { width: 390, height: 844 } });

const TENANT = process.env.PLAYWRIGHT_TENANT?.trim() || "e2e-sandbox";
const PRODUCTION_ID = process.env.PLAYWRIGHT_PRODUCTION_ID?.trim() || "1";

test.describe("TEST-04 Day 1 Daily Call & Schedule Read Path", () => {
  test("schedule renders without horizontal overflow on 390x844", async ({ page }) => {
    await page.goto(`/${TENANT}/production/${PRODUCTION_ID}/schedule`);

    const { scrollWidth, innerWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(innerWidth);

    await expect(page.locator("body")).not.toContainText(/lorem ipsum|placeholder text/i);
  });
});
