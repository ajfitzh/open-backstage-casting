import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";

const seedSource = readFileSync(
  new URL(
    "../../scripts/seed-qa-tenant.ts",
    import.meta.url
  ),
  "utf8"
);

describe("QA tenant seeder schema neutrality", () => {
  it("does not contain or execute schema DDL", () => {
    for (const forbidden of [
      /\bALTER\s+TABLE\b/i,
      /\bADD\s+COLUMN\b/i,
      /\bCREATE\s+TABLE\b/i,
      /\bDROP\s+TABLE\b/i,
      /db\.execute\s*\(\s*sql`/i,
    ]) {
      assert.doesNotMatch(
        seedSource,
        forbidden
      );
    }
  });

  it("retains typed fixture seeding operations", () => {
    assert.match(
      seedSource,
      /db\s*\.insert\(schema\.organizations\)/
    );

    assert.match(
      seedSource,
      /db\s*\.insert\(schema\.people\)/
    );

    assert.match(
      seedSource,
      /db\s*\.insert\(schema\.productions\)/
    );
  });
});
