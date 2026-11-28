import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeAgeAtDate,
  evaluateHouseholdEligibility,
  getShowAgeWindow,
} from "../../app/lib/household-eligibility.ts";

describe("household-eligibility", () => {
  const refDate = new Date(2026, 10, 28); // Nov 28, 2026

  it("computes ages accurately across birthday boundaries", () => {
    assert.equal(computeAgeAtDate("2015-11-28", refDate), 11);
    assert.equal(computeAgeAtDate("2015-11-29", refDate), 10);
    assert.equal(computeAgeAtDate("05/15/2014", refDate), 12);
    assert.equal(computeAgeAtDate("Not Set", refDate), null);
    assert.equal(computeAgeAtDate("", refDate), null);
  });

  it("resolves Main Stage (8-18) vs Lite/KIDS (5-12) age windows", () => {
    assert.deepEqual(
      getShowAgeWindow({ id: 1, title: "The Lion King JR." }),
      { minAge: 8, maxAge: 18 }
    );
    assert.deepEqual(
      getShowAgeWindow({ id: 2, title: "Finding Nemo KIDS" }),
      { minAge: 5, maxAge: 12 }
    );
    assert.deepEqual(
      getShowAgeWindow({ id: 3, title: "Frozen", productionSession: "Spring Lite" }),
      { minAge: 5, maxAge: 12 }
    );
    assert.deepEqual(
      getShowAgeWindow({ id: 4, title: "Custom Show", minAge: 10, maxAge: 16 }),
      { minAge: 10, maxAge: 16 }
    );
  });

  it("hides both cast header and audition banner for an admin with no kids", () => {
    const res = evaluateHouseholdEligibility({
      familyMembers: [
        { id: 10, firstName: "Austin", lastName: "Director", dateOfBirth: "1986-04-12" },
      ],
      activeAuditions: [],
      upcomingShow: { id: 99, title: "Newsies" },
      referenceDate: refDate,
    });

    assert.equal(res.hasCastOrAuditioningKids, false);
    assert.equal(res.showCastHeader, false);
    assert.equal(res.hasEligibleUnregisteredChild, false);
    assert.equal(res.showAuditionBanner, false);
    assert.equal(res.hasAnyDobOnFile, true);
    assert.deepEqual(res.eligibleChildNames, []);
  });

  it("shows cast header and audition banner for dual-role parent with eligible unregistered child", () => {
    const res = evaluateHouseholdEligibility({
      familyMembers: [
        { id: 10, firstName: "Austin", lastName: "Parent", dateOfBirth: "1986-04-12" },
        { id: 11, firstName: "Emma", lastName: "Parent", dateOfBirth: "2014-03-10" }, // 12
        { id: 12, firstName: "Noah", lastName: "Parent", dateOfBirth: "2017-08-01" }, // 9
      ],
      activeAuditions: [
        { id: 501, studentId: 11, name: "Emma Parent", status: "Cast", _show: { id: 50, title: "Matilda" } },
      ],
      upcomingShow: { id: 99, title: "Newsies" },
      referenceDate: refDate,
    });

    assert.equal(res.showCastHeader, true);
    assert.equal(res.showAuditionBanner, true);
    assert.deepEqual(res.eligibleChildNames, ["Emma Parent", "Noah Parent"]);
  });

  it("excludes children already registered for the upcoming show", () => {
    const res = evaluateHouseholdEligibility({
      familyMembers: [
        { id: 11, firstName: "Emma", lastName: "Parent", dateOfBirth: "2014-03-10" }, // 12
        { id: 12, firstName: "Leo", lastName: "Parent", dateOfBirth: "2020-05-01" }, // 6 (too young for Main Stage)
      ],
      activeAuditions: [
        { id: 601, studentId: 11, name: "Emma Parent", status: "Pending", _show: { id: 99, title: "Newsies" } },
      ],
      upcomingShow: { id: 99, title: "Newsies" },
      referenceDate: refDate,
    });

    assert.equal(res.showCastHeader, true);
    assert.equal(res.hasEligibleUnregisteredChild, false);
    assert.equal(res.showAuditionBanner, false);
    assert.deepEqual(res.eligibleChildNames, []);
  });

  it("matches 6-year-old child for a Lite/KIDS upcoming show but not 14-year-old", () => {
    const res = evaluateHouseholdEligibility({
      familyMembers: [
        { id: 11, firstName: "Emma", lastName: "Parent", dateOfBirth: "2012-03-10" }, // 14
        { id: 12, firstName: "Leo", lastName: "Parent", dateOfBirth: "2020-05-01" }, // 6
      ],
      activeAuditions: [],
      upcomingShow: { id: 105, title: "Winnie the Pooh KIDS" },
      referenceDate: refDate,
    });

    assert.equal(res.showCastHeader, false);
    assert.equal(res.showAuditionBanner, true);
    assert.deepEqual(res.eligibleChildNames, ["Leo Parent"]);
  });

  it("ignores withdrawn auditions and reports hasAnyDobOnFile=false when no DOBs exist", () => {
    const res = evaluateHouseholdEligibility({
      familyMembers: [
        { id: 21, firstName: "Sam", lastName: "Family", dateOfBirth: "Not Set" },
      ],
      activeAuditions: [
        { id: 700, studentId: 21, name: "Sam Family", status: "Withdrawn", _show: { id: 50 } },
      ],
      upcomingShow: { id: 99, title: "Newsies" },
      referenceDate: refDate,
    });

    assert.equal(res.hasCastOrAuditioningKids, false);
    assert.equal(res.showCastHeader, false);
    assert.equal(res.showAuditionBanner, false);
    assert.equal(res.hasAnyDobOnFile, false);
  });
});
