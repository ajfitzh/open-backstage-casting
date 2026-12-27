import { expect, test } from "../helpers/scenario.ts";
import { tenantOrigin } from "../helpers/playwright-origin.ts";
import {
  assertAgainstBaseline,
  runAxe,
  writeBaseline,
} from "../helpers/a11y.ts";

test.describe("Accessibility sweep: public ticket buyer pages (WCAG 2.2 AA)", () => {
  test("public ticket purchase and order confirmation routes match a11y baseline", async ({
    page,
    createScenario,
  }) => {
    test.setTimeout(120_000);
    const scenario = await createScenario("ticket-purchased");
    const origin = tenantOrigin(scenario.tenantSlug);
    const sessionId = `scn_fake_${scenario.tenantSlug}`;

    // Mock Stripe so tests never contact stripe.com
    await page.route(/https:\/\/(checkout|js)\.stripe\.com\/.*/, (route) =>
      route.abort()
    );
    await page.route("**/api/tickets/checkout", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          url: `${origin}/tickets/order/${sessionId}`,
          sessionId,
          orderId: 9991,
        }),
      });
    });

    const routes = [
      { pageId: "tickets-public", url: `${origin}/tickets` },
      {
        pageId: "tickets-public-show",
        url: `${origin}/tickets?show=${scenario.productionId}`,
      },
      {
        pageId: "tickets-order-confirmation",
        url: `${origin}/tickets/order/${sessionId}`,
      },
    ];

    const failures: string[] = [];
    for (const route of routes) {
      await test.step(route.pageId, async () => {
        await page.goto(route.url, { waitUntil: "domcontentloaded" });
        await page.waitForLoadState("load").catch(() => undefined);
        await page
          .locator("h1, h2")
          .first()
          .waitFor({ state: "visible", timeout: 15_000 })
          .catch(() => undefined);

        if (route.pageId === "tickets-order-confirmation") {
          await expect(page.locator("body")).not.toContainText(
            "Order Not Found"
          );
        }

        const violations = await runAxe(page);
        if (process.env.A11Y_UPDATE_BASELINE === "1") {
          writeBaseline(route.pageId, violations);
        }
        try {
          assertAgainstBaseline(route.pageId, violations);
        } catch (err) {
          failures.push(
            `${route.pageId}: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      });
    }

    if (failures.length > 0) {
      throw new Error(failures.join("\n\n"));
    }
  });
});
