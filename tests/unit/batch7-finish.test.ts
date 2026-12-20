import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyTicketScan,
  parseAnnouncementPatch,
  parsePositiveId,
  parseTicketScanPayload,
  projectPublicPlaybill,
} from "../../app/lib/batch7-finish.ts";

test("parseTicketScanPayload validates eventId and qrCode", () => {
  const ok = parseTicketScanPayload({ eventId: 42, qrCode: "  QR-123  " });
  assert.deepEqual(ok, { ok: true, data: { eventId: 42, qrCode: "QR-123" } });

  assert.equal(parseTicketScanPayload(null).ok, false);
  assert.equal(parseTicketScanPayload({ eventId: 0, qrCode: "abc" }).ok, false);
  assert.equal(parseTicketScanPayload({ eventId: 1, qrCode: "   " }).ok, false);
});

test("classifyTicketScan returns expected outcomes", () => {
  assert.equal(classifyTicketScan({ found: false, matchesShow: false, alreadyUsed: false }), "not_found");
  assert.equal(classifyTicketScan({ found: true, matchesShow: false, alreadyUsed: false }), "wrong_show");
  assert.equal(classifyTicketScan({ found: true, matchesShow: true, alreadyUsed: true }), "already_used");
  assert.equal(classifyTicketScan({ found: true, matchesShow: true, alreadyUsed: false }), "valid");
});

test("parsePositiveId accepts only positive integer strings", () => {
  assert.equal(parsePositiveId("123"), 123);
  assert.equal(parsePositiveId("0"), null);
  assert.equal(parsePositiveId("-5"), null);
  assert.equal(parsePositiveId("12abc"), null);
});

test("projectPublicPlaybill filters to approved bios only", () => {
  const result = projectPublicPlaybill({
    productionId: 7,
    title: "Into the Woods",
    orgName: "CYT",
    synopsis: "Fairy tales collide.",
    bios: [
      { id: 1, name: "Alice", bio: "Loves theater", approved: true },
      { id: 2, name: "Bob", bio: "Draft bio", approved: false },
    ],
  });
  assert.equal(result.castBios.length, 1);
  assert.deepEqual(result.castBios[0], { id: 1, name: "Alice", bio: "Loves theater" });
});

test("parseAnnouncementPatch validates length and defaults published", () => {
  const ok = parseAnnouncementPatch({ message: " Doors open at 6:30 ", published: true });
  assert.deepEqual(ok, { ok: true, data: { message: "Doors open at 6:30", published: true } });

  const def = parseAnnouncementPatch({ message: "Intermission" });
  assert.deepEqual(def, { ok: true, data: { message: "Intermission", published: false } });

  const tooLong = parseAnnouncementPatch({ message: "x".repeat(501), published: true });
  assert.equal(tooLong.ok, false);
});
