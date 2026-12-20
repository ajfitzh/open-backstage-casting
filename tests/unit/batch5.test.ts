import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseFamilyProfilePatch,
  parseMemberPatch,
  projectFamilyProfile,
} from "../../app/lib/family-profile.ts";
import { buildCalendarFeedIcs } from "../../app/lib/calendar-ics.ts";

describe("TASK-080/081 family profile helpers", () => {
  it("projects family profile and parses partial patches", () => {
    const projected = projectFamilyProfile({
      id: 1,
      fullName: "Pat Parent",
      phone: "555-0100",
      address: "123 Main St",
      familyEmail: "family@example.test",
    });
    assert.equal(projected.personId, 1);

    assert.deepEqual(parseFamilyProfilePatch({ phone: "  555-0199  ", address: null }), {
      ok: true,
      data: { phone: "555-0199", address: null },
    });
  });

  it("flags sensitive allergy/medical requests without direct writes", () => {
    const parsed = parseMemberPatch({
      firstName: "  Alex ",
      allergyUpdateRequest: "peanut",
    });
    assert.deepEqual(parsed, {
      ok: true,
      data: { firstName: "Alex", sensitiveChangeRequest: true },
    });
  });
});

describe("TASK-088 calendar iCS serializer", () => {
  it("serializes valid iCalendar output and escapes delimiters", () => {
    const ics = buildCalendarFeedIcs("CYT Schedule", [
      {
        id: 10,
        summary: "Dress, Rehearsal; Act 1",
        dtStart: "20261220T180000Z",
        dtEnd: "20261220T210000Z",
      },
    ]);
    assert.match(ics, /BEGIN:VCALENDAR/);
    assert.match(ics, /UID:event-10@open-backstage\.org/);
    assert.match(ics, /SUMMARY:Dress\\, Rehearsal\\; Act 1/);
    assert.match(ics, /END:VCALENDAR/);
  });
});
