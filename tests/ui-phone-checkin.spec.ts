import { enterScenarioAs, expect, test } from "./helpers/scenario.ts";
import {
  assertInViewport,
  assertNoHorizontalOverflow,
  assertTouchTarget,
  PHONE_TARGET_GOAL_PX,
  PHONE_TARGET_HARD_FLOOR_PX,
} from "./helpers/phone.ts";

test.describe("Phone journey: volunteer check-in (iPhone 13 390×844)", () => {
  test("volunteer can search, verify touch targets, and tap a cast member in", async ({
    page,
    createScenario,
  }) => {
    test.setTimeout(90_000);
    const scenario = await createScenario("volunteer-check-in");
    const origin = await enterScenarioAs(page, scenario, "checkin");

    await page.goto(
      `${origin}/production/${scenario.productionId}/rehearsal-check-in?kiosk=1`,
      { waitUntil: "domcontentloaded" }
    );
    await page.waitForLoadState("load").catch(() => undefined);

    const search = page.getByPlaceholder("Search student name...");
    const scanQr = page.getByRole("button", { name: /Scan QR/i });
    await expect(search).toBeVisible();
    await expect(scanQr).toBeVisible();
    await expect(
      page.getByText(scenario.castMemberName, { exact: true })
    ).toBeVisible();
    await expect(page.getByText(/In Building/i)).toBeVisible();

    const card = page.locator("div.bg-zinc-900").filter({
      has: page.getByRole("heading", { name: scenario.castMemberName }),
    });
    const tapIn = card.getByRole("button", { name: /Tap In/i });

    await assertNoHorizontalOverflow(page);
    await assertTouchTarget(search, PHONE_TARGET_HARD_FLOOR_PX, "Search input");
    await assertTouchTarget(scanQr, PHONE_TARGET_GOAL_PX, "Scan QR button");
    await assertTouchTarget(tapIn, PHONE_TARGET_GOAL_PX, "Tap In button");
    await assertInViewport(page, tapIn, "Tap In button");

    await tapIn.click();
    await expect(card.getByRole("button", { name: /Tap Out/i })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText(/1 \/ \d+ In Building/i)).toBeVisible();
  });
});
