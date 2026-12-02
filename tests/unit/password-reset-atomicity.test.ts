import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";

const actionSource = readFileSync(
  new URL(
    "../../app/actions/password-reset.ts",
    import.meta.url
  ),
  "utf8"
);

const functionStart = actionSource.indexOf(
  "export async function completePasswordResetAction"
);

const resetActionSource =
  functionStart >= 0
    ? actionSource.slice(functionStart)
    : "";

describe("completePasswordResetAction atomicity", () => {
  it("claims the reset token inside a transaction before updating the password", () => {
    assert.ok(functionStart >= 0);

    const transactionIndex =
      resetActionSource.indexOf(
        "db.transaction("
      );

    const tokenClaimIndex =
      resetActionSource.indexOf(
        ".update(schema.passwordResetTokens)"
      );

    const personUpdateIndex =
      resetActionSource.indexOf(
        ".update(schema.people)"
      );

    assert.ok(transactionIndex >= 0);
    assert.ok(tokenClaimIndex > transactionIndex);
    assert.ok(personUpdateIndex > tokenClaimIndex);

    const tokenClaimSource =
      resetActionSource.slice(
        tokenClaimIndex,
        personUpdateIndex
      );

    assert.match(
      tokenClaimSource,
      /isNull\(\s*schema\.passwordResetTokens\.usedAt/
    );

    assert.match(
      tokenClaimSource,
      /gt\(\s*schema\.passwordResetTokens\.expiresAt,\s*claimedAt/
    );

    assert.match(
      tokenClaimSource,
      /schema\.passwordResetTokens\.purpose,\s*"reset"/
    );

    assert.match(
      tokenClaimSource,
      /schema\.passwordResetTokens\.purpose,\s*"invite"/
    );

    assert.match(
      tokenClaimSource,
      /\.returning\(\{[\s\S]*personId:/
    );
  });

  it("rejects a replay when the conditional token claim returns no row", () => {
    assert.match(
      resetActionSource,
      /if \(\s*!claimedToken \|\|[\s\S]*\) \{\s*return false;/
    );

    assert.match(
      resetActionSource,
      /if \(!resetCompleted\) \{[\s\S]*This reset link is invalid or has expired/
    );
  });

  it("rolls back instead of consuming a token when the target account is missing", () => {
    const tokenClaimIndex =
      resetActionSource.indexOf(
        ".update(schema.passwordResetTokens)"
      );

    const personUpdateIndex =
      resetActionSource.indexOf(
        ".update(schema.people)"
      );

    const transactionEndIndex =
      resetActionSource.indexOf(
        "if (!resetCompleted)"
      );

    const transactionSource =
      resetActionSource.slice(
        tokenClaimIndex,
        transactionEndIndex
      );

    assert.ok(personUpdateIndex > tokenClaimIndex);

    assert.match(
      transactionSource,
      /if \(updatedPeople\.length !== 1\)/
    );

    assert.match(
      transactionSource,
      /throw new Error\(/
    );
  });
});
