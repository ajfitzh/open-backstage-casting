import { expect, test } from "@playwright/test";
import { QA_ORIGIN } from "./helpers/playwright-origin.ts";
import {
  assertInViewport,
  assertNoHorizontalOverflow,
  assertTouchTarget,
  PHONE_TARGET_GOAL_PX,
} from "./helpers/phone.ts";

test.describe("Phone journey: public ticket purchase (iPhone 13 390×844)", () => {
  test("buyer can select quantity, fill buyer details, and reach mocked Stripe checkout on a phone viewport", async ({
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
          sessionId: "cs_test_phone_mock_123",
          orderId: 9992,
        }),
      });
    });

    await page.goto(`${QA_ORIGIN}/tickets`, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load").catch(() => undefined);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({
      timeout: 15_000,
    });

    await assertNoHorizontalOverflow(page);

    // Select the GA performance so quantity +/- controls are rendered
    await page.getByRole("button", { name: /Sunday Matinee/i }).click();

    const decreaseBtn = page.getByRole("button", { name: "Decrease quantity" });
    const increaseBtn = page.getByRole("button", { name: "Increase quantity" });
    await decreaseBtn.scrollIntoViewIfNeeded();
    await assertTouchTarget(
      decreaseBtn,
      PHONE_TARGET_GOAL_PX,
      "Decrease quantity button"
    );
    await assertTouchTarget(
      increaseBtn,
      PHONE_TARGET_GOAL_PX,
      "Increase quantity button"
    );
    await increaseBtn.click();

    await page.getByPlaceholder("Jane Doe").fill("Alex Buyer");
    await page.getByPlaceholder("family@example.com").fill("alex@qa.test");

    const checkoutBtn = page.getByRole("button", { name: /Checkout/i });
    await checkoutBtn.scrollIntoViewIfNeeded();
    await assertTouchTarget(checkoutBtn, PHONE_TARGET_GOAL_PX, "Checkout button");
    await assertInViewport(page, checkoutBtn, "Checkout button");

    await checkoutBtn.click();
    await expect
      .poll(() => capturedCheckoutPayload, { timeout: 10_000 })
      .not.toBeNull();
    expect(capturedCheckoutPayload?.["buyerName"]).toBe("Alex Buyer");
    expect(capturedCheckoutPayload?.["buyerEmail"]).toBe("alex@qa.test");
    expect(capturedCheckoutPayload?.["quantity"]).toBe(3);
  });
});
