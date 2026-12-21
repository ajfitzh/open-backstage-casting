import { expect, test } from "@playwright/test";

// [TEST-02] Mobile Mailbox Layout & Overflow Guard (390x844 mobile)
test.use({ viewport: { width: 390, height: 844 } });

const TENANT = process.env.PLAYWRIGHT_TENANT?.trim() || "e2e-sandbox";

async function assertNoHorizontalOverflow(page: import("@playwright/test").Page) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth, `Expected no horizontal overflow (${scrollWidth} > ${innerWidth})`).toBeLessThanOrEqual(
    innerWidth
  );
}

async function assertInputsPreventIOSZoom(page: import("@playwright/test").Page) {
  const tooSmall = await page.evaluate(() => {
    const els = Array.from(document.querySelectorAll("input, textarea"));
    return els
      .filter((el) => {
        const style = window.getComputedStyle(el);
        return style.display !== "none" && style.visibility !== "hidden";
      })
      .map((el) => ({
        tag: el.tagName,
        fontSize: Number.parseFloat(window.getComputedStyle(el).fontSize || "0"),
      }))
      .filter((item) => item.fontSize > 0 && item.fontSize < 16);
  });
  expect(tooSmall, `Inputs below 16px trigger iOS auto-zoom: ${JSON.stringify(tooSmall)}`).toEqual([]);
}

test.describe("TEST-02 Day 1 Mobile Mailbox Layout & Overflow Guard", () => {
  test("mailbox views have zero horizontal overflow and >=16px inputs at 390x844", async ({ page }) => {
    await page.goto(`/${TENANT}/messages`);
    await assertNoHorizontalOverflow(page);
    await assertInputsPreventIOSZoom(page);

    const composeBtn = page.getByRole("button", { name: /Compose|New Message/i }).first();
    if (await composeBtn.isVisible().catch(() => false)) {
      await composeBtn.click();
      await assertNoHorizontalOverflow(page);
      await assertInputsPreventIOSZoom(page);
    }
  });
});
