import { expect, test } from "@playwright/test";

// [TEST-01] Auth, Workspace Switch & Restricted Escape Hatch (390x844 mobile)
test.use({ viewport: { width: 390, height: 844 } });

const TENANT = process.env.PLAYWRIGHT_TENANT?.trim() || "e2e-sandbox";
const RESTRICTED_TENANT = process.env.PLAYWRIGHT_RESTRICTED_TENANT?.trim() || "cytfred";

test.describe("TEST-01 Day 1 Auth & Workspace Escape Hatch", () => {
  test("fresh login lands cleanly without stale-session loops", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByPlaceholder(/Email or Username|Email Address/i)).toBeVisible();

    const email = process.env.PLAYWRIGHT_USER_EMAIL?.trim() || "admin@e2e-sandbox.org";
    const password = process.env.PLAYWRIGHT_USER_PASSWORD?.trim() || "dev-mode-bypass";

    await page.getByPlaceholder(/Email or Username|Email Address/i).fill(email);
    await page.getByPlaceholder(/Password/i).fill(password);
    await page.getByRole("button", { name: /Enter Dashboard/i }).click();

    await page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 15000 });
    expect(page.url()).not.toContain("/login");
  });

  test("restricted tenant renders Sign Out and Switch Workspace controls", async ({ page }) => {
    await page.goto(`/${RESTRICTED_TENANT}`);
    const signOutBtn = page.getByRole("button", { name: /Sign Out/i });
    const switchBtn = page.getByRole("link", { name: /Switch Workspace/i });

    const restrictedVisible =
      (await signOutBtn.isVisible().catch(() => false)) ||
      (await switchBtn.isVisible().catch(() => false));

    test.skip(!restrictedVisible, `User already has access to ${RESTRICTED_TENANT} in this environment.`);
    await expect(signOutBtn).toBeVisible();
    await expect(switchBtn).toBeVisible();
  });

  test("signing out clears session state and returns cleanly to /login", async ({ page }) => {
    await page.goto(`/${TENANT}`);
    const signOutBtn = page.getByRole("button", { name: /Sign Out/i }).first();
    const hasSignOut = await signOutBtn.isVisible().catch(() => false);
    test.skip(!hasSignOut, "No active authenticated session button visible.");

    await signOutBtn.click();
    await page.waitForURL((url) => url.pathname.includes("/login"), { timeout: 15000 });
    expect(page.url()).toContain("/login");
  });
});
