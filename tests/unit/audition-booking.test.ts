import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  evaluateBookingEligibility,
  parseSlotId,
} from "../../app/lib/audition-booking.ts";

describe("TASK-067 audition booking helpers", () => {
  it("parses valid positive integer slot IDs", () => {
    assert.equal(parseSlotId("12"), 12);
    assert.equal(parseSlotId(" 7 "), 7);
    assert.equal(parseSlotId("0"), null);
    assert.equal(parseSlotId("-1"), null);
    assert.equal(parseSlotId("abc"), null);
  });

  it("evaluates book, idempotent, and full eligibility accurately", () => {
    assert.equal(
      evaluateBookingEligibility({ capacity: 4, bookedCount: 4, callerAlreadyInSlot: true }),
      "idempotent"
    );
    assert.equal(
      evaluateBookingEligibility({ capacity: 4, bookedCount: 4, callerAlreadyInSlot: false }),
      "full"
    );
    assert.equal(
      evaluateBookingEligibility({ capacity: 4, bookedCount: 3, callerAlreadyInSlot: false }),
      "book"
    );
  });
});
