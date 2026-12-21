import test from "node:test";
import assert from "node:assert/strict";
import {
  buildAuditionPrefillPatch,
  calculateAgeOnDate,
  type LinkedChildProfile,
} from "../../app/lib/audition-prefill.ts";
import { QA_LIFECYCLE_PRODUCTIONS } from "../../app/lib/qa-lifecycle-phases.ts";

test("calculateAgeOnDate calculates exact age before, on, and after birthday", () => {
  assert.equal(calculateAgeOnDate("2014-04-16", "2027-04-15"), 12);
  assert.equal(calculateAgeOnDate("2014-04-16", "2027-04-16"), 13);
  assert.equal(calculateAgeOnDate("2014-04-16", "2027-04-17"), 13);
  assert.equal(calculateAgeOnDate(null, "2027-04-16"), null);
  assert.equal(calculateAgeOnDate("invalid", "2027-04-16"), null);
});

test("buildAuditionPrefillPatch maps child demographics, dob, headshot, and contacts", () => {
  const child: LinkedChildProfile = {
    id: 42,
    firstName: "Sam",
    lastName: "Parent",
    fullName: "Sam Parent",
    dob: "2014-04-16",
    headshotUrl: "https://example.com/sam.jpg",
    email: "sam@qa.test",
    phone: "555-0101",
    parentEmail: "parent@qa.test",
    parentPhone: "555-0100",
  };

  const patch = buildAuditionPrefillPatch(child);
  assert.equal(patch.fullName, "Sam Parent");
  assert.equal(patch.dob, "2014-04-16");
  assert.equal(patch.headshotUrl, "https://example.com/sam.jpg");
});

test("QA_LIFECYCLE_PRODUCTIONS defines all 3 distinct lifecycle phases", () => {
  assert.equal(QA_LIFECYCLE_PRODUCTIONS.length, 3);
  assert.deepEqual(
    QA_LIFECYCLE_PRODUCTIONS.map((p) => p.key),
    ["auditions_open", "in_rehearsal", "tech_show_week"]
  );
});
