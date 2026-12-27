import { enterScenarioAs, expect, test } from "../helpers/scenario.ts";
import {
  assertAgainstBaseline,
  runAxe,
  writeBaseline,
} from "../helpers/a11y.ts";

const CHECKIN_ROUTES: Array<{
  pageId: string;
  path: (productionId: number) => string;
}> = [
  {
    pageId: "checkin-rehearsal-kiosk",
    path: (id) => `/production/${id}/rehearsal-check-in?kiosk=1`,
  },
  {
    pageId: "checkin-audition",
    path: (id) => `/production/${id}/audition-check-in`,
  },
  {
    pageId: "checkin-box-office",
    path: () => "/box-office",
  },
];

test.describe("Accessibility sweep: check-in volunteer pages (WCAG 2.2 AA)", () => {
  test("check-in routes match a11y baseline", async ({
    page,
    createScenario,
  }) => {
    test.setTimeout(120_000);
    const scenario = await createScenario("volunteer-check-in");
    const origin = await enterScenarioAs(page, scenario, "checkin");

    const failures: string[] = [];
    for (const route of CHECKIN_ROUTES) {
      await test.step(route.pageId, async () => {
        await page.goto(`${origin}${route.path(scenario.productionId)}`, {
          waitUntil: "domcontentloaded",
        });
        await page.waitForLoadState("load").catch(() => undefined);
        expect(page.url()).not.toContain("/login");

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
