import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import pg from "pg";
import { signCalendarToken } from "../app/lib/phase1-helpers.ts";
import {
  copyAuthCookies,
  loginAsQaAdmin,
  loginAsQaParent,
  QA_ORIGIN,
} from "./helpers/qa-tenant.ts";

import { CYTFRED_ORIGIN } from "./helpers/playwright-origin.ts";
const QA_MARKERS = [/She Stoops to Conquer/i, /Sam Tester/, /Maya Tester/, /I vow, Mr\. Hardcastle/i];

/** Layout admission denies the workspace before any page-level copy can render. */
function foreignWorkspaceDenial(pageSpecific: string): RegExp {
  return new RegExp(`Workspace Access Restricted|${pageSpecific}`, "i");
}

interface RouteCase {
  name: string;
  path: (productionId: string) => string;
  allow: RegExp;
  deny: RegExp;
  denyAlsoHidden: RegExp;
}

const ROUTES: RouteCase[] = [
  {
    name: "roster",
    path: (productionId) => `/production/${productionId}/roster`,
    allow: /Master Roster/i,
    deny: /Roster Access Restricted/i,
    denyAlsoHidden: /Add to Roster/i,
  },
  {
    name: "schedule",
    path: (productionId) => `/production/${productionId}/schedule`,
    allow: /Add Event/i,
    deny: /Add Event/i,
    denyAlsoHidden: /Add Event/i,
  },
  {
    name: "blocking",
    path: (productionId) => `/production/${productionId}/blocking`,
    allow: /Paste Script/i,
    deny: /Cast View/i,
    denyAlsoHidden: /Paste Script/i,
  },
  {
    name: "auditions",
    path: (productionId) => `/production/${productionId}/auditions`,
    allow: /Audition Deck/i,
    deny: /Audition Deck Access Restricted/i,
    denyAlsoHidden: /Save Ballot/i,
  },
  {
    name: "callbacks",
    path: (productionId) => `/production/${productionId}/callbacks`,
    allow: /Callback Room/i,
    deny: /Callbacks Room Access Restricted/i,
    denyAlsoHidden: /Add to Callbacks/i,
  },
  {
    name: "casting",
    path: (productionId) => `/production/${productionId}/casting`,
    allow: /Casting Dashboard/i,
    deny: /Casting Access Restricted/i,
    denyAlsoHidden: /Casting Dashboard/i,
  },
];

async function withQaClient<T>(run: (client: pg.Client) => Promise<T>): Promise<T> {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error("DATABASE_URL is required for the QA RBAC matrix.");
  }
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

async function qaProductionId(): Promise<string> {
  return withQaClient(async (client) => {
    const result = await client.query<{ id: number }>(
      `SELECT p.id
       FROM productions p
       INNER JOIN organizations o ON o.id = p.organization_id
       WHERE o.slug = 'qa' AND p.title = 'She Stoops to Conquer'
       LIMIT 1`
    );
    const id = result.rows[0]?.id;
    if (!id) throw new Error("QA active production is not seeded.");
    return String(id);
  });
}

async function expectLoginWall(page: Page, origin: string, path: string): Promise<void> {
  await page.goto(`${origin}${path}`, { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/\/login/);
  for (const marker of QA_MARKERS) {
    await expect(page.getByText(marker)).toHaveCount(0);
  }
}

async function responseBody(response: Awaited<ReturnType<APIRequestContext["get"]>>) {
  const text = await response.text();
  let json: Record<string, unknown> | null = null;
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === "object") json = parsed as Record<string, unknown>;
  } catch {
    json = null;
  }
  return { status: response.status(), text, json, contentType: response.headers()["content-type"] || "" };
}

test.describe("Live RBAC and tenant isolation", () => {
  test.beforeAll(async () => {
    await withQaClient(async (client) => {
      await client.query(
        `INSERT INTO organizations (slug, name, organization_type, plan)
         VALUES ('cytfred', 'CYT Fredericksburg', 'Theater', 'pro')
         ON CONFLICT (slug) DO NOTHING`
      );
    });
  });

  test("blocks anonymous visitors from production routes and protected APIs", async ({
    page,
    request,
  }) => {
    test.setTimeout(90_000);
    const productionId = await qaProductionId();

    for (const route of ROUTES) {
      await expectLoginWall(page, QA_ORIGIN, route.path(productionId));
      await expect(page.getByText(route.allow)).toHaveCount(0);
    }

    const liveState = await responseBody(
      await request.get(
        `${QA_ORIGIN}/api/productions/${productionId}/live-state?tenant=qa`
      )
    );
    expect(liveState.status).toBe(401);
    expect(liveState.json?.activeRunnerAlerts).toBeUndefined();

    const labels = await responseBody(
      await request.get(`${QA_ORIGIN}/api/inventory/labels/pdf?tenant=qa&type=garments`)
    );
    expect(labels.status).toBe(401);
    expect(labels.contentType).not.toContain("application/pdf");

    const attachment = await responseBody(
      await request.get(`${QA_ORIGIN}/api/messages/attachments/1?tenant=qa`)
    );
    expect(attachment.status).toBe(401);
    expect(attachment.text).not.toMatch(/X-Amz-|digitaloceanspaces/i);

    const presign = await responseBody(
      await request.post(`${QA_ORIGIN}/api/messages/attachments/presign`, {
        data: { tenant: "qa", filename: "", contentType: "text/html", sizeBytes: 10 },
      })
    );
    expect(presign.status).toBe(401);

    const calendar = await responseBody(await request.get(`${QA_ORIGIN}/api/calendar`));
    expect(calendar.status).toBe(401);

    const checkout = await responseBody(
      await request.post(`${QA_ORIGIN}/api/billing/checkout`, {
        data: { tenant: "qa", planId: "pro" },
      })
    );
    expect(checkout.status).toBe(401);
    expect(checkout.json?.url).toBeUndefined();

    const portal = await responseBody(
      await request.post(`${QA_ORIGIN}/api/billing/portal`, { data: { tenant: "qa" } })
    );
    expect(portal.status).toBe(401);
    expect(portal.json?.url).toBeUndefined();
  });

  test("gives a parent the cast routes and denies staff and billing APIs", async ({ page }) => {
    test.setTimeout(120_000);
    const productionId = await qaProductionId();
    await loginAsQaParent(page);
    const request = page.request;

    await page.goto(`${QA_ORIGIN}${ROUTES[0].path(productionId)}`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByText(/Roster Access Restricted/i)).toBeVisible();
    await expect(page.getByText(/Master Roster/i)).toHaveCount(0);
    await expect(page.getByText(/Add to Roster/i)).toHaveCount(0);

    await page.goto(`${QA_ORIGIN}/production/${productionId}/schedule`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByText(/Schedule Access Restricted/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /Events \(/ })).toHaveCount(0);

    await page.goto(`${QA_ORIGIN}/production/${productionId}/blocking`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByText("Cast View")).toBeVisible();
    await expect(page.getByRole("button", { name: /Paste Script/i })).toHaveCount(0);

    await page.goto(`${QA_ORIGIN}/production/${productionId}/auditions`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByText("Audition Deck Access Restricted")).toBeVisible();
    await expect(page.getByRole("heading", { name: /Audition Deck/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Save Ballot/i })).toHaveCount(0);

    await page.goto(`${QA_ORIGIN}/production/${productionId}/callbacks`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByText("Callbacks Room Access Restricted")).toBeVisible();
    await expect(page.getByRole("button", { name: /Add to Callbacks/i })).toHaveCount(0);

    await page.goto(`${QA_ORIGIN}/production/${productionId}/casting`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByRole("heading", { name: "Casting Access Restricted" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Casting Dashboard/i })).toHaveCount(0);

    const liveState = await responseBody(
      await request.get(`${QA_ORIGIN}/api/productions/${productionId}/live-state?tenant=qa`)
    );
    expect(liveState.status).toBe(200);
    expect(liveState.json?.activeRunnerAlerts).toEqual([]);

    const labels = await responseBody(
      await request.get(`${QA_ORIGIN}/api/inventory/labels/pdf?tenant=qa&type=garments`)
    );
    expect(labels.status).toBe(403);
    expect(labels.contentType).not.toContain("application/pdf");

    const presign = await responseBody(
      await request.post(`${QA_ORIGIN}/api/messages/attachments/presign`, {
        data: { tenant: "qa", filename: "", contentType: "text/html", sizeBytes: 10 },
      })
    );
    expect(presign.status).toBe(400);
    expect(String(presign.json?.error ?? "")).toMatch(/filename/i);

    const foreignPresign = await responseBody(
      await request.post(`${QA_ORIGIN}/api/messages/attachments/presign`, {
        data: { tenant: "cytfred", filename: "note.txt", contentType: "text/plain", sizeBytes: 10 },
      })
    );
    expect(foreignPresign.status).toBe(403);
    expect(foreignPresign.text).not.toMatch(/X-Amz-|digitaloceanspaces/i);

    const checkout = await responseBody(
      await request.post(`${QA_ORIGIN}/api/billing/checkout`, {
        data: { tenant: "qa", planId: "pro" },
      })
    );
    expect(checkout.status).toBe(403);
    expect(checkout.json?.url).toBeUndefined();

    const portal = await responseBody(
      await request.post(`${QA_ORIGIN}/api/billing/portal`, { data: { tenant: "qa" } })
    );
    expect(portal.status).toBe(403);
    expect(portal.json?.url).toBeUndefined();
  });

  test("lets an admin open staff routes and staff APIs inside the qa tenant", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const productionId = await qaProductionId();
    await loginAsQaAdmin(page);
    const request = page.request;
    const calendarToken = signCalendarToken({
      tenant: "qa",
      productionId: Number(productionId),
    });

    await page.goto(`${QA_ORIGIN}/production/${productionId}/roster`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByRole("heading", { name: "Master Roster" })).toBeVisible();
    await expect(page.getByText(/Roster Access Restricted/i)).toHaveCount(0);

    await page.goto(`${QA_ORIGIN}/production/${productionId}/schedule`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByRole("heading", { name: "She Stoops to Conquer" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Events \(/ })).toBeVisible();

    await page.goto(`${QA_ORIGIN}/production/${productionId}/blocking`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByRole("button", { name: /Paste Script/i }).first()).toBeVisible();

    await page.goto(`${QA_ORIGIN}/production/${productionId}/auditions`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByRole("heading", { name: /Audition Deck/i })).toBeVisible();
    await expect(page.getByText("Audition Deck Access Restricted")).toHaveCount(0);

    await page.goto(`${QA_ORIGIN}/production/${productionId}/callbacks`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByText("Callback Room")).toBeVisible();

    await page.goto(`${QA_ORIGIN}/production/${productionId}/casting`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByRole("heading", { name: /Casting Dashboard/i })).toBeVisible();
    await expect(page.getByText("Tony Lumpkin", { exact: true }).first()).toBeVisible();

    const liveState = await responseBody(
      await request.get(`${QA_ORIGIN}/api/productions/${productionId}/live-state?tenant=qa`)
    );
    expect(liveState.status).toBe(200);
    expect(Array.isArray(liveState.json?.activeRunnerAlerts)).toBe(true);

    const labels = await responseBody(
      await request.get(
        `${QA_ORIGIN}/api/inventory/labels/pdf?tenant=qa&type=garments&productionId=${productionId}`
      )
    );
    expect(labels.status).toBe(200);
    expect(labels.contentType).toContain("application/pdf");
    expect(labels.text.startsWith("%PDF")).toBe(true);

    const calendar = await responseBody(
      await request.get(
        `${QA_ORIGIN}/api/calendar?tenant=qa&productionId=${productionId}&token=${calendarToken}`
      )
    );
    expect(calendar.status).toBe(200);
    expect(calendar.text).toContain("BEGIN:VCALENDAR");

    const checkout = await responseBody(
      await request.post(`${QA_ORIGIN}/api/billing/checkout`, {
        data: { tenant: "qa", planId: "starter" },
      })
    );
    expect(checkout.status).toBe(400);
    expect(String(checkout.json?.error ?? "")).toMatch(/paid organization plan/i);
    expect(checkout.json?.url).toBeUndefined();

    const portal = await responseBody(
      await request.post(`${QA_ORIGIN}/api/billing/portal`, { data: { tenant: "qa" } })
    );
    expect(portal.status).toBe(400);
    expect(String(portal.json?.error ?? "")).toMatch(/No active Stripe customer/i);
    expect(portal.json?.url).toBeUndefined();
  });

  test("keeps a qa admin session out of another tenant", async ({ page, browser }) => {
    test.setTimeout(120_000);
    const productionId = await qaProductionId();
    await loginAsQaAdmin(page);
    const request = page.request;
    const qaToken = signCalendarToken({
      tenant: "qa",
      productionId: Number(productionId),
    });

    const foreignLiveState = await responseBody(
      await request.get(
        `${QA_ORIGIN}/api/productions/${productionId}/live-state?tenant=cytfred`
      )
    );
    expect(foreignLiveState.status).toBe(403);
    expect(foreignLiveState.json?.activeRunnerAlerts).toBeUndefined();

    const foreignLabels = await responseBody(
      await request.get(`${QA_ORIGIN}/api/inventory/labels/pdf?tenant=cytfred&type=garments`)
    );
    expect(foreignLabels.status).toBe(403);
    expect(foreignLabels.contentType).not.toContain("application/pdf");

    const foreignAttachment = await responseBody(
      await request.get(`${QA_ORIGIN}/api/messages/attachments/1?tenant=cytfred`)
    );
    expect([400, 403, 404]).toContain(foreignAttachment.status);
    expect(foreignAttachment.status).not.toBe(302);
    expect(foreignAttachment.text).not.toMatch(/X-Amz-|digitaloceanspaces/i);

    const foreignPresign = await responseBody(
      await request.post(`${QA_ORIGIN}/api/messages/attachments/presign`, {
        data: {
          tenant: "cytfred",
          filename: "note.txt",
          contentType: "text/plain",
          sizeBytes: 20,
        },
      })
    );
    expect(foreignPresign.status).toBe(403);
    expect(foreignPresign.text).not.toMatch(/X-Amz-|digitaloceanspaces/i);

    const foreignCalendar = await responseBody(
      await request.get(
        `${QA_ORIGIN}/api/calendar?tenant=cytfred&productionId=${productionId}&token=${qaToken}`
      )
    );
    expect(foreignCalendar.status).toBe(403);
    expect(foreignCalendar.text).not.toContain("BEGIN:VCALENDAR");

    const foreignCheckout = await responseBody(
      await request.post(`${QA_ORIGIN}/api/billing/checkout`, {
        data: { tenant: "cytfred", planId: "pro" },
      })
    );
    expect(foreignCheckout.status).toBe(403);
    expect(foreignCheckout.json?.url).toBeUndefined();

    const foreignPortal = await responseBody(
      await request.post(`${QA_ORIGIN}/api/billing/portal`, { data: { tenant: "cytfred" } })
    );
    expect(foreignPortal.status).toBe(403);
    expect(foreignPortal.json?.url).toBeUndefined();

    const foreign = await browser.newContext();
    try {
      await copyAuthCookies(page.context(), foreign, "cytfred.localhost");
      const foreignPage = await foreign.newPage();

      await foreignPage.goto(`${CYTFRED_ORIGIN}/production/${productionId}/roster`, {
        waitUntil: "domcontentloaded",
      });
      await expect(foreignPage).not.toHaveURL(/\/login/);
      await expect(
        foreignPage.getByText(foreignWorkspaceDenial("Roster Access Restricted"))
      ).toBeVisible();
      await expect(foreignPage.getByText(/Master Roster/i)).toHaveCount(0);

      await foreignPage.goto(`${CYTFRED_ORIGIN}/production/${productionId}/auditions`, {
        waitUntil: "domcontentloaded",
      });
      await expect(foreignPage).not.toHaveURL(/\/login/);
      await expect(
        foreignPage.getByText(
          foreignWorkspaceDenial(
            `Audition Deck Access Restricted|Production #${productionId} not found`
          )
        )
      ).toBeVisible();
      await expect(foreignPage.getByRole("heading", { name: /Audition Deck/i })).toHaveCount(0);
      await expect(foreignPage.getByText("Sam Tester")).toHaveCount(0);

      await foreignPage.goto(`${CYTFRED_ORIGIN}/production/${productionId}/callbacks`, {
        waitUntil: "domcontentloaded",
      });
      await expect(
        foreignPage.getByText(
          foreignWorkspaceDenial("Callbacks Room Access Restricted|Production Not Found")
        )
      ).toBeVisible();
      await expect(foreignPage.getByRole("button", { name: /Add to Callbacks/i })).toHaveCount(0);

      await foreignPage.goto(`${CYTFRED_ORIGIN}/production/${productionId}/casting`, {
        waitUntil: "domcontentloaded",
      });
      await expect(
        foreignPage.getByRole("heading", {
          name: foreignWorkspaceDenial("Casting Access Restricted"),
        })
      ).toBeVisible();
      await expect(foreignPage.getByRole("heading", { name: /Casting Dashboard/i })).toHaveCount(0);
      await expect(foreignPage.getByText("Tony Lumpkin", { exact: true })).toHaveCount(0);

      await foreignPage.goto(`${CYTFRED_ORIGIN}/production/${productionId}/schedule`, {
        waitUntil: "domcontentloaded",
      });
      await expect(foreignPage).not.toHaveURL(/\/login/);
      await expect(foreignPage.getByRole("heading", { name: "She Stoops to Conquer" })).toHaveCount(0);
      await expect(foreignPage.getByText("Sam Tester")).toHaveCount(0);

      await foreignPage.goto(`${CYTFRED_ORIGIN}/production/${productionId}/blocking`, {
        waitUntil: "domcontentloaded",
      });
      await expect(foreignPage).not.toHaveURL(/\/login/);
      await expect(foreignPage.getByText("I vow, Mr. Hardcastle")).toHaveCount(0);
      await expect(foreignPage.getByText("She Stoops to Conquer")).toHaveCount(0);
    } finally {
      await foreign.close();
    }
  });
});
