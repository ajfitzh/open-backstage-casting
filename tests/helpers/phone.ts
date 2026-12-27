import { expect, type Locator, type Page } from "@playwright/test";

export const PHONE_TARGET_HARD_FLOOR_PX = 24;
export const PHONE_TARGET_GOAL_PX = 44;

export async function assertNoHorizontalOverflow(page: Page): Promise<void> {
  const viewport = page.viewportSize();
  if (!viewport) {
    throw new Error("Viewport size is not available for overflow assertion.");
  }
  const scrollWidth = await page.evaluate(
    () => document.documentElement.scrollWidth
  );
  expect(
    scrollWidth,
    `Horizontal overflow detected: scrollWidth=${scrollWidth} > viewport.width=${viewport.width}`
  ).toBeLessThanOrEqual(viewport.width);
}

export async function assertTouchTarget(
  locator: Locator,
  minPx: number = PHONE_TARGET_HARD_FLOOR_PX,
  label?: string
): Promise<void> {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  const name = label || "control";
  expect(box, `Expected ${name} to have a bounding box`).not.toBeNull();
  expect(
    box!.width,
    `Expected ${name} width (${box!.width}px) >= ${minPx}px`
  ).toBeGreaterThanOrEqual(minPx);
  expect(
    box!.height,
    `Expected ${name} height (${box!.height}px) >= ${minPx}px`
  ).toBeGreaterThanOrEqual(minPx);
}

export async function assertInViewport(
  page: Page,
  locator: Locator,
  label?: string
): Promise<void> {
  const viewport = page.viewportSize();
  if (!viewport) {
    throw new Error("Viewport size is not available for viewport assertion.");
  }
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  const name = label || "control";
  expect(box, `Expected ${name} to have a bounding box`).not.toBeNull();
  expect(
    box!.x,
    `Expected ${name} left (${box!.x}px) >= 0`
  ).toBeGreaterThanOrEqual(0);
  expect(
    box!.x + box!.width,
    `Expected ${name} right (${box!.x + box!.width}px) <= viewport width (${viewport.width}px)`
  ).toBeLessThanOrEqual(viewport.width + 1);
  expect(
    box!.y,
    `Expected ${name} top (${box!.y}px) >= 0`
  ).toBeGreaterThanOrEqual(0);
  expect(
    box!.y + box!.height,
    `Expected ${name} bottom (${box!.y + box!.height}px) <= viewport height (${viewport.height}px)`
  ).toBeLessThanOrEqual(viewport.height + 1);
}
