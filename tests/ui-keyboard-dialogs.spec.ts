import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  loginAsQaAdmin,
  loginAsQaParent,
  QA_ORIGIN,
  resolveActiveProductionId,
} from "./helpers/qa-tenant.ts";

async function assertDialogKeyboardLifecycle(
  page: Page,
  trigger: Locator,
  dialog: Locator,
  label: string
): Promise<void> {
  await expect(trigger, `Expected ${label} trigger to be visible`).toBeVisible({
    timeout: 15_000,
  });
  await trigger.focus();
  await expect(trigger, `Expected ${label} trigger to be focused`).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(dialog, `Expected ${label} dialog to open`).toBeVisible({
    timeout: 10_000,
  });
  await expect(dialog).toHaveAttribute("aria-modal", "true");

  await expect
    .poll(() => dialog.evaluate((el) => el.contains(document.activeElement)), {
      timeout: 5_000,
      message: `Expected focus to move inside ${label}`,
    })
    .toBe(true);

  // Verify Tab / Shift+Tab remain trapped inside the dialog
  for (const key of ["Shift+Tab", "Tab", "Tab"]) {
    await page.keyboard.press(key);
    const inside = await dialog.evaluate((el) =>
      el.contains(document.activeElement)
    );
    expect(
      inside,
      `Expected focus to stay trapped inside ${label} after ${key}`
    ).toBe(true);
  }

  await page.keyboard.press("Escape");
  await expect(
    dialog,
    `Expected ${label} dialog to close on Escape`
  ).toBeHidden({ timeout: 5_000 });
  await expect(
    trigger,
    `Expected focus to return to ${label} trigger after Escape`
  ).toBeFocused();
}

test.describe("Keyboard journey: dialogs (focus trap, Escape, restore)", () => {
  test("staff dialogs: Quick Jump, Callback Invite, and Paste Script", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await loginAsQaAdmin(page);
    const productionId = await resolveActiveProductionId(page);

    // 1. Quick Jump palette
    await page.goto(`${QA_ORIGIN}/`, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load").catch(() => undefined);
    await assertDialogKeyboardLifecycle(
      page,
      page.getByRole("button", { name: "Open Quick Jump" }).first(),
      page.getByRole("dialog", { name: "Quick Jump Navigation" }),
      "Quick Jump palette"
    );

    // 2. Callback Invite modal
    await page.goto(`${QA_ORIGIN}/production/${productionId}/callbacks`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForLoadState("load").catch(() => undefined);
    const inviteTrigger = page.getByRole("button", {
      name: /Send Callback Invites/i,
    });
    await expect(inviteTrigger).toBeEnabled({ timeout: 15_000 });
    await assertDialogKeyboardLifecycle(
      page,
      inviteTrigger,
      page.getByRole("dialog", { name: "Send Callback Invites" }),
      "Callback Invite modal"
    );

    // 3. Paste Script modal
    await page.goto(`${QA_ORIGIN}/production/${productionId}/blocking`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForLoadState("load").catch(() => undefined);
    await assertDialogKeyboardLifecycle(
      page,
      page.getByRole("button", { name: /Paste Script/i }).first(),
      page.getByRole("dialog", { name: "Paste Scene Script" }),
      "Paste Script modal"
    );
  });

  test("parent dialog: Family Conflict", async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsQaParent(page);
    await page.goto(`${QA_ORIGIN}/`, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load").catch(() => undefined);
    await assertDialogKeyboardLifecycle(
      page,
      page.getByRole("button", { name: /Report Rehearsal Conflict/i }),
      page.getByRole("dialog", { name: /Report Schedule Conflict/i }),
      "Family Conflict modal"
    );
  });
});
