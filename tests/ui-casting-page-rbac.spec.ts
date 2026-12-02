import {
  expect,
  test,
  type Page,
} from "@playwright/test";

import { QA_ORIGIN } from "./helpers/playwright-origin.ts";

const QA_PASSWORD = "test1234";

async function login(
  page: Page,
  email: string
) {
  await page.goto(`${QA_ORIGIN}/login`, {
    waitUntil: "networkidle",
  });

  const emailInput =
    page.getByPlaceholder(
      /Email or Username|Email Address/i
    );

  const passwordInput =
    page.getByPlaceholder(/Password/i);

  const submitButton =
    page.getByRole("button", {
      name: /Enter Dashboard/i,
    });

  await expect(emailInput).toBeVisible();
  await expect(emailInput).toBeEditable();
  await expect(passwordInput).toBeVisible();
  await expect(passwordInput).toBeEditable();

  await emailInput.fill(email);
  await passwordInput.fill(QA_PASSWORD);

  await expect(submitButton).toBeEnabled({
    timeout: 10_000,
  });

  await submitButton.click();

  await page.waitForURL(
    (url) =>
      !url.pathname.includes("/login"),
    {
      timeout: 15_000,
    }
  );
}

test.describe(
  "Casting Dashboard page authorization",
  () => {
    test(
      "blocks Parent Guardian before casting data is loaded",
      async ({ page }) => {
        await login(
          page,
          "parent@qa.test"
        );

        await page.goto(
          `${QA_ORIGIN}/production/active/casting`,
          {
            waitUntil: "domcontentloaded",
          }
        );

        await expect(
          page.getByRole("heading", {
            name: /Casting Access Restricted/i,
          })
        ).toBeVisible();

        await expect(
          page.getByRole("heading", {
            name: /Casting Dashboard/i,
          })
        ).toHaveCount(0);

        await expect(
          page.getByText("Sam Tester")
        ).toHaveCount(0);
      }
    );

    test(
      "allows QA administrators to load the Casting Dashboard",
      async ({ page }) => {
        await login(
          page,
          "admin@qa.test"
        );

        await page.goto(
          `${QA_ORIGIN}/production/active/casting`,
          {
            waitUntil: "domcontentloaded",
          }
        );

        await expect(
          page.getByRole("heading", {
            name: /Casting Dashboard/i,
          })
        ).toBeVisible({
          timeout: 20_000,
        });

        await expect(
          page.getByRole("heading", {
            name: /Casting Access Restricted/i,
          })
        ).toHaveCount(0);
      }
    );
  }
);
