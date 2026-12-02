import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";

const repoSource = readFileSync(
  new URL("../../app/lib/db/core-repo.ts", import.meta.url),
  "utf8"
);

const functionStart = repoSource.indexOf(
  "export async function commitAuthorizedPasswordChangePg"
);
const setupAction = functionStart >= 0 ? repoSource.slice(functionStart) : "";

describe("setAccountPassword token claim", () => {
  it("claims only setup tokens inside the same transaction as the password update", () => {
    assert.ok(functionStart >= 0);

    const transactionIndex = setupAction.indexOf("db.transaction(");
    const tokenClaimIndex = setupAction.indexOf(".update(schema.passwordResetTokens)");
    const personUpdateIndex = setupAction.indexOf(".update(schema.people)");

    assert.ok(transactionIndex >= 0);
    assert.ok(tokenClaimIndex > transactionIndex);
    assert.ok(personUpdateIndex > tokenClaimIndex);

    const tokenClaimSource = setupAction.slice(tokenClaimIndex, personUpdateIndex);
    assert.match(tokenClaimSource, /isNull\(\s*schema\.passwordResetTokens\.usedAt/);
    assert.match(tokenClaimSource, /gt\(\s*schema\.passwordResetTokens\.expiresAt,\s*claimedAt/);
    assert.match(tokenClaimSource, /schema\.passwordResetTokens\.purpose,\s*"setup"/);
    assert.equal(tokenClaimSource.includes('"reset"'), false);
    assert.equal(tokenClaimSource.includes('"invite"'), false);
    assert.match(tokenClaimSource, /\.returning\(\{[\s\S]*personId:/);
  });

  it("rolls the token claim back when the account update does not match one row", () => {
    const personUpdateIndex = setupAction.indexOf(".update(schema.people)");
    const afterUpdate = setupAction.slice(personUpdateIndex, setupAction.indexOf("if (!committed)"));
    assert.match(afterUpdate, /if \(updatedPeople\.length !== 1\)/);
    assert.match(afterUpdate, /throw new Error\(/);
  });
});
