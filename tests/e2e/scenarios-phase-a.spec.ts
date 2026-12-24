import { enterScenarioAs, expect, test } from "../helpers/scenario.ts";

test.describe("Phase A lifecycle scenarios", () => {
  test("director can score an auditionee while auditions are open", async ({
    page,
    createScenario,
  }) => {
    test.setTimeout(90_000);
    const scenario = await createScenario("auditions-open");
    const origin = await enterScenarioAs(page, scenario, "director");

    await expect(page.getByText(/Scenario tenant/i)).toBeVisible();
    await expect(page.getByText(scenario.clockNow)).toBeVisible();

    await page.goto(`${origin}/production/${scenario.productionId}/auditions`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByText("Audition Deck")).toBeVisible();
    await expect(page.getByText(scenario.productionTitle).first()).toBeVisible();

    const search = page.getByPlaceholder(/Search name, #number, song, or preferred role/i);
    await search.fill(scenario.auditionPerformerName);
    await expect(page.getByText(scenario.auditionPerformerName, { exact: true })).toBeVisible();
    await page.getByText(scenario.auditionPerformerName, { exact: true }).click();
    await expect(page.getByRole("button", { name: /Save Ballot/i })).toBeVisible();
    await page.getByPlaceholder(/Notes on /i).fill("Strong fakewick reading; keep on the callback list.");
    await page.getByRole("button", { name: /Save Ballot/i }).click();
    await expect(page.getByText(`Ballot saved for ${scenario.auditionPerformerName}`)).toBeVisible({
      timeout: 15_000,
    });
  });

  test("director can add a remaining auditionee during callbacks", async ({
    page,
    createScenario,
  }) => {
    test.setTimeout(90_000);
    const scenario = await createScenario("callbacks");
    const origin = await enterScenarioAs(page, scenario, "director");

    await page.goto(`${origin}/production/${scenario.productionId}/callbacks`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByText("Callback Room")).toBeVisible();
    await expect(page.getByText(scenario.callbackPerformerName, { exact: true })).toBeVisible();
    await expect(page.getByText(scenario.remainingAuditionPerformerName)).toHaveCount(0);

    const addButton = page.getByRole("button", { name: /Add to Callbacks/i });
    await expect(addButton).toBeEnabled();
    await addButton.click();
    const dialog = page.locator("div.max-w-xl").filter({
      has: page.getByRole("heading", { name: /Add Performers to Callbacks/i }),
    });
    await expect(dialog).toBeVisible({ timeout: 15_000 });
    await dialog.getByPlaceholder(/Search remaining auditionees/i).fill(
      scenario.remainingAuditionPerformerName
    );
    await expect(dialog.getByText(scenario.remainingAuditionPerformerName)).toBeVisible();
    await dialog.getByRole("button", { name: /Call Back/i }).click();
    await expect(page.getByText(scenario.remainingAuditionPerformerName, { exact: true })).toBeVisible({
      timeout: 15_000,
    });
  });

  test("check-in volunteer can tap a cast member in on opening day", async ({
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
    await expect(page.getByPlaceholder("Search student name...")).toBeVisible();
    await expect(page.getByText(scenario.castMemberName, { exact: true })).toBeVisible();
    await expect(page.getByText(/In Building/i)).toBeVisible();

    const card = page.locator("div.bg-zinc-900").filter({
      has: page.getByRole("heading", { name: scenario.castMemberName }),
    });
    await card.getByRole("button", { name: /Tap In/i }).click();
    await expect(card.getByRole("button", { name: /Tap Out/i })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText(/1 \/ \d+ In Building/i)).toBeVisible();
  });

  test("artistic team can publish the draft cast list on casting night", async ({
    page,
    createScenario,
  }) => {
    test.setTimeout(90_000);
    const scenario = await createScenario("casting-night");
    const origin = await enterScenarioAs(page, scenario, "artistic");

    await page.goto(`${origin}/production/${scenario.productionId}/casting`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByRole("heading", { name: /Casting Dashboard/i })).toBeVisible();
    await expect(page.getByText("Harriet Fakewick", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Draft Cast/i })).toBeVisible();

    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: /Draft Cast/i }).click();
    await expect(page.getByRole("button", { name: /^Published$/i })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText(/Cast list is now LIVE in Family Hub/i)).toBeVisible();
  });
});
