import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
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
      "DATABASE_URL is required to run adversarial RBAC & export E2E tests against the QA tenant."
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

async function getQaProductionId(): Promise<string> {
  return withDb(async (client) => {
    const res = await client.query<{ id: number }>(
      `SELECT p.id
       FROM productions p
       INNER JOIN organizations o ON o.id = p.organization_id
       WHERE o.slug = 'qa' AND p.title = 'She Stoops to Conquer'
       LIMIT 1`
    );
    const id = res.rows[0]?.id;
    if (!id) {
      throw new Error("QA production 'She Stoops to Conquer' is not seeded.");
    }
    return String(id);
  });
}

test.describe("Adversarial RBAC Boundaries & Tech-Booth Export/Import Stress Suite", () => {
  test("1. RBAC Privilege Escalation Probe: parent session is blocked from director/admin routes and cannot mutate staff data", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const pageErrors = attachPageErrorGuard(page);
    const productionId = await getQaProductionId();

    await loginAsQaParent(page);

    // 1a. Director/admin production & org routes must block cleanly without 500 or leaking staff controls
    const restrictedProbes: Array<{
      path: string;
      mustHide: RegExp[];
      expectDeniedOrRedirect?: RegExp;
    }> = [
      {
        path: `/production/${productionId}/casting`,
        mustHide: [/Auto-Cast/i, /Save Casting/i, /Cast Matrix/i],
        expectDeniedOrRedirect: /Casting Access Restricted/i,
      },
      {
        path: `/production/${productionId}/roster`,
        mustHide: [/Add to Roster/i, /Master Roster/i],
        expectDeniedOrRedirect: /Roster Access Restricted/i,
      },
      {
        path: `/production/${productionId}/auditions`,
        mustHide: [/Save Ballot/i, /Audition Deck$/i],
        expectDeniedOrRedirect: /Audition Deck Access Restricted/i,
      },
      {
        path: `/production/${productionId}/rehearsal-check-in?kiosk=1`,
        mustHide: [/Live Kiosk Mode/i, /Tap In/i],
      },
      {
        path: `/analytics`,
        mustHide: [/Total Ticket Revenue/i],
        expectDeniedOrRedirect: /Analytics Restricted/i,
      },
      {
        path: `/settings`,
        mustHide: [/Platform Admin/i, /Duplicate People/i, /Stripe Billing/i],
      },
    ];

    for (const probe of restrictedProbes) {
      const response = await page.goto(`${QA_ORIGIN}${probe.path}`, {
        waitUntil: "domcontentloaded",
      });
      expect(
        response?.status() ?? 200,
        `Route ${probe.path} returned HTTP 500 for parent user`
      ).toBeLessThan(500);

      for (const forbidden of probe.mustHide) {
        await expect(
          page.getByText(forbidden),
          `Leaked staff control ${forbidden} on ${probe.path}`
        ).toHaveCount(0);
      }

      if (probe.expectDeniedOrRedirect) {
        await expect(page.getByText(probe.expectDeniedOrRedirect)).toBeVisible({
          timeout: 10_000,
        });
      }
    }

    // 1b. Blocking Board for parent must remain strictly read-only (no Save / Add Beat / AI / Export)
    const blockingRes = await page.goto(
      `${QA_ORIGIN}/production/${productionId}/blocking`,
      { waitUntil: "domcontentloaded" }
    );
    expect(blockingRes?.status() ?? 200).toBeLessThan(500);
    await expect(page.getByText("Cast View")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Save\*?$/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /AI \/ JSON/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Export for Booth/i })).toHaveCount(0);

    // 1c. Direct forged Server Action POST from parent context must never return 500
    const forgedActionRes = await page.request.post(
      `${QA_ORIGIN}/production/${productionId}/blocking`,
      {
        headers: {
          "content-type": "text/plain;charset=UTF-8",
          "next-action": "0000000000000000000000000000000000000000",
        },
        data: JSON.stringify(["qa", Number(productionId), 1, {}]),
      }
    );
    expect(forgedActionRes.status()).toBeLessThan(500);

    expect(pageErrors).toEqual([]);
  });

  test("2. Blocking JSON Import / QLab / CSV Fuzzing: rejects malformed payloads cleanly and produces valid CSV & QLab downloads", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const pageErrors = attachPageErrorGuard(page);

    await page.setViewportSize({ width: 1440, height: 1000 });
    await loginAsQaAdmin(page);
    const productionId = await resolveActiveProductionId(page);

    await page.goto(`${QA_ORIGIN}/production/${productionId}/blocking`, {
      waitUntil: "networkidle",
    });
    await expect(page.getByText("Blocking Board").first()).toBeVisible();

    // 2a. Open AI / JSON modal and switch to Import / Export JSON tab
    await page.getByRole("button", { name: /AI \/ JSON/i }).click();
    await expect(page.getByRole("heading", { name: /AI Blocking Prompt/i })).toBeVisible();
    await page.getByRole("button", { name: /Import \/ Export JSON/i }).first().click();

    const jsonInput = page.locator("#blocking-json-import");
    await expect(jsonInput).toBeVisible();
    const applyBtn = page.getByRole("button", { name: /Apply to Scene/i });

    // Hostile malformed / invalid payloads must surface inline errors and disable Apply
    const invalidPayloads: Array<{ label: string; raw: string; errorPattern: RegExp }> = [
      {
        label: "malformed syntax",
        raw: `{ "beats": [ broken-json`,
        errorPattern: /Malformed JSON/i,
      },
      {
        label: "truncated JSON",
        raw: `{"setPieces":[],"beats":[{"id":"b1","positions":{"101":{"x":50`,
        errorPattern: /Malformed JSON/i,
      },
      {
        label: "empty beats array",
        raw: JSON.stringify({ setPieces: [], beats: [] }),
        errorPattern: /"beats" must be a non-empty array/i,
      },
      {
        label: "non-numeric coordinates",
        raw: JSON.stringify({
          setPieces: [],
          beats: [
            {
              id: "b1",
              order: 1,
              label: "Bad Coords",
              positions: { "999999": { x: "not-a-number", y: null } },
            },
          ],
        }),
        errorPattern: /numeric x and y/i,
      },
    ];

    for (const item of invalidPayloads) {
      await jsonInput.fill(item.raw);
      await expect(
        page.getByText(item.errorPattern),
        `Expected validation error for ${item.label}`
      ).toBeVisible();
      await expect(applyBtn).toBeDisabled();
    }

    // Out-of-bounds numeric coordinates + unknown actor ID must clamp safely without crashing
    await jsonInput.fill(
      JSON.stringify({
        setPieces: [{ label: "Fuzz Table", x: 9999, y: -500, w: 999, h: -50 }],
        beats: [
          {
            id: "fuzz-beat-1",
            order: 1,
            label: "Clamped Beat",
            positions: { "999999": { x: 9999, y: -500 } },
          },
        ],
      })
    );
    await expect(page.getByText(/Valid JSON:/i)).toBeVisible();
    await expect(applyBtn).toBeEnabled();

    // Close AI / JSON modal without mutating DB
    await page.getByRole("button", { name: /Close AI \/ JSON modal/i }).click();
    await expect(jsonInput).toHaveCount(0);

    // 2b. Open Tech Booth Exporter and verify CSV + QLab AppleScript downloads
    await page.getByRole("button", { name: /Export for Booth/i }).click();
    await expect(
      page.getByRole("heading", { name: /Export for Tech Booth/i })
    ).toBeVisible();

    const csvDownloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: /Download Tech Cue Sheet \(\.csv\)/i }).click();
    const csvDownload = await csvDownloadPromise;
    expect(csvDownload.suggestedFilename()).toMatch(/\.csv$/i);
    const csvPath = await csvDownload.path();
    expect(csvPath).toBeTruthy();
    if (csvPath) {
      const csvContent = fs.readFileSync(csvPath, "utf8");
      expect(csvContent.trim().length).toBeGreaterThan(20);
      expect(csvContent).toContain(",");
    }

    const qlabDownloadPromise = page.waitForEvent("download");
    await page
      .getByRole("button", { name: /Download QLab Builder Script \(\.applescript\)/i })
      .click();
    const qlabDownload = await qlabDownloadPromise;
    expect(qlabDownload.suggestedFilename()).toMatch(/\.applescript$/i);
    const qlabPath = await qlabDownload.path();
    expect(qlabPath).toBeTruthy();
    if (qlabPath) {
      const qlabContent = fs.readFileSync(qlabPath, "utf8");
      expect(qlabContent.trim().length).toBeGreaterThan(20);
      expect(qlabContent).toMatch(/QLab|tell application/i);
    }

    expect(pageErrors).toEqual([]);
  });

  test("3. Direct API & Webhook Fuzzing: malformed JSON, missing signatures, and oversized payloads return deterministic 400/401 with zero 500s", async ({
    request,
  }) => {
    test.setTimeout(60_000);

    // 3a. /api/webhooks/stripe fuzzing
    const stripeMissingSigMalformed = await request.post(
      `${QA_ORIGIN}/api/webhooks/stripe`,
      {
        headers: { "content-type": "application/json" },
        data: "{malformed-stripe-payload",
      }
    );
    expect([400, 401]).toContain(stripeMissingSigMalformed.status());

    const stripeMissingSigEmpty = await request.post(
      `${QA_ORIGIN}/api/webhooks/stripe`,
      {
        headers: { "content-type": "application/json" },
        data: "",
      }
    );
    expect([400, 401]).toContain(stripeMissingSigEmpty.status());

    const stripeInvalidSig = await request.post(
      `${QA_ORIGIN}/api/webhooks/stripe`,
      {
        headers: {
          "content-type": "application/json",
          "stripe-signature": "t=1700000000,v1=deadbeef",
        },
        data: JSON.stringify({ id: "evt_fake", type: "checkout.session.completed" }),
      }
    );
    expect([400, 401]).toContain(stripeInvalidSig.status());

    const stripeOversized = await request.post(
      `${QA_ORIGIN}/api/webhooks/stripe`,
      {
        headers: {
          "content-type": "application/json",
          "stripe-signature": "t=1700000000,v1=deadbeef",
        },
        data: "X".repeat(600 * 1024),
      }
    );
    expect([400, 401, 413]).toContain(stripeOversized.status());

    // 3b. /api/tickets/checkout fuzzing
    const checkoutMalformed = await request.post(
      `${QA_ORIGIN}/api/tickets/checkout`,
      {
        headers: { "content-type": "application/json" },
        data: "{not-valid-json",
      }
    );
    expect(checkoutMalformed.status()).toBe(400);

    for (const nonObjectBody of ["null", "[]", "12345", '"hello"']) {
      const res = await request.post(`${QA_ORIGIN}/api/tickets/checkout`, {
        headers: { "content-type": "application/json" },
        data: nonObjectBody,
      });
      expect(res.status(), `Body ${nonObjectBody} should return 400`).toBe(400);
    }

    const checkoutOversized = await request.post(
      `${QA_ORIGIN}/api/tickets/checkout`,
      {
        headers: { "content-type": "application/json" },
        data: JSON.stringify({
          tenant: "qa",
          performanceId: 1,
          buyerName: "A".repeat(70 * 1024),
        }),
      }
    );
    expect([400, 413]).toContain(checkoutOversized.status());
  });
});
