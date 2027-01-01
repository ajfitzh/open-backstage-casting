import test from "node:test";
import assert from "node:assert/strict";
import {
  canCreateScanJob,
  canManageScanQueue,
  createScanJobSchema,
  patchScanJobSchema,
  sanitizeUploadFilename,
  slugifyScanName,
} from "../../app/lib/script-scan-queue-validation.ts";

test("createScanJobSchema requires permissionsConfirmed === true and non-empty files", () => {
  const ok = createScanJobSchema.safeParse({
    tenant: "qa",
    showTitle: "Our Town",
    permissionsConfirmed: true,
    sourceType: "pdf",
    sourceObjectKeys: ["tenants/qa/uploads/script-scans/our-town/001-script.pdf"],
  });
  assert.equal(ok.success, true);

  const noPerm = createScanJobSchema.safeParse({
    tenant: "qa",
    showTitle: "Our Town",
    permissionsConfirmed: false,
    sourceType: "pdf",
    sourceObjectKeys: ["tenants/qa/uploads/script-scans/our-town/001-script.pdf"],
  });
  assert.equal(noPerm.success, false);

  const noFiles = createScanJobSchema.safeParse({
    tenant: "qa",
    showTitle: "Our Town",
    permissionsConfirmed: true,
    sourceType: "images",
    sourceObjectKeys: [],
  });
  assert.equal(noFiles.success, false);
});

test("patchScanJobSchema validates status, score bounds, and id", () => {
  assert.equal(
    patchScanJobSchema.safeParse({
      tenant: "qa",
      id: 5,
      status: "ready",
      resultScriptSlug: "our-town-job-5",
      qualityScore: 96,
    }).success,
    true
  );
  assert.equal(
    patchScanJobSchema.safeParse({ id: 5, status: "ready", qualityScore: 150 }).success,
    false
  );
  assert.equal(
    patchScanJobSchema.safeParse({ id: 5, status: "unknown" }).success,
    false
  );
});

test("auth guards admit org members for POST and PAT/staff for GET/PATCH", () => {
  assert.equal(canCreateScanJob({ authenticated: false, isOrgMember: true }), false);
  assert.equal(canCreateScanJob({ authenticated: true, isOrgMember: false }), false);
  assert.equal(canCreateScanJob({ authenticated: true, isOrgMember: true }), true);

  assert.equal(canManageScanQueue({ tokenAuthorized: true }), true);
  assert.equal(canManageScanQueue({ tokenAuthorized: false, authenticated: false }), false);
  assert.equal(
    canManageScanQueue({ tokenAuthorized: false, authenticated: true, tenantRoles: "Staff" }),
    true
  );
  assert.equal(
    canManageScanQueue({ tokenAuthorized: false, authenticated: true, tenantRoles: "Parent/Guardian" }),
    false
  );
});

test("slugifyScanName and sanitizeUploadFilename strip unsafe characters", () => {
  assert.equal(slugifyScanName("Trolls Jr. (MTI)!"), "trolls-jr-mti");
  assert.equal(sanitizeUploadFilename("../../my scan 1.jpg", 0, ".jpg"), "001-my-scan-1.jpg");
});
