import { expect, test } from "@playwright/test";

function demoOrigin(): string {
  const port = process.env.PLAYWRIGHT_PORT?.trim() || "3001";
  return `http://demo.localhost:${port}`;
}

test.describe("Family demo sandbox", () => {
  test("passcode, check-in journey, start over, and switch role", async ({ page }) => {
    test.setTimeout(120_000);
    const passcode = process.env.DEMO_PASSCODE?.trim();
    test.skip(!passcode, "DEMO_PASSCODE is required for the demo sandbox spec.");

    await page.goto(`${demoOrigin()}/`, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: /Try a practice theater/i })).toBeVisible();
    await page.getByLabel("4-digit demo code").fill(passcode!);
    await page.getByRole("button", { name: /Open the demo/i }).click();

    await expect(
      page.getByRole("button", { name: /Try check-in in a fresh theater/i })
    ).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: /Try check-in in a fresh theater/i }).click();

    await expect(page.getByText(/Scenario tenant/i).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: /Start over with a fresh theater/i })).toBeVisible();

    const firstHost = new URL(page.url()).host;
    await page.getByRole("button", { name: /Start over with a fresh theater/i }).click();
    await expect
      .poll(() => new URL(page.url()).host, { timeout: 30_000 })
      .not.toEqual(firstHost);
    await expect(page.getByText(/Scenario tenant/i).first()).toBeVisible({ timeout: 30_000 });

    await page.getByLabel(/Switch to another role in this theater/i).selectOption("director");
    await page.getByRole("button", { name: /Switch to another role in this theater/i }).click();
    await expect(page.getByText(/Scenario tenant/i).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/director|Director/i).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: /Back to demo home/i })).toBeVisible();
  });
});
