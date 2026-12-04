import { expect, test } from "@playwright/test";
import {
  QA_ORIGIN,
  loginAsQaAdmin,
  resolveActiveProductionId,
} from "./helpers/qa-tenant.ts";

test.describe("Wardrobe & Education Smoke Suite (QA Tenant)", () => {
  test("updates actor measurements, verifies reload persistence, and checks out/returns a garment", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await loginAsQaAdmin(page);
    const prodId = await resolveActiveProductionId(page);

    await page.goto(`${QA_ORIGIN}/production/${prodId}/costumes`, {
      waitUntil: "networkidle",
    });

    await expect(page.getByRole("button", { name: /Pull Sheet/i })).toBeVisible({
      timeout: 15_000,
    });

    // 1. Edit first actor's chest measurement, reload, confirm persistence, and restore in finally
    const firstEditBtn = page.locator('button[title="Edit actor measurements"]').first();
    const hasActors = (await firstEditBtn.count()) > 0;
    let originalChestValue: string | null = null;

    try {
      if (hasActors) {
        await firstEditBtn.click();
        const measureInputs = page.locator('table input[type="number"]');
        await expect(measureInputs.nth(1)).toBeVisible();
        originalChestValue = await measureInputs.nth(1).inputValue();

        const testChest = originalChestValue === "34.5" ? "35.5" : "34.5";
        await measureInputs.nth(1).fill(testChest);
        await page.locator('button[title="Save measurements"]').click();
        await expect(page.locator('button[title="Save measurements"]')).toBeHidden({
          timeout: 15_000,
        });

        await page.reload({ waitUntil: "networkidle" });
        await expect(page.locator("tbody tr").first()).toContainText(testChest, {
          timeout: 15_000,
        });
      }

      // 2. Switch to Stock & QR Labels tab, verify Still Checked Out filter & garment checkout/return
      await page.getByRole("button", { name: /Stock & QR Labels/i }).click();
      await expect(page.getByRole("button", { name: /Still Checked Out/i })).toBeVisible({
        timeout: 10_000,
      });

      // Check out the first available garment if present, then return it via Strike Night or Return button
      const checkoutSelect = page.locator("select").filter({ hasText: /Assign to Cast Member/i }).first();
      if ((await checkoutSelect.count()) > 0) {
        const options = await checkoutSelect.locator("option").evaluateAll((opts) =>
          opts.map((o) => ({ value: (o as HTMLOptionElement).value, text: o.textContent || "" }))
        );
        const firstActorOpt = options.find((o) => o.value && /^\d+$/.test(o.value));
        if (firstActorOpt) {
          await checkoutSelect.selectOption(firstActorOpt.value);
          await expect(
            page.getByRole("button", { name: /Still Checked Out \([1-9]/i })
          ).toBeVisible({ timeout: 15_000 });

          // Use guarded Strike Night bulk return to restore cleanly
          const strikeBtn = page.getByRole("button", {
            name: /Strike Night: Return All Checked-Out/i,
          });
          await expect(strikeBtn).toBeVisible();
          await strikeBtn.click();
          await page.getByRole("button", { name: /Confirm Bulk Return/i }).click();
          await expect(
            page.getByRole("button", { name: /Still Checked Out \(0\)/i })
          ).toBeVisible({ timeout: 15_000 });
        }
      }
    } finally {
      // Restore mutated actor chest measurement cleanly
      if (hasActors && originalChestValue !== null) {
        await page.goto(`${QA_ORIGIN}/production/${prodId}/costumes`, {
          waitUntil: "networkidle",
        });
        const restoreEditBtn = page.locator('button[title="Edit actor measurements"]').first();
        if ((await restoreEditBtn.count()) > 0) {
          await restoreEditBtn.click();
          const measureInputs = page.locator('table input[type="number"]');
          await measureInputs.nth(1).fill(originalChestValue);
          await page.locator('button[title="Save measurements"]').click();
          await expect(page.locator('button[title="Save measurements"]')).toBeHidden({
            timeout: 15_000,
          });
        }
      }
    }

    expect(pageErrors, `Unexpected page errors: ${pageErrors.join("; ")}`).toEqual([]);
  });

  test("renders Education Class Planner and Proposals review UI cleanly", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await loginAsQaAdmin(page);

    // 1. Class Planner
    await page.goto(`${QA_ORIGIN}/education/planning`, { waitUntil: "networkidle" });
    await expect(page.locator("body")).not.toContainText(/Application error|Internal Server Error/i);
    await expect(page.getByRole("heading").first()).toBeVisible({ timeout: 15_000 });

    // 2. Class Proposals Review
    await page.goto(`${QA_ORIGIN}/education/proposals`, { waitUntil: "networkidle" });
    await expect(page.locator("body")).not.toContainText(/Application error|Internal Server Error/i);
    await expect(page.getByRole("heading").first()).toBeVisible({ timeout: 15_000 });

    expect(pageErrors, `Unexpected page errors: ${pageErrors.join("; ")}`).toEqual([]);
  });
});
