import { expect, test } from "@playwright/test";
import {
  loginAsQaAdmin,
  loginAsQaParent,
  QA_ORIGIN,
  resolveActiveProductionId,
} from "./helpers/qa-tenant.ts";

test.describe("Auditions and casting", () => {
  test("validates the public audition form without submitting", async ({ page }) => {
    test.setTimeout(60_000);

    await page.goto(`${QA_ORIGIN}/audition-form`, {
      waitUntil: "networkidle",
    });

    await expect(page.getByText("QA Test Show: Spring Auditions")).toBeVisible();
    await expect(page.getByRole("heading", { name: /^Welcome$/i })).toBeVisible();

    const email = page.getByPlaceholder("Parent Email");
    await page.getByRole("button", { name: /Unlock Profile/i }).click();
    await expect(page.getByRole("heading", { name: /^Welcome$/i })).toBeVisible();

    const emailMissing = await email.evaluate(
      (element: HTMLInputElement) => element.validity.valueMissing
    );
    expect(emailMissing).toBe(true);

    await email.fill("audition-e2e@qa.test");
    await expect(email).toHaveValue("audition-e2e@qa.test");
    await page.getByRole("button", { name: /Unlock Profile/i }).click();

    await expect(page.getByRole("heading", { name: /Your Hub/i })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("audition-e2e@qa.test")).toBeVisible();
    await expect(page.getByText(/No students registered for this show yet/i)).toBeVisible();

    await page.getByRole("button", { name: /Register a Student/i }).click();
    await expect(page.getByText("Step 1/7")).toBeVisible();
    await expect(page.getByRole("heading", { name: /The Actor/i })).toBeVisible();

    await page.getByRole("button", { name: /^Next$/i }).click();
    await expect(page.getByText("Please enter your full name.")).toBeVisible();
    await expect(page.getByText("Step 1/7")).toBeVisible();

    await page.locator("#field-fullName input").fill("Casey Cue");
    await page.locator("#field-dob input").fill("2012-04-04");
    await page.getByRole("button", { name: "7th", exact: true }).click();
    await page.getByRole("button", { name: /^Next$/i }).click();

    await expect(page.getByText("Step 2/7")).toBeVisible();
    await expect(page.getByRole("heading", { name: /Casting Details/i })).toBeVisible();

    await page.getByRole("button", { name: /^Next$/i }).click();
    await expect(page.getByText("Please select your height.")).toBeVisible();
    await expect(page.getByText("Step 2/7")).toBeVisible();
    await expect(page.getByRole("button", { name: /Submit/i })).toHaveCount(0);
  });

  test("lets staff search the audition deck and open scoring without saving", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await loginAsQaAdmin(page);
    const productionId = await resolveActiveProductionId(page);

    await page.goto(`${QA_ORIGIN}/production/${productionId}/auditions`, {
      waitUntil: "networkidle",
    });

    await expect(page.getByRole("heading", { name: /Audition Deck/i })).toBeVisible();
    await expect(page.getByText("She Stoops to Conquer").first()).toBeVisible();
    await expect(page.getByLabel("Judge Discipline")).toBeVisible();

    const search = page.getByPlaceholder(/Search name, #number, song, or preferred role/i);
    await search.fill("Sam Tester");
    await expect(page.getByText("Sam Tester", { exact: true })).toBeVisible();
    await expect(page.getByText("#101", { exact: true })).toBeVisible();
    await expect(page.getByText("Maya Tester")).toHaveCount(0);

    await page.getByRole("button", { name: /^Checked In$/i }).click();
    await expect(page.getByText("Sam Tester", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: /Needs My Score/i }).click();
    await expect(page.getByText("Sam Tester", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: /^All$/i }).click();
    await search.fill("");
    await expect(page.getByText("Maya Tester")).toBeVisible();

    await page.getByLabel("Judge Discipline").selectOption("Music");
    await expect(page.getByLabel("Judge Discipline")).toHaveValue("Music");

    await page.getByText("Sam Tester", { exact: true }).click();
    await expect(page.getByText("Vocal Ability")).toBeVisible();
    await expect(page.getByRole("button", { name: /Save Ballot/i })).toBeVisible();
    await page.getByRole("button", { name: /Close Scoring Panel/i }).click();
    await expect(page.getByRole("button", { name: /Save Ballot/i })).toHaveCount(0);
  });

  test("lets staff filter callbacks and open the add dialog without changing the list", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await loginAsQaAdmin(page);
    const productionId = await resolveActiveProductionId(page);

    await page.goto(`${QA_ORIGIN}/production/${productionId}/callbacks`, {
      waitUntil: "domcontentloaded",
    });

    await expect(page.getByText("Callback Room")).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 1, name: /She Stoops to Conquer/i })
    ).toBeVisible();
    await expect(page.getByText("Maya Tester", { exact: true })).toBeVisible();

    const search = page.getByPlaceholder(/Search called-back actors/i);
    await search.fill("Maya");
    await expect(page.getByText("Maya Tester", { exact: true })).toBeVisible();
    await expect(page.getByText("Sam Tester")).toHaveCount(0);

    await page.getByRole("button", { name: /^Dance Call$/i }).first().click();
    await expect(page.getByText("Maya Tester", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: /^All \(/i }).click();
    await search.fill("nobody-matches");
    await expect(page.getByText(/No Matching Callback Performers/i)).toBeVisible();
    await search.fill("");
    await expect(page.getByText("Maya Tester", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: /Add to Callbacks/i }).click();
    const dialog = page.locator("div.max-w-xl").filter({
      has: page.getByRole("heading", { name: /Add Performers to Callbacks/i }),
    });
    await expect(dialog).toBeVisible();
    await dialog.getByPlaceholder(/Search remaining auditionees/i).fill("Sam Tester");
    await expect(dialog.getByText("Sam Tester")).toBeVisible();
    await dialog.locator("button").first().click();
    await expect(
      page.getByRole("heading", { name: /Add Performers to Callbacks/i })
    ).toHaveCount(0);
    await expect(page.getByText(/1 Called Back/i)).toBeVisible();
  });

  test("lets staff switch the cast grid between matrix and chemistry", async ({ page }) => {
    test.setTimeout(60_000);
    await loginAsQaAdmin(page);

    await page.goto(`${QA_ORIGIN}/production/active/casting`, {
      waitUntil: "networkidle",
    });

    await expect(page.getByRole("heading", { name: /Casting Dashboard/i })).toBeVisible();
    await expect(page.getByText(/8 SCENES/i)).toBeVisible();
    await expect(page.getByText("Tony Lumpkin", { exact: true }).first()).toBeVisible();

    const chemistry = page.getByRole("button", { name: /^Chemistry$/i });
    await chemistry.click();
    await expect(page.getByText("Head-to-Head")).toBeVisible();
    await page.getByRole("button", { name: /^Lead$/i }).click();
    await expect(page.getByRole("heading", { name: /^Tony Lumpkin$/i })).toBeVisible();

    await page.getByRole("button", { name: /Matrix/i }).click();
    await expect(page.getByRole("heading", { name: /Casting Dashboard/i })).toBeVisible();

    await page.getByRole("button", { name: /Progress/i }).click();
    const pool = page.locator("aside").filter({ has: page.getByPlaceholder("Search...") });
    await pool.getByPlaceholder("Search...").fill("Sam Tester");
    await expect(pool.getByText("Sam Tester", { exact: true })).toBeVisible();
    await expect(pool.getByText("Arthur Pendelton")).toHaveCount(0);
  });

  test("blocks unauthenticated visitors and parents from staff scoring routes", async ({
    page,
  }) => {
    test.setTimeout(60_000);

    for (const path of [
      "/production/active/auditions",
      "/production/active/callbacks",
      "/production/active/casting",
    ]) {
      await page.goto(`${QA_ORIGIN}${path}`, { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(/\/login/);
      await expect(page.getByRole("heading", { name: /Audition Deck/i })).toHaveCount(0);
      await expect(page.getByRole("heading", { name: /Casting Dashboard/i })).toHaveCount(0);
    }

    await loginAsQaParent(page);
    const productionId = await resolveActiveProductionId(page);

    await page.goto(`${QA_ORIGIN}/production/${productionId}/auditions`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByText("Audition Deck Access Restricted")).toBeVisible();
    await expect(page.getByRole("heading", { name: /Audition Deck/i })).toHaveCount(0);
    await expect(page.getByLabel("Judge Discipline")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Save Ballot/i })).toHaveCount(0);

    await page.goto(`${QA_ORIGIN}/production/${productionId}/callbacks`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByText("Callbacks Room Access Restricted")).toBeVisible();
    await expect(page.getByRole("button", { name: /Add to Callbacks/i })).toHaveCount(0);
    await expect(page.getByText("Maya Tester")).toHaveCount(0);
  });
});
