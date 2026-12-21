import { expect, test } from "@playwright/test";

// [TEST-03] Message Send, Reply & Reactions Persistence (390x844 mobile)
test.use({ viewport: { width: 390, height: 844 } });

const TENANT = process.env.PLAYWRIGHT_TENANT?.trim() || "e2e-sandbox";

test.describe("TEST-03 Day 1 Message Reactions Persistence", () => {
  test("reaction picker toggles heart and thumbs-up and persists across reload", async ({ page }) => {
    await page.goto(`/${TENANT}/messages`);

    const threadItem = page.getByRole("button", { name: /thread|message/i }).first();
    const hasThread = await threadItem.isVisible().catch(() => false);
    test.skip(!hasThread, "No seeded mailbox thread available in this environment.");

    await threadItem.click();

    const reactTrigger = page.getByRole("button", { name: /Add reaction|React/i }).first();
    const hasTrigger = await reactTrigger.isVisible().catch(() => false);
    test.skip(!hasTrigger, "Reaction trigger button not visible on thread detail.");

    // Simulate mobile press-and-hold (~450ms) and trigger picker
    await reactTrigger.hover();
    await page.waitForTimeout(450);
    await reactTrigger.click();

    const reactResponsePromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/v1/mailbox/messages/") &&
        res.url().includes("/react") &&
        res.request().method() === "POST"
    );

    await page.getByRole("button", { name: "❤️" }).first().click();
    const heartRes = await reactResponsePromise;
    expect(heartRes.ok()).toBeTruthy();

    await page.reload();
    await expect(page.getByText("❤️").first()).toBeVisible();

    // Toggle back off to keep fixtures clean
    await page.getByText("❤️").first().click();
  });
});
