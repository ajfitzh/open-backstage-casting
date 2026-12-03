import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import {
  loginAsQaAdmin,
  QA_ORIGIN,
  resolveActiveProductionId,
} from "./helpers/qa-tenant.ts";

async function resetKioskProbeAttendance(): Promise<void> {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is required to reset QA kiosk probe attendance before the check-in spec."
    );
  }

  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query(
      `DELETE FROM attendance
       WHERE person_id IN (
         SELECT p.id
         FROM people p
         INNER JOIN organizations o ON o.id = p.organization_id
         WHERE o.slug = 'qa' AND p.full_name = 'Kiosk Probe'
       )`
    );
  } finally {
    await client.end();
  }
}

function probeCard(page: Page) {
  return page.locator("div.rounded-2xl").filter({
    has: page.getByRole("heading", { name: "Kiosk Probe", exact: true }),
  });
}

test.describe("Offline check-in kiosk", () => {
  test("queues a rehearsal check-in offline and syncs it when the network returns", async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000);
    await resetKioskProbeAttendance();
    await loginAsQaAdmin(page);
    const productionId = await resolveActiveProductionId(page);

    await page.goto(
      `${QA_ORIGIN}/production/${productionId}/rehearsal-check-in?kiosk=1`,
      { waitUntil: "networkidle" }
    );

    await expect(page).toHaveURL(/kiosk=1/);
    await expect(page.getByText("Live Kiosk Mode")).toBeVisible();
    await expect(page.getByText("5:00 PM")).toBeVisible();

    const search = page.getByPlaceholder("Search student name...");
    await search.fill("Kiosk Probe");

    const card = probeCard(page);
    const tapIn = card.getByRole("button", { name: /Tap In/i });
    await expect(tapIn).toBeVisible();
    await expect(card.getByRole("button", { name: /Tap Out/i })).toHaveCount(0);

    await context.setOffline(true);
    await expect(page.getByText(/Offline — 0 queued/i)).toBeVisible();
    await tapIn.click();

    await expect(page.getByText(/Offline — 1 queued/i)).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: /Saved offline/i })).toBeVisible();
    await expect(card.getByRole("button", { name: /Tap Out/i })).toBeVisible();

    const queuedBeforeSync = await page.evaluate(() =>
      Object.keys(window.localStorage)
        .filter((key) => key.startsWith("ob:checkin:queue:"))
        .map((key) => window.localStorage.getItem(key) ?? "")
        .join("")
    );
    expect(queuedBeforeSync).toContain('"action":"IN"');

    await context.setOffline(false);

    await expect(page.getByRole("status").filter({ hasText: /Synced 1 queued check-in/i })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText(/Offline —/i)).toHaveCount(0);
    await expect(page.getByText(/\d+ queued/i)).toHaveCount(0);

    const queuedAfterSync = await page.evaluate(() =>
      Object.keys(window.localStorage)
        .filter((key) => key.startsWith("ob:checkin:queue:"))
        .map((key) => window.localStorage.getItem(key) ?? "[]")
    );
    expect(queuedAfterSync.every((value) => value === "[]")).toBe(true);

    await page.reload({ waitUntil: "domcontentloaded" });
    await search.fill("Kiosk Probe");
    await expect(card.getByRole("button", { name: /Tap Out/i })).toBeVisible();
    await expect(card.getByRole("button", { name: /Tap In/i })).toHaveCount(0);
  });

  test("lets staff search the audition check-in board without changing status", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await loginAsQaAdmin(page);
    const productionId = await resolveActiveProductionId(page);

    await page.goto(
      `${QA_ORIGIN}/production/${productionId}/audition-check-in?kiosk=1`,
      { waitUntil: "networkidle" }
    );

    await expect(page).toHaveURL(/kiosk=1/);
    await expect(page.getByRole("heading", { name: /^Check-In$/i })).toBeVisible();
    await expect(page.getByText("She Stoops to Conquer").first()).toBeVisible();

    const search = page.getByPlaceholder("Search by name or song...");
    await search.fill("Sam Tester");
    await expect(search).toHaveValue("Sam Tester");
    await expect(page.getByRole("heading", { name: "Sam Tester", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Maya Tester", exact: true })).toHaveCount(0);

    await search.fill("Maya Tester");
    await expect(page.getByRole("heading", { name: "Maya Tester", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Sam Tester", exact: true })).toHaveCount(0);
  });

  test("redirects unauthenticated visitors away from both check-in kiosks", async ({
    page,
  }) => {
    await page.goto(`${QA_ORIGIN}/production/active/rehearsal-check-in?kiosk=1`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByText("Live Kiosk Mode")).toHaveCount(0);

    await page.goto(`${QA_ORIGIN}/production/active/audition-check-in?kiosk=1`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole("heading", { name: /^Check-In$/i })).toHaveCount(0);
  });
});
