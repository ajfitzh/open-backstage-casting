import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  attachStripeSessionToOrderPg,
  createPendingTicketOrderPg,
  fulfillTicketOrderPg,
  getTicketOrderBySessionIdPg,
  markTicketOrderEmailSentPg,
  scanTicketAtDoorPg,
} from "../../app/lib/db/tickets-repo";
import { installDbCache } from "./helpers/db-cache-mock";

const originalDatabaseUrl = process.env.DATABASE_URL;
const originalDataBackend = process.env.DATA_BACKEND;
let restoreCache: (() => void) | null = null;

afterEach(() => {
  if (restoreCache) {
    restoreCache();
    restoreCache = null;
  }
  if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalDatabaseUrl;
  if (originalDataBackend === undefined) delete process.env.DATA_BACKEND;
  else process.env.DATA_BACKEND = originalDataBackend;
});

const baseOrg = { id: 1, slug: "demo-org", name: "Demo Org", settings: null };
const baseProd = { id: 20, title: "Hamilton", location: "Main Stage" };
const basePerf = { id: 10, label: "Sat Evening", performanceDate: "2099-09-01" };
const baseOrder = {
  id: 50,
  organizationId: 1,
  productionId: 20,
  performanceId: 10,
  buyerName: "Alex Buyer",
  buyerEmail: "alex@example.com",
  quantity: 2,
  totalCents: 4000,
  status: "pending",
  promoCodeId: null,
  seatIds: [] as number[],
  stripeSessionId: "cs_test_123",
  stripePaymentIntentId: "pi_123",
};

test("createPendingTicketOrderPg, attachStripeSessionToOrderPg, markTicketOrderEmailSentPg", async () => {
  restoreCache = installDbCache({
    people: [{ id: 7, baserowId: 70, organizationId: 1 }],
    ticket_orders: [baseOrder],
  });
  const created = await createPendingTicketOrderPg({
    organizationId: 1,
    productionId: 20,
    performanceId: 10,
    referredByExternalPersonId: 70,
    buyerName: "Alex Buyer",
    buyerEmail: "alex@example.com",
    quantity: 2,
    unitPriceCents: 2000,
    totalCents: 4000,
    promoCodeId: 3,
    seatIds: [1, 2],
  });
  assert.equal(created.id, 50);
  await attachStripeSessionToOrderPg(50, "cs_test_123");
  await markTicketOrderEmailSentPg(50);
});

test("fulfillTicketOrderPg: error branches, claim success, and alreadyFulfilled", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await fulfillTicketOrderPg("missing", 50)).success, false);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], ticket_orders: [] });
  assert.equal((await fulfillTicketOrderPg("demo-org", 50)).success, false);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    ticket_orders: [baseOrder],
    productions: [baseProd],
    performances: [basePerf],
    tickets: [{ id: 1, code: "T1" }, { id: 2, code: "T2" }],
  });
  assert.equal((await fulfillTicketOrderPg("demo-org", 50, "pi_1", { productionId: 999 })).success, false);
  assert.equal((await fulfillTicketOrderPg("demo-org", 50, "pi_1", { performanceId: 999 })).success, false);
  assert.equal((await fulfillTicketOrderPg("demo-org", 50, "pi_1", { paidAmountCents: 100 })).success, false);

  const ok = await fulfillTicketOrderPg("demo-org", 50, "pi_1", {
    productionId: 20,
    performanceId: 10,
    paidAmountCents: 4000,
  });
  assert.equal(ok.success, true);
  if (ok.success) {
    assert.equal(ok.alreadyFulfilled, false);
    assert.equal(ok.tickets.length, 2);
  }
});

test("getTicketOrderBySessionIdPg: missing org, missing order, and found", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal(await getTicketOrderBySessionIdPg("missing", "cs_1"), null);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], ticket_orders: [] });
  assert.equal(await getTicketOrderBySessionIdPg("demo-org", "cs_1"), null);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    ticket_orders: [baseOrder],
    productions: [baseProd],
    performances: [basePerf],
    tickets: [{ id: 1, code: "T1" }],
  });
  const found = await getTicketOrderBySessionIdPg("demo-org", "cs_test_123");
  assert.ok(found);
  assert.equal(found.productionTitle, "Hamilton");
  assert.equal(found.tickets.length, 1);
});

test("scanTicketAtDoorPg: invalid, empty, wrong_performance, void, already_scanned, admitted", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await scanTicketAtDoorPg("missing", "CODE", "usher")).outcome, "invalid");
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], tickets: [] });
  assert.equal((await scanTicketAtDoorPg("demo-org", "   ", "usher")).outcome, "invalid");
  assert.equal((await scanTicketAtDoorPg("demo-org", "NOPE", "usher")).outcome, "invalid");
  restoreCache();

  const baseTicket = {
    id: 1,
    code: "T-001",
    qrCodeValue: "openbackstage://demo-org/ticket/T-001",
    holderName: "Pat",
    performanceId: 10,
    productionId: 20,
    status: "valid",
    checkedInAt: null as Date | null,
  };

  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    performances: [basePerf],
    tickets: [baseTicket],
  });
  assert.equal((await scanTicketAtDoorPg("demo-org", "T-001", "usher", 99)).outcome, "wrong_performance");
  assert.equal((await scanTicketAtDoorPg("demo-org", "T-001", "usher", 10)).outcome, "admitted");
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    performances: [basePerf],
    tickets: [{ ...baseTicket, status: "void" }],
  });
  assert.equal((await scanTicketAtDoorPg("demo-org", "T-001", "usher")).outcome, "invalid");
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    performances: [basePerf],
    tickets: [{ ...baseTicket, status: "checked_in", checkedInAt: new Date("2026-06-01T18:00:00Z") }],
  });
  assert.equal((await scanTicketAtDoorPg("demo-org", "T-001", "usher")).outcome, "already_scanned");
});

test("createPendingTicketOrderPg: defaults when optional fields omitted or referrer missing", async () => {
  restoreCache = installDbCache({
    people: [],
    ticket_orders: [{ ...baseOrder, id: 51, seatIds: [], promoCodeId: null }],
  });
  const created = await createPendingTicketOrderPg({
    organizationId: 1,
    productionId: 20,
    performanceId: 10,
    referredByExternalPersonId: 999,
    buyerName: "Sam Buyer",
    buyerEmail: "sam@example.com",
    quantity: 1,
    unitPriceCents: 2000,
    totalCents: 2000,
  });
  assert.equal(created.id, 51);
});

test("fulfillTicketOrderPg: alreadyFulfilled, promo redemption, reserved seats, seat conflicts, and fallbacks", async () => {
  // alreadyFulfilled: tx.update(...).returning() returns []
  let orderQueryCount = 0;
  restoreCache = installDbCache({
    organizations: [baseOrg],
    ticket_orders: () => {
      orderQueryCount += 1;
      // 1st call is select order; 2nd call is atomic pending->paid update returning []
      return orderQueryCount === 1 ? [{ ...baseOrder, status: "paid" }] : [];
    },
    productions: [],
    performances: [],
    tickets: [{ id: 1, code: "T1" }],
  });
  const already = await fulfillTicketOrderPg("demo-org", 50, null);
  assert.equal(already.success, true);
  if (already.success) {
    assert.equal(already.alreadyFulfilled, true);
    assert.equal(already.productionTitle, "Production");
    assert.equal(already.productionLocation, "Demo Org");
    assert.equal(already.performanceLabel, "General Admission");
    assert.equal(already.performanceDate, "");
  }
  restoreCache();

  // Single-ticket order with promo redemption and reserved seats (no conflict)
  restoreCache = installDbCache({
    organizations: [baseOrg],
    ticket_orders: [
      {
        ...baseOrder,
        quantity: 1,
        promoCodeId: 3,
        seatIds: [101],
        stripePaymentIntentId: null,
      },
    ],
    promo_codes: [{ id: 3, organizationId: 1, code: "SAVE5", currentUses: 0, maxUses: 10 }],
    productions: [baseProd],
    performances: [basePerf],
    seats: [{ id: 101, section: "Orchestra", rowLabel: "A", seatNumber: "1", seatType: "standard" }],
    tickets: [],
  });
  const seated = await fulfillTicketOrderPg("demo-org", 50, "pi_new");
  assert.equal(seated.success, true);
  if (seated.success) {
    assert.equal(seated.alreadyFulfilled, false);
  }
  restoreCache();

  // Duplicate seatIds inside the same order -> SeatConflictError caught
  restoreCache = installDbCache({
    organizations: [baseOrg],
    ticket_orders: [{ ...baseOrder, quantity: 2, seatIds: [101, 101] }],
    productions: [baseProd],
    performances: [basePerf],
    seats: [{ id: 101, section: "Orchestra", rowLabel: "A", seatNumber: "1", seatType: "standard" }],
    tickets: [],
  });
  const dupSeat = await fulfillTicketOrderPg("demo-org", 50, "pi_dup");
  assert.equal(dupSeat.success, false);
  if (!dupSeat.success) {
    assert.equal(dupSeat.conflict, "seat");
  }
  restoreCache();

  // Existing active ticket occupying requested seat -> SeatConflictError caught
  restoreCache = installDbCache({
    organizations: [baseOrg],
    ticket_orders: [{ ...baseOrder, quantity: 1, seatIds: [101] }],
    productions: [baseProd],
    performances: [basePerf],
    seats: [{ id: 101, section: "Orchestra", rowLabel: "A", seatNumber: "1", seatType: "standard" }],
    tickets: [{ id: 99, seatId: 101, status: "valid" }],
  });
  const takenSeat = await fulfillTicketOrderPg("demo-org", 50, "pi_taken");
  assert.equal(takenSeat.success, false);
  if (!takenSeat.success) {
    assert.equal(takenSeat.conflict, "seat");
  }
});

test("getTicketOrderBySessionIdPg: fallback labels when prod/perf missing", async () => {
  restoreCache = installDbCache({
    organizations: [baseOrg],
    ticket_orders: [baseOrder],
    productions: [],
    performances: [],
    tickets: [],
  });
  const found = await getTicketOrderBySessionIdPg("demo-org", "cs_test_123");
  assert.ok(found);
  assert.equal(found.productionTitle, "Production");
  assert.equal(found.productionLocation, "Demo Org");
  assert.equal(found.performanceLabel, "General Admission");
  assert.equal(found.performanceDate, "");
  assert.equal(found.tickets.length, 0);
});

