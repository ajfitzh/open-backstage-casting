import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { classifyClearanceStatus } from "../../app/lib/compliance-status.ts";
import { parseCallbackId, projectCallbackNotice } from "../../app/lib/callbacks.ts";

describe("TASK-076 compliance status helper", () => {
  const now = new Date("2026-12-20T00:00:00.000Z");

  it("classifies valid, expiring, expired, and pending states", () => {
    assert.equal(classifyClearanceStatus("2027-06-01T00:00:00.000Z", now), "valid");
    assert.equal(classifyClearanceStatus("2027-01-10T00:00:00.000Z", now), "expiring");
    assert.equal(classifyClearanceStatus("2026-12-01T00:00:00.000Z", now), "expired");
    assert.equal(classifyClearanceStatus(null, now), "pending");
  });
});

describe("TASK-078 callbacks helpers", () => {
  it("parses callback ids and projects acknowledged state", () => {
    assert.equal(parseCallbackId("15"), 15);
    assert.equal(parseCallbackId("0"), null);

    const projected = projectCallbackNotice({
      id: 15,
      productionId: 3,
      callbackStatus: "acknowledged",
      callbackNotifiedAt: "2026-12-20T12:00:00.000Z",
    });
    assert.deepEqual(projected, {
      id: 15,
      productionId: 3,
      status: "acknowledged",
      notifiedAt: "2026-12-20T12:00:00.000Z",
      acknowledged: true,
    });
  });
});
