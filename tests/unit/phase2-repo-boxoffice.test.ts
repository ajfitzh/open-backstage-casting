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
