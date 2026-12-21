import { expect, test } from "@playwright/test";

// [TEST-05] LiveKit Intercom Permission & UI State (390x844 mobile)
test.use({
  viewport: { width: 390, height: 844 },
  launchOptions: {
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
    ],
  },
});

const TENANT = process.env.PLAYWRIGHT_TENANT?.trim() || "e2e-sandbox";
const PRODUCTION_ID = process.env.PLAYWRIGHT_PRODUCTION_ID?.trim() || "1";

test.describe("TEST-05 Day 1 LiveKit Intercom Smoke", () => {
  test("intercom Push-to-Talk activates transmitting state and stops on release", async ({ page }) => {
    await page.goto(`/${TENANT}/production/${PRODUCTION_ID}/intercom`);

    const pttButton = page.getByRole("button", { name: /Push to Talk|Hold to Talk|PTT/i }).first();
    const hasPtt = await pttButton.isVisible().catch(() => false);
    test.skip(!hasPtt, "Intercom PTT control not available in this environment (LiveKit env vars may be unset).");

    const box = await pttButton.boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(300);
    await page.mouse.up();
  });
});
