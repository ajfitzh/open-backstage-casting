import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseAgreementId,
  parseSignAgreementPayload,
} from "../../app/lib/agreement-signing.ts";

describe("TASK-074 agreement signing helpers", () => {
  it("parses valid agreement ids", () => {
    assert.equal(parseAgreementId("42"), 42);
    assert.equal(parseAgreementId("0"), null);
    assert.equal(parseAgreementId("abc"), null);
  });

  it("validates typedName and trims initials", () => {
    assert.deepEqual(
      parseSignAgreementPayload({ typedName: "  Pat Parent  ", initials: " PP " }),
      { ok: true, data: { typedName: "Pat Parent", initials: "PP" } }
    );
    assert.equal(parseSignAgreementPayload({ typedName: "A" }).ok, false);
    assert.equal(parseSignAgreementPayload(null).ok, false);
  });
});
