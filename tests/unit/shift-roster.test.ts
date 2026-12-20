import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { projectRosterRow } from "../../app/lib/shift-roster.ts";

describe("TASK-059 shift roster projection", () => {
  it("projects only allowlisted keys and omits raw sensitive fields", () => {
    const projected = projectRosterRow({
      personId: 42,
      displayName: "Alex Cast",
      roleName: "Lead",
      checkedIn: true,
      allergies: "synthetic-allergy-note",
      medicalNotes: "synthetic-medical-note",
      safetyFlag: false,
      pickupAuthorized: true,
      email: "alex@example.test",
      phone: "555-0100",
      address: "123 Example St",
      pickupNotes: "synthetic-pickup-note",
      emergencyContact: "synthetic-contact",
    });

    assert.deepEqual(Object.keys(projected).sort(), [
      "checkedIn",
      "displayName",
      "hasAllergyFlag",
      "hasSafetyFlag",
      "personId",
      "pickupAuthorizedFlag",
      "roleName",
    ]);
    assert.equal(projected.hasAllergyFlag, true);
    assert.equal(projected.hasSafetyFlag, true);
    assert.equal(projected.pickupAuthorizedFlag, true);
    assert.equal(projected.roleName, "Lead");
  });

  it("omits roleName when absent instead of setting null", () => {
    const projected = projectRosterRow({
      personId: 7,
      displayName: "Jordan Ensemble",
      roleName: "   ",
      checkedIn: false,
    });

    assert.equal("roleName" in projected, false);
    assert.equal(projected.hasAllergyFlag, false);
    assert.equal(projected.hasSafetyFlag, false);
    assert.equal(projected.pickupAuthorizedFlag, false);
    assert.equal(projected.checkedIn, false);
  });
});
