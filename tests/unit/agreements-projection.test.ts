import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { projectAgreementRow } from "../../app/lib/agreements-projection.ts";

describe("TASK-073 agreements projection", () => {
  it("projects signed and pending agreements with strict metadata keys", () => {
    const signed = projectAgreementRow({
      id: 1,
      productionId: 5,
      personId: 10,
      docType: "Code of Conduct",
      signedAt: "2026-12-20T12:00:00.000Z",
      signerEmail: "parent@example.test",
      parentSignerName: "Parent",
      initials: "PP",
    });

    assert.deepEqual(signed, {
      id: 1,
      productionId: 5,
      personId: 10,
      docType: "Code of Conduct",
      status: "signed",
      signedAt: "2026-12-20T12:00:00.000Z",
    });
    assert.deepEqual(Object.keys(signed).sort(), [
      "docType",
      "id",
      "personId",
      "productionId",
      "signedAt",
      "status",
    ]);

    const pending = projectAgreementRow({
      id: 2,
      productionId: 5,
      personId: 10,
      docType: null,
      signedAt: "   ",
    });
    assert.equal(pending.status, "pending");
    assert.equal(pending.signedAt, null);
    assert.equal(pending.docType, "agreement");
  });
});
