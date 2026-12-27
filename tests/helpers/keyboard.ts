import { expect, type Locator, type Page } from "@playwright/test";

export async function assertHasVisibleFocusIndicator(
  locator: Locator,
  label?: string
): Promise<void> {
  const name = label || "control";
  await expect(locator, `Expected ${name} to be focused`).toBeFocused();
  const info = await locator.evaluate((el) => {
    const style = window.getComputedStyle(el);
    const outlineWidth = Number.parseFloat(style.outlineWidth || "0");
    const hasOutline =
      style.outlineStyle !== "none" &&
      outlineWidth >= 2 &&
      style.outlineColor !== "rgba(0, 0, 0, 0)" &&
      style.outlineColor !== "transparent";
    const hasRing = style.boxShadow !== "none" && style.boxShadow !== "";
    return {
      hasOutline,
      hasRing,
      outlineStyle: style.outlineStyle,
      outlineWidth: style.outlineWidth,
      outlineColor: style.outlineColor,
      boxShadow: style.boxShadow,
    };
  });
  expect(
    info.hasOutline || info.hasRing,
    `Expected ${name} to have visible focus indicator (got outline=${info.outlineStyle} ${info.outlineWidth} ${info.outlineColor}, boxShadow=${info.boxShadow})`
  ).toBe(true);
}

export async function tabUntilFocused(
  page: Page,
  target: Locator,
  maxTabs = 30,
  label?: string
): Promise<void> {
  for (let i = 0; i < maxTabs; i++) {
    await page.keyboard.press("Tab");
    const matched = await target
      .evaluate((el) => el === document.activeElement)
      .catch(() => false);
    if (matched) {
      await assertHasVisibleFocusIndicator(target, label);
      return;
    }
  }
  const active = await page.evaluate(() => {
    const el = document.activeElement;
    if (!el) return "none";
    return `${el.tagName.toLowerCase()}#${el.id || ""} text=${(el.textContent || "").trim().slice(0, 40)}`;
  });
  throw new Error(
    `Could not reach ${label || "target"} after ${maxTabs} Tab presses (last active: ${active})`
  );
}
