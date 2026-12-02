import { expect, test, type Page } from "@playwright/test";

const QA_ORIGIN = "http://qa.localhost:3001";
const QA_PASSWORD = "test1234";

async function login(page: Page, email: string) {
  await page.goto(`${QA_ORIGIN}/login`, { waitUntil: "networkidle" });

  const emailInput = page.getByPlaceholder(/Email or Username|Email Address/i);
  const passwordInput = page.getByPlaceholder(/Password/i);
  const submitButton = page.getByRole("button", { name: /Enter Dashboard/i });

  await expect(emailInput).toBeEditable();
  await passwordInput.fill(QA_PASSWORD);
  await emailInput.fill(email);
  await expect(submitButton).toBeEnabled({ timeout: 10_000 });
  await submitButton.click();
  await page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 15_000 });
}

test.describe("Production schedule page authorization", () => {
  test("sends anonymous visitors to login", async ({ page }) => {
    await page.goto(`${QA_ORIGIN}/production/active/schedule`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page).toHaveURL(/\/login/);
  });

  test("blocks a parent before schedule, roster, or calendar data is shown", async ({ page }) => {
    await login(page, "parent@qa.test");
    await page.goto(`${QA_ORIGIN}/production/active/schedule`, {
      waitUntil: "domcontentloaded",
    });

    await expect(page.getByRole("heading", { name: /Schedule Access Restricted/i })).toBeVisible();
    await expect(page.getByText("Production Schedule")).toHaveCount(0);
    await expect(page.getByText("Sam Tester")).toHaveCount(0);
    await expect(page.getByText("QA Test Show: Active")).toHaveCount(0);
  });

  test("lets a QA administrator open the schedule", async ({ page }) => {
    await login(page, "admin@qa.test");
    await page.goto(`${QA_ORIGIN}/production/active/schedule`, {
      waitUntil: "domcontentloaded",
    });

    await expect(page.getByText("Production Schedule")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("heading", { name: /QA Test Show: Active/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Schedule Access Restricted/i })).toHaveCount(0);
  });
});
