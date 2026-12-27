import { enterScenarioAs, expect, test } from "../helpers/scenario.ts";
import { tabUntilFocused } from "../helpers/keyboard.ts";

test.describe("Keyboard and focus: audition scoring ballot", () => {
  test("director can keyboard-navigate Audition Deck and save a scoring ballot", async ({
    page,
    createScenario,
  }) => {
    test.setTimeout(90_000);
    const scenario = await createScenario("auditions-open");
    const origin = await enterScenarioAs(page, scenario, "director");

    await page.goto(
      `${origin}/production/${scenario.productionId}/auditions`,
      { waitUntil: "domcontentloaded" }
    );
    await page.waitForLoadState("load").catch(() => undefined);
    await page
      .locator('[aria-label="Loading workspace"]')
      .waitFor({ state: "detached", timeout: 15_000 })
      .catch(() => undefined);

    const search = page.getByPlaceholder(
      /Search name, #number, song, or preferred role/i
    );
    await expect(search).toBeVisible({ timeout: 15_000 });
    await tabUntilFocused(page, search, 40, "Audition Deck search input");
    await page.keyboard.type(scenario.auditionPerformerName);

    const performerBtn = page
      .getByRole("button", {
        name: new RegExp(scenario.auditionPerformerName, "i"),
      })
      .first();
    await expect(performerBtn).toBeVisible({ timeout: 15_000 });
    await tabUntilFocused(page, performerBtn, 25, "Performer button");
    await page.keyboard.press("Enter");

    const notes = page.getByPlaceholder(/Notes on /i);
    const saveBtn = page.getByRole("button", { name: /Save Ballot/i });
    await expect(saveBtn).toBeVisible({ timeout: 15_000 });

    await tabUntilFocused(page, notes, 65, "Judge notes textarea");
    await page.keyboard.type("Keyboard scoring check.");

    await tabUntilFocused(page, saveBtn, 10, "Save Ballot button");
    await page.keyboard.press("Enter");

    await expect(
      page.getByText(`Ballot saved for ${scenario.auditionPerformerName}`)
    ).toBeVisible({ timeout: 15_000 });
  });
});
