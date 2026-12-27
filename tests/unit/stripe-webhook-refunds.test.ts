import "./helpers/set-auth-secret.ts";
import { EventEmitter } from "node:events";
import https from "node:https";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import Stripe from "stripe";
import { NextRequest } from "next/server";
import { POST } from "../../app/api/webhooks/stripe/route.ts";
import { installDbCache } from "./helpers/db-cache-mock.ts";

const WEBHOOK_SECRET = "whsec_unit_test_secret_12345";

function installStripeRefundStub(response: {
  statusCode: number;
  payload: Record<string, unknown>;
}) {
  const original = https.request.bind(https);
  https.request = ((...args: unknown[]) => {
    const callback = args.find((arg) => typeof arg === "function") as
      | ((res: EventEmitter) => void)
      | undefined;
    const req = new EventEmitter() as EventEmitter & {
      setTimeout: (ms: number, cb?: () => void) => unknown;
      destroy: () => void;
      write: () => boolean;
      end: () => void;
    };
    req.setTimeout = () => req;
    req.destroy = () => {};
    req.write = () => true;
    req.end = () => {
      queueMicrotask(() => {
        const res = new EventEmitter() as EventEmitter & {
          statusCode: number;
          headers: Record<string, string>;
          setEncoding: () => void;
        };
        res.statusCode = response.statusCode;
        res.headers = {
          "content-type": "application/json",
          "request-id": "req_unit_refund",
        };
        res.setEncoding = () => {};
        callback?.(res);
        req.emit("response", res);
        queueMicrotask(() => {
          res.emit("data", Buffer.from(JSON.stringify(response.payload)));
          res.emit("end");
        });
      });
    };
    queueMicrotask(() => {
      const socket = new EventEmitter() as EventEmitter & {
        connecting: boolean;
      };
      socket.connecting = false;
      req.emit("socket", socket);
    });
    return req;
  }) as unknown as typeof https.request;

  return () => {
    https.request = original;
  };
}

function signedWebhookRequest(
  eventObj: Record<string, unknown>,
  secret = WEBHOOK_SECRET,
  extraHeaders: Record<string, string> = {}
) {
  const payload = JSON.stringify(eventObj);
  const sig = new Stripe("sk_test_unit").webhooks.generateTestHeaderString({
    payload,
    secret,
  });
  return new NextRequest("http://localhost:3001/api/webhooks/stripe", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "stripe-signature": sig,
      ...extraHeaders,
    },
    body: payload,
  });
}

const baseOrg = { id: 1, slug: "demo", name: "Demo Org", settings: null };
const baseProd = { id: 20, title: "Demo Show", location: "Main Stage" };
const basePerf = { id: 10, label: "Sat Evening", performanceDate: "2099-09-01" };
const conflictOrder = {
  id: 50,
  organizationId: 1,
  productionId: 20,
  performanceId: 10,
  buyerName: "Alex Buyer",
  buyerEmail: "alex@qa.test",
  quantity: 2,
  totalCents: 4000,
  status: "pending",
  promoCodeId: null,
  seatIds: [101, 101], // Triggers SeatConflictError inside fulfillTicketOrderPg
  stripeSessionId: "cs_test_conflict",
  stripePaymentIntentId: null,
};

const ticketMetadata = {
  type: "ticket_order",
  tenant: "demo",
  orderId: "50",
  productionId: "20",
  performanceId: "10",
};

describe("POST /api/webhooks/stripe — refund and validation branches", () => {
  const originalEnv = {
    DATABASE_URL: process.env.DATABASE_URL,
    DATA_BACKEND: process.env.DATA_BACKEND,
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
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
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("rejects missing signature, oversized content-length, missing webhook secret, and bad signature", async () => {
    const missingSig = await POST(
      new NextRequest("http://localhost:3001/api/webhooks/stripe", {
        method: "POST",
        body: "{}",
      })
    );
    assert.equal(missingSig.status, 400);

    const tooLarge = await POST(
      new NextRequest("http://localhost:3001/api/webhooks/stripe", {
        method: "POST",
        headers: {
          "stripe-signature": "t=1,v1=abc",
          "content-length": String(600 * 1024),
        },
        body: "{}",
      })
    );
    assert.equal(tooLarge.status, 400);

    delete process.env.STRIPE_WEBHOOK_SECRET;
    process.env.STRIPE_SECRET_KEY = "sk_test_unit";
    const missingSecret = await POST(
      new NextRequest("http://localhost:3001/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": "t=1,v1=abc" },
        body: "{}",
      })
    );
    assert.equal(missingSecret.status, 401);

    process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
    const badSig = await POST(
      new NextRequest("http://localhost:3001/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": "t=1,v1=invalid" },
        body: "{}",
      })
    );
    assert.equal(badSig.status, 400);
  });

  it("issueConflictAutoRefund skips refund when payment_intent is missing on checkout.session.completed", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_unit";
    process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
    restoreDb = installDbCache({
      organizations: [baseOrg],
      ticket_orders: [conflictOrder],
      productions: [baseProd],
      performances: [basePerf],
      seats: [
        { id: 101, section: "Orch", rowLabel: "A", seatNumber: "1", seatType: "standard" },
      ],
      tickets: [],
    });

    const req = signedWebhookRequest({
      id: "evt_conflict_no_pi",
      object: "event",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_test_conflict",
          object: "checkout.session",
          mode: "payment",
          payment_status: "paid",
          payment_intent: null,
          amount_total: 4000,
          metadata: ticketMetadata,
        },
      },
    });
    const res = await POST(req);
    assert.equal(res.status, 200);
    const json = (await res.json()) as {
      received: boolean;
      skipped?: string;
      refunded?: boolean;
      refundId?: string;
    };
    assert.equal(json.received, true);
    assert.equal(json.skipped, "ticket_seat_conflict");
    assert.equal(json.refunded, false);
    assert.equal(json.refundId, undefined);
  });

  it("issueConflictAutoRefund issues Stripe refund on payment_intent.succeeded seat conflict", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_unit";
    process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
    restoreStripe = installStripeRefundStub({
      statusCode: 200,
      payload: { id: "re_test_123", object: "refund", status: "succeeded" },
    });
    restoreDb = installDbCache({
      organizations: [baseOrg],
      ticket_orders: [conflictOrder],
      productions: [baseProd],
      performances: [basePerf],
      seats: [
        { id: 101, section: "Orch", rowLabel: "A", seatNumber: "1", seatType: "standard" },
      ],
      tickets: [],
    });

    const req = signedWebhookRequest({
      id: "evt_conflict_refund_ok",
      object: "event",
      type: "payment_intent.succeeded",
      data: {
        object: {
          id: "pi_conflict_ok",
          object: "payment_intent",
          amount: 4000,
          currency: "usd",
          metadata: ticketMetadata,
        },
      },
    });
    const res = await POST(req);
    assert.equal(res.status, 200);
    const json = (await res.json()) as {
      received: boolean;
      skipped?: string;
      refunded?: boolean;
      refundId?: string;
    };
    assert.equal(json.received, true);
    assert.equal(json.skipped, "ticket_seat_conflict");
    assert.equal(json.refunded, true);
    assert.equal(json.refundId, "re_test_123");
  });

  it("issueConflictAutoRefund catches Stripe refund failure and returns refunded: false", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_unit";
    process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
    restoreStripe = installStripeRefundStub({
      statusCode: 400,
      payload: {
        error: {
          type: "invalid_request_error",
          message: "Refund failed",
        },
      },
    });
    restoreDb = installDbCache({
      organizations: [baseOrg],
      ticket_orders: [conflictOrder],
      productions: [baseProd],
      performances: [basePerf],
      seats: [
        { id: 101, section: "Orch", rowLabel: "A", seatNumber: "1", seatType: "standard" },
      ],
      tickets: [],
    });

    const req = signedWebhookRequest({
      id: "evt_conflict_refund_fail",
      object: "event",
      type: "payment_intent.succeeded",
      data: {
        object: {
          id: "pi_conflict_fail",
          object: "payment_intent",
          amount: 4000,
          currency: "usd",
          metadata: ticketMetadata,
        },
      },
    });
    const res = await POST(req);
    assert.equal(res.status, 200);
    const json = (await res.json()) as {
      received: boolean;
      skipped?: string;
      refunded?: boolean;
      refundId?: string;
    };
    assert.equal(json.received, true);
    assert.equal(json.skipped, "ticket_seat_conflict");
    assert.equal(json.refunded, false);
    assert.equal(json.refundId, undefined);
  });

  it("handles non-ticket payment_intent, postgres disabled, and amount mismatch", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_unit";
    process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;

    const nonTicket = await POST(
      signedWebhookRequest({
        id: "evt_non_ticket",
        object: "event",
        type: "payment_intent.succeeded",
        data: {
          object: {
            id: "pi_other",
            object: "payment_intent",
            amount: 1000,
            metadata: {},
          },
        },
      })
    );
    assert.equal(nonTicket.status, 200);
    assert.equal(
      ((await nonTicket.json()) as { skipped?: string }).skipped,
      "non_ticket_payment_intent"
    );

    delete process.env.DATABASE_URL;
    const noDb = await POST(
      signedWebhookRequest({
        id: "evt_no_db",
        object: "event",
        type: "payment_intent.succeeded",
        data: {
          object: {
            id: "pi_nodb",
            object: "payment_intent",
            amount: 4000,
            metadata: ticketMetadata,
          },
        },
      })
    );
    assert.equal(noDb.status, 500);

    restoreDb = installDbCache({
      organizations: [baseOrg],
      ticket_orders: [{ ...conflictOrder, seatIds: [] }],
      productions: [baseProd],
      performances: [basePerf],
    });
    const mismatch = await POST(
      signedWebhookRequest({
        id: "evt_mismatch",
        object: "event",
        type: "payment_intent.succeeded",
        data: {
          object: {
            id: "pi_mismatch",
            object: "payment_intent",
            amount: 100, // Mismatches totalCents: 4000
            metadata: ticketMetadata,
          },
        },
      })
    );
    assert.equal(mismatch.status, 200);
    assert.equal(
      ((await mismatch.json()) as { skipped?: string }).skipped,
      "ticket_payment_mismatch"
    );
  });
});
