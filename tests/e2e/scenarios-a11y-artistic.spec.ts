import { enterScenarioAs, test } from "../helpers/scenario.ts";
import {
  assertAgainstBaseline,
  runAxe,
  writeBaseline,
} from "../helpers/a11y.ts";

const CASTING_NIGHT_ROUTES: Array<{ pageId: string; path: (productionId: string | number) => string }> = [
  { pageId: "artistic-callbacks", path: (id) => `/production/${id}/callbacks` },
  { pageId: "artistic-casting", path: (id) => `/production/${id}/casting` },
  { pageId: "artistic-cast", path: (id) => `/production/${id}/cast` },
  { pageId: "artistic-team", path: (id) => `/production/${id}/team` },
  { pageId: "artistic-script", path: (id) => `/production/${id}/script` },
  { pageId: "artistic-production-hub", path: () => "/production" },
];

test.describe("Accessibility sweep: artistic and casting pages (WCAG 2.2 AA)", () => {
  test("artistic auditions page matches a11y baseline", async ({
    page,
    createScenario,
  }) => {
    test.setTimeout(90_000);
    const scenario = await createScenario("auditions-open");
    const origin = await enterScenarioAs(page, scenario, "artistic");

    await page.goto(`${origin}/production/${scenario.productionId}/auditions`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForLoadState("load").catch(() => undefined);
    await page
      .locator('[aria-label="Loading workspace"]')
      .waitFor({ state: "detached", timeout: 15_000 })
      .catch(() => undefined);
    await page
      .locator("h1, h2")
      .first()
      .waitFor({ state: "visible", timeout: 10_000 })
      .catch(() => undefined);

    const violations = await runAxe(page);
    if (process.env.A11Y_UPDATE_BASELINE === "1") {
      writeBaseline("artistic-auditions", violations);
    }
    assertAgainstBaseline("artistic-auditions", violations);
  });

  test("artistic casting-night routes match a11y baseline", async ({
    page,
    createScenario,
  }) => {
    test.setTimeout(120_000);
    const scenario = await createScenario("casting-night");
    const origin = await enterScenarioAs(page, scenario, "artistic");

    const failures: string[] = [];
    for (const route of CASTING_NIGHT_ROUTES) {
      await test.step(route.pageId, async () => {
        await page.goto(`${origin}${route.path(scenario.productionId)}`, {
          waitUntil: "domcontentloaded",
        });
        await page.waitForLoadState("load").catch(() => undefined);
        await page
          .locator('[aria-label="Loading workspace"]')
          .waitFor({ state: "detached", timeout: 15_000 })
          .catch(() => undefined);
        await page
          .locator("h1, h2")
          .first()
          .waitFor({ state: "visible", timeout: 10_000 })
          .catch(() => undefined);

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
