import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  cancelTicketOrderPg,
  createPromoCodePg,
  getOrderForResendPg,
  listPromoCodesPg,
  sellDoorTicketsPg,
  togglePromoCodePg,
  updateAssignmentCastTrackPg,
  validatePromoCodePg,
} from "../../app/lib/db/phase2-repo";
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
const basePerf = {
  id: 10,
  baserowId: 100,
  organizationId: 1,
  productionId: 20,
  label: "Opening Night",
  performanceDate: "2099-08-01",
  ticketPrice: 20,
  totalInventory: 10,
  ticketsSold: 2,
};

test("sellDoorTicketsPg: error branches and cash/comp success", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await sellDoorTicketsPg("missing", 100, { buyerName: "A", quantity: 1, paymentMethod: "cash" })).success, false);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], performances: [] });
  assert.equal((await sellDoorTicketsPg("demo-org", 100, { buyerName: "A", quantity: 1, paymentMethod: "cash" })).success, false);
  restoreCache();

  // Sold out / insufficient inventory
  restoreCache = installDbCache({ organizations: [baseOrg], performances: [{ ...basePerf, ticketsSold: 9 }] });
  const soldOut = await sellDoorTicketsPg("demo-org", 100, { buyerName: "A", quantity: 3, paymentMethod: "cash" });
  assert.equal(soldOut.success, false);
  restoreCache();

  // Duplicate seatIds conflict
  restoreCache = installDbCache({ organizations: [baseOrg], performances: [basePerf] });
  const dupSeat = await sellDoorTicketsPg("demo-org", 100, {
    buyerName: "A",
    quantity: 2,
    paymentMethod: "cash",
    seatIds: [5, 5],
  });
  assert.equal(dupSeat.success, false);
  restoreCache();

  // Cash success without seats
  restoreCache = installDbCache({
    organizations: [baseOrg],
    performances: [basePerf],
    ticket_orders: [{ id: 77 }],
    tickets: [{ id: 1, code: "T-001" }, { id: 2, code: "T-002" }],
  });
  const okCash = await sellDoorTicketsPg("demo-org", 100, {
    buyerName: "Walkup Buyer",
    quantity: 2,
    paymentMethod: "cash",
  });
  assert.equal(okCash.success, true);
  if (okCash.success) {
    assert.equal(okCash.totalCents, 4000);
    assert.equal(okCash.tickets.length, 2);
  }

  // Comp success
  const okComp = await sellDoorTicketsPg("demo-org", 100, {
    buyerName: "VIP Guest",
    quantity: 1,
    paymentMethod: "comp",
  });
  assert.equal(okComp.success, true);
  if (okComp.success) {
    assert.equal(okComp.totalCents, 0);
  }
});

test("cancelTicketOrderPg and getOrderForResendPg: error and success branches", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await cancelTicketOrderPg("missing", 1)).success, false);
  assert.equal(await getOrderForResendPg("missing", 1), null);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], ticket_orders: [] });
  assert.equal((await cancelTicketOrderPg("demo-org", 1)).success, false);
  assert.equal(await getOrderForResendPg("demo-org", 1), null);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    ticket_orders: [{ id: 1, status: "refunded", quantity: 2, performanceId: 10 }],
  });
  assert.equal((await cancelTicketOrderPg("demo-org", 1)).success, false);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    ticket_orders: [{ id: 1, status: "canceled", quantity: 2, performanceId: 10 }],
  });
  assert.equal((await cancelTicketOrderPg("demo-org", 1)).success, false);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    ticket_orders: [
      { id: 1, status: "paid", quantity: 2, performanceId: 10, productionId: 20, buyerName: "Pat", buyerEmail: "pat@e.com" },
    ],
    performances: [basePerf],
    productions: [{ id: 20, title: "Wicked" }],
    tickets: [
      { code: "ABC", status: "valid" },
      { code: "OLD", status: "void" },
    ],
  });
  const canceled = await cancelTicketOrderPg("demo-org", 1);
  assert.equal(canceled.success, true);
  if (canceled.success) assert.equal(canceled.restoredSeats, 2);

  const resend = await getOrderForResendPg("demo-org", 1);
  assert.ok(resend);
  assert.deepEqual(resend.codes, ["ABC"]);
  restoreCache();

  // Fallback labels when performance, production, and tickets are missing
  restoreCache = installDbCache({
    organizations: [baseOrg],
    ticket_orders: [
      { id: 2, status: "paid", quantity: 1, performanceId: 99, productionId: 88, buyerName: "Sam", buyerEmail: "sam@e.com" },
    ],
    performances: [],
    productions: [],
    tickets: [],
  });
  const resendFallback = await getOrderForResendPg("demo-org", 2);
  assert.ok(resendFallback);
  assert.equal(resendFallback.productionTitle, "Production");
  assert.equal(resendFallback.performanceLabel, "Performance");
  assert.equal(resendFallback.performanceDate, "");
  assert.deepEqual(resendFallback.codes, []);
});

test("promo code CRUD and validation", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.deepEqual(await listPromoCodesPg("missing"), []);
  assert.equal((await createPromoCodePg("missing", { code: "SAVE", discountType: "percent", discountValue: 10 })).success, false);
  assert.equal((await togglePromoCodePg("missing", 1, false)).success, false);
  assert.equal((await validatePromoCodePg("missing", "SAVE", 2000, 2)).ok, false);
  restoreCache();

  const promoRow = {
    id: 9,
    code: "SAVE10",
    discountType: "percent",
    discountValue: 10,
    maxUses: 100,
    currentUses: 1,
    active: true,
    expiresAt: null,
  };
  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [{ id: 20, baserowId: 200, organizationId: 1 }],
    promo_codes: [promoRow],
  });

  const list = await listPromoCodesPg("demo-org", 200);
  assert.equal(list.length, 1);
  assert.equal(list[0].code, "SAVE10");

  assert.equal((await createPromoCodePg("demo-org", { code: "AB", discountType: "percent", discountValue: 10 })).success, false);
  const created = await createPromoCodePg("demo-org", { productionId: 200, code: "save10", discountType: "percent", discountValue: 10, maxUses: 50 });
  assert.equal(created.success, true);

  assert.equal((await togglePromoCodePg("demo-org", 9, false)).success, true);
  assert.equal((await validatePromoCodePg("demo-org", "  ", 2000, 2)).ok, false);

  const valid = await validatePromoCodePg("demo-org", "save10", 2000, 2);
  assert.equal(valid.ok, true);
  restoreCache();

  // Not found promo
  restoreCache = installDbCache({ organizations: [baseOrg], promo_codes: [] });
  assert.equal((await validatePromoCodePg("demo-org", "NOPE", 2000, 2)).ok, false);
});

test("updateAssignmentCastTrackPg: errors and success", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await updateAssignmentCastTrackPg("missing", 1, "Cast A")).success, false);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], assignments: [] });
  assert.equal((await updateAssignmentCastTrackPg("demo-org", 1, "Cast A")).success, false);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    assignments: [{ id: 5, baserowId: 50, organizationId: 1, castTrack: "All" }],
  });
  const ok = await updateAssignmentCastTrackPg("demo-org", 50, "Cast B");
  assert.equal(ok.success, true);
  if (ok.success) assert.equal(ok.castTrack, "Cast B");
});

test("sellDoorTicketsPg: seated success, card_terminal, empty buyer defaults, promo redemption, seat conflict, and rethrow", async () => {
  // Existing active ticket occupying requested seat -> SeatConflictError caught
  restoreCache = installDbCache({
    organizations: [baseOrg],
    performances: [basePerf],
    tickets: [{ seatId: 101, status: "valid" }],
  });
  const conflict = await sellDoorTicketsPg("demo-org", 100, {
    buyerName: "Walkup Buyer",
    quantity: 1,
    paymentMethod: "cash",
    seatIds: [101],
  });
  assert.equal(conflict.success, false);
  if (!conflict.success) assert.equal(conflict.conflict, "seat");
  restoreCache();

  // Seated card_terminal success with empty buyer defaults, promo redemption, and fallback ticketPrice/label/date
  let ticketCallCount = 0;
  restoreCache = installDbCache({
    organizations: [baseOrg],
    performances: [
      {
        ...basePerf,
        ticketPrice: null,
        totalInventory: null,
        ticketsSold: null,
        label: "",
        performanceDate: "",
      },
    ],
    seats: [
      { id: 101, section: "Orch", rowLabel: "A", seatNumber: "1", seatType: "standard" },
    ],
    promo_codes: [{ id: 9, organizationId: 1, currentUses: 0, maxUses: 10 }],
    ticket_orders: [{ id: 78 }],
    tickets: () => {
      ticketCallCount += 1;
      // 1st call: conflict select returns []; 2nd call: insert returning minted ticket
      return ticketCallCount === 1 ? [] : [{ id: 11, code: "SEAT-1" }];
    },
  });
  const okSeated = await sellDoorTicketsPg("demo-org", 100, {
    buyerName: "",
    buyerEmail: "",
    quantity: 1,
    paymentMethod: "card_terminal",
    seatIds: [101],
    promoCodeId: 9,
    promoUses: 1,
  });
  assert.equal(okSeated.success, true);
  if (okSeated.success) {
    assert.equal(okSeated.orderId, 78);
    assert.equal(okSeated.totalCents, 1500);
    assert.equal(okSeated.performanceLabel, "Performance");
    assert.equal(okSeated.performanceDate, "");
    assert.equal(okSeated.tickets.length, 1);
  }
  restoreCache();

  // Non-conflict error is rethrown
  restoreCache = installDbCache(
    {
      organizations: [baseOrg],
      performances: [basePerf],
    },
    {
      insert: () => {
        throw new Error("DB write failed");
      },
    }
  );
  await assert.rejects(
    () =>
      sellDoorTicketsPg("demo-org", 100, {
        buyerName: "Walk-Up Guest",
        quantity: 1,
        paymentMethod: "cash",
      }),
    /DB write failed/
  );
});

test("promo codes: list without productionId, comp creation, unique/generic errors, and inactive/maxed validation", async () => {
  const expiry = new Date("2099-01-01T00:00:00Z");
  restoreCache = installDbCache({
    organizations: [baseOrg],
    promo_codes: [
      {
        id: 12,
        code: "COMP99",
        discountType: "comp",
        discountValue: 100,
        maxUses: null,
        currentUses: 0,
        active: true,
        expiresAt: expiry,
      },
    ],
  });

  const list = await listPromoCodesPg("demo-org");
  assert.equal(list.length, 1);
  assert.equal(list[0].expiresAt, expiry.toISOString());

  const created = await createPromoCodePg("demo-org", {
    code: "comp99",
    discountType: "comp",
    discountValue: 0,
  });
  assert.equal(created.success, true);
  if (created.success) {
    assert.equal(created.promo.expiresAt, expiry.toISOString());
  }
  restoreCache();

  // Unique constraint error
  restoreCache = installDbCache(
    { organizations: [baseOrg] },
    {
      insert: () => {
        throw new Error("duplicate key value violates unique constraint");
      },
    }
  );
  const dup = await createPromoCodePg("demo-org", {
    code: "DUPCODE",
    discountType: "percent",
    discountValue: 10,
  });
  assert.equal(dup.success, false);
  if (!dup.success) {
    assert.equal(dup.error, 'Promo code "DUPCODE" already exists.');
  }
  restoreCache();

  // Generic Error and non-Error throw
  restoreCache = installDbCache(
    { organizations: [baseOrg] },
    {
      insert: () => {
        throw new Error("connection lost");
      },
    }
  );
  const genericErr = await createPromoCodePg("demo-org", {
    code: "ERRONE",
    discountType: "percent",
    discountValue: 10,
  });
  assert.deepEqual(genericErr, { success: false, error: "Could not create promo code." });
  restoreCache();

  restoreCache = installDbCache(
    { organizations: [baseOrg] },
    {
      insert: () => {
        throw "unexpected";
      },
    }
  );
  const nonErr = await createPromoCodePg("demo-org", {
    code: "ERRTWO",
    discountType: "percent",
    discountValue: 10,
  });
  assert.deepEqual(nonErr, { success: false, error: "Could not create promo code." });
  restoreCache();

  // Inactive promo validation failure
  restoreCache = installDbCache({
    organizations: [baseOrg],
    promo_codes: [
      {
        id: 13,
        code: "OLD",
        discountType: "percent",
        discountValue: 10,
        maxUses: 10,
        currentUses: 0,
        active: false,
        expiresAt: null,
      },
    ],
  });
  assert.equal((await validatePromoCodePg("demo-org", "OLD", 2000, 1)).ok, false);
  restoreCache();

  // Maxed-out promo validation failure
  restoreCache = installDbCache({
    organizations: [baseOrg],
    promo_codes: [
      {
        id: 14,
        code: "MAXED",
        discountType: "percent",
        discountValue: 10,
        maxUses: 5,
        currentUses: 5,
        active: true,
        expiresAt: null,
      },
    ],
  });
  assert.equal((await validatePromoCodePg("demo-org", "MAXED", 2000, 1)).ok, false);
});

