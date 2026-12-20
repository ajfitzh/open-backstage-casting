import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPrivacyMinimizedApiLog,
  redactLogMeta,
  sanitizeRoutePath,
} from "../../app/lib/api-observability.ts";
import { parseMuteBody, parseReadStateBody } from "../../app/lib/batch6-finish.ts";
import { classifyTicketScan, projectPublicPlaybill } from "../../app/lib/batch7-finish.ts";
import { parseLiveStatePatch } from "../../app/lib/batch8-staff.ts";
import { formatAttendanceCsv, parseEventEditPatch } from "../../app/lib/batch8-finish.ts";
import { sortBlockingBeats, summarizeRentalStatus } from "../../app/lib/batch9.ts";
import { buildWriteRateLimitKey, canSwitchToWorkspace } from "../../app/lib/batch10.ts";

test("TASK-150: sanitizeRoutePath strips query strings and numeric IDs", () => {
  assert.equal(
    sanitizeRoutePath("/api/v1/playbill/42?token=secret"),
    "/api/v1/playbill/:id"
  );
  assert.equal(
    sanitizeRoutePath("/api/v1/mailbox/12/mute"),
    "/api/v1/mailbox/:id/mute"
  );
});

test("TASK-150: redactLogMeta drops sensitive fields and keeps safe primitives", () => {
  const safe = redactLogMeta({
    outcome: "valid",
    count: 3,
    qrCode: "RAW-QR-SECRET",
    signedUrl: "https://storage.example/signed",
    email: "user@example.com",
    pin: "1234",
    authorization: "Bearer abc",
  });
  assert.deepEqual(safe, { outcome: "valid", count: 3 });
});

test("TASK-150: buildPrivacyMinimizedApiLog emits normalized event", () => {
  const event = buildPrivacyMinimizedApiLog({
    route: "/api/v1/tickets/scan?qr=secret",
    method: "post",
    status: 200,
    durationMs: 14.6,
    tenant: "CYTFred",
    meta: { outcome: "valid", qrCode: "nope" },
  });
  assert.equal(event.event, "api.request");
  assert.equal(event.route, "/api/v1/tickets/scan");
  assert.equal(event.method, "POST");
  assert.equal(event.durationMs, 15);
  assert.equal(event.tenant, "cytfred");
  assert.deepEqual(event.meta, { outcome: "valid" });
});

test("TASK-148: cross-batch contract smoke checks (Batches 6-10)", () => {
  assert.deepEqual(parseMuteBody({ muted: true }), { muted: true });
  assert.deepEqual(parseReadStateBody({ read: false }), { read: false });

  assert.equal(
    classifyTicketScan({ found: true, matchesShow: true, alreadyUsed: false }),
    "valid"
  );
  const playbill = projectPublicPlaybill({
    productionId: 1,
    title: "Show",
    orgName: "Org",
    synopsis: null,
    bios: [
      { id: 1, name: "A", bio: "Approved", approved: true },
      { id: 2, name: "B", bio: "Hidden", approved: false },
    ],
  });
  assert.equal(playbill.castBios.length, 1);

  assert.equal(parseLiveStatePatch({ productionId: 2, callState: "act_1" }).ok, true);
  assert.equal(parseEventEditPatch({ conflictAllowed: false }).ok, true);
  assert.ok(formatAttendanceCsv([]).startsWith("eventId,eventDate,eventType"));

  assert.equal(
    sortBlockingBeats([
      { id: 2, label: "B", timestampSec: 20, positions: [] },
      { id: 1, label: "A", timestampSec: 5, positions: [] },
    ])[0].label,
    "A"
  );
  assert.equal(
    summarizeRentalStatus([{ id: 1, label: "Hat", pickedUp: true, returned: false }]).outstanding,
    1
  );

  assert.equal(
    canSwitchToWorkspace([{ slug: "cytfred", name: "CYT", role: "staff" }], "cytfred"),
    true
  );
  assert.equal(
    buildWriteRateLimitKey({
      tenant: "CYTFred",
      actorEmail: "A@B.com",
      routeKey: "PATCH /api/v1/staff/live-state",
    }),
    "rl:cytfred:a@b.com:patch /api/v1/staff/live-state"
  );
});
