import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  acceptRoleAndSignSchema,
  bulkImportSceneScriptSchema,
  cancelAuditionSchema,
  createPromoCodeSchema,
  deleteScriptLineSchema,
  formatZodError,
  getCastPublishStateSchema,
  listPromoCodesSchema,
  lookupExistingAuditionsSchema,
  reorderScriptLinesSchema,
  saveAuditionScoreSchema,
  saveCongratsAdSchema,
  saveLineBlockingSchema,
  saveSceneBlockingSchema,
  saveStudentBioSchema,
  saveTicketsSoldSchema,
  saveVenueStageProfileSchema,
  sellDoorTicketsSchema,
  sendCallbackInvitesSchema,
  sendCastNotificationsSchema,
  sendRehearsalReportEmailSchema,
  submitFamilyConflictSchema,
  submitRealAuditionSchema,
  ticketOrderIdActionSchema,
  toggleCastPublishedSchema,
  togglePromoCodeSchema,
  updateAssignmentCastTrackSchema,
  updateFamilyConflictSchema,
  upsertScriptLineSchema,
  validatePromoCodeSchema,
  withdrawFamilyConflictSchema,
} from "../../app/lib/action-schemas.ts";

function readRepo(relativePath: string): string {
  return readFileSync(fileURLToPath(new URL(`../../${relativePath}`, import.meta.url)), "utf8");
}

describe("Zod server action input schemas", () => {
  describe("blocking action schemas", () => {
    it("accepts valid blocking payloads", () => {
      assert.equal(
        saveSceneBlockingSchema.safeParse({
          tenant: "cytfred",
          productionId: 12,
          sceneId: 5,
          blockingData: { beats: [{ id: "b1" }], setPieces: [] },
        }).success,
        true
      );
      assert.equal(
        bulkImportSceneScriptSchema.safeParse({
          tenant: "qa",
          productionId: 1,
          sceneId: 2,
          rawText: "KATE: Welcome to Hardcastle Hall.",
          mode: "replace",
        }).success,
        true
      );
      assert.equal(
        saveLineBlockingSchema.safeParse({
          tenant: "qa",
          productionId: 1,
          lineId: 99,
          blockingState: null,
        }).success,
        true
      );
      assert.equal(
        upsertScriptLineSchema.safeParse({
          tenant: "qa",
          productionId: 1,
          input: {
            sceneId: 2,
            lineType: "dialogue",
            characterName: "Marlow",
            lineText: "I confess I am somewhat puzzled.",
          },
        }).success,
        true
      );
      assert.equal(
        deleteScriptLineSchema.safeParse({ tenant: "qa", productionId: 1, lineId: 9 }).success,
        true
      );
      assert.equal(
        reorderScriptLinesSchema.safeParse({
          tenant: "qa",
          productionId: 1,
          sceneId: 2,
          orderedLineIds: [10, 11, 12],
        }).success,
        true
      );
      assert.equal(
        saveVenueStageProfileSchema.safeParse({
          tenant: "qa",
          venueId: 4,
          stageProfile: { widthFeet: 40, depthFeet: 28 },
          productionId: 1,
        }).success,
        true
      );
    });

    it("rejects negative, zero, NaN, float IDs, invalid tenants, and oversized script payloads", () => {
      for (const badId of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "12" as unknown as number]) {
        const res = deleteScriptLineSchema.safeParse({
          tenant: "qa",
          productionId: badId,
          lineId: 5,
        });
        assert.equal(res.success, false, `Expected failure for productionId=${String(badId)}`);
        assert.ok(formatZodError(res.error).length > 0);
      }

      assert.equal(
        deleteScriptLineSchema.safeParse({
          tenant: "../evil",
          productionId: 1,
          lineId: 5,
        }).success,
        false
      );

      assert.equal(
        bulkImportSceneScriptSchema.safeParse({
          tenant: "qa",
          productionId: 1,
          sceneId: 2,
          rawText: "x".repeat(500_001),
          mode: "replace",
        }).success,
        false
      );

      assert.equal(
        bulkImportSceneScriptSchema.safeParse({
          tenant: "qa",
          productionId: 1,
          sceneId: 2,
          rawText: "Valid line",
          mode: "overwrite" as unknown as "replace",
        }).success,
        false
      );

      assert.equal(
        saveSceneBlockingSchema.safeParse({
          tenant: "qa",
          productionId: 1,
          sceneId: 2,
          blockingData: "not-an-object",
        }).success,
        false
      );
    });
  });

  describe("audition action schemas", () => {
    it("accepts valid audition payloads", () => {
      assert.equal(
        saveStudentBioSchema.safeParse({ tenant: "qa", auditionId: 42, bio: "Excited to perform!" }).success,
        true
      );
      assert.equal(
        saveCongratsAdSchema.safeParse({ tenant: "qa", auditionId: 42, adText: "Break a leg!" }).success,
        true
      );
      assert.equal(
        saveTicketsSoldSchema.safeParse({ tenant: "qa", studentId: 7, productionId: 3, tickets: 12 }).success,
        true
      );
      assert.equal(
        lookupExistingAuditionsSchema.safeParse({
          tenant: "qa",
          email: "parent@example.com",
          productionId: 3,
        }).success,
        true
      );
      assert.equal(
        submitRealAuditionSchema.safeParse({
          tenant: "qa",
          productionId: 3,
          lookupEmail: "parent@example.com",
          formData: { fullName: "Jane Doe", songTitle: "Part of Your World" },
        }).success,
        true
      );
      assert.equal(
        cancelAuditionSchema.safeParse({
          tenant: "qa",
          auditionId: 42,
          ownerEmail: "parent@example.com",
        }).success,
        true
      );
      assert.equal(
        saveAuditionScoreSchema.safeParse({
          tenant: "qa",
          auditionId: 42,
          scores: { vocal: 8, acting: 9, dance: 7, presence: 9, notes: "Strong projection" },
          judgeRole: "Director",
        }).success,
        true
      );
      assert.equal(
        acceptRoleAndSignSchema.safeParse({
          tenant: "qa",
          auditionId: 42,
          signatures: "S,P,Refund,Illness,Character",
        }).success,
        true
      );
    });

    it("rejects malformed audition payloads", () => {
      assert.equal(
        saveStudentBioSchema.safeParse({ tenant: "qa", auditionId: 42, bio: "a".repeat(5_001) }).success,
        false
      );
      assert.equal(
        saveTicketsSoldSchema.safeParse({ tenant: "qa", studentId: 7, productionId: 3, tickets: -5 }).success,
        false
      );
      assert.equal(
        lookupExistingAuditionsSchema.safeParse({
          tenant: "qa",
          email: "not-an-email",
          productionId: 3,
        }).success,
        false
      );
      assert.equal(
        saveAuditionScoreSchema.safeParse({
          tenant: "qa",
          auditionId: 42,
          scores: { vocal: Number.NaN, acting: 9, dance: 7, presence: 9, notes: "" },
          judgeRole: "Director",
        }).success,
        false
      );
      assert.equal(
        acceptRoleAndSignSchema.safeParse({
          tenant: "qa",
          auditionId: -4,
          signatures: "",
        }).success,
        false
      );
    });
  });

  describe("phase2-ops action schemas", () => {
    it("accepts valid phase2-ops payloads", () => {
      assert.equal(
        sellDoorTicketsSchema.safeParse({
          tenant: "qa",
          performanceId: 8,
          input: { buyerName: "Walk-Up Guest", quantity: 2, paymentMethod: "cash" },
        }).success,
        true
      );
      assert.equal(ticketOrderIdActionSchema.safeParse({ tenant: "qa", orderId: 100 }).success, true);
      assert.equal(listPromoCodesSchema.safeParse({ tenant: "qa", productionId: 5 }).success, true);
      assert.equal(
        createPromoCodeSchema.safeParse({
          tenant: "qa",
          input: { code: "CAST20", discountType: "percent", discountValue: 20, maxUses: 50 },
        }).success,
        true
      );
      assert.equal(togglePromoCodeSchema.safeParse({ tenant: "qa", promoId: 3, active: true }).success, true);
      assert.equal(
        validatePromoCodeSchema.safeParse({
          tenant: "qa",
          rawCode: "CAST20",
          unitPriceCents: 1500,
          quantity: 2,
        }).success,
        true
      );
      assert.equal(
        updateAssignmentCastTrackSchema.safeParse({
          tenant: "qa",
          productionId: 5,
          assignmentId: 11,
          castTrack: "Gold",
        }).success,
        true
      );
      assert.equal(
        submitFamilyConflictSchema.safeParse({
          tenant: "qa",
          productionId: 5,
          input: { studentExternalId: 12, conflictType: "Late Arrival", notes: "Doctor appt" },
        }).success,
        true
      );
      assert.equal(
        updateFamilyConflictSchema.safeParse({
          tenant: "qa",
          productionId: 5,
          conflictId: 9,
          input: { conflictType: "Absent", notes: "Family trip" },
        }).success,
        true
      );
      assert.equal(
        withdrawFamilyConflictSchema.safeParse({ tenant: "qa", productionId: 5, conflictId: 9 }).success,
        true
      );
      assert.equal(
        sendRehearsalReportEmailSchema.safeParse({
          tenant: "qa",
          productionId: 5,
          input: {
            reportDate: "2026-12-04",
            presentCount: 24,
            lateNames: ["Tony"],
            absentNames: [],
            highlights: "Act 1 ran smoothly",
            techCostumeNotes: "Need candle props",
          },
        }).success,
        true
      );
    });

    it("rejects malformed phase2-ops payloads", () => {
      assert.equal(
        sellDoorTicketsSchema.safeParse({
          tenant: "qa",
          performanceId: 8,
          input: { buyerName: "Guest", quantity: 0, paymentMethod: "cash" },
        }).success,
        false
      );
      assert.equal(
        sellDoorTicketsSchema.safeParse({
          tenant: "qa",
          performanceId: 8,
          input: { buyerName: "Guest", quantity: 2, paymentMethod: "crypto" },
        }).success,
        false
      );
      assert.equal(
        createPromoCodeSchema.safeParse({
          tenant: "qa",
          input: { code: "BAD", discountType: "bogus", discountValue: -10 },
        }).success,
        false
      );
      assert.equal(
        submitFamilyConflictSchema.safeParse({
          tenant: "qa",
          productionId: 5,
          input: { studentExternalId: -1, conflictType: "Absent", notes: "x".repeat(2_001) },
        }).success,
        false
      );
    });
  });

  describe("cast-publishing action schemas", () => {
    it("accepts valid cast-publishing payloads and rejects malformed ones", () => {
      assert.equal(getCastPublishStateSchema.safeParse({ tenant: "qa", productionId: 10 }).success, true);
      assert.equal(
        toggleCastPublishedSchema.safeParse({ tenant: "qa", productionId: 10, publish: true }).success,
        true
      );
      assert.equal(
        sendCallbackInvitesSchema.safeParse({
          tenant: "qa",
          productionId: 10,
          customMessage: "Bring jazz shoes!",
        }).success,
        true
      );
      assert.equal(
        sendCastNotificationsSchema.safeParse({
          tenant: "qa",
          productionId: 10,
          mode: "all",
          customMessage: "Congratulations!",
        }).success,
        true
      );

      assert.equal(
        toggleCastPublishedSchema.safeParse({
          tenant: "qa",
          productionId: 10,
          publish: "true" as unknown as boolean,
        }).success,
        false
      );
      assert.equal(
        sendCastNotificationsSchema.safeParse({
          tenant: "qa",
          productionId: 10,
          mode: "everyone" as unknown as "all",
          customMessage: "",
        }).success,
        false
      );
      assert.equal(
        sendCallbackInvitesSchema.safeParse({
          tenant: "qa",
          productionId: 10,
          customMessage: "x".repeat(4_001),
        }).success,
        false
      );
    });
  });

  it("wires Zod safeParse validation into all 4 core server action files", () => {
    const files = [
      "app/actions/blocking.ts",
      "app/actions/auditions.ts",
      "app/actions/phase2-ops.ts",
      "app/actions/cast-publishing.ts",
    ];
    for (const file of files) {
      const source = readRepo(file);
      assert.match(source, /@\/app\/lib\/action-schemas/, `${file} must import action-schemas`);
      assert.match(source, /\.safeParse\(/, `${file} must validate inputs via safeParse`);
      assert.match(source, /formatZodError/, `${file} must format Zod validation errors`);
    }
  });
});
