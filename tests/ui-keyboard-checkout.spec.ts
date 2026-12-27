import { expect, test } from "@playwright/test";
import { QA_ORIGIN } from "./helpers/playwright-origin.ts";
import { tabUntilFocused } from "./helpers/keyboard.ts";

test.describe("Keyboard journey: public ticket checkout", () => {
  test("buyer can complete performance, quantity, buyer details, and mocked checkout using only the keyboard", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    let capturedCheckoutPayload: Record<string, unknown> | null = null;

    await page.route(/https:\/\/(checkout|js)\.stripe\.com\/.*/, (route) =>
      route.abort()
    );
    await page.route("**/api/tickets/checkout", async (route) => {
      capturedCheckoutPayload = route.request().postDataJSON() as Record<
        string,
        unknown
      >;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          url: `${QA_ORIGIN}/tickets?canceled=1`,
          sessionId: "cs_test_kb_mock_123",
          orderId: 9993,
        }),
      });
    });

    await page.goto(`${QA_ORIGIN}/tickets`, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load").catch(() => undefined);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({
      timeout: 15_000,
    });

    // 1. Select the GA performance so quantity +/- controls are rendered
    const sundayBtn = page.getByRole("button", { name: /Sunday Matinee/i });
    await tabUntilFocused(
      page,
      sundayBtn,
      40,
      "Sunday Matinee performance button"
    );
    await page.keyboard.press("Enter");

    // 2. Increase ticket quantity (default is 2 -> 3)
    const increaseBtn = page.getByRole("button", { name: "Increase quantity" });
    await expect(increaseBtn).toBeVisible();
    await tabUntilFocused(
      page,
      increaseBtn,
      40,
      "Increase quantity button"
    );
    await page.keyboard.press("Enter");

    // 3. Fill buyer full name
    const nameInput = page.locator("#public-ticket-buyer-name");
    await tabUntilFocused(page, nameInput, 30, "Buyer full name input");
    await page.keyboard.type("Alex Buyer");

    // 4. Fill buyer email
    const emailInput = page.locator("#public-ticket-buyer-email");
    await tabUntilFocused(page, emailInput, 20, "Buyer email input");
    await page.keyboard.type("alex@qa.test");

    // 5. Activate Checkout button
    const checkoutBtn = page.getByRole("button", { name: /Checkout/i });
    await tabUntilFocused(page, checkoutBtn, 30, "Checkout button");
    await page.keyboard.press("Enter");

    await expect
      .poll(() => capturedCheckoutPayload, { timeout: 10_000 })
      .not.toBeNull();
    expect(capturedCheckoutPayload?.["buyerName"]).toBe("Alex Buyer");
    expect(capturedCheckoutPayload?.["buyerEmail"]).toBe("alex@qa.test");
    expect(capturedCheckoutPayload?.["quantity"]).toBe(3);
  });
});
