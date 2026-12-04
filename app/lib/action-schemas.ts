// Shared Zod runtime validation schemas for core server actions.
import { z } from "zod";

export const tenantSlugSchema = z
  .string()
  .trim()
  .min(1, "Invalid tenant.")
  .max(80, "Tenant slug is too long.")
  .regex(/^[a-zA-Z0-9_-]+$/, "Invalid tenant slug.");

export const positiveIntIdSchema = z
  .number()
  .int("ID must be a positive integer.")
  .positive("ID must be a positive integer.");

export const emailSchema = z
  .string()
  .trim()
  .email("A valid email address is required.")
  .max(254, "Email address is too long.");

export function formatZodError(error: z.ZodError): string {
  const first = error.issues[0];
  if (!first) return "Invalid input.";
  return first.message || "Invalid input.";
}

// ==============================================================================
// 1. BLOCKING SERVER ACTIONS (app/actions/blocking.ts)
// ==============================================================================

export const saveSceneBlockingSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  sceneId: positiveIntIdSchema,
  blockingData: z
    .object({
      beats: z.array(z.record(z.string(), z.unknown())).max(500).optional(),
      setPieces: z.array(z.record(z.string(), z.unknown())).max(300).optional(),
    })
    .passthrough(),
});

export const bulkImportSceneScriptSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  sceneId: positiveIntIdSchema,
  rawText: z
    .string()
    .trim()
    .min(1, "Script text is required.")
    .max(500_000, "Script text exceeds maximum allowed length."),
  mode: z.enum(["replace", "append"]),
});

export const saveLineBlockingSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  lineId: positiveIntIdSchema,
  blockingState: z.record(z.string(), z.unknown()).nullable(),
});

export const upsertScriptLineSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  input: z.object({
    id: positiveIntIdSchema.optional(),
    sceneId: positiveIntIdSchema,
    sortOrder: z.number().int().min(0).max(100_000).optional(),
    lineType: z.enum(["dialogue", "stage_direction", "lyric"]).optional(),
    characterName: z.string().max(120, "Character name is too long.").nullable().optional(),
    lineText: z
      .string()
      .min(1, "Line text is required.")
      .max(10_000, "Line text is too long."),
    blockingState: z.record(z.string(), z.unknown()).nullable().optional(),
  }),
});

export const deleteScriptLineSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  lineId: positiveIntIdSchema,
});

export const reorderScriptLinesSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  sceneId: positiveIntIdSchema,
  orderedLineIds: z.array(positiveIntIdSchema).max(10_000),
});

export const saveVenueStageProfileSchema = z.object({
  tenant: tenantSlugSchema,
  venueId: positiveIntIdSchema,
  stageProfile: z
    .object({
      widthFeet: z.number().positive().max(300),
      depthFeet: z.number().positive().max(300),
    })
    .passthrough(),
  productionId: positiveIntIdSchema.optional(),
});

// ==============================================================================
// 2. AUDITIONS SERVER ACTIONS (app/actions/auditions.ts)
// ==============================================================================

export const saveStudentBioSchema = z.object({
  tenant: tenantSlugSchema,
  auditionId: positiveIntIdSchema,
  bio: z.string().max(5_000, "Program bio is too long."),
});

export const saveCongratsAdSchema = z.object({
  tenant: tenantSlugSchema,
  auditionId: positiveIntIdSchema,
  adText: z.string().max(5_000, "Congrats ad text is too long."),
});

export const saveTicketsSoldSchema = z.object({
  tenant: tenantSlugSchema,
  studentId: positiveIntIdSchema,
  productionId: positiveIntIdSchema,
  tickets: z.number().int().min(0).max(10_000),
});

export const lookupExistingAuditionsSchema = z.object({
  tenant: tenantSlugSchema,
  email: emailSchema,
  productionId: positiveIntIdSchema,
});

export const submitRealAuditionSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  lookupEmail: emailSchema,
  formData: z
    .object({
      fullName: z.string().trim().min(1, "Student name is required.").max(160),
      songTitle: z.string().max(240).nullable().optional(),
    })
    .passthrough(),
});

export const cancelAuditionSchema = z.object({
  tenant: tenantSlugSchema,
  auditionId: positiveIntIdSchema,
  ownerEmail: emailSchema.nullable().optional(),
});

export const saveAuditionScoreSchema = z.object({
  tenant: tenantSlugSchema,
  auditionId: positiveIntIdSchema,
  scores: z.object({
    vocal: z.number().min(0).max(100),
    acting: z.number().min(0).max(100),
    dance: z.number().min(0).max(100),
    presence: z.number().min(0).max(100),
    notes: z.string().max(5_000, "Notes are too long."),
  }),
  judgeRole: z.string().trim().min(1, "Judge role is required.").max(80),
});

export const acceptRoleAndSignSchema = z.object({
  tenant: tenantSlugSchema,
  auditionId: positiveIntIdSchema,
  signatures: z.string().trim().min(1, "Signatures are required.").max(500),
});

// ==============================================================================
// 3. PHASE 2 OPS SERVER ACTIONS (app/actions/phase2-ops.ts)
// ==============================================================================

export const sellDoorTicketsSchema = z.object({
  tenant: tenantSlugSchema,
  performanceId: positiveIntIdSchema,
  input: z.object({
    buyerName: z.string().trim().min(1, "Buyer name is required.").max(160),
    buyerEmail: z.string().trim().max(254).optional(),
    quantity: z.number().int().min(1).max(100),
    paymentMethod: z.enum(["cash", "comp", "card_terminal"]),
  }),
});

export const ticketOrderIdActionSchema = z.object({
  tenant: tenantSlugSchema,
  orderId: positiveIntIdSchema,
});

export const listPromoCodesSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema.optional(),
});

export const createPromoCodeSchema = z.object({
  tenant: tenantSlugSchema,
  input: z.object({
    productionId: positiveIntIdSchema.nullable().optional(),
    code: z.string().trim().min(1, "Promo code is required.").max(64),
    discountType: z.enum(["percent", "fixed", "comp"]),
    discountValue: z.number().min(0).max(1_000_000),
    maxUses: z.number().int().positive().max(1_000_000).nullable().optional(),
  }),
});

export const togglePromoCodeSchema = z.object({
  tenant: tenantSlugSchema,
  promoId: positiveIntIdSchema,
  active: z.boolean(),
});

export const validatePromoCodeSchema = z.object({
  tenant: tenantSlugSchema,
  rawCode: z.string().trim().min(1, "Promo code is required.").max(64),
  unitPriceCents: z.number().int().min(0).max(10_000_000),
  quantity: z.number().int().min(1).max(100),
});

export const updateAssignmentCastTrackSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  assignmentId: positiveIntIdSchema,
  castTrack: z.string().trim().max(80),
});

export const submitFamilyConflictSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  input: z.object({
    studentExternalId: positiveIntIdSchema,
    eventExternalId: positiveIntIdSchema.nullable().optional(),
    conflictType: z.string().trim().min(1, "Conflict type is required.").max(80),
    notes: z.string().max(2_000, "Notes are too long."),
  }),
});

export const updateFamilyConflictSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  conflictId: positiveIntIdSchema,
  input: z.object({
    conflictType: z.string().trim().min(1, "Conflict type is required.").max(80),
    notes: z.string().max(2_000, "Notes are too long."),
  }),
});

export const withdrawFamilyConflictSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  conflictId: positiveIntIdSchema,
});

export const sendRehearsalReportEmailSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  input: z.object({
    reportDate: z.string().trim().min(1, "Report date is required.").max(64),
    presentCount: z.number().int().min(0).max(10_000),
    lateNames: z.array(z.string().max(120)).max(500),
    absentNames: z.array(z.string().max(120)).max(500),
    highlights: z.string().max(10_000, "Highlights text is too long."),
    techCostumeNotes: z.string().max(10_000, "Tech/costume notes are too long."),
  }),
});

// ==============================================================================
// 4. CAST PUBLISHING SERVER ACTIONS (app/actions/cast-publishing.ts)
// ==============================================================================

export const getCastPublishStateSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
});

export const toggleCastPublishedSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  publish: z.boolean(),
});

export const sendCallbackInvitesSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  customMessage: z.string().max(4_000, "Custom message is too long."),
});

export const sendCastNotificationsSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  mode: z.enum(["cast_only", "all"]),
  customMessage: z.string().max(4_000, "Custom message is too long."),
});
