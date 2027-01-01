import test from "node:test";
import assert from "node:assert/strict";
import {
  canListScriptLineReports,
  canSubmitScriptLineReport,
  createScriptLineReportSchema,
  formatOpenReportsAsMarkdown,
  patchScriptLineReportSchema,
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

test("patchScriptLineReportSchema accepts single id, bulk ids, and rejects invalid statuses or empty targets", () => {
  assert.equal(
    patchScriptLineReportSchema.safeParse({ tenant: "qa", id: 7, status: "resolved" }).success,
    true
  );
  assert.equal(
    patchScriptLineReportSchema.safeParse({ ids: [1, 2, 3], status: "dismissed" }).success,
    true
  );
  assert.equal(
    patchScriptLineReportSchema.safeParse({ id: 7, status: "open" }).success,
    true
  );
  assert.equal(
    patchScriptLineReportSchema.safeParse({ status: "resolved" }).success,
    false
  );
  assert.equal(
    patchScriptLineReportSchema.safeParse({ id: 7, status: "invalid_status" }).success,
    false
  );
  assert.equal(
    patchScriptLineReportSchema.safeParse({ ids: [], status: "resolved" }).success,
    false
  );
});

test("formatOpenReportsAsMarkdown outputs exact checklist format for open reports only", () => {
  const { markdown, count } = formatOpenReportsAsMarkdown("qa", [
    {
      id: 12,
      showTitle: "White Christmas",
      sceneName: "Act I, Scene 1",
      lineId: "act1-sc1-el014",
      lineSnippet: "C'mon, bovs heln me out",
      issueType: "typo",
      note: "Should say boys help",
      status: "open",
    },
    {
      id: 13,
      showTitle: "Tuck Everlasting",
      sceneName: "Act I, Scene 2",
      lineId: "act1-sc2-el005",
      lineSnippet: "Some resolved line",
      issueType: "formatting",
      note: null,
      status: "resolved",
    },
    {
      id: 14,
      showTitle: "Trolls Jr.",
      sceneName: "Scene 3",
      lineId: "sc3-el002",
      lineSnippet: "Sing it loud!",
      issueType: "wrong_speaker",
      note: null,
      status: "open",
    },
  ]);

  assert.equal(count, 2);
  assert.equal(
    markdown,
    [
      "### Open Script OCR Reports (tenant: qa)",
      '- [ ] **[White Christmas]** `Act I, Scene 1` (`act1-sc1-el014`) — *typo*',
      '  - Current: "C\'mon, bovs heln me out"',
      "  - Note: Should say boys help",
      "  - Report ID: #12",
      '- [ ] **[Trolls Jr.]** `Scene 3` (`sc3-el002`) — *wrong_speaker*',
      '  - Current: "Sing it loud!"',
      "  - Note: none",
      "  - Report ID: #14",
    ].join("\n")
  );
});
