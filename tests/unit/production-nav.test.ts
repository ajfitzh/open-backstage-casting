import test from "node:test";
import assert from "node:assert/strict";
import {
  extractProductionIdFromPathname,
  getProductionPhaseFromPathname,
  getVisibleProductionPhases,
  PRODUCTION_PHASES,
} from "../../app/lib/nav-helpers.ts";

test("extractProductionIdFromPathname parses tenant and non-tenant production paths", () => {
  assert.equal(extractProductionIdFromPathname("/qa/production/12/blocking"), 12);
  assert.equal(extractProductionIdFromPathname("/production/42/auditions"), 42);
  assert.equal(extractProductionIdFromPathname("/qa/season"), null);
  assert.equal(extractProductionIdFromPathname("/"), null);
});

test("getProductionPhaseFromPathname maps all 4 workflow phases accurately", () => {
  assert.equal(getProductionPhaseFromPathname("/qa/production/10/auditions"), "casting");
  assert.equal(getProductionPhaseFromPathname("/qa/production/10/callbacks"), "casting");
  assert.equal(getProductionPhaseFromPathname("/qa/production/10/conflicts"), "casting");
  assert.equal(getProductionPhaseFromPathname("/qa/production/10/roster"), "casting");

  assert.equal(getProductionPhaseFromPathname("/qa/production/10/schedule"), "rehearsal");
  assert.equal(getProductionPhaseFromPathname("/qa/production/10/daily-call"), "rehearsal");
  assert.equal(getProductionPhaseFromPathname("/qa/production/10/script"), "rehearsal");
  assert.equal(getProductionPhaseFromPathname("/qa/production/10/blocking"), "rehearsal");
  assert.equal(getProductionPhaseFromPathname("/qa/production/10/analysis"), "rehearsal");

  assert.equal(getProductionPhaseFromPathname("/qa/production/10/mic-plot"), "tech");
  assert.equal(getProductionPhaseFromPathname("/qa/production/10/costumes"), "tech");
  assert.equal(getProductionPhaseFromPathname("/qa/production/10/quick-changes"), "tech");
  assert.equal(getProductionPhaseFromPathname("/qa/production/10/captions"), "tech");
  assert.equal(getProductionPhaseFromPathname("/qa/production/10/intercom/bridge"), "tech");

  assert.equal(getProductionPhaseFromPathname("/qa/production/10/foh"), "show");
  assert.equal(getProductionPhaseFromPathname("/qa/production/10/playbill"), "show");
  assert.equal(getProductionPhaseFromPathname("/qa/production/10/committees"), "show");
  assert.equal(getProductionPhaseFromPathname("/qa/production/10/volunteers"), "show");
  assert.equal(getProductionPhaseFromPathname("/qa/production/10/team"), "show");

  // Org-level routes return null
  assert.equal(getProductionPhaseFromPathname("/qa/season"), null);
  assert.equal(getProductionPhaseFromPathname("/qa/box-office"), null);
  assert.equal(getProductionPhaseFromPathname("/qa/settings"), null);
});

test("PRODUCTION_PHASES defines exactly 4 phases in workflow order", () => {
  assert.deepEqual(
    PRODUCTION_PHASES.map((p) => p.id),
    ["casting", "rehearsal", "tech", "show"]
  );
});

test("getVisibleProductionPhases filters links strictly by RBAC", () => {
  const adminPhases = getVisibleProductionPhases(
    { globalRole: "Admin", productionRole: null, isSimulating: false },
    7
  );
  assert.equal(adminPhases.length, 4);
  for (const phase of adminPhases) {
    assert.ok(phase.items.length > 0, `Expected Admin to see items in ${phase.id}`);
    assert.ok(phase.firstHref, `Expected firstHref in ${phase.id}`);
  }

  const parentPhases = getVisibleProductionPhases(
    { globalRole: "Parent", productionRole: null, isSimulating: false },
    7
  );
  const parentHrefs = parentPhases.flatMap((p) => p.items.map((i) => i.href));
  assert.ok(!parentHrefs.some((h) => h.includes("/auditions")), "Parents should not see admin auditions link");
  assert.ok(!parentHrefs.some((h) => h.includes("/intercom/bridge")), "Parents should not see intercom bridge");
});
