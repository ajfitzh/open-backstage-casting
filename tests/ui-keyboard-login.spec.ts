import { expect, test } from "@playwright/test";
import { QA_ORIGIN, QA_PASSWORD } from "./helpers/qa-tenant.ts";
import {
  assertHasVisibleFocusIndicator,
  tabUntilFocused,
} from "./helpers/keyboard.ts";

test.describe("Keyboard and focus: tenant login and skip link", () => {
  test("tab order and visible focus through login and skip link on authenticated shell", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto(`${QA_ORIGIN}/login`, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load").catch(() => undefined);

    const email = page.locator("#tenant-login-email");
    const password = page.locator("#tenant-login-password");
    const forgot = page.getByRole("link", { name: /Forgot password/i });
    const submit = page.locator('button[type="submit"]');

    await tabUntilFocused(page, email, 30, "Email input");
    await page.keyboard.type("admin@qa.test");

    await tabUntilFocused(page, password, 5, "Password input");
    await page.keyboard.type(QA_PASSWORD);

    await tabUntilFocused(page, forgot, 5, "Forgot password link");
    await tabUntilFocused(page, submit, 5, "Enter Dashboard button");

    await page.keyboard.press("Enter");
    await page.waitForURL((url) => !url.pathname.includes("/login"), {
      timeout: 20_000,
    });
    await page.waitForLoadState("load").catch(() => undefined);

    // First Tab on authenticated page lands on Skip to content with visible focus
    await page.goto(`${QA_ORIGIN}/`, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load").catch(() => undefined);
    await page.keyboard.press("Tab");

    const skipLink = page.locator('a[href="#main-content"]');
    await assertHasVisibleFocusIndicator(skipLink, "Skip to content link");
    await expect(skipLink).toBeVisible();

    await page.keyboard.press("Enter");
    await expect(page.locator("main#main-content")).toBeFocused();
  });
});
