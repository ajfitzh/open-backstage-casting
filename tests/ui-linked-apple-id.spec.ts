import { expect, test } from "@playwright/test";
import { loginAsQaAdmin, QA_ORIGIN } from "./helpers/qa-tenant.ts";

test.describe("Admin linked Apple ID email field", () => {
  test("staff admin can open the Linked Apple ID email field on a person", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await loginAsQaAdmin(page);
    await page.goto(`${QA_ORIGIN}/settings`);
    await page.getByRole("button", { name: /Team & Roles/i }).click();
    await expect(page.getByRole("heading", { name: /People & Roles/i })).toBeVisible();

    const search = page.getByPlaceholder(/Search by name, email, or role/i);
    await search.fill("parent@qa.test");
    const personCard = page.locator("div").filter({ hasText: "parent@qa.test" }).first();
    await personCard.getByRole("button", { name: /Edit Roles/i }).click();

    const appleField = page.getByLabel("Linked Apple ID email");
    await expect(appleField).toBeVisible();
    await appleField.fill("parent.apple@icloud.com");
    await page.getByRole("button", { name: /Save Person/i }).click();
    await expect(page.getByText(/Person details and roles saved|Linked Apple ID email saved/i)).toBeVisible();
    await expect(page.getByText(/Linked Apple ID: parent.apple@icloud.com/i)).toBeVisible();

    await personCard.getByRole("button", { name: /Edit Roles/i }).click();
    await page.getByLabel("Linked Apple ID email").fill("");
    await page.getByRole("button", { name: /Save Person/i }).click();
    await expect(page.getByText(/Person details and roles saved|Linked Apple ID email saved/i)).toBeVisible();
  });
});
