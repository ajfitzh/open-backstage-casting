import { test } from "@playwright/test";
import { QA_ORIGIN } from "./helpers/playwright-origin.ts";
import {
  assertAgainstBaseline,
  runAxe,
  writeBaseline,
} from "./helpers/a11y.ts";

const PUBLIC_ROUTES: Array<{ pageId: string; url: string }> = [
  // Marketing & legal (main host)
  { pageId: "marketing-home", url: "/" },
  { pageId: "marketing-login", url: "/login" },
  { pageId: "marketing-workspaces", url: "/workspaces" },
  { pageId: "legal-privacy", url: "/privacy" },
  { pageId: "legal-terms", url: "/terms" },

  // QA tenant public pages
  { pageId: "qa-login", url: `${QA_ORIGIN}/login` },
  { pageId: "qa-signup", url: `${QA_ORIGIN}/signup` },
  { pageId: "qa-forgot-password", url: `${QA_ORIGIN}/forgot-password` },
  { pageId: "qa-reset-password", url: `${QA_ORIGIN}/reset-password` },
  { pageId: "qa-audition-form", url: `${QA_ORIGIN}/audition-form` },
  { pageId: "qa-tickets", url: `${QA_ORIGIN}/tickets` },
  { pageId: "qa-lobby", url: `${QA_ORIGIN}/lobby` },
  { pageId: "qa-playbill", url: `${QA_ORIGIN}/playbill` },
  { pageId: "qa-archive", url: `${QA_ORIGIN}/archive` },
  { pageId: "qa-classes", url: `${QA_ORIGIN}/classes` },
];

test.describe("Accessibility sweep: login and public pages (WCAG 2.2 AA)", () => {
  for (const route of PUBLIC_ROUTES) {
    test(`${route.pageId} matches a11y baseline`, async ({ page }) => {
      test.fixme(
        route.pageId.startsWith("marketing-"),
        "axe-core analyze() times out on marketing-* routes in CI headless Chromium"
      );
      test.setTimeout(60_000);
      await page.goto(route.url, { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("networkidle").catch(() => undefined);

      const violations = await runAxe(page);
      if (process.env.A11Y_UPDATE_BASELINE === "1") {
        writeBaseline(route.pageId, violations);
      }
      assertAgainstBaseline(route.pageId, violations);
    });
  }
});
