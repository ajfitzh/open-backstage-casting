import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EMPTY_CHECK_IN_COUNTS,
  tallyCheckInCounts,
} from "../../app/lib/family-hub-check-in.ts";

describe("IOS-13 family hub check-in counts", () => {
  it("counts currently checked-in called cast and ignores checked-out rows", () => {
    const counts = tallyCheckInCounts(
      [11, 12, 13, 13],
      [
        { personId: 11, checkInTime: "2026-12-17T18:01:00.000Z", checkOutTime: null },
        { personId: 12, checkInTime: "2026-12-17T18:02:00.000Z", checkOutTime: "2026-12-17T20:00:00.000Z" },
        { personId: 99, checkInTime: "2026-12-17T18:03:00.000Z", checkOutTime: null },
        { personId: 13, checkInTime: null, checkOutTime: null },
      ]
    );
    assert.deepEqual(counts, { checkedInCount: 1, totalCastCount: 3 });
  });

  it("defaults to zero when nobody is called", () => {
    assert.deepEqual(tallyCheckInCounts([], []), EMPTY_CHECK_IN_COUNTS);
  });

  it("exposes checkedInCount and totalCastCount on the family hub route and contract", () => {
    const route = readFileSync("app/api/v1/family/hub/route.ts", "utf8");
    const contract = JSON.parse(readFileSync("docs/api-contracts/v1-family-hub.json", "utf8")) as {
      response: { checkedInCount: number; totalCastCount: number; rehearsals: Array<{ checkedInCount: number; totalCastCount: number }> };
    };
    assert.match(route, /checkedInCount: hub\.checkedInCount/);
    assert.match(route, /totalCastCount: hub\.totalCastCount/);
    assert.equal(contract.response.checkedInCount, 1);
    assert.equal(contract.response.totalCastCount, 12);
    assert.equal(contract.response.rehearsals[0]?.checkedInCount, 1);
    assert.equal(contract.response.rehearsals[0]?.totalCastCount, 12);
  });
});
