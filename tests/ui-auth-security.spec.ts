import { expect, test, type Page } from "@playwright/test";

async function enterCredentials(
  page: Page,
  origin: string,
  emailValue: string,
  passwordValue: string
): Promise<void> {
  await page.goto(`${origin}/login`, {
    waitUntil: "networkidle",
  });

  const email = page.getByPlaceholder(
    /Email or Username|Email Address/i
  );
  const password = page.getByPlaceholder(/Password/i);
  const submit = page.getByRole("button", {
    name: /Enter Dashboard/i,
  });

  await expect(email).toBeEditable();
  await expect(password).toBeEditable();

  await email.pressSequentially(emailValue, {
    delay: 5,
  });
  await password.pressSequentially(passwordValue, {
    delay: 5,
  });

  await expect(submit).toBeEnabled();
  await submit.click();
}

test.describe("Staged authentication security", () => {
  test("rejects the removed admin/admin credential pair", async ({
    page,
  }) => {
    await enterCredentials(
      page,
      "http://qa.localhost:3001",
      "admin",
      "admin"
    );

    await expect(page).toHaveURL(/\/login/);

    await expect(
      page.getByText(
        /Invalid credentials.*check your email and password/i
      )
    ).toBeVisible();
  });

  test("retains the explicitly development-gated bypass", async ({
    page,
  }) => {
    await enterCredentials(
      page,
      "http://cytfred.localhost:3001",
      "e2e-ui-admin@open-backstage.org",
      "dev-mode-bypass"
    );

    await page.waitForURL(
      (url) => !url.pathname.includes("/login"),
      { timeout: 20_000 }
    );

    await expect(page).not.toHaveURL(/\/login/);
  });
});
