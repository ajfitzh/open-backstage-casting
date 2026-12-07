import { expect, test } from "@playwright/test";

test("mobile stage expands over the header and intercom without covering the lighting readout", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/demo/stage-mobile", { waitUntil: "domcontentloaded" });

  const shell = page.locator("[data-stage-shell]");
  const canvas = page.locator("[data-stage-canvas]");
  const readout = page.locator("[data-lighting-readout]");
  const header = page.locator("[data-production-header]");
  const intercom = page.locator("[data-crew-intercom]");

  await expect(shell).toBeVisible();
  await expect(canvas).toBeVisible();
  await expect(readout).toBeVisible();
  await expect(readout).toContainText(/Proscenium Wash/);
  await expect(canvas.locator("[data-lighting-readout]")).toHaveCount(0);
  await expect(header).toBeVisible();
  await expect(intercom).toBeVisible();

  const minHeight = await canvas.evaluate((element) => {
    return Number.parseFloat(getComputedStyle(element).minHeight);
  });
  expect(minHeight).toBeGreaterThanOrEqual(844 * 0.58 - 1);

  await page.getByRole("button", { name: "Expand Stage" }).click();
  await expect(page.getByRole("button", { name: "Exit Fullscreen" })).toBeVisible();
  await expect(shell).toHaveClass(/\bfixed\b/);
  await expect(shell).toHaveClass(/\binset-0\b/);
  await expect(shell).toHaveClass(/\bz-50\b/);
  await expect(header).toBeHidden();
  await expect(intercom).toBeHidden();
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
  await expect(readout).toBeVisible();
  await expect(canvas.locator("[data-lighting-readout]")).toHaveCount(0);
  await expect(page.locator("[data-stage-canvas] canvas")).toHaveCSS("touch-action", "none");

  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Expand Stage" })).toBeVisible();
  await expect(header).toBeVisible();
  await expect(intercom).toBeVisible();
  await expect(shell).not.toHaveClass(/\bfixed\b/);
});
