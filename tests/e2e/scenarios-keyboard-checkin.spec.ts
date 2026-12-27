import { enterScenarioAs, expect, test } from "../helpers/scenario.ts";
import { tabUntilFocused } from "../helpers/keyboard.ts";

test.describe("Keyboard journey: volunteer check-in kiosk", () => {
  test("volunteer can tab to search, Scan QR, and Tap In with visible focus and check a cast member in via keyboard", async ({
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

    await expect(
      page.getByText(scenario.castMemberName, { exact: true })
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/In Building/i)).toBeVisible();

    // 1. Tab to search input and filter by cast member name
    const search = page.getByRole("textbox", { name: "Search student name" });
    await tabUntilFocused(page, search, 30, "Search student name input");
    await page.keyboard.type(scenario.castMemberName);

    // 2. Tab to Scan QR button
    const scanQr = page.getByRole("button", { name: /Scan QR/i });
    await tabUntilFocused(page, scanQr, 15, "Scan QR button");

    // 3. Tab to Tap In button and activate with Enter
    const card = page.locator("div.bg-zinc-900").filter({
      has: page.getByRole("heading", { name: scenario.castMemberName }),
    });
    const tapIn = card.getByRole("button", { name: /Tap In/i });
    await tabUntilFocused(page, tapIn, 15, "Tap In button");
    await page.keyboard.press("Enter");

    await expect(card.getByRole("button", { name: /Tap Out/i })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText(/1 \/ \d+ In Building/i)).toBeVisible();
  });
});
