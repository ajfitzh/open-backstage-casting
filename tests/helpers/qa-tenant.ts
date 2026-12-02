import { expect, type Page } from "@playwright/test";

export const QA_ORIGIN = "http://qa.localhost:3001";
export const QA_PASSWORD = "test1234";

export async function loginAsQaUser(
  page: Page,
  emailValue: string,
  passwordValue: string = QA_PASSWORD
): Promise<void> {
  await page.goto(`${QA_ORIGIN}/login`, {
    waitUntil: "networkidle",
  });

  const emailInput = page.getByPlaceholder(/Email or Username|Email Address/i);
  const passwordInput = page.getByPlaceholder(/Password/i);
  const submit = page.getByRole("button", { name: /Enter Dashboard/i });

  await expect(emailInput).toBeVisible();
  await expect(emailInput).toBeEditable();
  await expect(passwordInput).toBeVisible();
  await expect(passwordInput).toBeEditable();

  await emailInput.click();
  await emailInput.pressSequentially(emailValue, { delay: 10 });
  await passwordInput.click();
  await passwordInput.pressSequentially(passwordValue, { delay: 10 });

  await expect(emailInput).toHaveValue(emailValue);
  await expect(passwordInput).toHaveValue(passwordValue);
  await expect(submit).toBeEnabled({ timeout: 15_000 });
  await submit.click();

  await page.waitForURL((url) => !url.pathname.includes("/login"), {
    timeout: 20_000,
  });
}

export async function loginAsQaAdmin(page: Page): Promise<void> {
  await loginAsQaUser(page, "admin@qa.test");
}

export async function loginAsQaParent(page: Page): Promise<void> {
  await loginAsQaUser(page, "parent@qa.test");
}

export async function resolveActiveProductionId(page: Page): Promise<string> {
  await page.goto(`${QA_ORIGIN}/`, { waitUntil: "domcontentloaded" });

  await expect(page.getByText("QA Test Show: Active").first()).toBeVisible();

  const href = await page.locator('a[href*="/production/"]').evaluateAll((links) => {
    for (const link of links) {
      const value = link.getAttribute("href") || "";
      if (/\/production\/\d+(?:\/|$)/.test(value)) return value;
    }
    return "";
  });
  const match = href.match(/\/production\/(\d+)(?:\/|$)/);
  if (!match) {
    throw new Error(`Could not resolve the QA active production id from ${href || "no production link"}`);
  }

  return match[1];
}
