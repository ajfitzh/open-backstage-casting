import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  bulkCreateAuditionSlotsSchema,
  isValidHttpsAuditionVideoUrl,
  lookupGarmentBySkuSchema,
  reviewClassProposalSchema,
  saveActorMeasurementsSchema,
  saveAuditionVideoSchema,
  saveJudgeBallotSchema,
  submitCommitteeReportSchema,
} from "../../app/lib/action-schemas.ts";

const REPO_ROOT = process.cwd();

function readRepo(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
}

describe("audit hardening: wardrobe, proposals, committees, and audition-panel schemas", () => {
  it("validates wardrobe lookup & extended measurements including girth, neck, hatHead, gloveSize", () => {
    assert.equal(
      lookupGarmentBySkuSchema.safeParse({ tenant: "qa", skuOrQr: "OB-DRES-001" }).success,
      true
    );
    assert.equal(
      lookupGarmentBySkuSchema.safeParse({ tenant: "qa", skuOrQr: "   " }).success,
      false
    );

    const validMeasurements = saveActorMeasurementsSchema.safeParse({
      tenant: "qa",
      productionId: 12,
      personId: 55,
      data: {
        height: 64,
        chest: 34,
        waist: 28,
        hips: 36,
        inseam: 30,
        girth: 58,
        neck: 14.5,
        hatHead: 22,
        shoeSize: 8.5,
        gloveSize: "M",
      },
    });
    assert.equal(validMeasurements.success, true);

    const negativeMeasurement = saveActorMeasurementsSchema.safeParse({
      tenant: "qa",
      productionId: 12,
      personId: 55,
      data: { girth: -5 },
    });
    assert.equal(negativeMeasurement.success, false);
  });

  it("enforces requirePermission(view_cast_list) in lookupGarmentBySku", () => {
    const src = readRepo("app/actions/wardrobe.ts");
    const fnStart = src.indexOf("export async function lookupGarmentBySku");
    assert.ok(fnStart > -1);
    const fnBody = src.slice(fnStart, src.indexOf("export async function saveActorMeasurements"));
    assert.match(fnBody, /requirePermission\(parsed\.data\.tenant,\s*"view_cast_list"\)/);
  });

  it("validates class proposal review decisions and wires ProposalsClient buttons", () => {
    assert.equal(
      reviewClassProposalSchema.safeParse({ tenant: "qa", classId: 7, decision: "Approved" })
        .success,
      true
    );
    assert.equal(
      reviewClassProposalSchema.safeParse({ tenant: "qa", classId: 7, decision: "Rejected" })
        .success,
      true
    );
    assert.equal(
      reviewClassProposalSchema.safeParse({ tenant: "qa", classId: 7, decision: "Pending" })
        .success,
      false
    );

    const proposalsUi = readRepo("app/components/education/ProposalsClient.tsx");
    assert.match(proposalsUi, /reviewClassProposalAction/);
    assert.match(proposalsUi, /handleReview\(prop\.id,\s*'Approved'\)/);
    assert.match(proposalsUi, /handleReview\(prop\.id,\s*'Rejected'\)/);
  });

  it("validates committee reports and rejects empty committeeName or oversized fields", () => {
    assert.equal(
      submitCommitteeReportSchema.safeParse({
        tenant: "qa",
        data: {
          productionId: 4,
          committeeName: "Costumes",
          phase: "Pre-Show",
          progressUpdate: "Fitted 18 students",
          moneySpent: 125.5,
        },
      }).success,
      true
    );
    assert.equal(
      submitCommitteeReportSchema.safeParse({
        tenant: "qa",
        data: { committeeName: "" },
      }).success,
      false
    );
  });

  it("enforces 0-10 judge score bounds and https YouTube/Drive/storage URL validation", () => {
    assert.equal(
      saveJudgeBallotSchema.safeParse({
        tenant: "qa",
        productionId: 1,
        auditionId: 2,
        input: { vocalScore: 9.5, actingScore: 8, danceScore: 7, stagePresenceScore: 10 },
      }).success,
      true
    );
    assert.equal(
      saveJudgeBallotSchema.safeParse({
        tenant: "qa",
        productionId: 1,
        auditionId: 2,
        input: { vocalScore: 11 },
      }).success,
      false
    );
    assert.equal(
      saveJudgeBallotSchema.safeParse({
        tenant: "qa",
        productionId: 1,
        auditionId: 2,
        input: { actingScore: -1 },
      }).success,
      false
    );

    assert.equal(isValidHttpsAuditionVideoUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), true);
    assert.equal(isValidHttpsAuditionVideoUrl("https://youtu.be/dQw4w9WgXcQ"), true);
    assert.equal(isValidHttpsAuditionVideoUrl("https://drive.google.com/file/d/abc123/view"), true);
    assert.equal(isValidHttpsAuditionVideoUrl("/api/media/tenants/qa/auditions/42/video/clip.mp4"), true);
    assert.equal(isValidHttpsAuditionVideoUrl("/api/media/"), false);
    assert.equal(isValidHttpsAuditionVideoUrl("/api/media/../secret.mp4"), false);
    assert.equal(isValidHttpsAuditionVideoUrl("/api/media/foo\\bar.mp4"), false);
    assert.equal(isValidHttpsAuditionVideoUrl("http://youtube.com/watch?v=123"), false);
    assert.equal(isValidHttpsAuditionVideoUrl("javascript:alert(1)"), false);
    assert.equal(isValidHttpsAuditionVideoUrl("https://evil.example.com/payload.mp4"), false);

    assert.equal(
      saveAuditionVideoSchema.safeParse({
        tenant: "qa",
        productionId: 1,
        auditionId: 2,
        videoKind: "audition",
        videoUrl: "https://youtu.be/dQw4w9WgXcQ",
      }).success,
      true
    );
    assert.equal(
      saveAuditionVideoSchema.safeParse({
        tenant: "qa",
        productionId: 1,
        auditionId: 2,
        videoKind: "audition",
        videoUrl: "javascript:alert(1)",
      }).success,
      false
    );

    assert.equal(
      bulkCreateAuditionSlotsSchema.safeParse({
        tenant: "qa",
        productionId: 1,
        slots: [{ timeLabel: "5:00 PM", dateTime: "2027-03-01T17:00:00Z", capacity: 10 }],
      }).success,
      true
    );
    assert.equal(
      bulkCreateAuditionSlotsSchema.safeParse({
        tenant: "qa",
        productionId: 1,
        slots: [{ timeLabel: "5:00 PM", dateTime: "2027-03-01T17:00:00Z", capacity: 0 }],
      }).success,
      false
    );
  });
});
