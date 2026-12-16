import { expect, test, type APIRequestContext } from "@playwright/test";
import pg from "pg";
import Stripe from "stripe";
import { loginAsQaAdmin, QA_ORIGIN } from "./helpers/qa-tenant.ts";

const CHECKOUT_PROBE_EMAIL = "tickets-e2e@qa.test";
const CLASS_PROBE_EMAIL = "class-full-e2e@qa.test";
const CONFIRMED_SESSION = "qa_e2e_confirmed_session";
const CONFIRMED_CODE = "OBT-QA01-E2E1";

interface TicketFixtures {
  reservedPerformanceId: number;
  soldOutPerformanceId: number;
  closedPerformanceId: number;
  generalAdmissionPerformanceId: number;
  reservedProductionId: number;
  availableSeatId: number;
  heldSeatId: number;
  takenSeatId: number;
  fullClassId: number;
}

async function withQaClient<T>(run: (client: pg.Client) => Promise<T>): Promise<T> {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error("DATABASE_URL is required for QA ticket fixtures.");
  }
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

async function loadTicketFixtures(): Promise<TicketFixtures> {
  return withQaClient(async (client) => {
    const performances = await client.query<{
      id: number;
      label: string;
      production_id: number;
      title: string;
    }>(
      `SELECT p.id, p.label, p.production_id, pr.title
       FROM performances p
       INNER JOIN productions pr ON pr.id = p.production_id
       INNER JOIN organizations o ON o.id = p.organization_id
       WHERE o.slug = 'qa'
         AND pr.title IN ('QA Box Office Evening', 'QA General Admission')`
    );
    const seats = await client.query<{ id: number; seat_number: number }>(
      `SELECT s.id, s.seat_number
       FROM seats s
       INNER JOIN venues v ON v.id = s.venue_id
       INNER JOIN organizations o ON o.id = s.organization_id
       WHERE o.slug = 'qa' AND v.name = 'QA Black Box' AND s.row_label = 'A'`
    );
    const classes = await client.query<{ id: number }>(
      `SELECT c.id
       FROM classes c
       INNER JOIN organizations o ON o.id = c.organization_id
       WHERE o.slug = 'qa' AND c.class_name = 'QA Full Workshop'
       LIMIT 1`
    );

    const performanceId = (label: string) => {
      const row = performances.rows.find((item) => item.label === label);
      if (!row) throw new Error(`Missing seeded performance "${label}". Run npm run db:seed-qa.`);
      return row;
    };
    const seatId = (seatNumber: number) => {
      const row = seats.rows.find((item) => item.seat_number === seatNumber);
      if (!row) throw new Error(`Missing seeded seat A-${seatNumber}. Run npm run db:seed-qa.`);
      return row.id;
    };
    if (!classes.rows[0]) {
      throw new Error("Missing seeded QA Full Workshop. Run npm run db:seed-qa.");
    }

    const reserved = performanceId("Friday Reserved");
    return {
      reservedPerformanceId: reserved.id,
      reservedProductionId: reserved.production_id,
      soldOutPerformanceId: performanceId("Saturday Sold Out").id,
      closedPerformanceId: performanceId("Closed Preview").id,
      generalAdmissionPerformanceId: performanceId("Sunday Matinee").id,
      availableSeatId: seatId(1),
      heldSeatId: seatId(3),
      takenSeatId: seatId(4),
      fullClassId: classes.rows[0].id,
    };
  });
}

async function countRows(sql: string, params: unknown[]): Promise<number> {
  return withQaClient(async (client) => {
    const result = await client.query<{ count: string }>(sql, params);
    return Number(result.rows[0]?.count ?? 0);
  });
}

function buyer(overrides: Record<string, unknown> = {}) {
  return {
    buyerName: "Ticket Probe",
    buyerEmail: CHECKOUT_PROBE_EMAIL,
    quantity: 1,
    ...overrides,
  };
}

async function postJson(request: APIRequestContext, path: string, data: unknown) {
  return request.post(`${QA_ORIGIN}${path}`, { data });
}

test.describe("Ticket and class purchase flow", () => {
  test.beforeAll(async () => {
    await withQaClient(async (client) => {
      const updated = await client.query(
        `UPDATE ticket_orders
         SET created_at = now(), updated_at = now(), status = 'pending'
         WHERE stripe_session_id = 'qa_e2e_pending_hold'`
      );
      if (updated.rowCount !== 1) {
        throw new Error("Missing QA pending seat hold. Run npm run db:seed-qa.");
      }
    });
  });

  test("validates the public seat map and general-admission quantity picker", async ({
    page,
  }) => {
    test.setTimeout(60_000);

    // The reserved-seating heading is chosen only after the client seat-map
    // request resolves. domcontentloaded still shows the fallback title.
    const seatMapLoaded = page.waitForResponse(
      (response) =>
        response.url().includes("/api/tickets/seats") &&
        response.request().method() === "GET" &&
        response.ok(),
      { timeout: 15_000 }
    );
    await page.goto(`${QA_ORIGIN}/tickets`, { waitUntil: "domcontentloaded" });
    await seatMapLoaded;
    await expect(page.getByRole("heading", { name: /Reserved & Admission Tickets/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: "QA Box Office Evening" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "QA General Admission" })).toBeVisible();
    await expect(page.getByText("Closed Preview")).toHaveCount(0);

    const soldOut = page.getByRole("button", { name: /Saturday Sold Out/i });
    await expect(soldOut).toBeDisabled();
    await expect(soldOut.getByText("Sold Out", { exact: true })).toBeVisible();

    const seatMap = page.locator("section").filter({
      has: page.getByRole("heading", { name: /Choose Your Seats/i }),
    });
    await expect(seatMap).toBeVisible();
    await expect(seatMap.getByText(/available/i).first()).toBeVisible();

    const availableSeat = seatMap.getByRole("button", { name: "1", exact: true });
    const heldSeat = seatMap.getByRole("button", { name: "3", exact: true });
    const takenSeat = seatMap.getByRole("button", { name: "4", exact: true });
    const accessibleSeat = seatMap.locator('button[title="Orchestra • Row A, Seat 2"]');
    await expect(availableSeat).toBeEnabled();
    await expect(accessibleSeat).toBeEnabled();
    await expect(heldSeat).toBeDisabled();
    await expect(takenSeat).toBeDisabled();

    const checkout = page.getByRole("button", { name: "Checkout" });
    await expect(checkout).toBeDisabled();
    await availableSeat.click();
    await expect(page.getByText("A-1").first()).toBeVisible();
    await expect(page.getByText("1 seat", { exact: true })).toBeVisible();
    await expect(checkout).toBeEnabled();

    await seatMap.getByRole("button", { name: "Clear" }).click();
    await expect(checkout).toBeDisabled();
    await expect(page.getByText(/Tap available seats on the seating map/i)).toBeVisible();

    await page.getByRole("button", { name: /Sunday Matinee/i }).click();
    await expect(page.getByRole("button", { name: "Decrease quantity" })).toBeVisible();
    const quantity = page.locator("span.w-8");
    await expect(quantity).toHaveText("2");
    await page.getByRole("button", { name: "Decrease quantity" }).click();
    await expect(quantity).toHaveText("1");
    await page.getByRole("button", { name: "Increase quantity" }).click();
    await expect(quantity).toHaveText("2");

    const name = page.getByPlaceholder("Jane Doe");
    await checkout.click();
    expect(
      await name.evaluate((element: HTMLInputElement) => element.validity.valueMissing)
    ).toBe(true);
    await expect(page.getByText(/Unable to start checkout/i)).toHaveCount(0);

    await page.goto(`${QA_ORIGIN}/tickets?canceled=1`, { waitUntil: "domcontentloaded" });
    await expect(page.getByText(/Checkout was canceled/i)).toBeVisible();
  });

  test("shows a paid confirmation and a missing-order error without calling Stripe", async ({
    page,
  }) => {
    const stripeCalls: string[] = [];
    page.on("request", (request) => {
      const url = request.url();
      if (url.includes("stripe.com") || url.includes("/api/tickets/checkout")) {
        stripeCalls.push(url);
      }
    });

    await page.goto(`${QA_ORIGIN}/tickets/order/qa_missing_session`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByRole("heading", { name: "Order Not Found" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Back to Box Office/i })).toBeVisible();
    await expect(page.getByText(/Confirmed!/i)).toHaveCount(0);

    await page.goto(`${QA_ORIGIN}/tickets/order/${CONFIRMED_SESSION}`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByText(/Confirmed!/i)).toBeVisible();
    await expect(page.getByText("QA Box Office Evening").first()).toBeVisible();
    await expect(page.getByText("Friday Reserved").first()).toBeVisible();
    await expect(page.getByText(CONFIRMED_CODE)).toBeVisible();
    await expect(page.getByText("Casey Buyer").first()).toBeVisible();
    await expect(page.getByRole("img", { name: `Ticket QR ${CONFIRMED_CODE}` })).toBeVisible();
    await expect(page.getByText(/Payment Processing/i)).toHaveCount(0);
    expect(stripeCalls).toEqual([]);
  });

  test("rejects ticket, seat, and class checkout payloads before any payment", async ({
    request,
  }) => {
    const fixtures = await loadTicketFixtures();
    const ordersBefore = await countRows(
      `SELECT count(*)::text AS count
       FROM ticket_orders o
       INNER JOIN organizations org ON org.id = o.organization_id
       WHERE org.slug = 'qa' AND o.buyer_email = $1`,
      [CHECKOUT_PROBE_EMAIL]
    );

    const seats = await request.get(
      `${QA_ORIGIN}/api/tickets/seats?tenant=qa&performanceId=${fixtures.reservedPerformanceId}`
    );
    expect(seats.status()).toBe(200);
    expect(seats.headers()["cache-control"]).toContain("no-store");
    const seatBody = await seats.json();
    expect(seatBody.hasSeatingMap).toBe(true);
    expect(seatBody.venueName).toBe("QA Black Box");
    const availability = new Map<number, string>(
      (seatBody.seats as { id: number; availability: string }[]).map((seat) => [
        seat.id,
        seat.availability,
      ])
    );
    expect(availability.get(fixtures.availableSeatId)).toBe("available");
    expect(availability.get(fixtures.heldSeatId)).toBe("held");
    expect(availability.get(fixtures.takenSeatId)).toBe("taken");

    const generalSeats = await request.get(
      `${QA_ORIGIN}/api/tickets/seats?tenant=qa&performanceId=${fixtures.generalAdmissionPerformanceId}`
    );
    expect(generalSeats.status()).toBe(200);
    expect(await generalSeats.json()).toMatchObject({ hasSeatingMap: false, seats: [] });

    const missingSeats = await request.get(`${QA_ORIGIN}/api/tickets/seats?tenant=&performanceId=0`);
    expect(missingSeats.status()).toBe(400);

    const unknownSeats = await request.get(
      `${QA_ORIGIN}/api/tickets/seats?tenant=qa&performanceId=999999999`
    );
    expect(unknownSeats.status()).toBe(404);

    const crossTenantSeats = await request.get(
      `${QA_ORIGIN}/api/tickets/seats?tenant=cytfred&performanceId=${fixtures.reservedPerformanceId}`
    );
    expect(crossTenantSeats.status()).toBe(404);

    const checkoutCases: { data: Record<string, unknown>; status: number; error: RegExp }[] = [
      {
        data: { tenant: "", performanceId: 0 },
        status: 400,
        error: /Valid tenant and performanceId are required/i,
      },
      {
        data: { tenant: "qa", performanceId: 999999999, ...buyer() },
        status: 404,
        error: /Performance not found/i,
      },
      {
        data: { tenant: "cytfred", performanceId: fixtures.reservedPerformanceId, ...buyer() },
        status: 404,
        error: /Performance not found/i,
      },
      {
        data: { tenant: "qa", performanceId: fixtures.generalAdmissionPerformanceId, ...buyer({ quantity: 0 }) },
        status: 400,
        error: /at least 1 ticket/i,
      },
      {
        data: {
          tenant: "qa",
          performanceId: fixtures.generalAdmissionPerformanceId,
          ...buyer({ quantity: 13 }),
        },
        status: 400,
        error: /Maximum 12 tickets/i,
      },
      {
        data: {
          tenant: "qa",
          performanceId: fixtures.generalAdmissionPerformanceId,
          ...buyer({ buyerName: "A" }),
        },
        status: 400,
        error: /full name/i,
      },
      {
        data: {
          tenant: "qa",
          performanceId: fixtures.generalAdmissionPerformanceId,
          ...buyer({ buyerEmail: "not-an-email" }),
        },
        status: 400,
        error: /valid email/i,
      },
      {
        data: { tenant: "qa", performanceId: fixtures.closedPerformanceId, ...buyer() },
        status: 400,
        error: /sales are currently closed/i,
      },
      {
        data: { tenant: "qa", performanceId: fixtures.soldOutPerformanceId, ...buyer() },
        status: 400,
        error: /sold out/i,
      },
      {
        data: {
          tenant: "qa",
          performanceId: fixtures.generalAdmissionPerformanceId,
          ...buyer({ promoCode: "NOT-A-REAL-CODE" }),
        },
        status: 400,
        error: /not found/i,
      },
      {
        data: {
          tenant: "qa",
          performanceId: fixtures.reservedPerformanceId,
          ...buyer({ seatIds: [999999999] }),
        },
        status: 400,
        error: /do not belong to this venue/i,
      },
      {
        data: {
          tenant: "qa",
          performanceId: fixtures.reservedPerformanceId,
          ...buyer({ quantity: 2, seatIds: [fixtures.availableSeatId] }),
        },
        status: 400,
        error: /seat count must match ticket quantity/i,
      },
      {
        data: {
          tenant: "qa",
          performanceId: fixtures.reservedPerformanceId,
          ...buyer({ seatIds: [fixtures.heldSeatId] }),
        },
        status: 409,
        error: /just reserved by another buyer/i,
      },
      {
        data: {
          tenant: "qa",
          performanceId: fixtures.reservedPerformanceId,
          ...buyer({ seatIds: [fixtures.takenSeatId] }),
        },
        status: 409,
        error: /just reserved by another buyer/i,
      },
    ];

    for (const checkoutCase of checkoutCases) {
      const response = await postJson(request, "/api/tickets/checkout", checkoutCase.data);
      const body = await response.json();
      expect(response.status(), JSON.stringify(body)).toBe(checkoutCase.status);
      expect(String(body.error ?? "")).toMatch(checkoutCase.error);
      expect(body.url).toBeUndefined();
    }

    const classCases: { data: Record<string, unknown>; status: number; error: RegExp }[] = [
      {
        data: { tenant: "", classId: 0 },
        status: 400,
        error: /Valid tenant and classId are required/i,
      },
      {
        data: { tenant: "qa", classId: fixtures.fullClassId, studentName: "A", studentEmail: CLASS_PROBE_EMAIL },
        status: 400,
        error: /full name/i,
      },
      {
        data: {
          tenant: "qa",
          classId: fixtures.fullClassId,
          studentName: "Class Probe",
          studentEmail: "not-an-email",
        },
        status: 400,
        error: /valid email/i,
      },
      {
        data: {
          tenant: "missing-tenant",
          classId: fixtures.fullClassId,
          studentName: "Class Probe",
          studentEmail: CLASS_PROBE_EMAIL,
        },
        status: 404,
        error: /Organization not found/i,
      },
      {
        data: {
          tenant: "cytfred",
          classId: fixtures.fullClassId,
          studentName: "Class Probe",
          studentEmail: CLASS_PROBE_EMAIL,
        },
        status: 404,
        error: /Class not found|Organization not found/i,
      },
      {
        data: {
          tenant: "qa",
          classId: 999999999,
          studentName: "Class Probe",
          studentEmail: CLASS_PROBE_EMAIL,
        },
        status: 404,
        error: /Class not found/i,
      },
      {
        data: {
          tenant: "qa",
          classId: fixtures.fullClassId,
          studentName: "Class Probe",
          studentEmail: CLASS_PROBE_EMAIL,
        },
        status: 400,
        error: /currently full/i,
      },
    ];

    for (const classCase of classCases) {
      const response = await postJson(request, "/api/classes/checkout", classCase.data);
      const body = await response.json();
      expect(response.status(), JSON.stringify(body)).toBe(classCase.status);
      expect(String(body.error ?? "")).toMatch(classCase.error);
      expect(body.url).toBeUndefined();
      expect(body.enrolled).toBeUndefined();
    }

    expect(
      await countRows(
        `SELECT count(*)::text AS count
         FROM ticket_orders o
         INNER JOIN organizations org ON org.id = o.organization_id
         WHERE org.slug = 'qa' AND o.buyer_email = $1`,
        [CHECKOUT_PROBE_EMAIL]
      )
    ).toBe(ordersBefore);
    expect(
      await countRows(
        `SELECT count(*)::text AS count
         FROM people p
         INNER JOIN organizations o ON o.id = p.organization_id
         WHERE o.slug = 'qa' AND p.email = $1`,
        [CLASS_PROBE_EMAIL]
      )
    ).toBe(0);
  });

  test("lets staff open the box office without changing sales", async ({ page }) => {
    test.setTimeout(60_000);
    const fixtures = await loadTicketFixtures();
    await loginAsQaAdmin(page);
    await page.context().addCookies([
      {
        name: "active_production_id",
        value: String(fixtures.reservedProductionId),
        url: QA_ORIGIN,
      },
    ]);

    await page.goto(`${QA_ORIGIN}/box-office`, { waitUntil: "domcontentloaded" });
    await expect(page.getByText(/Box Office & General Admission Ticketing/i)).toBeVisible();
    await expect(page.getByRole("heading", { name: "QA Box Office Evening" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Friday Reserved" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "Casey Buyer" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Scan Ticket QR/i })).toBeVisible();
  });

  test("redirects anonymous visitors away from the staff box office", async ({ page }) => {
    await page.goto(`${QA_ORIGIN}/box-office`, { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByText(/Box Office & General Admission Ticketing/i)).toHaveCount(0);
  });

  test("verifies Stripe webhook signatures and replays a no-op event", async ({ request }) => {
    const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
    const missing = await request.post(`${QA_ORIGIN}/api/webhooks/stripe`, {
      data: JSON.stringify({ id: "evt_qa_missing_signature" }),
      headers: { "content-type": "application/json" },
    });
    const invalid = await request.post(`${QA_ORIGIN}/api/webhooks/stripe`, {
      data: JSON.stringify({ id: "evt_qa_bad_signature" }),
      headers: {
        "content-type": "application/json",
        "stripe-signature": "t=12345,v1=deadbeef",
      },
    });

    if (!secret) {
      expect(missing.status()).toBe(400);
      expect(await missing.json()).toMatchObject({ error: "Missing stripe-signature header." });
      expect(invalid.status()).toBe(401);
      expect(await invalid.json()).toMatchObject({ error: "Invalid Stripe signature." });
      return;
    }

    expect(missing.status()).toBe(400);
    expect(invalid.status()).toBe(400);
    expect((await invalid.json()).error).toMatch(/Invalid Stripe signature/i);

    const payload = JSON.stringify({
      id: "evt_qa_e2e_noop_replay",
      object: "event",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_qa_e2e_noop",
          object: "checkout.session",
          mode: "payment",
          payment_status: "paid",
          metadata: {},
        },
      },
    });
    const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret });
    const confirmedBefore = await countRows(
      `SELECT count(*)::text AS count
       FROM ticket_orders
       WHERE stripe_session_id = $1 AND status = 'paid'`,
      [CONFIRMED_SESSION]
    );

    const first = await request.post(`${QA_ORIGIN}/api/webhooks/stripe`, {
      data: payload,
      headers: {
        "content-type": "application/json",
        "stripe-signature": signature,
      },
    });
    const second = await request.post(`${QA_ORIGIN}/api/webhooks/stripe`, {
      data: payload,
      headers: {
        "content-type": "application/json",
        "stripe-signature": signature,
      },
    });
    const firstBody = await first.json();
    const replay = await second.json();

    expect(first.status(), JSON.stringify(firstBody)).toBe(200);
    expect(second.status(), JSON.stringify(replay)).toBe(200);
    expect(firstBody).toMatchObject({ received: true, skipped: "no_audition_metadata" });
    expect(replay).toMatchObject({ received: true, skipped: "no_audition_metadata" });
    expect(
      await countRows(
        `SELECT count(*)::text AS count
         FROM ticket_orders
         WHERE stripe_session_id = $1 AND status = 'paid'`,
        [CONFIRMED_SESSION]
      )
    ).toBe(confirmedBefore);
  });
});
