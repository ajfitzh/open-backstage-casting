import test from "node:test";
import assert from "node:assert/strict";
import {
  canCreateScanJob,
  canManageScanQueue,
  createScanJobSchema,
  deriveDuplicateOfSlug,
  patchScanJobSchema,
  sanitizeUploadFilename,
  slugifyScanName,
} from "../../app/lib/script-scan-queue-validation.ts";

test("createScanJobSchema requires permissionsConfirmed === true and non-empty files", () => {
  const ok = createScanJobSchema.safeParse({
    tenant: "qa",
    showTitle: "Our Town",
    editionLabel: "MTI JR. 2025",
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

test("patchScanJobSchema validates status, score bounds, id, editionLabel, and contentHash", () => {
  const valid = patchScanJobSchema.safeParse({
    tenant: "qa",
    id: 5,
    status: "ready",
    resultScriptSlug: "our-town-job-5",
    editionLabel: "MTI KIDS · 2024",
    contentHash: "A1B2C3D4E5F6",
    qualityScore: 96,
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.contentHash, "a1b2c3d4e5f6");
  }
  assert.equal(
    patchScanJobSchema.safeParse({ id: 5, status: "ready", contentHash: "too-short" }).success,
    false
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

test("deriveDuplicateOfSlug flags duplicates without flagging the original import job", () => {
  const byHash = new Map([["a1b2c3d4e5f6", "madagascar-kids"]]);

  // Original job created the library entry — not a duplicate of itself
  assert.equal(
    deriveDuplicateOfSlug(
      {
        id: 1,
        showTitle: "Madagascar KIDS",
        status: "ready",
        resultScriptSlug: "madagascar-kids-job-1",
        contentHash: "a1b2c3d4e5f6",
        errorMessage: null,
      },
      byHash
    ),
    null
  );

  // Explicit worker flag always wins
  assert.equal(
    deriveDuplicateOfSlug(
      {
        id: 2,
        showTitle: "Madagascar Copy",
        status: "ready",
        resultScriptSlug: "madagascar-kids",
        contentHash: "a1b2c3d4e5f6",
        errorMessage: "duplicateOfSlug=madagascar-kids (matches existing library script)",
      },
      byHash
    ),
    "madagascar-kids"
  );

  // Different job with matching hash in the library is flagged
  assert.equal(
    deriveDuplicateOfSlug(
      {
        id: 3,
        showTitle: "Dad Phone Scan",
        status: "processing",
        contentHash: "A1B2C3D4E5F6",
      },
      byHash
    ),
    "madagascar-kids"
  );

  // Null hash yields null
  assert.equal(
    deriveDuplicateOfSlug(
      { id: 4, showTitle: "Brand New Show", status: "queued", contentHash: null },
      byHash
    ),
    null
  );
});
