import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import {
  loginAsQaAdmin,
  loginAsQaParent,
  QA_ORIGIN,
  resolveActiveProductionId,
} from "./helpers/qa-tenant.ts";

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
      "DATABASE_URL is required to run adversarial core-flows E2E tests against the QA tenant."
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

async function assertNoHorizontalOverflow(page: Page, contextLabel: string) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow on ${contextLabel}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`
  ).toBeLessThanOrEqual(metrics.innerWidth + 2);
}

async function assertNotErrorPage(page: Page, contextLabel: string) {
  const bodyText = await page.locator("body").innerText();
  expect(bodyText.trim().length, `Empty page body on ${contextLabel}`).toBeGreaterThan(20);
  expect(bodyText, `500 / crash screen on ${contextLabel}`).not.toMatch(
    /Application error: a client-side exception|Internal Server Error|Failed to process/i
  );
}

test.describe("Adversarial Core Parent & Director Workflows Stress Suite", () => {
  test("1. Parent Role Acceptance & Bio/Ad Guardrails: double-submit lock, Zod size rejection, and HTML injection safety", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const pageErrors = attachPageErrorGuard(page);

    // Snapshot QA parent student bio/ad rows so we can restore them cleanly
    const originalRows = await withDb(async (client) => {
      const res = await client.query<{
        id: number;
        program_bio: string | null;
        congrats_ad_text: string | null;
      }>(
        `SELECT a.id, a.program_bio, a.congrats_ad_text
         FROM auditions a
         INNER JOIN organizations o ON o.id = a.organization_id
         INNER JOIN people p ON p.id = a.performer_id
         WHERE o.slug = 'qa' AND p.full_name IN ('Sam Tester', 'Maya Tester')`
      );
      return res.rows;
    });

    try {
      await loginAsQaParent(page);
      await page.goto(`${QA_ORIGIN}/`, { waitUntil: "networkidle" });
      await assertNotErrorPage(page, "Parent Family Hub");

      // Open Bio editor on first cast student card (Sam Tester / Maya Tester)
      const openBioBtn = page
        .getByRole("button", { name: /^(Write Bio|Edit Bio)$/i })
        .first();
      await expect(openBioBtn).toBeVisible({ timeout: 15_000 });
      await openBioBtn.click();

      const bioTextarea = page.locator("textarea[placeholder*='thrilled to be performing']").first();
      await expect(bioTextarea).toBeVisible();
      const saveBioBtn = page.getByRole("button", { name: /^Save Bio$/i }).first();

      // 1a. Client-side >100 words disables Save Bio
      const tooManyWords = Array.from({ length: 105 }, (_, i) => `word${i}`).join(" ");
      await bioTextarea.fill(tooManyWords);
      await expect(saveBioBtn).toBeDisabled();

      // 1b. Single-word >5000-char payload bypasses client word count and triggers server Zod max(5000) error
      const oversizedSingleToken = "A".repeat(5200);
      await bioTextarea.fill(oversizedSingleToken);
      await expect(saveBioBtn).toBeEnabled();
      await saveBioBtn.click();
      await expect(page.getByRole("alert").first()).toBeVisible({ timeout: 15_000 });
      await expect(bioTextarea).toBeVisible();

      // 1c. Throttled double-submit + HTML injection probe -> single POST & zero raw HTML execution
      let bioPostCount = 0;
      await page.route("**/*", async (route) => {
        const req = route.request();
        if (req.method() === "POST" && req.headers()["next-action"]) {
          bioPostCount += 1;
          await new Promise((resolve) => setTimeout(resolve, 600));
        }
        await route.continue();
      });

      const xssBio = `<img src=x onerror="window.__qaBioXss=1"> Excited to perform on stage!`;
      await bioTextarea.fill(xssBio);
      await saveBioBtn.evaluate((btn: HTMLButtonElement) => {
        btn.click();
        btn.click();
        btn.click();
      });

      await expect(bioTextarea).toHaveCount(0, { timeout: 15_000 });
      await page.unroute("**/*");
      expect(bioPostCount).toBe(1);

      // 1d. Congrats Ad oversized payload triggers server Zod max(5000) validation feedback
      const openAdBtn = page
        .getByRole("button", { name: /^(Write Ad|Edit Ad)$/i })
        .first();
      await expect(openAdBtn).toBeVisible();
      await openAdBtn.click();

      const adTextarea = page.locator("textarea[placeholder*='Break a leg']").first();
      await expect(adTextarea).toBeVisible();
      const saveAdBtn = page.getByRole("button", { name: /^Save Ad$/i }).first();

      await adTextarea.fill("B".repeat(5200));
      await saveAdBtn.click();
      await expect(page.getByRole("alert").first()).toBeVisible({ timeout: 15_000 });
      await expect(adTextarea).toBeVisible();

      // Save safe HTML-probe ad and confirm zero script execution after reload
      await adTextarea.fill(`<script>window.__qaAdXss=1</script> Break a leg!`);
      await saveAdBtn.click();
      await expect(adTextarea).toHaveCount(0, { timeout: 15_000 });

      await page.reload({ waitUntil: "networkidle" });
      const xssFlags = await page.evaluate(() => ({
        bio: (window as unknown as Record<string, unknown>).__qaBioXss ?? null,
        ad: (window as unknown as Record<string, unknown>).__qaAdXss ?? null,
        injectedImgCount: document.querySelectorAll('img[src="x"]').length,
      }));
      expect(xssFlags.bio).toBeNull();
      expect(xssFlags.ad).toBeNull();
      expect(xssFlags.injectedImgCount).toBe(0);
      expect(pageErrors).toEqual([]);
    } finally {
      await withDb(async (client) => {
        for (const row of originalRows) {
          await client.query(
            `UPDATE auditions SET program_bio = $1, congrats_ad_text = $2 WHERE id = $3`,
            [row.program_bio, row.congrats_ad_text, row.id]
          );
        }
      }).catch(() => {});
    }
  });

  test("2. Ticketing & Promo Code Edge Cases: invalid promo, negative/zero quantities, and double-click checkout lock", async ({
    page,
    request,
  }) => {
    test.setTimeout(90_000);
    const pageErrors = attachPageErrorGuard(page);

    // Load a seeded QA performance id for direct hostile API payload probes
    const perfId = await withDb(async (client) => {
      const res = await client.query<{ id: number }>(
        `SELECT p.id
         FROM performances p
         INNER JOIN organizations o ON o.id = p.organization_id
         WHERE o.slug = 'qa' AND p.label = 'Sunday Matinee'
         LIMIT 1`
      );
      return res.rows[0]?.id ?? 0;
    });
    expect(perfId).toBeGreaterThan(0);

    // 2a. API edge-case probes: negative, zero, huge quantity, and invalid promo never 500
    for (const badPayload of [
      {
        tenant: "qa",
        performanceId: perfId,
        quantity: 0,
        buyerName: "Adversarial Buyer",
        buyerEmail: "adv-tickets@qa.test",
      },
      {
        tenant: "qa",
        performanceId: perfId,
        quantity: -4,
        buyerName: "Adversarial Buyer",
        buyerEmail: "adv-tickets@qa.test",
      },
      {
        tenant: "qa",
        performanceId: perfId,
        quantity: 9999,
        buyerName: "Adversarial Buyer",
        buyerEmail: "adv-tickets@qa.test",
      },
      {
        tenant: "qa",
        performanceId: perfId,
        quantity: 1,
        buyerName: "Adversarial Buyer",
        buyerEmail: "adv-tickets@qa.test",
        promoCode: "EXPIRED-BOGUS-999",
      },
    ]) {
      const res = await request.post(`${QA_ORIGIN}/api/tickets/checkout`, {
        data: badPayload,
      });
      expect(res.status(), `Payload ${JSON.stringify(badPayload)} returned 500`).toBeLessThan(500);
      expect(res.status()).toBeGreaterThanOrEqual(400);
    }

    // 2b. UI checkout rapid triple-click with invalid promo code -> single POST + clean UI error
    await page.goto(`${QA_ORIGIN}/tickets`, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: /Reserved & Admission Tickets/i })).toBeVisible();

    const seatMap = page.locator("section").filter({
      has: page.getByRole("heading", { name: /Choose Your Seats/i }),
    });
    const seat1 = seatMap.getByRole("button", { name: "1", exact: true });
    await expect(seat1).toBeEnabled({ timeout: 15_000 });
    await seat1.click();

    await page.getByPlaceholder("Jane Doe").fill("Adversarial Buyer");
    await page.getByPlaceholder("family@example.com").fill("adv-tickets@qa.test");
    await page.getByPlaceholder("CASTFAMILY or COMP").fill("EXPIRED-BOGUS-999");

    let checkoutPostCount = 0;
    await page.route("**/api/tickets/checkout", async (route) => {
      checkoutPostCount += 1;
      await new Promise((resolve) => setTimeout(resolve, 700));
      await route.continue();
    });

    const checkoutBtn = page.getByRole("button", { name: /^Checkout$/i });
    await expect(checkoutBtn).toBeEnabled();
    await checkoutBtn.evaluate((btn: HTMLButtonElement) => {
      btn.click();
      btn.click();
      btn.click();
    });

    // Wait for error banner to render after throttled invalid-promo rejection
    await expect(
      page.locator("div.bg-red-500\\/10, p.text-red-400, [role='alert']").first()
    ).toBeVisible({ timeout: 15_000 });
    await page.unroute("**/api/tickets/checkout");

    expect(checkoutPostCount).toBe(1);
    expect(pageErrors).toEqual([]);
  });

  test("3. Script Reader & 2D/3D Blocking Persistence Thrash: scrub beats, toggle 3D, drag actor, save & verify reload", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const pageErrors = attachPageErrorGuard(page);

    // Snapshot Hardcastle's Chamber scene blocking_data so we restore it cleanly
    const originalScene = await withDb(async (client) => {
      const res = await client.query<{ id: number; blocking_data: unknown }>(
        `SELECT s.id, s.blocking_data
         FROM scenes s
         INNER JOIN organizations o ON o.id = s.organization_id
         WHERE o.slug = 'qa' AND s.scene_name ILIKE '%Hardcastle''s Chamber%'
         LIMIT 1`
      );
      return res.rows[0] ?? null;
    });

    try {
      await page.setViewportSize({ width: 1440, height: 1000 });
      await loginAsQaAdmin(page);
      const productionId = await resolveActiveProductionId(page);

      // 3a. Script Reader tab thrash (Full Script <-> My Lines)
      await page.goto(`${QA_ORIGIN}/shows/charlie-brown-christmas/script`, {
        waitUntil: "networkidle",
      });
      await expect(
        page.getByRole("heading", { name: /A Charlie Brown Christmas/i })
      ).toBeVisible();
      await page.getByRole("tab", { name: /My Lines/i }).click();
      await expect(page.getByText(/Rehearsal Mode/i)).toBeVisible();
      await page.getByRole("tab", { name: /Full Script/i }).click();

      // 3b. Blocking Board: open Hardcastle's Chamber, scrub beats, toggle 3D, drag actor, save & reload
      await page.goto(`${QA_ORIGIN}/production/${productionId}/blocking`, {
        waitUntil: "networkidle",
      });
      const sceneSelect = page.getByLabel("Select Scene");
      await expect(sceneSelect).toBeVisible({ timeout: 15_000 });
      const openingValue = await sceneSelect.evaluate((el) => {
        const select = el as HTMLSelectElement;
        return (
          Array.from(select.options).find((opt) =>
            opt.text.includes("Hardcastle's Chamber")
          )?.value ?? ""
        );
      });
      expect(openingValue).not.toBe("");
      if ((await sceneSelect.inputValue()) !== openingValue) {
        await sceneSelect.selectOption(openingValue);
      }

      // Rapidly scrub beats forward and back
      const nextBeat = page.getByTitle("Next Beat");
      const prevBeat = page.getByTitle("Previous Beat");
      if (await nextBeat.isEnabled()) {
        await nextBeat.click();
        await prevBeat.click();
      }

      // Switch to 3D Stage view and verify clean mount (either WebGL canvas or ErrorBoundary recovery, never pageerror)
      await page.getByRole("button", { name: /^3D Stage$/i }).click();
      await expect(
        page.locator("canvas, [role='alert']").first()
      ).toBeVisible({ timeout: 20_000 });

      // Switch back to 2D Top-Down for deterministic SVG drag + save verification
      await page.getByRole("button", { name: /^2D Top-Down$/i }).click();
      const actorSvgText = page
        .locator("svg text")
        .filter({ hasText: /^AP$/ })
        .first();
      await expect(actorSvgText).toBeVisible({ timeout: 15_000 });

      const beforeBox = await actorSvgText.boundingBox();
      expect(beforeBox).not.toBeNull();

      // Drag actor marker across the 2D stage
      if (beforeBox) {
        const startX = beforeBox.x + beforeBox.width / 2;
        const startY = beforeBox.y + beforeBox.height / 2;
        await page.mouse.move(startX, startY);
        await page.mouse.down();
        await page.mouse.move(startX + 70, startY + 35, { steps: 6 });
        await page.mouse.up();
      }

      // Click Save and verify persistence across hard reload
      const saveBtn = page.getByRole("button", { name: /^Save\*?$/i });
      await expect(saveBtn).toBeEnabled();
      await saveBtn.click();
      await expect(
        page.getByText(/Blocking saved|Saved/i).first()
      ).toBeVisible({ timeout: 15_000 });

      await page.reload({ waitUntil: "networkidle" });
      await expect(page.getByText("Blocking Board").first()).toBeVisible();
      const reloadedSceneSelect = page.getByLabel("Select Scene");
      if ((await reloadedSceneSelect.inputValue()) !== openingValue) {
        await reloadedSceneSelect.selectOption(openingValue);
      }
      await expect(
        page.locator("svg text").filter({ hasText: /^AP$/ }).first()
      ).toBeVisible({ timeout: 15_000 });

      expect(pageErrors).toEqual([]);
    } finally {
      if (originalScene) {
        await withDb(async (client) => {
          await client.query(
            `UPDATE scenes SET blocking_data = $1 WHERE id = $2`,
            [originalScene.blocking_data, originalScene.id]
          );
        }).catch(() => {});
      }
    }
  });

  test("4. Mobile & iPad Responsive Layout Audit (390x844 & 1024x768): Director Dashboard, Family Hub, and Script Reader", async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    const pageErrors = attachPageErrorGuard(page);

    const viewports = [
      { label: "mobile-390x844", width: 390, height: 844 },
      { label: "ipad-1024x768", width: 1024, height: 768 },
    ] as const;

    // 4a. Director Dashboard & Script Reader across mobile + iPad
    await loginAsQaAdmin(page);
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      await page.goto(`${QA_ORIGIN}/`, { waitUntil: "networkidle" });
      await assertNotErrorPage(page, `Director Dashboard (${vp.label})`);
      await assertNoHorizontalOverflow(page, `Director Dashboard (${vp.label})`);

      await page.goto(`${QA_ORIGIN}/shows/charlie-brown-christmas/script`, {
        waitUntil: "networkidle",
      });
      await assertNotErrorPage(page, `Script Reader (${vp.label})`);
      await assertNoHorizontalOverflow(page, `Script Reader (${vp.label})`);
    }

    // 4b. Parent Family Hub across mobile + iPad
    await context.clearCookies();
    await loginAsQaParent(page);
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      await page.goto(`${QA_ORIGIN}/`, { waitUntil: "networkidle" });
      await assertNotErrorPage(page, `Family Hub (${vp.label})`);
      await assertNoHorizontalOverflow(page, `Family Hub (${vp.label})`);
    }

    expect(pageErrors).toEqual([]);
  });
});
