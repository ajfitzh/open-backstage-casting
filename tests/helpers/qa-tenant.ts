import { expect, type BrowserContext, type Page } from "@playwright/test";
import { QA_ORIGIN } from "./playwright-origin.ts";

export { QA_ORIGIN };
export const QA_PASSWORD = "test1234";

export async function loginAsQaUser(
  page: Page,
  emailValue: string,
  passwordValue: string = QA_PASSWORD,
  origin: string = QA_ORIGIN
): Promise<void> {
  await page.goto(`${origin}/login`, {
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

export async function copyAuthCookies(
  source: BrowserContext,
  target: BrowserContext,
  domain: string
): Promise<void> {
  const cookies = await source.cookies();
  const sessionCookies = cookies.filter((cookie) => cookie.name.includes("session-token"));
  if (sessionCookies.length === 0) {
    throw new Error("No auth session cookie was available to copy.");
  }

  await target.addCookies(
    sessionCookies.map((cookie) => ({
      name: cookie.name,
      value: cookie.value,
      domain,
      path: "/",
      expires: cookie.expires,
      httpOnly: cookie.httpOnly,
      secure: cookie.secure,
      sameSite: cookie.sameSite,
    }))
  );
}

export async function resolveActiveProductionId(page: Page): Promise<string> {
  await page.goto(`${QA_ORIGIN}/`, { waitUntil: "domcontentloaded" });

  await expect(page.getByText("She Stoops to Conquer").first()).toBeVisible();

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
