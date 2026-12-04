import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { bulkReturnShowGarmentsSchema } from "../../app/lib/action-schemas.ts";
import {
  computeCheckoutProgress,
  filterStillCheckedOutGarments,
} from "../../app/lib/features-helpers.ts";

describe("bulkReturnShowGarmentsSchema Zod validation", () => {
  it("accepts valid tenant and positive integer productionId", () => {
    const res = bulkReturnShowGarmentsSchema.safeParse({
      tenant: "cytf",
      productionId: 42,
    });
    assert.equal(res.success, true);
  });

  it("rejects empty tenant, zero/negative productionId, and non-integers", () => {
    assert.equal(
      bulkReturnShowGarmentsSchema.safeParse({ tenant: "", productionId: 42 }).success,
      false
    );
    assert.equal(
      bulkReturnShowGarmentsSchema.safeParse({ tenant: "cytf", productionId: 0 }).success,
      false
    );
    assert.equal(
      bulkReturnShowGarmentsSchema.safeParse({ tenant: "cytf", productionId: -7 }).success,
      false
    );
    assert.equal(
      bulkReturnShowGarmentsSchema.safeParse({ tenant: "cytf", productionId: 3.14 }).success,
      false
    );
  });
});

describe("Strike Night still-checked-out filter & progress calculation", () => {
  it("filters only garments still checked out for the target production", () => {
    const garments = [
      { id: 1, sku: "OB-001", status: "Checked Out", assignedProductionId: 10 },
      { id: 2, sku: "OB-002", status: "Available", assignedProductionId: 10 },
      { id: 3, sku: "OB-003", status: "Checked Out", assignedProductionId: 99 },
      { id: 4, sku: "OB-004", status: "In Repair", assignedProductionId: 10 },
      { id: 5, sku: "OB-005", status: "Checked Out", assignedProductionId: 10 },
    ];

    const forShow10 = filterStillCheckedOutGarments(garments, 10);
    assert.deepEqual(
      forShow10.map((g) => g.id),
      [1, 5]
    );

    const allCheckedOut = filterStillCheckedOutGarments(garments, null);
    assert.deepEqual(
      allCheckedOut.map((g) => g.id),
      [1, 3, 5]
    );

    const progressBefore = computeCheckoutProgress(garments, 10);
    assert.equal(progressBefore.checkedOut, 2);
    assert.equal(progressBefore.returned, 1);

    // Simulate Strike Night bulk return of show 10 checked-out garments
    const afterBulkReturn = garments.map((g) =>
      g.assignedProductionId === 10 && g.status === "Checked Out"
        ? { ...g, status: "Available" }
        : g
    );
    assert.equal(filterStillCheckedOutGarments(afterBulkReturn, 10).length, 0);
    // Show 99 garment remains untouched
    assert.deepEqual(
      filterStillCheckedOutGarments(afterBulkReturn, 99).map((g) => g.id),
      [3]
    );
  });
});
