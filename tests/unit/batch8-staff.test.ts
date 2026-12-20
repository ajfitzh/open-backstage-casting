import test from "node:test";
import assert from "node:assert/strict";
import {
  parseLiveStatePatch,
  parsePositiveProductionId,
} from "../../app/lib/batch8-staff.ts";

test("parseLiveStatePatch validates productionId and callState", () => {
  const ok = parseLiveStatePatch({
    productionId: 3,
    callState: "places",
    activeScene: "  Act 1 Sc 2  ",
    runnerNote: "  Hold 2 minutes  ",
  });
  assert.deepEqual(ok, {
    ok: true,
    data: {
      productionId: 3,
      callState: "places",
      activeScene: "Act 1 Sc 2",
      runnerNote: "Hold 2 minutes",
    },
  });

  assert.equal(parseLiveStatePatch(null).ok, false);
  assert.equal(parseLiveStatePatch({ productionId: 0, callState: "places" }).ok, false);
  assert.equal(parseLiveStatePatch({ productionId: 3, callState: "bogus" }).ok, false);
});

test("parsePositiveProductionId parses only positive integers", () => {
  assert.equal(parsePositiveProductionId("10"), 10);
  assert.equal(parsePositiveProductionId("0"), null);
  assert.equal(parsePositiveProductionId(null), null);
  assert.equal(parsePositiveProductionId("abc"), null);
});
