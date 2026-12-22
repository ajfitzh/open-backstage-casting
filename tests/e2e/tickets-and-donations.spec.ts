import { expect, test } from "@playwright/test";

const TENANT = process.env.PLAYWRIGHT_TENANT?.trim() || "e2e-sandbox";

test.describe("Box Office + Donation Checkout E2E", () => {
  test("public /tickets checkout folds Support the Show donation into mocked Stripe handoff", async ({
    page,
  }) => {
    let capturedCheckoutPayload: Record<string, unknown> | null = null;

    // Mock reserved seat availability so the flow runs offline without mutating DB state
    await page.route("**/api/tickets/seats**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          hasSeatingMap: true,
          venueName: "Main Stage",
          seats: [
            {
              id: 901,
              row: "A",
              number: 1,
              section: "Orchestra",
              x: 100,
              y: 100,
              availability: "available",
            },
            {
              id: 902,
              row: "A",
              number: 2,
              section: "Orchestra",
              x: 140,
              y: 100,
              availability: "available",
            },
          ],
        }),
      });
    });

    // Mock Stripe Checkout handoff endpoint and capture the outgoing payload
    await page.route("**/api/tickets/checkout", async (route) => {
      capturedCheckoutPayload = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          url: `/${TENANT}/tickets/order/cs_test_mock_donation_123`,
          sessionId: "cs_test_mock_donation_123",
          orderId: 9991,
        }),
      });
    });

    // Mock external Stripe origins so CI never calls stripe.com
    await page.route(/https:\/\/(checkout|js)\.stripe\.com\/.*/, async (route) => {
      await route.abort();
    });

    await page.goto(`/${TENANT}/tickets`);
    await expect(page.locator("body")).not.toContainText(/error|unhandled/i);

    // If the sandbox has an open performance with reserved seats, pick a seat
    const seatButton = page.locator("button[aria-label*='Row A'], button[data-seat-id]").first();
    if (await seatButton.isVisible().catch(() => false)) {
      await seatButton.click();
    }

    // Select the $10 "Support the Show" donation add-on
    const donate10Btn = page.getByRole("button", { name: /^\$10$/ }).first();
    await expect(donate10Btn).toBeVisible();
    await donate10Btn.click();

    // Verify order summary displays the donation breakdown
    await expect(page.getByText(/Support the Show/i).first()).toBeVisible();
    await expect(page.getByText(/\+\$10\.00/)).toBeVisible();

    // Fill buyer info and submit checkout
    await page.getByPlaceholder("Jane Doe").fill("E2E Donor Buyer");
    await page.getByPlaceholder("family@example.com").fill("donor-e2e@example.com");

    const checkoutBtn = page.getByRole("button", { name: /^Checkout$/i });
    await checkoutBtn.click();

    await expect
      .poll(() => capturedCheckoutPayload, { timeout: 10000 })
      .not.toBeNull();
    expect(capturedCheckoutPayload?.["donationCents"]).toBe(1000);
    expect(capturedCheckoutPayload?.["buyerEmail"]).toBe("donor-e2e@example.com");
  });

  test("admin /donations renders KPI cards, per-production totals, and CSV export", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: "playwright/.auth/admin.json",
    });
    const page = await context.newPage();

    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto(`/${TENANT}/donations`);

    await expect(page.getByRole("heading", { name: /Donors & Sponsors/i })).toBeVisible();
    await expect(page.getByText(/Total Raised/i).first()).toBeVisible();
    await expect(page.getByText(/Paid Gifts/i).first()).toBeVisible();
    await expect(page.getByText(/Sponsors/i).first()).toBeVisible();
    await expect(page.getByText(/Refunded/i).first()).toBeVisible();

    const exportBtn = page.getByRole("button", { name: /Export CSV/i });
    await expect(exportBtn).toBeVisible();

    expect(pageErrors).toEqual([]);
    await context.close();
  });
});
