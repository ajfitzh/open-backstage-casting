import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canAccessShowScript,
  canViewContactInfo,
  hasPermission,
} from "../../app/lib/permissions.ts";
import {
  parseFamilyProfilePatch,
  parseMemberPatch,
  projectFamilyProfile,
} from "../../app/lib/family-profile.ts";
import {
  computeAgeAtDate,
  evaluateHouseholdEligibility,
  getShowAgeWindow,
} from "../../app/lib/household-eligibility.ts";

describe("permissions role isolation branches", () => {
  it("gates contact info visibility to staff roles only", () => {
    assert.equal(canViewContactInfo("Admin"), true);
    assert.equal(canViewContactInfo("Director"), true);
    assert.equal(canViewContactInfo("Parent/Guardian", "Stage Manager"), true);
    assert.equal(canViewContactInfo("Parent/Guardian"), false);
    assert.equal(canViewContactInfo("Guest"), false);
    assert.equal(canViewContactInfo(null), false);
  });

  it("gates show script access across unauthenticated, show team, admin, staff, cast, and parent", () => {
    assert.equal(
      canAccessShowScript({ isAuthenticated: false, globalRole: "Admin" }),
      false
    );
    assert.equal(
      canAccessShowScript({ isAuthenticated: true, isOnShowTeam: true }),
      true
    );
    assert.equal(
      canAccessShowScript({ isAuthenticated: true, globalRole: "Admin" }),
      true
    );
    assert.equal(
      canAccessShowScript({
        isAuthenticated: true,
        globalRole: "Parent/Guardian",
        productionRole: "Stage Manager",
      }),
      true
    );
    assert.equal(
      canAccessShowScript({
        isAuthenticated: true,
        globalRole: "Student",
        isCastForProduction: true,
      }),
      true
    );
    assert.equal(
      canAccessShowScript({
        isAuthenticated: true,
        globalRole: "Parent/Guardian",
        isCastForProduction: false,
      }),
      false
    );
  });

  it("enforces financial and casting permissions across narrow roles", () => {
    assert.equal(hasPermission("Check In Team", null, "view_checkin"), true);
    assert.equal(hasPermission("Check In Team", null, "view_financials"), false);
    assert.equal(hasPermission("Parent/Guardian", null, "manage_casting"), false);
    assert.equal(hasPermission("Finance Manager", null, "view_financials"), true);
    assert.equal(hasPermission("Education Coordinator", null, "view_auditions"), true);
    assert.equal(hasPermission("Education Coordinator", null, "view_financials"), false);
    assert.equal(hasPermission("Parent/Guardian", "Stage Manager", "manage_casting"), true);
  });
});

describe("family-profile projection and patch validation", () => {
  it("projects family profile fields without extra data", () => {
    const proj = projectFamilyProfile({
      id: 42,
      fullName: "Maya Rivera",
      phone: "555-0100",
      address: "123 Stage Rd",
      familyEmail: "rivera@qa.test",
    });
    assert.deepEqual(proj, {
      personId: 42,
      fullName: "Maya Rivera",
      phone: "555-0100",
      address: "123 Stage Rd",
      familyEmail: "rivera@qa.test",
    });
  });

  it("rejects non-object bodies and normalizes valid/nullable/non-string patch fields", () => {
    assert.equal(parseFamilyProfilePatch(null).ok, false);
    assert.equal(parseFamilyProfilePatch("bad").ok, false);

    const parsed = parseFamilyProfilePatch({
      phone: " 555-0199 ",
      address: "   ",
      familyEmail: null,
    });
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.deepEqual(parsed.data, {
        phone: "555-0199",
        address: null,
        familyEmail: null,
      });
    }

    const ignored = parseFamilyProfilePatch({ phone: 12345 });
    assert.equal(ignored.ok, true);
    if (ignored.ok) {
      assert.equal(ignored.data.phone, undefined);
    }
  });

  it("validates member patch payloads and flags sensitive medical/allergy requests", () => {
    assert.equal(parseMemberPatch(null).ok, false);
    assert.equal(parseMemberPatch(undefined).ok, false);

    const basic = parseMemberPatch({ firstName: " Maya ", lastName: " Rivera " });
    assert.equal(basic.ok, true);
    if (basic.ok) {
      assert.deepEqual(basic.data, { firstName: "Maya", lastName: "Rivera" });
    }

    const allergy = parseMemberPatch({ allergyUpdateRequest: "Peanut allergy" });
    assert.equal(allergy.ok, true);
    if (allergy.ok) assert.equal(allergy.data.sensitiveChangeRequest, true);

    const medical = parseMemberPatch({ medicalUpdateRequest: "Asthma inhaler" });
    assert.equal(medical.ok, true);
    if (medical.ok) assert.equal(medical.data.sensitiveChangeRequest, true);
  });
});

describe("household-eligibility branches", () => {
  it("computes ages across invalid dates, pre-birthday, post-birthday, and out-of-range dates", () => {
    assert.equal(computeAgeAtDate(null, "2026-06-01"), null);
    assert.equal(computeAgeAtDate("not-a-date", "2026-06-01"), null);
    assert.equal(computeAgeAtDate("2026-02-30", "2026-06-01"), null);
    assert.equal(computeAgeAtDate("2015-08-15", "2026-06-01"), 10);
    assert.equal(computeAgeAtDate("2015-05-15", "2026-06-01"), 11);
    assert.equal(computeAgeAtDate("2030-01-01", "2026-06-01"), null);
    assert.equal(computeAgeAtDate("1850-01-01", "2026-06-01"), null);
  });

  it("resolves show age windows for null, explicit bounds, lite/kids shows, and standard shows", () => {
    assert.deepEqual(getShowAgeWindow(null), { minAge: 8, maxAge: 18 });
    assert.deepEqual(getShowAgeWindow({ id: 1, title: "Annie Kids" }), {
      minAge: 5,
      maxAge: 12,
    });
    assert.deepEqual(getShowAgeWindow({ id: 2, title: "Hamlet" }), {
      minAge: 8,
      maxAge: 18,
    });
    assert.deepEqual(
      getShowAgeWindow({ id: 3, title: "Showcase", minAge: 10, maxAge: 16 }),
      { minAge: 10, maxAge: 16 }
    );
  });

  it("evaluates household eligibility across empty, ineligible, already-registered, and eligible cases", () => {
    const empty = evaluateHouseholdEligibility({
      familyMembers: [],
      activeAuditions: [],
      upcomingShow: { id: 10, title: "Spring Show" },
      referenceDate: "2026-06-01",
    });
    assert.equal(empty.hasEligibleUnregisteredChild, false);
    assert.equal(empty.hasAnyDobOnFile, false);
    assert.equal(empty.showAuditionBanner, false);

    const res = evaluateHouseholdEligibility({
      familyMembers: [
        { id: 1, firstName: "Too", lastName: "Young", dateOfBirth: "2023-01-01" },
        { id: 2, firstName: "Maya", lastName: "Rivera", dateOfBirth: "2014-01-01" },
        { id: 3, firstName: "Leo", lastName: "Rivera", dateOfBirth: "2015-01-01" },
        { id: 4, firstName: "Leo", lastName: "Rivera", dateOfBirth: "2015-01-01" }, // duplicate
        { id: 5, firstName: "No", lastName: "Dob", dateOfBirth: null },
      ],
      activeAuditions: [
        { studentId: 2, productionId: 10, name: "Maya Rivera", status: "Registered" },
        { studentId: 3, productionId: 10, name: "Leo Rivera", status: "Withdrawn" },
      ],
      upcomingShow: { id: 10, title: "Spring Show" },
      referenceDate: "2026-06-01",
    });
    assert.equal(res.hasAnyDobOnFile, true);
    assert.equal(res.hasCastOrAuditioningKids, true);
    assert.equal(res.hasEligibleUnregisteredChild, true);
    assert.deepEqual(res.eligibleChildNames, ["Leo Rivera"]);
  });
});
