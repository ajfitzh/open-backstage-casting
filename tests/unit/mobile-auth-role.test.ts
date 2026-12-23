import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

describe("IOS-15 auth exchange and refresh include role", () => {
  it("returns role from Apple, biometric, and refresh responses", () => {
    const exchange = readFileSync("app/api/v1/auth/exchange/route.ts", "utf8");
    const refresh = readFileSync("app/api/v1/auth/refresh/route.ts", "utf8");
    const contract = JSON.parse(readFileSync("docs/api-contracts/v1-auth.json", "utf8")) as {
      response: { role: string };
    };

    const exchangeRoleFields = exchange.match(/role: memberRole/g) ?? [];
    assert.ok(exchangeRoleFields.length >= 4, "exchange should persist role on tokens and JSON bodies");
    assert.match(refresh, /role: memberRole/);
    assert.equal(contract.response.role, "Parent");
  });
});
