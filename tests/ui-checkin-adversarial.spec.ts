import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import {
  loginAsQaAdmin,
  loginAsQaParent,
  QA_ORIGIN,
  resolveActiveProductionId,
} from "./helpers/qa-tenant.ts";

const TARGET_STUDENTS = ["Kiosk Probe", "Sam Tester", "Maya Tester"] as const;

function attachPageErrorGuard(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (err) => {
    errors.push(err.message || String(err));
  });
  return errors;
}

async function withDb<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is required to run adversarial check-in E2E tests against the QA tenant."
    );
  }
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function resetAttendanceForStudents(names: readonly string[]): Promise<void> {
  await withDb(async (client) => {
    await client.query(
      `DELETE FROM attendance
       WHERE person_id IN (
         SELECT p.id
         FROM people p
         INNER JOIN organizations o ON o.id = p.organization_id
         WHERE o.slug = 'qa' AND p.full_name = ANY($1::text[])
       )`,
      [Array.from(names)]
    );
  });
}

async function countAttendanceRowsForStudent(fullName: string): Promise<number> {
  return withDb(async (client) => {
    const res = await client.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt
       FROM attendance a
       INNER JOIN people p ON p.id = a.person_id
       INNER JOIN organizations o ON o.id = p.organization_id
       WHERE o.slug = 'qa' AND p.full_name = $1`,
      [fullName]
    );
    return Number.parseInt(res.rows[0]?.cnt ?? "0", 10);
  });
}

async function cleanupAdversarialConflicts(marker: string): Promise<void> {
  await withDb(async (client) => {
    await client.query(
      `DELETE FROM conflicts c
       USING organizations o
       WHERE c.organization_id = o.id
         AND o.slug = 'qa'
         AND c.notes LIKE $1`,
      [`%${marker}%`]
    );
  });
}

function studentCard(page: Page, name: string) {
  return page.locator("div.rounded-2xl").filter({
    has: page.getByRole("heading", { name, exact: true }),
  });
}

async function assertNoHorizontalOverflow(page: Page) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow detected: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`
  ).toBeLessThanOrEqual(metrics.innerWidth + 2);
}

test.describe("Adversarial Check-In Kiosk & Cast Tracking Stress Suite", () => {
  test("1. Offline Queue + Tab Reload Persistence: queues multi-student check-ins/outs offline, survives reload, and flushes with zero duplicates", async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    const pageErrors = attachPageErrorGuard(page);

    await resetAttendanceForStudents(TARGET_STUDENTS);
    await loginAsQaAdmin(page);
    const productionId = await resolveActiveProductionId(page);
    const kioskUrl = `${QA_ORIGIN}/production/${productionId}/rehearsal-check-in?kiosk=1`;

    await page.goto(kioskUrl, { waitUntil: "networkidle" });
    await expect(page.getByText("Live Kiosk Mode")).toBeVisible();

    const search = page.getByPlaceholder("Search student name...");

    // Go offline and queue multiple cast mutations (Kiosk Probe IN, Sam Tester IN -> OUT)
    await context.setOffline(true);
    await expect(page.getByText(/Offline — 0 queued/i)).toBeVisible();

    await search.fill("Kiosk Probe");
    const probeCard = studentCard(page, "Kiosk Probe");
    await expect(probeCard.getByRole("button", { name: /Tap In/i })).toBeVisible();
    await probeCard.getByRole("button", { name: /Tap In/i }).click();
    await expect(page.getByText(/Offline — 1 queued/i)).toBeVisible();
    await expect(probeCard.getByRole("button", { name: /Tap Out/i })).toBeVisible();

    await search.fill("Sam Tester");
    const samCard = studentCard(page, "Sam Tester");
    await expect(samCard.getByRole("button", { name: /Tap In/i })).toBeVisible();
    await samCard.getByRole("button", { name: /Tap In/i }).click();
    await expect(page.getByText(/Offline — 2 queued/i)).toBeVisible();
    await expect(samCard.getByRole("button", { name: /Tap Out/i })).toBeVisible();

    // Also tap Sam Tester OUT while still offline to verify queue collapse / persistence
    await samCard.getByRole("button", { name: /Tap Out/i }).click();
    await expect(samCard.getByText(/Checked Out/i)).toBeVisible();

    const queuedBeforeReload = await page.evaluate(() => {
      const keys = Object.keys(window.localStorage).filter((k) =>
        k.startsWith("ob:checkin:queue:")
      );
      return keys.map((k) => window.localStorage.getItem(k) ?? "[]").join("");
    });
    expect(queuedBeforeReload).toContain('"action":"IN"');
    expect(queuedBeforeReload).toContain('"action":"OUT"');

    // Simulate a Safari/iPad reload while the server action channel is still offline:
    // Block all Server Action POSTs while allowing the document shell to reload,
    // and keep navigator.onLine false during mount so the queue stays persisted until online returns.
    let blockServerActions = true;
    await page.route("**/*", async (route) => {
      const req = route.request();
      if (blockServerActions && req.method() === "POST" && req.headers()["next-action"]) {
        await route.abort("internetdisconnected");
        return;
      }
      await route.continue();
    });
    await page.addInitScript(() => {
      if (window.sessionStorage.getItem("__qa_sim_offline") === "1") {
        Object.defineProperty(navigator, "onLine", {
          configurable: true,
          get: () => false,
        });
      }
    });
    await page.evaluate(() => window.sessionStorage.setItem("__qa_sim_offline", "1"));
    await context.setOffline(false);

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText(/Offline — \d+ queued/i)).toBeVisible({ timeout: 15_000 });

    // Verify optimistic hydrated state survived the reload from localStorage
    await search.fill("Kiosk Probe");
    await expect(studentCard(page, "Kiosk Probe").getByRole("button", { name: /Tap Out/i })).toBeVisible();
    await search.fill("Sam Tester");
    await expect(studentCard(page, "Sam Tester").getByText(/Checked Out/i)).toBeVisible();

    // Restore online connectivity and trigger flush
    blockServerActions = false;
    await page.unroute("**/*");
    await page.evaluate(() => {
      window.sessionStorage.removeItem("__qa_sim_offline");
      Object.defineProperty(navigator, "onLine", {
        configurable: true,
        get: () => true,
      });
      window.dispatchEvent(new Event("online"));
    });

    await expect(
      page.getByRole("status").filter({ hasText: /Synced \d+ queued check-in/i })
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/\d+ queued/i)).toHaveCount(0);

    // Reload clean from server and verify persisted state + zero duplicate DB rows
    await page.reload({ waitUntil: "networkidle" });
    await search.fill("Kiosk Probe");
    await expect(studentCard(page, "Kiosk Probe").getByRole("button", { name: /Tap Out/i })).toBeVisible();
    await search.fill("Sam Tester");
    await expect(studentCard(page, "Sam Tester").getByText(/Checked Out/i)).toBeVisible();

    expect(await countAttendanceRowsForStudent("Kiosk Probe")).toBe(1);
    expect(await countAttendanceRowsForStudent("Sam Tester")).toBe(1);
    expect(pageErrors).toEqual([]);
  });

  test("2. Rage-Click / Double-Scan Idempotency: throttled network + rapid triple click sends a single request and single DB row", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const pageErrors = attachPageErrorGuard(page);

    await resetAttendanceForStudents(["Kiosk Probe"]);
    await loginAsQaAdmin(page);
    const productionId = await resolveActiveProductionId(page);

    await page.goto(
      `${QA_ORIGIN}/production/${productionId}/rehearsal-check-in?kiosk=1`,
      { waitUntil: "networkidle" }
    );

    let actionPostCount = 0;
    await page.route("**/*", async (route) => {
      const req = route.request();
      if (req.method() === "POST" && req.headers()["next-action"]) {
        actionPostCount += 1;
        await new Promise((resolve) => setTimeout(resolve, 900));
      }
      await route.continue();
    });

    const search = page.getByPlaceholder("Search student name...");
    await search.fill("Kiosk Probe");
    const card = studentCard(page, "Kiosk Probe");
    const tapIn = card.getByRole("button", { name: /Tap In/i });
    await expect(tapIn).toBeVisible();

    // Fire a synchronous burst of 3 clicks in the browser before the throttled POST resolves
    await tapIn.evaluate((btn: HTMLButtonElement) => {
      btn.click();
      btn.click();
      btn.click();
    });

    // Optimistic UI transitions immediately to Tap Out (disabled while in-flight)
    const tapOut = card.getByRole("button", { name: /Tap Out/i });
    await expect(tapOut).toBeVisible();
    await expect(tapOut).toBeDisabled();

    // Wait for throttled POST to complete and button to unlock
    await expect(tapOut).toBeEnabled({ timeout: 15_000 });
    await page.unroute("**/*");

    expect(actionPostCount).toBe(1);
    expect(await countAttendanceRowsForStudent("Kiosk Probe")).toBe(1);

    await page.reload({ waitUntil: "networkidle" });
    await search.fill("Kiosk Probe");
    await expect(studentCard(page, "Kiosk Probe").getByRole("button", { name: /Tap Out/i })).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test("3. Flaky / 500 Server Error Recovery: preserves queued check-in on HTTP 500 and succeeds cleanly on manual retry", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const pageErrors = attachPageErrorGuard(page);

    await resetAttendanceForStudents(["Kiosk Probe"]);
    await loginAsQaAdmin(page);
    const productionId = await resolveActiveProductionId(page);

    await page.goto(
      `${QA_ORIGIN}/production/${productionId}/rehearsal-check-in?kiosk=1`,
      { waitUntil: "networkidle" }
    );

    let failFirstRequest = true;
    await page.route("**/*", async (route) => {
      const req = route.request();
      if (failFirstRequest && req.method() === "POST" && req.headers()["next-action"]) {
        failFirstRequest = false;
        await route.fulfill({
          status: 500,
          contentType: "text/plain",
          body: "Simulated 500 Internal Server Error",
        });
        return;
      }
      await route.continue();
    });

    const search = page.getByPlaceholder("Search student name...");
    await search.fill("Kiosk Probe");
    const card = studentCard(page, "Kiosk Probe");
    await card.getByRole("button", { name: /Tap In/i }).click();

    // Check-in must remain queued with clear retry UI instead of being lost
    await expect(page.getByText(/1 queued/i)).toBeVisible({ timeout: 15_000 });
    const syncNow = page.getByRole("button", { name: /Sync Now/i });
    await expect(syncNow).toBeVisible();
    await expect(card.getByRole("button", { name: /Tap Out/i })).toBeVisible();

    // Retry now succeeds cleanly
    await syncNow.click();
    await expect(
      page.getByRole("status").filter({ hasText: /Synced 1 queued check-in/i })
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/\d+ queued/i)).toHaveCount(0);

    await page.unroute("**/*");
    await page.reload({ waitUntil: "networkidle" });
    await search.fill("Kiosk Probe");
    await expect(studentCard(page, "Kiosk Probe").getByRole("button", { name: /Tap Out/i })).toBeVisible();
    expect(await countAttendanceRowsForStudent("Kiosk Probe")).toBe(1);
    expect(pageErrors).toEqual([]);
  });

  test("4. Cast Tracking & Conflict Thrash: roster filtering + conflict submit/edit/withdraw on mobile (390x844) and iPad (1024x768)", async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    const pageErrors = attachPageErrorGuard(page);
    const marker = `E2E-ADV-${Date.now()}`;

    try {
      // Part A: Admin cast roster thrash on mobile & iPad viewports
      await loginAsQaAdmin(page);
      const productionId = await resolveActiveProductionId(page);

      for (const viewport of [
        { width: 390, height: 844 },
        { width: 1024, height: 768 },
      ]) {
        await page.setViewportSize(viewport);
        await page.goto(`${QA_ORIGIN}/production/${productionId}/roster`, {
          waitUntil: "networkidle",
        });

        const rosterSearch = page.getByPlaceholder("Search roster...");
        await expect(rosterSearch).toBeVisible({ timeout: 15_000 });

        for (const query of ["Sam Tester", "Maya Tester", "Kiosk Probe", ""]) {
          await rosterSearch.fill(query);
          await expect(rosterSearch).toHaveValue(query);
        }

        await assertNoHorizontalOverflow(page);
      }

      // Part B: Parent Family Hub conflict submit -> edit -> withdraw back-to-back on mobile & iPad
      await context.clearCookies();
      await loginAsQaParent(page);

      for (const [idx, viewport] of [
        { width: 390, height: 844 },
        { width: 1024, height: 768 },
      ].entries()) {
        await page.setViewportSize(viewport);
        await page.goto(`${QA_ORIGIN}/`, { waitUntil: "networkidle" });

        const reportBtn = page.getByRole("button", {
          name: /Report Rehearsal Conflict/i,
        }).first();
        await expect(reportBtn).toBeVisible({ timeout: 15_000 });
        await assertNoHorizontalOverflow(page);

        const initialNote = `${marker}-vp${idx}-initial`;
        const editedNote = `${marker}-vp${idx}-edited`;

        // Submit conflict
        await reportBtn.click();
        const modalForm = page.locator("form").filter({
          has: page.getByRole("heading", { name: /Report Schedule Conflict/i }),
        });
        await expect(modalForm).toBeVisible();
        await modalForm.locator("select").last().selectOption("Late Arrival");
        await modalForm.locator("textarea").fill(initialNote);
        await modalForm.getByRole("button", { name: /Submit Conflict/i }).click();

        await expect(
          page.getByRole("status").filter({ hasText: /Schedule conflict submitted/i })
        ).toBeVisible({ timeout: 15_000 });

        const conflictCard = page.locator("div.rounded-2xl").filter({
          hasText: initialNote,
        }).first();
        await expect(conflictCard).toBeVisible();

        // Edit conflict immediately
        await conflictCard.getByRole("button", { name: /^Edit$/i }).click();
        const editingCard = page.locator("div.rounded-2xl").filter({
          has: page.getByRole("button", { name: /Save Changes/i }),
        }).first();
        await expect(editingCard).toBeVisible();
        await editingCard.locator("select").selectOption("Early Dismissal");
        await editingCard.locator("textarea").fill(editedNote);
        await editingCard.getByRole("button", { name: /Save Changes/i }).click();

        await expect(
          page.getByRole("status").filter({ hasText: /Rehearsal conflict updated/i })
        ).toBeVisible({ timeout: 15_000 });

        const updatedCard = page.locator("div.rounded-2xl").filter({
          hasText: editedNote,
        }).first();
        await expect(updatedCard).toBeVisible();

        // Withdraw conflict immediately
        page.once("dialog", (dialog) => dialog.accept());
        await updatedCard.getByRole("button", { name: /^Withdraw$/i }).click();

        await expect(
          page.getByRole("status").filter({ hasText: /Rehearsal conflict withdrawn/i })
        ).toBeVisible({ timeout: 15_000 });
        await expect(page.getByText(editedNote)).toHaveCount(0);
        await assertNoHorizontalOverflow(page);
      }

      expect(pageErrors).toEqual([]);
    } finally {
      await cleanupAdversarialConflicts(marker).catch(() => {});
    }
  });

  test("5. Cross-Tenant & Expired-Session Guard: invalid tenant slugs and cleared sessions fail/redirect cleanly with zero 500s", async ({
    page,
    context,
  }) => {
    test.setTimeout(60_000);
    const pageErrors = attachPageErrorGuard(page);

    // 5a. Unauthenticated probes on check-in & roster routes redirect cleanly to /login
    for (const targetPath of [
      "/production/active/rehearsal-check-in?kiosk=1",
      "/production/active/audition-check-in?kiosk=1",
      "/production/active/roster",
    ]) {
      const response = await page.goto(`${QA_ORIGIN}${targetPath}`, {
        waitUntil: "domcontentloaded",
      });
      expect(response?.status() ?? 200).toBeLessThan(500);
      await expect(page).toHaveURL(/\/login/);
    }

    // 5b. Invalid/nonexistent tenant slug never 500s
    const originUrl = new URL(QA_ORIGIN);
    const bogusOrigin = `${originUrl.protocol}//nonexistent-adversarial-tenant.localhost:${originUrl.port}`;
    const bogusResponse = await page.request.get(
      `${bogusOrigin}/production/active/rehearsal-check-in?kiosk=1`,
      { maxRedirects: 5 }
    );
    expect(bogusResponse.status()).toBeLessThan(500);

    // 5c. Expired/cleared session mid-flow redirects cleanly to /login without 500
    await loginAsQaAdmin(page);
    const productionId = await resolveActiveProductionId(page);
    await page.goto(
      `${QA_ORIGIN}/production/${productionId}/rehearsal-check-in?kiosk=1`,
      { waitUntil: "networkidle" }
    );
    await expect(page.getByText("Live Kiosk Mode")).toBeVisible();

    await context.clearCookies();
    const expiredResponse = await page.reload({ waitUntil: "domcontentloaded" });
    expect(expiredResponse?.status() ?? 200).toBeLessThan(500);
    await expect(page).toHaveURL(/\/login/);

    expect(pageErrors).toEqual([]);
  });
});
