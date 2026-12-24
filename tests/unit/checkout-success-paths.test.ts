import "./helpers/set-auth-secret.ts";
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { POST as postApplePayIntent } from "../../app/api/tickets/apple-pay-intent/route.ts";
import { POST as postProductionCheckout } from "../../app/api/checkout/route.ts";
import { installDbCache } from "./helpers/db-cache-mock.ts";
import { sessionCookie, withRequestContext } from "./helpers/request-context.ts";
import { installStripeHttpStub } from "./helpers/stripe-stub.ts";

const SECRET = "test-secret-key-at-least-32-chars-long!!";

describe("Apple Pay and checkout success paths", () => {
  const original = {
    DATABASE_URL: process.env.DATABASE_URL,
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    SANDBOX_PASSWORD: process.env.SANDBOX_PASSWORD,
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

  it("creates an Apple Pay payment intent for a valid general-admission order", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_unit";
    restoreStripe = installStripeHttpStub();
    restoreDb = installDbCache({
      organizations: [{ id: 1, slug: "demo", name: "Demo" }],
      performances: [
        {
          id: 10,
          organizationId: 1,
          productionId: 4,
          salesOpen: true,
          ticketPrice: 20,
          totalInventory: 50,
          ticketsSold: 2,
          label: "Friday",
        },
      ],
      productions: [
        {
          id: 4,
          organizationId: 1,
          title: "Demo Show",
          venueId: null,
          ticketPriceStandard: 20,
          location: "Main",
        },
      ],
      ticket_orders: [{ id: 88 }],
    });

    restoreDb();
    restoreDb = installDbCache({ organizations: [{ id: 1, slug: "demo" }], performances: [] });
    const notFound = await postApplePayIntent(
      new NextRequest("http://localhost:3001/api/tickets/apple-pay-intent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tenant: "demo",
          performanceId: 10,
          quantity: 1,
          buyerName: "Pat Buyer",
          buyerEmail: "pat@example.com",
        }),
      })
    );
    assert.equal(notFound.status, 404);

    restoreDb();
    restoreDb = installDbCache({
      organizations: [{ id: 1, slug: "demo", name: "Demo" }],
      performances: [
        {
          id: 10,
          organizationId: 1,
          productionId: 4,
          salesOpen: true,
          ticketPrice: 20,
          totalInventory: 50,
          ticketsSold: 2,
          label: "Friday",
        },
      ],
      productions: [
        {
          id: 4,
          organizationId: 1,
          title: "Demo Show",
          venueId: null,
          ticketPriceStandard: 20,
          location: "Main",
        },
      ],
      ticket_orders: [{ id: 88 }],
    });

    const ok = await postApplePayIntent(
      new NextRequest("http://localhost:3001/api/tickets/apple-pay-intent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tenant: "demo",
          performanceId: 10,
          quantity: 2,
          buyerName: "Pat Buyer",
          buyerEmail: "pat@example.com",
          donationCents: 500,
        }),
      })
    );
    assert.equal(ok.status, 200);
    const body = (await ok.json()) as { clientSecret: string; orderId: number; totalCents: number };
    assert.equal(body.clientSecret, "pi_test_secret");
    assert.equal(body.orderId, 88);
    assert.equal(body.totalCents, 4500);
  });

  it("starts sandbox and production checkout sessions", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_unit";
    process.env.SANDBOX_PASSWORD = "sandbox-pass";
    process.env.NEXTAUTH_SECRET = SECRET;
    process.env.AUTH_SECRET = SECRET;
    restoreStripe = installStripeHttpStub();

    const sandbox = await postProductionCheckout(
      new NextRequest("http://localhost:3001/api/checkout", {
        method: "POST",
        headers: {
          cookie: "sandbox_access=sandbox-pass",
          "content-type": "application/json",
          origin: "http://localhost:3001",
        },
        body: JSON.stringify({ sandbox: true }),
      })
    );
    assert.equal(sandbox.status, 200);
    assert.equal(((await sandbox.json()) as { url: string }).url, "https://checkout.stripe.test/session");

    restoreDb = installDbCache({
      organizations: [{ id: 1, slug: "demo", name: "Demo" }],
      people: [
        {
          id: 3,
          organizationId: 1,
          email: "parent@example.com",
          roles: ["Parent/Guardian"],
          fullName: "Parent",
          baserowId: 30,
        },
      ],
      productions: [
        {
          id: 4,
          organizationId: 1,
          baserowId: null,
          title: "Demo Show",
          productionFee: 150,
        },
      ],
      auditions: [
        {
          id: 7,
          organizationId: 1,
          productionId: 4,
          performerId: 3,
          paidFees: false,
        },
      ],
    });
    const token = await sessionCookie({ email: "parent@example.com", role: "Parent/Guardian" });
    const paid = await withRequestContext(
      { headers: { host: "localhost:3001" }, cookies: { "authjs.session-token": token } },
      () =>
        postProductionCheckout(
          new NextRequest("http://localhost:3001/api/checkout", {
            method: "POST",
            headers: {
              cookie: `authjs.session-token=${token}`,
              "content-type": "application/json",
              origin: "http://localhost:3001",
            },
            body: JSON.stringify({
              tenant: "demo",
              auditionId: 7,
              productionId: 4,
              returnPath: "/family",
            }),
          })
        )
    );
    assert.equal(paid.status, 200);
    assert.equal(((await paid.json()) as { url: string }).url, "https://checkout.stripe.test/session");
  });
});
