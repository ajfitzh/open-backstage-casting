import { expect, test } from "@playwright/test";

const TENANT = process.env.PLAYWRIGHT_TENANT?.trim() || "e2e-sandbox";

test.describe("SMS Opt-In & Messaging Guardrail E2E", () => {
  test("parent can update phone number and SMS opt-in on /settings/family and persist across reload", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: "playwright/.auth/parent.json",
    });
    const page = await context.newPage();

    await page.goto(`/${TENANT}/settings/family`);

    const smsPhoneInput = page.locator('input[id^="sms-phone-"]').first();
    await expect(smsPhoneInput).toBeVisible();
    await smsPhoneInput.fill("(555) 867-5309");

    const optInCheckbox = page
      .getByLabel(/Opt in to SMS notifications/i)
      .first();
    await expect(optInCheckbox).toBeVisible();
    await optInCheckbox.check();

    const saveBtn = page.getByRole("button", { name: /Save/i }).first();
    await saveBtn.click();

    await page.reload();
    await expect(page.locator('input[id^="sms-phone-"]').first()).toHaveValue(
      /\(?555\)?.*867.*5309/
    );
    await expect(
      page.getByLabel(/Opt in to SMS notifications/i).first()
    ).toBeChecked();

    await context.close();
  });

  test("staff can send a message with 'Also send as SMS' when TWILIO_* env vars are absent", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: "playwright/.auth/admin.json",
    });
    const page = await context.newPage();

    // Ensure no outbound call to Twilio is ever attempted during CI
    let twilioCalled = false;
    await page.route(/https:\/\/api\.twilio\.com\/.*/, async (route) => {
      twilioCalled = true;
      await route.abort();
    });

    await page.goto(`/${TENANT}/messages`);

    const composeBtn = page.getByRole("button", { name: /Compose|New Message/i }).first();
    await expect(composeBtn).toBeVisible();
    await composeBtn.click();

    // Switch to Class / Cast Bulletin so notification checkboxes are shown
    const bulletinBtn = page.getByRole("button", { name: /Class \/ Cast Bulletin/i });
    if (await bulletinBtn.isVisible().catch(() => false)) {
      await bulletinBtn.click();
    }

    const smsCheckbox = page.getByLabel(/Also send as SMS \(opted-in recipients only\)/i);
    await expect(smsCheckbox).toBeVisible();
    await smsCheckbox.check();

    await page
      .getByPlaceholder(/Costume Fitting Reminder|Tech Week Snack Duty/i)
      .fill("E2E SMS Guardrail Test");
    await page
      .getByPlaceholder(/Write your message here/i)
      .fill("Testing graceful SMS fallback when Twilio env vars are absent.");

    await page.getByRole("button", { name: /^Send Message$/i }).click();

    // Should close or show no error toast when Twilio is unconfigured
    await expect(page.locator("body")).not.toContainText(/twilio.*error|unhandled/i);
    expect(twilioCalled).toBe(false);

    await context.close();
  });
});
