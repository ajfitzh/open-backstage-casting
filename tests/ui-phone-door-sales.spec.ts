import { enterScenarioAs, expect, test } from "./helpers/scenario.ts";
import {
  assertInViewport,
  assertNoHorizontalOverflow,
  assertTouchTarget,
  PHONE_TARGET_GOAL_PX,
  PHONE_TARGET_HARD_FLOOR_PX,
} from "./helpers/phone.ts";

test.describe("Phone journey: walk-up door sales (iPhone 13 390×844)", () => {
  test("check-in volunteer can issue a walk-up door sale on a phone viewport", async ({
    page,
    createScenario,
  }) => {
    test.setTimeout(90_000);
    const scenario = await createScenario("volunteer-check-in");
    const origin = await enterScenarioAs(page, scenario, "checkin");

    await page.goto(`${origin}/box-office`, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load").catch(() => undefined);
    await page
      .locator('[aria-label="Loading workspace"]')
      .waitFor({ state: "detached", timeout: 15_000 })
      .catch(() => undefined);

    const doorForm = page.locator("form").filter({
      has: page.getByRole("heading", { name: /Walk-Up Door Sale \/ Comp Issue/i }),
    });
    await expect(doorForm).toBeVisible({ timeout: 15_000 });

    const perfSelect = doorForm.getByLabel("Performance");
    const buyerInput = doorForm.getByLabel("Buyer Name");
    const qtyInput = doorForm.getByLabel("Quantity");
    const paymentSelect = doorForm.getByLabel("Payment");
    const submitBtn = doorForm.getByRole("button", {
      name: /Issue \d+ Door Ticket/i,
    });

    await assertNoHorizontalOverflow(page);
    await assertTouchTarget(perfSelect, PHONE_TARGET_HARD_FLOOR_PX, "Performance select");
    await assertTouchTarget(buyerInput, PHONE_TARGET_HARD_FLOOR_PX, "Buyer Name input");
    await assertTouchTarget(qtyInput, PHONE_TARGET_HARD_FLOOR_PX, "Quantity input");
    await assertTouchTarget(paymentSelect, PHONE_TARGET_HARD_FLOOR_PX, "Payment select");
    await assertTouchTarget(submitBtn, PHONE_TARGET_GOAL_PX, "Issue Door Ticket button");

    await submitBtn.scrollIntoViewIfNeeded();
    await assertInViewport(page, submitBtn, "Issue Door Ticket button");

    await buyerInput.fill("Walk-Up Guest");
    await qtyInput.fill("1");
    await paymentSelect.selectOption("cash");
    await submitBtn.click();

    await expect(
      page.getByRole("row").filter({ hasText: "Walk-Up Guest" })
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByRole("row").filter({ hasText: "Walk-Up Guest" })
    ).toContainText(/paid/i);
  });
});
