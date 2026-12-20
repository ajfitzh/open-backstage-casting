import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPushAlertPayload,
  parseMuteBody,
  parsePositiveThreadId,
  parseReadStateBody,
  parseSignupSheetBody,
} from "../../app/lib/batch6-finish.ts";

test("parsePositiveThreadId validates positive integers", () => {
  assert.equal(parsePositiveThreadId("15"), 15);
  assert.equal(parsePositiveThreadId("0"), null);
  assert.equal(parsePositiveThreadId("abc"), null);
});

test("parseMuteBody and parseReadStateBody default to true", () => {
  assert.deepEqual(parseMuteBody(null), { muted: true });
  assert.deepEqual(parseMuteBody({ muted: false }), { muted: false });
  assert.deepEqual(parseReadStateBody(null), { read: true });
  assert.deepEqual(parseReadStateBody({ read: false }), { read: false });
});

test("parseSignupSheetBody validates title and slots", () => {
  const ok = parseSignupSheetBody({
    title: "  Strike Crew  ",
    description: "Help strike the set",
    slots: [{ label: "Saturday AM", capacity: 4 }],
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.data.title, "Strike Crew");
    assert.equal(ok.data.slots.length, 1);
  }

  assert.equal(parseSignupSheetBody({ title: "", slots: [{ label: "A", capacity: 1 }] }).ok, false);
  assert.equal(parseSignupSheetBody({ title: "Crew", slots: [] }).ok, false);
  assert.equal(parseSignupSheetBody({ title: "Crew", slots: [{ label: "A", capacity: 0 }] }).ok, false);
});

test("buildPushAlertPayload shapes APNs payload", () => {
  const payload = buildPushAlertPayload({
    kind: "shift_reminder",
    title: "Usher Shift",
    body: "Starts in 30 minutes",
    targetId: 9,
  });
  assert.equal(payload.category, "shift_reminder");
  assert.equal(payload.targetId, 9);
  assert.equal(payload.aps.sound, "default");
});
