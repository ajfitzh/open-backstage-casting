import "./helpers/set-auth-secret.ts";
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { POST } from "../../app/api/tickets/checkout/route.ts";
import { installDbCache } from "./helpers/db-cache-mock.ts";
import { installStripeHttpStub } from "./helpers/stripe-stub.ts";

function makeReq(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest("http://localhost:3001/api/tickets/checkout", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      host: "demo.example.com",
      "x-forwarded-proto": "https",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const baseOrg = { id: 1, slug: "demo", name: "Demo Org", settings: null };
const basePerf = {
  id: 10,
  organizationId: 1,
  productionId: 4,
  salesOpen: true,
  ticketPrice: 25,
  totalInventory: 50,
  ticketsSold: 2,
  label: "Friday Evening",
  performanceDate: "2099-09-01",
};
const baseProd = {
  id: 4,
  organizationId: 1,
  title: "Demo Show",
  venueId: null as number | null,
  ticketPriceStandard: 25,
  location: "Main Stage",
};

describe("POST /api/tickets/checkout", () => {
  const original = {
    DATABASE_URL: process.env.DATABASE_URL,
    DATA_BACKEND: process.env.DATA_BACKEND,
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    DEMO_MODE: process.env.DEMO_MODE,
    ENABLE_TEST_SCENARIOS: process.env.ENABLE_TEST_SCENARIOS,
    TEST_SCENARIOS_TOKEN: process.env.TEST_SCENARIOS_TOKEN,
    VERCEL_ENV: process.env.VERCEL_ENV,
  };
  let restoreDb: (() => void) | undefined;
  let restoreStripe: (() => void) | undefined;

  afterEach(() => {
    restoreDb?.();
    restoreStripe?.();
    restoreDb = undefined;
    restoreStripe = undefined;
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("blocks live Stripe payments in demo mode", async () => {
    process.env.DEMO_MODE = "true";
    process.env.ENABLE_TEST_SCENARIOS = "true";
    process.env.TEST_SCENARIOS_TOKEN = "unit-token";
    process.env.VERCEL_ENV = "preview";
    process.env.STRIPE_SECRET_KEY = "sk_" + "live_unit_dummy";

    const res = await POST(makeReq({ tenant: "demo", performanceId: 10 }));
    assert.equal(res.status, 409);
    const json = (await res.json()) as { simulated?: boolean };
    assert.equal(json.simulated, true);
  });

  it("returns 503 when PostgreSQL is disabled", async () => {
    delete process.env.DEMO_MODE;
    delete process.env.DATABASE_URL;
    const res = await POST(makeReq({ tenant: "demo", performanceId: 10 }));
    assert.equal(res.status, 503);
  });

  it("rejects oversized content-length, oversized body, invalid JSON, and non-object JSON", async () => {
    restoreDb = installDbCache({});
    const tooLargeHeader = await POST(
      makeReq({ tenant: "demo" }, { "content-length": String(70_000) })
    );
    assert.equal(tooLargeHeader.status, 400);

    const tooLargeBody = await POST(makeReq("x".repeat(70_000)));
    assert.equal(tooLargeBody.status, 400);

    const badJson = await POST(makeReq("{not-json"));
    assert.equal(badJson.status, 400);

    const arrayJson = await POST(makeReq("[]"));
    assert.equal(arrayJson.status, 400);
  });

  it("validates tenant, performanceId, missing performance, and order rules", async () => {
    restoreDb = installDbCache({ organizations: [baseOrg], performances: [] });

    const missingTenant = await POST(makeReq({ tenant: "", performanceId: 10 }));
    assert.equal(missingTenant.status, 400);

    const badPerfId = await POST(makeReq({ tenant: "demo", performanceId: 0 }));
    assert.equal(badPerfId.status, 400);

    const notFound = await POST(
      makeReq({ tenant: "demo", performanceId: 10, quantity: 1 })
    );
    assert.equal(notFound.status, 404);

    restoreDb();
    restoreDb = installDbCache({
      organizations: [baseOrg],
      performances: [{ ...basePerf, salesOpen: false }],
      productions: [baseProd],
    });
    const closed = await POST(
      makeReq({
        tenant: "demo",
        performanceId: 10,
        quantity: 2,
        buyerName: "Alex Buyer",
        buyerEmail: "alex@qa.test",
      })
    );
    assert.equal(closed.status, 400);
  });

  it("handles reserved seating conflicts, count mismatches, and valid seat selection", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_unit";
    restoreStripe = installStripeHttpStub();

    const venueProd = { ...baseProd, venueId: 9 };
    const seats = [
      { id: 101, organizationId: 1, venueId: 9, section: "Orch", rowLabel: "A", seatNumber: "1", seatType: "standard", status: "available" },
      { id: 102, organizationId: 1, venueId: 9, section: "Orch", rowLabel: "A", seatNumber: "2", seatType: "standard", status: "available" },
    ];

    // Seat conflict (101 already sold)
    restoreDb = installDbCache({
      organizations: [baseOrg],
      performances: [basePerf],
      productions: [venueProd],
      venues: [{ id: 9, organizationId: 1, name: "Main Hall" }],
      seats,
      tickets: [{ seatId: 101, status: "valid" }],
      ticket_orders: [],
    });
    const conflict = await POST(
      makeReq({
        tenant: "demo",
        performanceId: 10,
        quantity: 1,
        seatIds: [101],
        buyerName: "Alex Buyer",
        buyerEmail: "alex@qa.test",
      })
    );
    assert.equal(conflict.status, 409);
    const conflictJson = (await conflict.json()) as { conflictSeatIds?: number[] };
    assert.deepEqual(conflictJson.conflictSeatIds, [101]);
    restoreDb();

    // Seat count mismatch
    restoreDb = installDbCache({
      organizations: [baseOrg],
      performances: [basePerf],
      productions: [venueProd],
      venues: [{ id: 9, organizationId: 1, name: "Main Hall" }],
      seats,
      tickets: [],
      ticket_orders: [],
    });
    const mismatch = await POST(
      makeReq({
        tenant: "demo",
        performanceId: 10,
        quantity: 2,
        seatIds: [101],
        buyerName: "Alex Buyer",
        buyerEmail: "alex@qa.test",
      })
    );
    assert.equal(mismatch.status, 400);

    // Valid reserved seats -> 200 Stripe checkout session
    restoreDb();
    restoreDb = installDbCache({
      organizations: [baseOrg],
      performances: [basePerf],
      productions: [venueProd],
      venues: [{ id: 9, organizationId: 1, name: "Main Hall" }],
      seats,
      tickets: [],
      ticket_orders: () => [{ id: 77 }],
    });
    const ok = await POST(
      makeReq({
        tenant: "demo",
        performanceId: 10,
        quantity: 2,
        seatIds: [101, 102],
        buyerName: "Alex Buyer",
        buyerEmail: "alex@qa.test",
        referredByPersonId: 12,
      })
    );
    assert.equal(ok.status, 200);
    const okJson = (await ok.json()) as { url: string; sessionId: string; orderId: number };
    assert.equal(okJson.url, "https://checkout.stripe.test/session");
    assert.equal(okJson.sessionId, "cs_test_123");
    assert.equal(okJson.orderId, 77);
  });

  it("handles invalid promo, 100% comp promo, partial discount promo, and donation bounds", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_unit";
    restoreStripe = installStripeHttpStub();

    // Unknown promo -> 400
    restoreDb = installDbCache({
      organizations: [baseOrg],
      performances: [basePerf],
      productions: [baseProd],
      promo_codes: [],
    });
    const badPromo = await POST(
      makeReq({
        tenant: "demo",
        performanceId: 10,
        quantity: 2,
        buyerName: "Alex Buyer",
        buyerEmail: "alex@qa.test",
        promoCode: "MISSING",
      })
    );
    assert.equal(badPromo.status, 400);
    restoreDb();

    // 100% comp promo with no donation -> immediate compOrder
    restoreDb = installDbCache({
      organizations: [baseOrg],
      performances: [basePerf],
      productions: [baseProd],
      promo_codes: [
        {
          id: 5,
          organizationId: 1,
          code: "FREE100",
          discountType: "comp",
          discountValue: 100,
          active: true,
          maxUses: 10,
          currentUses: 0,
          expiresAt: null,
        },
      ],
      ticket_orders: [{ id: 88 }],
      tickets: [],
    });
    const comp = await POST(
      makeReq({
        tenant: "demo",
        performanceId: 10,
        quantity: 2,
        buyerName: "Alex Buyer",
        buyerEmail: "alex@qa.test",
        promoCode: "free100",
      })
    );
    assert.equal(comp.status, 200);
    const compJson = (await comp.json()) as { compOrder?: boolean; code?: string; orderId?: number };
    assert.equal(compJson.compOrder, true);
    assert.equal(compJson.code, "FREE100");
    assert.equal(compJson.orderId, 88);
    restoreDb();

    // Invalid donation bounds -> 400
    restoreDb = installDbCache({
      organizations: [baseOrg],
      performances: [basePerf],
      productions: [baseProd],
    });
    const badDonation = await POST(
      makeReq({
        tenant: "demo",
        performanceId: 10,
        quantity: 1,
        buyerName: "Alex Buyer",
        buyerEmail: "alex@qa.test",
        donationCents: -50,
      })
    );
    assert.equal(badDonation.status, 400);
    restoreDb();

    // Partial discount promo + valid donation add-on -> 200
    restoreDb = installDbCache({
      organizations: [baseOrg],
      performances: [{ ...basePerf, performanceDate: "" }],
      productions: [{ ...baseProd, location: "" }],
      promo_codes: [
        {
          id: 6,
          organizationId: 1,
          code: "SAVE20",
          discountType: "percent",
          discountValue: 20,
          active: true,
          maxUses: 20,
          currentUses: 1,
          expiresAt: null,
        },
      ],
      ticket_orders: [{ id: 91 }],
    });
    const okDonation = await POST(
      makeReq({
        tenant: "demo",
        performanceId: 10,
        quantity: 2,
        buyerName: "Alex Buyer",
        buyerEmail: "alex@qa.test",
        promoCode: "SAVE20",
        donationCents: 1500,
        donationIsAnonymous: true,
        donationMessage: "Break a leg!",
      })
    );
    assert.equal(okDonation.status, 200);
    const okDonationJson = (await okDonation.json()) as { orderId?: number };
    assert.equal(okDonationJson.orderId, 91);
  });

  it("maps unexpected thrown errors and seat conflicts in catch block", async () => {
    restoreDb = installDbCache(
      {
        organizations: [baseOrg],
        performances: [basePerf],
        productions: [baseProd],
      },
      {
        insert: () => {
          throw new Error("DB down");
        },
      }
    );
    const res = await POST(
      makeReq({
        tenant: "demo",
        performanceId: 10,
        quantity: 1,
        buyerName: "Alex Buyer",
        buyerEmail: "alex@qa.test",
      })
    );
    assert.equal(res.status, 500);
  });
});
