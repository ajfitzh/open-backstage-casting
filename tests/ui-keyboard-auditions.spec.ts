import { expect, test } from "@playwright/test";
import { loginAsQaParent, QA_ORIGIN } from "./helpers/qa-tenant.ts";
import { tabUntilFocused } from "./helpers/keyboard.ts";

test.describe("Keyboard and focus: audition sign-up form", () => {
  test("public audition form email step is keyboard reachable with visible focus", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto(`${QA_ORIGIN}/audition-form`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForLoadState("load").catch(() => undefined);

    const emailInput = page.getByPlaceholder("Parent Email");
    const unlockBtn = page.getByRole("button", { name: /Unlock Profile/i });

    await expect(emailInput).toBeVisible({ timeout: 15_000 });
    await tabUntilFocused(page, emailInput, 20, "Parent Email input");
    await tabUntilFocused(page, unlockBtn, 5, "Unlock Profile button");
  });

  test("parent audition wizard step 1 is keyboard reachable with visible focus", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await loginAsQaParent(page);
    await page.goto(`${QA_ORIGIN}/audition-form`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForLoadState("load").catch(() => undefined);

    const registerBtn = page.getByRole("button", {
      name: /Register a Student/i,
    });
    await expect(registerBtn).toBeVisible({ timeout: 15_000 });
    await tabUntilFocused(page, registerBtn, 30, "Register a Student button");
    await page.keyboard.press("Enter");

    const nameInput = page.locator("form input[type='text']").first();
    const nextBtn = page.getByRole("button", { name: /^Next$/i });

    await expect(nameInput).toBeVisible({ timeout: 15_000 });
    await tabUntilFocused(page, nameInput, 20, "Step 1 actor name input");
    await tabUntilFocused(page, nextBtn, 30, "Next button");
  });
});
