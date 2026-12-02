import { expect, test, type Page } from "@playwright/test";
import {
  loginAsQaAdmin,
  loginAsQaParent,
  QA_ORIGIN,
} from "./helpers/qa-tenant.ts";

const BLOCKING_URL = `${QA_ORIGIN}/production/active/blocking`;

async function openOpeningNumber(page: Page): Promise<void> {
  const scene = page.getByLabel("Select Scene");
  await expect(scene).toBeVisible();
  const openingValue = await scene.evaluate((element) => {
    const select = element as HTMLSelectElement;
    const option = Array.from(select.options).find((item) =>
      item.text.includes("Opening Number")
    );
    return option?.value ?? "";
  });
  expect(openingValue).not.toBe("");
  if ((await scene.inputValue()) !== openingValue) {
    await scene.selectOption(openingValue);
  }
  const position = page.getByText("#1 / 5", { exact: true });
  await position.scrollIntoViewIfNeeded();
  await expect(position).toBeVisible();
  const openingLine = page.getByText('"Lights up on the company."', { exact: true });
  await openingLine.scrollIntoViewIfNeeded();
  await expect(openingLine).toBeVisible();
}

function stageInitials(page: Page, initials: string) {
  return page.locator("svg text").filter({ hasText: new RegExp(`^${initials}$`) });
}

async function selectCue(page: Page, name: RegExp, position: string): Promise<void> {
  const line = page.getByRole("button", { name }).first();
  const counter = page.getByText(position, { exact: true });
  await expect(line).toBeVisible();

  let selected = false;
  for (let attempt = 0; attempt < 3 && !selected; attempt += 1) {
    await line.click();
    selected = await counter
      .waitFor({ state: "visible", timeout: 1_500 })
      .then(() => true)
      .catch(() => false);
  }

  await expect(counter).toBeVisible();
}

test.describe("Blocking board", () => {
  test("scrubs cue lines and clears the stage on an explicit empty keyframe", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => {
      pageErrors.push(error.message);
    });

    await page.setViewportSize({ width: 1440, height: 1200 });
    await loginAsQaAdmin(page);
    await page.goto(BLOCKING_URL, { waitUntil: "domcontentloaded" });

    await expect(page.getByText("Blocking Board").first()).toBeVisible();
    await expect(page.getByText("QA Test Show: Active").first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Paste Script/i }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Add Beat/i })).toBeVisible();

    await openOpeningNumber(page);
    await expect(page.getByText(/5 lines/)).toBeVisible();
    await expect(page.getByText(/3 stage moves/)).toBeVisible();
    await expect(stageInitials(page, "ST")).toHaveCount(1);
    await expect(page.getByText(/Cast & Mics \(1\//)).toBeVisible();
    await expect(page.getByText("MOVE", { exact: true })).toBeVisible();

    await selectCue(page, /#2 SAM The company holds/, "#2 / 5");
    await expect(page.getByText('"The company holds."', { exact: true })).toBeVisible();
    await expect(stageInitials(page, "ST")).toHaveCount(1);
    await expect(page.getByText("MOVE", { exact: true })).toHaveCount(0);

    const jump = page.getByRole("button", { name: /Jump to Next Move/i });
    const emptyCue = page.getByText("#3 / 5", { exact: true });
    let jumped = false;
    for (let attempt = 0; attempt < 3 && !jumped; attempt += 1) {
      await jump.click();
      jumped = await emptyCue
        .waitFor({ state: "visible", timeout: 1_500 })
        .then(() => true)
        .catch(() => false);
    }
    await expect(emptyCue).toBeVisible();
    await expect(page.getByText("BLACKOUT — the stage is empty.").first()).toBeVisible();
    await expect(page.getByText("MOVE", { exact: true })).toBeVisible();
    await expect(stageInitials(page, "ST")).toHaveCount(0);
    await expect(stageInitials(page, "AR")).toHaveCount(0);
    await expect(page.getByText(/Cast & Mics \(0\//)).toBeVisible();

    await selectCue(page, /#4 SAM Still dark/, "#4 / 5");
    await expect(page.getByText('"Still dark. Nobody has entered."', { exact: true })).toBeVisible();
    await expect(page.getByText("MOVE", { exact: true })).toHaveCount(0);
    await expect(stageInitials(page, "ST")).toHaveCount(0);
    await expect(stageInitials(page, "AR")).toHaveCount(0);
    await expect(page.getByText(/Cast & Mics \(0\//)).toBeVisible();

    await selectCue(page, /#5 ALEX/, "#5 / 5");
    await expect(
      page.getByText('"Alex crosses alone to center."', { exact: true })
    ).toBeVisible();
    await expect(page.getByText("MOVE", { exact: true })).toBeVisible();
    await expect(stageInitials(page, "AR")).toHaveCount(1);
    await expect(stageInitials(page, "ST")).toHaveCount(0);
    await expect(page.getByText(/Cast & Mics \(1\//)).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test("lets a parent scrub shared cues but hides staff editing controls", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1440, height: 1200 });
    await loginAsQaParent(page);
    await page.goto(BLOCKING_URL, { waitUntil: "domcontentloaded" });

    await expect(page.getByText("Cast View")).toBeVisible();
    await expect(page.getByRole("button", { name: /Paste Script/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Add Beat/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Save/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Clear Move/i })).toHaveCount(0);

    await openOpeningNumber(page);
    await expect(stageInitials(page, "ST")).toHaveCount(1);

    await selectCue(page, /#3 Stage Move/, "#3 / 5");
    await expect(page.getByText("BLACKOUT — the stage is empty.").first()).toBeVisible();
    await expect(stageInitials(page, "ST")).toHaveCount(0);
    await expect(page.getByText(/Cast & Mics \(0\//)).toBeVisible();

    await selectCue(page, /#4 SAM Still dark/, "#4 / 5");
    await expect(
      page.getByText('"Still dark. Nobody has entered."', { exact: true })
    ).toBeVisible();
    await expect(stageInitials(page, "ST")).toHaveCount(0);
    await expect(stageInitials(page, "AR")).toHaveCount(0);
  });

  test("redirects unauthenticated visitors away from the blocking board", async ({
    page,
  }) => {
    await page.goto(BLOCKING_URL, { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByLabel("Select Scene")).toHaveCount(0);
    await expect(page.getByLabel("Script Cue Scrubber")).toHaveCount(0);
  });
});
