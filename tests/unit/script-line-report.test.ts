import test from "node:test";
import assert from "node:assert/strict";
import {
  canListScriptLineReports,
  canSubmitScriptLineReport,
  createScriptLineReportSchema,
} from "../../app/lib/script-line-report-validation.ts";

test("createScriptLineReportSchema validates valid reports and defaults issueType to typo", () => {
  const parsed = createScriptLineReportSchema.safeParse({
    tenant: "qa",
    productionId: 42,
    scriptSlug: "white-christmas",
    showTitle: "White Christmas",
    sceneId: "act1-sc1",
    sceneName: "Act I, Scene 1",
    lineId: "act1-sc1-el012",
    lineSnippet: "C'mon, bovs heln me out",
    note: "Should be 'boys help'",
  });

  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.issueType, "typo");
  }
});

test("createScriptLineReportSchema rejects invalid issue types or missing required fields", () => {
  assert.equal(
    createScriptLineReportSchema.safeParse({
      tenant: "qa",
      scriptSlug: "wc",
      showTitle: "White Christmas",
      lineId: "l1",
      lineSnippet: "hello",
      issueType: "not_a_real_type",
    }).success,
    false
  );

  assert.equal(
    createScriptLineReportSchema.safeParse({
      tenant: "qa",
      scriptSlug: "wc",
      showTitle: "White Christmas",
      lineId: "",
      lineSnippet: "hello",
    }).success,
    false
  );
});

test("canSubmitScriptLineReport allows signed-in org members and platform admins only", () => {
  assert.equal(canSubmitScriptLineReport({ authenticated: false, isOrgMember: true }), false);
  assert.equal(canSubmitScriptLineReport({ authenticated: true, isOrgMember: false }), false);
  assert.equal(canSubmitScriptLineReport({ authenticated: true, isOrgMember: true }), true);
  assert.equal(
    canSubmitScriptLineReport({ authenticated: true, isOrgMember: false, sessionRole: "SuperAdmin" }),
    true
  );
});

test("canListScriptLineReports allows unified PAT or staff/admin roles while blocking parents", () => {
  assert.equal(canListScriptLineReports({ tokenAuthorized: true }), true);
  assert.equal(
    canListScriptLineReports({ tokenAuthorized: false, authenticated: false }),
    false
  );
  assert.equal(
    canListScriptLineReports({ tokenAuthorized: false, authenticated: true, tenantRoles: "Staff" }),
    true
  );
  assert.equal(
    canListScriptLineReports({ tokenAuthorized: false, authenticated: true, tenantRoles: "Admin" }),
    true
  );
  assert.equal(
    canListScriptLineReports({ tokenAuthorized: false, authenticated: true, tenantRoles: "Parent/Guardian" }),
    false
  );
});
