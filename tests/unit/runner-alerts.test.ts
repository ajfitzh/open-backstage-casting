import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  acknowledgeAlert,
  parseAcknowledgeAlertPayload,
} from "../../app/lib/runner-alerts.ts";

describe("TASK-061 runner alerts helpers", () => {
  it("parses valid acknowledge payload and rejects invalid inputs", () => {
    assert.deepEqual(
      parseAcknowledgeAlertPayload({ eventId: 12, alertId: " alert-1 " }),
      { ok: true, data: { eventId: 12, alertId: "alert-1" } }
    );
    assert.equal(parseAcknowledgeAlertPayload({ eventId: 0, alertId: "a" }).ok, false);
    assert.equal(parseAcknowledgeAlertPayload({ eventId: 12, alertId: "   " }).ok, false);
    assert.equal(parseAcknowledgeAlertPayload(null).ok, false);
  });

  it("acknowledges an alert idempotently without affecting others", () => {
    const sample = [
      {
        id: "alert-1",
        actorName: "Actor A",
        location: "Stage Left",
        createdAt: "2026-12-20T14:00:00.000Z",
        createdBy: "SM",
      },
      {
        id: "alert-2",
        actorName: "Actor B",
        location: "Green Room",
        createdAt: "2026-12-20T14:01:00.000Z",
        createdBy: "ASM",
      },
    ];

    const first = acknowledgeAlert(sample, "alert-1");
    assert.equal(first.alreadyAcknowledged, false);
    assert.equal(first.alerts.length, 1);
    assert.equal(first.alerts[0]?.id, "alert-2");

    const second = acknowledgeAlert(first.alerts, "alert-1");
    assert.equal(second.alreadyAcknowledged, true);
    assert.equal(second.alerts.length, 1);
    assert.equal(second.alerts[0]?.id, "alert-2");
  });
});
