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

// ==============================================================================
// 5. WARDROBE & MEASUREMENTS SERVER ACTIONS (app/actions/wardrobe.ts)
// ==============================================================================

const optionalMeasurementNumberSchema = z
  .number()
  .finite("Measurement must be a valid number.")
  .min(0, "Measurement cannot be negative.")
  .max(200, "Measurement is out of range.")
  .nullable()
  .optional();

export const getGarmentInventoryWithQrSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema.optional(),
});

export const upsertGarmentInputSchema = z.object({
  sku: z.string().trim().max(80).optional(),
  category: z.string().trim().min(1, "Category is required.").max(80),
  binLocation: z.string().trim().max(120).optional(),
  photoUrl: z.string().trim().max(2_000).nullable().optional(),
  chest: optionalMeasurementNumberSchema,
  waist: optionalMeasurementNumberSchema,
  hips: optionalMeasurementNumberSchema,
  inseam: optionalMeasurementNumberSchema,
  girth: optionalMeasurementNumberSchema,
  neck: optionalMeasurementNumberSchema,
  hatHead: optionalMeasurementNumberSchema,
  shoeSize: optionalMeasurementNumberSchema,
  gloveSize: z.string().trim().max(32).nullable().optional(),
  status: z.string().trim().max(64).optional(),
  notes: z.string().max(2_000, "Notes are too long.").optional(),
});

export const createGarmentItemSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  input: upsertGarmentInputSchema,
});

export const updateGarmentItemSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  garmentId: positiveIntIdSchema,
  input: upsertGarmentInputSchema,
});

export const deleteGarmentItemSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  garmentId: positiveIntIdSchema,
});

export const checkoutGarmentItemSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  garmentId: positiveIntIdSchema,
  input: z.object({
    status: z.string().trim().min(1, "Status is required.").max(64),
    assignedProductionId: positiveIntIdSchema.nullable().optional(),
    assignedPersonId: positiveIntIdSchema.nullable().optional(),
  }),
});

export const lookupGarmentBySkuSchema = z.object({
  tenant: tenantSlugSchema,
  skuOrQr: z.string().trim().min(1, "SKU or QR code is required.").max(160),
});

export const saveActorMeasurementsSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  personId: positiveIntIdSchema,
  data: z.object({
    height: optionalMeasurementNumberSchema,
    chest: optionalMeasurementNumberSchema,
    waist: optionalMeasurementNumberSchema,
    hips: optionalMeasurementNumberSchema,
    inseam: optionalMeasurementNumberSchema,
    girth: optionalMeasurementNumberSchema,
    neck: optionalMeasurementNumberSchema,
    hatHead: optionalMeasurementNumberSchema,
    shoeSize: optionalMeasurementNumberSchema,
    gloveSize: z.string().trim().max(32).nullable().optional(),
  }),
});

// ==============================================================================
// 6. EDUCATION PROPOSAL REVIEW (app/lib/actions.ts)
// ==============================================================================

export const reviewClassProposalSchema = z.object({
  tenant: tenantSlugSchema,
  classId: positiveIntIdSchema,
  decision: z.enum(["Approved", "Rejected"]),
});

export function isValidHttpsSyllabusUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export const syllabusUrlSchema = z
  .string()
  .trim()
  .max(2_000, "Syllabus URL is too long.")
  .refine(
    (val) => val === "" || isValidHttpsSyllabusUrl(val),
    "Syllabus URL must be a valid https:// document link."
  )
  .nullable();

export const updateClassSyllabusSchema = z.object({
  tenant: tenantSlugSchema,
  classId: positiveIntIdSchema,
  syllabusUrl: syllabusUrlSchema,
});

// ==============================================================================
// 7. COMMITTEES SERVER ACTIONS (app/actions/committees.ts)
// ==============================================================================

export const submitCommitteeReportSchema = z.object({
  tenant: tenantSlugSchema,
  data: z.object({
    productionId: z.union([positiveIntIdSchema, z.string().trim().min(1).max(32)]).nullable().optional(),
    submitterId: z.union([positiveIntIdSchema, z.string().trim().min(1).max(32)]).nullable().optional(),
    committeeName: z.string().trim().min(1, "Committee name is required.").max(120),
    phase: z.string().trim().max(64).optional(),
    progressUpdate: z.string().max(10_000, "Progress update is too long.").optional(),
    attendanceNotes: z.string().max(5_000, "Attendance notes are too long.").optional(),
    blockers: z.string().max(5_000, "Blockers text is too long.").optional(),
    completion: z.union([z.number().min(0).max(100), z.string().trim().max(16)]).optional(),
    moneySpent: z.union([z.number().min(0).max(1_000_000), z.string().trim().max(32)]).optional(),
  }),
});

export const saveCommitteeAssignmentsSchema = z.object({
  tenant: tenantSlugSchema,
  phase: z.enum(["Pre-Show", "Show Week"]),
  assignments: z.record(z.string().max(32), z.string().max(120)),
  chairs: z.record(z.string().max(32), z.boolean()),
});

export const addCommitteeVolunteerSchema = z.object({
  tenant: tenantSlugSchema,
  data: z.object({
    name: z.string().trim().min(1, "Volunteer name is required.").max(120),
    email: z.string().trim().max(254),
    phone: z.string().trim().max(40),
  }),
});

export const updateCommitteeVolunteerSchema = z.object({
  tenant: tenantSlugSchema,
  rowId: positiveIntIdSchema,
  data: z.object({
    name: z.string().trim().min(1, "Volunteer name is required.").max(120),
    email: z.string().trim().max(254),
    phone: z.string().trim().max(40),
  }),
});

export const deleteCommitteeVolunteerSchema = z.object({
  tenant: tenantSlugSchema,
  rowId: positiveIntIdSchema,
});

export const saveCommitteeTargetsSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  targets: z.record(z.string().max(120), z.number().finite().min(0).max(10_000)),
});

export const saveVenueCostEstimatesSchema = z.object({
  tenant: tenantSlugSchema,
  estimates: z.record(z.string().max(32), z.number().finite().min(0).max(10_000_000)),
});

// ==============================================================================
// 8. AUDITION PANEL SERVER ACTIONS (app/actions/audition-panel.ts)
// ==============================================================================

const ALLOWED_AUDITION_VIDEO_HOST_PATTERNS = [
  /(^|\.)youtube\.com$/i,
  /(^|\.)youtu\.be$/i,
  /(^|\.)youtube-nocookie\.com$/i,
  /(^|\.)drive\.google\.com$/i,
  /(^|\.)docs\.google\.com$/i,
  /(^|\.)digitaloceanspaces\.com$/i,
  /(^|\.)amazonaws\.com$/i,
  /(^|\.)vercel-storage\.com$/i,
];

export function isValidHttpsAuditionVideoUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (
    trimmed.startsWith("/api/media/") &&
    !trimmed.includes("..") &&
    !trimmed.includes("\\") &&
    !/[\x00-\x1f\x7f]/.test(trimmed) &&
    trimmed.length > "/api/media/".length
  ) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    return ALLOWED_AUDITION_VIDEO_HOST_PATTERNS.some((re) => re.test(parsed.hostname));
  } catch {
    return false;
  }
}

export const auditionVideoUrlSchema = z
  .string()
  .trim()
  .max(2_000, "Video URL is too long.")
  .refine(
    (val) => val === "" || isValidHttpsAuditionVideoUrl(val),
    "Video URL must be a valid https:// YouTube, Google Drive, or cloud storage link."
  )
  .nullable();

const judgeScoreSchema = z
  .number()
  .finite("Score must be a valid number.")
  .min(0, "Score must be between 0 and 10.")
  .max(10, "Score must be between 0 and 10.")
  .nullable()
  .optional();

export const fetchAuditionDeckDataSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  callbacksOnly: z.boolean().optional(),
});

export const saveJudgeBallotSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  auditionId: positiveIntIdSchema,
  input: z.object({
    round: z.enum(["audition", "callback"]).optional(),
    judgeRoleOverride: z.string().trim().max(80).optional(),
    vocalScore: judgeScoreSchema,
    actingScore: judgeScoreSchema,
    danceScore: judgeScoreSchema,
    stagePresenceScore: judgeScoreSchema,
    callbackVote: z.string().trim().max(64).nullable().optional(),
    suggestedRoles: z.string().max(1_000, "Suggested roles text is too long.").optional(),
    notes: z.string().max(5_000, "Judge notes are too long.").optional(),
  }),
});

export const saveAuditionVideoSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  auditionId: positiveIntIdSchema,
  videoKind: z.enum(["audition", "dance", "callback"]),
  videoUrl: auditionVideoUrlSchema,
});

export const saveGroupDanceVideoSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  auditionIds: z.array(positiveIntIdSchema).min(1, "Select at least one audition.").max(200),
  videoUrl: auditionVideoUrlSchema,
});

export const toggleCallbackSelectionSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  auditionId: positiveIntIdSchema,
  isCalledBack: z.boolean(),
  callbackGroup: z.string().trim().max(120).optional(),
});

export const bulkCreateAuditionSlotsSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  slots: z
    .array(
      z.object({
        timeLabel: z.string().trim().min(1, "Time label is required.").max(80),
        dateTime: z.string().trim().min(1, "Date/time is required.").max(80),
        capacity: z.number().int().min(1, "Capacity must be at least 1.").max(500),
      })
    )
    .min(1, "At least one audition slot is required.")
    .max(200),
});

// ---------------------------------------------------------------------------
// Venue Spaces, Rental Rates & Church Lease Tracker
// ---------------------------------------------------------------------------

const optionalIsoDateSchema = z
  .string()
  .trim()
  .refine((val) => val === "" || /^\d{4}-\d{2}-\d{2}$/.test(val), {
    message: "Date must be in YYYY-MM-DD format.",
  })
  .nullable()
  .optional();

export const createVenueSpaceSchema = z.object({
  tenant: tenantSlugSchema,
  venueId: positiveIntIdSchema,
  name: z.string().trim().min(1, "Space name is required.").max(120),
  capacity: z.number().int().min(0, "Capacity cannot be negative.").max(25_000).nullable().optional(),
  notes: z.string().trim().max(500, "Notes/equipment text is too long.").nullable().optional(),
  squareFootage: z
    .number()
    .int()
    .min(0, "Square footage cannot be negative.")
    .max(1_000_000)
    .nullable()
    .optional(),
});

export const updateVenueSpaceSchema = z.object({
  tenant: tenantSlugSchema,
  spaceId: positiveIntIdSchema,
  name: z.string().trim().min(1, "Space name is required.").max(120),
  capacity: z.number().int().min(0, "Capacity cannot be negative.").max(25_000).nullable().optional(),
  notes: z.string().trim().max(500, "Notes/equipment text is too long.").nullable().optional(),
  squareFootage: z
    .number()
    .int()
    .min(0, "Square footage cannot be negative.")
    .max(1_000_000)
    .nullable()
    .optional(),
});

export const deleteVenueSpaceSchema = z.object({
  tenant: tenantSlugSchema,
  spaceId: positiveIntIdSchema,
});

export const rentalRateUnitTypeSchema = z.enum(["hourly", "daily", "flat", "weekend"]);

export const createVenueRentalRateSchema = z.object({
  tenant: tenantSlugSchema,
  venueId: positiveIntIdSchema,
  name: z.string().trim().min(1, "Rate label is required.").max(140),
  unitType: rentalRateUnitTypeSchema,
  rateCents: z
    .number()
    .int("Rate must be a whole number of cents.")
    .min(0, "Rate cannot be negative.")
    .max(50_000_000, "Rate exceeds maximum allowed amount."),
  spaceId: positiveIntIdSchema.nullable().optional(),
});

export const updateVenueRentalRateSchema = z.object({
  tenant: tenantSlugSchema,
  rateId: positiveIntIdSchema,
  name: z.string().trim().min(1, "Rate label is required.").max(140),
  unitType: rentalRateUnitTypeSchema,
  rateCents: z
    .number()
    .int("Rate must be a whole number of cents.")
    .min(0, "Rate cannot be negative.")
    .max(50_000_000, "Rate exceeds maximum allowed amount."),
  spaceId: positiveIntIdSchema.nullable().optional(),
});

export const deleteVenueRentalRateSchema = z.object({
  tenant: tenantSlugSchema,
  rateId: positiveIntIdSchema,
});

export const saveVenueLeaseMetadataSchema = z.object({
  tenant: tenantSlugSchema,
  venueId: positiveIntIdSchema,
  lease: z.object({
    leaseStart: optionalIsoDateSchema,
    leaseEnd: optionalIsoDateSchema,
    noticeDeadline: optionalIsoDateSchema,
    depositAmountCents: z
      .number()
      .int("Deposit must be a whole number of cents.")
      .min(0, "Deposit cannot be negative.")
      .max(50_000_000, "Deposit exceeds maximum allowed amount.")
      .nullable()
      .optional(),
    depositPaid: z.boolean().optional(),
    insuranceCertOnFile: z.boolean().optional(),
    contactNotes: z.string().trim().max(2_000, "Contact notes are too long.").nullable().optional(),
  }),
});

export const sendPanelCallbackInvitesSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  auditionIds: z
    .array(positiveIntIdSchema)
    .min(1, "Select at least one callback performer.")
    .max(200, "Too many performers selected at once."),
  callbackDetails: z.object({
    dateTime: z.string().trim().min(1, "Callback date & time is required.").max(160),
    location: z.string().trim().min(1, "Callback location or room is required.").max(200),
    prepNotes: z.string().trim().max(3_000, "Preparation notes are too long.").optional().default(""),
    confirmResend: z.boolean().optional().default(false),
  }),
});

export const saveCommitteeBudgetsSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  budgets: z
    .record(
      z.string().trim().min(1, "Committee name is required.").max(120),
      z
        .number()
        .int("Budget cap must be a whole number of cents.")
        .min(0, "Budget cap cannot be negative.")
        .max(50_000_000, "Budget cap exceeds maximum allowed amount.")
    )
    .refine((obj) => Object.keys(obj).length <= 100, {
      message: "Too many committee budget entries.",
    }),
});

export const bulkReturnShowGarmentsSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
});

export const updateStageClockSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  command: z.discriminatedUnion("action", [
    z.object({
      action: z.literal("start"),
      label: z.string().trim().min(1, "Timer label is required.").max(80),
      durationSeconds: z
        .number()
        .int("Duration must be whole seconds.")
        .min(0, "Duration cannot be negative.")
        .max(14_400, "Duration cannot exceed 4 hours."),
    }),
    z.object({ action: z.literal("pause") }),
    z.object({ action: z.literal("resume") }),
    z.object({ action: z.literal("reset") }),
    z.object({
      action: z.literal("adjust"),
      deltaSeconds: z
        .number()
        .int("Adjustment must be whole seconds.")
        .min(-3_600)
        .max(3_600),
    }),
    z.object({
      action: z.literal("hold"),
      holdReason: z.string().trim().max(140, "Hold reason is too long.").optional().default(""),
    }),
    z.object({ action: z.literal("clear_hold") }),
    z.object({
      action: z.literal("callout"),
      message: z.string().trim().min(1, "Callout message is required.").max(180),
      urgency: z.enum(["info", "warning", "urgent"]).optional().default("warning"),
    }),
    z.object({ action: z.literal("clear_callout") }),
  ]),
});

export const runTimingTypeSchema = z.enum(["rehearsal", "dress", "performance"]);

export const startRunTimingSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  runLabel: z.string().trim().min(1, "Run label is required.").max(120),
  runType: runTimingTypeSchema.default("performance"),
  initialSceneId: positiveIntIdSchema.nullable().optional(),
  initialSceneLabel: z.string().trim().max(160).nullable().optional(),
  initialActLabel: z.string().trim().max(60).nullable().optional(),
});

export const logRunTimingSplitSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  runId: positiveIntIdSchema,
  sceneId: positiveIntIdSchema.nullable().optional(),
  sceneLabel: z.string().trim().min(1, "Scene or segment label is required.").max(160),
  actLabel: z.string().trim().min(1, "Act label is required.").max(60).default("Act I"),
});

export const finishRunTimingSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  runId: positiveIntIdSchema,
});

export const deleteRunTimingSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  runId: positiveIntIdSchema,
});

export const saveActorMicAssignmentSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  personId: positiveIntIdSchema,
  micNumber: z.string().trim().max(40, "Mic channel label is too long.").nullable().optional(),
});

export const saveMicPlotDcaConfigSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  config: z.object({
    dcaLabels: z.record(z.enum(["1", "2", "3", "4", "5", "6", "7", "8"]), z.string().trim().max(40)),
    bySceneId: z.record(
      z.string().trim().min(1).max(32),
      z.object({
        dcaChannels: z.record(
          z.enum(["1", "2", "3", "4", "5", "6", "7", "8"]),
          z.array(z.string().trim().min(1).max(40)).max(64)
        ),
        swapNote: z.string().trim().max(300).optional(),
      })
    ),
  }),
});

export const scriptCueDepartmentSchema = z.enum([
  "LX",
  "SQ",
  "FLY",
  "SPOT",
  "DECK",
  "PROJECTION",
]);

export const upsertScriptCueFlagSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  cue: z.object({
    id: z.string().trim().min(1).max(64).optional(),
    sceneId: z.string().trim().min(1, "Scene ID is required").max(120),
    lineIndex: z.coerce.number().int().min(0).max(50000),
    department: scriptCueDepartmentSchema,
    cueNumber: z.string().trim().min(1, "Cue number is required").max(32),
    label: z.string().trim().max(160).default(""),
    warnOffsetLines: z.coerce.number().int().min(0).max(50).default(3),
    autoFollowSec: z.coerce.number().positive().max(3600).nullable().optional(),
  }),
});

export const deleteScriptCueFlagSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  cueId: z.string().trim().min(1, "Cue ID is required").max(64),
});

export const updateLiveCaptionSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  caption: z.object({
    sceneId: z.string().trim().max(120).nullable().optional(),
    lineIndex: z.coerce.number().int().min(0).max(50000).nullable().optional(),
    speaker: z.string().trim().max(120).nullable().optional(),
    text: z.string().trim().max(1200).default(""),
    isBlackout: z.boolean().default(false),
  }),
});

export const sendDailyCallEmailSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  eventId: positiveIntIdSchema.nullable().optional(),
  eventTitle: z.string().trim().min(1, "Event title is required").max(160),
  eventDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Event date must be YYYY-MM-DD"),
  startTime: z.string().trim().min(1, "Start time is required").max(32),
  endTime: z.string().trim().min(1, "End time is required").max(32),
  location: z.string().trim().max(240).optional().default(""),
  notes: z.string().trim().max(2000).optional().default(""),
  selectedSceneIds: z
    .array(positiveIntIdSchema)
    .min(1, "Select at least one scene")
    .max(200),
  confirmWithConflicts: z.boolean().default(false),
});

export const presetDeckSideSchema = z.enum(["SL", "SR", "ONSTAGE", "HAND_PROP"]);

export const togglePresetDeckItemSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  itemId: z.string().trim().min(1, "Item ID is required").max(160),
  checked: z.boolean(),
});

export const addManualPresetDeckItemSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  sceneId: positiveIntIdSchema,
  label: z.string().trim().min(1, "Item label is required").max(160),
  deckSide: presetDeckSideSchema,
  locationLabel: z.string().trim().max(160).optional().default(""),
  assignedTo: z.string().trim().max(120).optional().default(""),
  notes: z.string().trim().max(400).optional().default(""),
});

export const deleteManualPresetDeckItemSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  itemId: z.string().trim().min(1).max(160),
});

export const resetPresetDeckChecksSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
});

export const quickChangeWingSchema = z.enum(["SL", "SR", "Dressing Room"]);

export const saveQuickChangeOverrideSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  transitionKey: z.string().trim().min(1, "Transition key is required").max(160),
  wingLocation: quickChangeWingSchema.optional(),
  assignedDresser: z.string().trim().max(120).optional().default(""),
  turnaroundOverrideSec: z.coerce.number().int().min(0).max(3600).nullable().optional(),
  fromCostume: z.string().trim().max(160).optional(),
  toCostume: z.string().trim().max(160).optional(),
  notes: z.string().trim().max(400).optional(),
});

export const addManualQuickChangeSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  personId: positiveIntIdSchema,
  actorName: z.string().trim().min(1).max(120),
  fromSceneId: positiveIntIdSchema,
  toSceneId: positiveIntIdSchema,
  fromCostume: z.string().trim().min(1, "From costume is required").max(160),
  toCostume: z.string().trim().min(1, "To costume is required").max(160),
  wingLocation: quickChangeWingSchema.default("SL"),
  assignedDresser: z.string().trim().max(120).optional().default(""),
  turnaroundOverrideSec: z.coerce.number().int().min(0).max(3600).nullable().optional(),
  notes: z.string().trim().max(400).optional().default(""),
});

export const deleteManualQuickChangeSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  entryId: z.string().trim().min(1).max(160),
});

export const scriptRevisionColorSchema = z.enum([
  "White",
  "Blue",
  "Pink",
  "Yellow",
  "Green",
]);

export const scriptRevisionLineDiffSchema = z.object({
  sceneId: z.string().trim().min(1).max(120),
  sceneLabel: z.string().trim().min(1).max(200),
  elementId: z.string().trim().min(1).max(120),
  lineIndex: z.coerce.number().int().min(0).max(50000),
  changeType: z.enum(["added", "modified", "cut"]),
  characterIds: z.array(z.string().trim().min(1).max(120)).max(24).default([]),
  previousText: z.string().max(4000).optional(),
  currentText: z.string().max(4000).optional(),
});

export const publishScriptRevisionSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  versionLabel: z.string().trim().min(1, "Revision label is required").max(120),
  colorCode: scriptRevisionColorSchema,
  notes: z.string().trim().max(1000).optional().default(""),
  lineDiffs: z
    .array(scriptRevisionLineDiffSchema)
    .min(1, "At least one changed or cut line is required")
    .max(500),
  affectedCharacterIds: z.array(z.string().trim().min(1).max(120)).max(200).default([]),
});

export const notifyAffectedCastRevisionSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  revisionId: z.string().trim().min(1, "Revision ID is required").max(64),
  characterNameMap: z.record(z.string().max(120), z.string().max(120)).optional(),
});

export const saveTechDutySlotSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  eventId: positiveIntIdSchema,
  roleName: z.string().trim().min(1, "Role name is required").max(80),
  personId: positiveIntIdSchema.nullable().optional(),
  personName: z.string().trim().max(120).optional().default(""),
  confirmed: z.boolean().optional().default(false),
  notes: z.string().trim().max(300).optional().default(""),
});

export const addCustomTechRoleSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  roleName: z.string().trim().min(1, "Role name is required").max(80),
});

export const cloneTechEventRosterSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  sourceEventId: positiveIntIdSchema,
  targetEventId: positiveIntIdSchema,
});

export const propCategorySchema = z.enum([
  "prop",
  "set_piece",
  "av_gear",
  "lighting",
  "sound",
  "furniture",
  "other",
]);

export const propConditionSchema = z.enum([
  "excellent",
  "good",
  "fair",
  "needs_repair",
  "retired",
]);

export const createPropInventoryItemSchema = z.object({
  tenant: tenantSlugSchema,
  name: z.string().trim().min(1, "Item name is required").max(160),
  sku: z.string().trim().max(48).optional().default(""),
  category: propCategorySchema.default("prop"),
  condition: propConditionSchema.default("good"),
  binLocation: z.string().trim().max(160).optional().default(""),
  quantityTotal: z.coerce.number().int().min(1, "Quantity must be at least 1").max(10000).default(1),
  replacementValueCents: z.coerce.number().int().min(0).max(50_000_000).nullable().optional(),
  rentalEligible: z.boolean().default(true),
  notes: z.string().trim().max(1000).optional().default(""),
});

export const updatePropInventoryItemSchema = z.object({
  tenant: tenantSlugSchema,
  itemId: positiveIntIdSchema,
  name: z.string().trim().min(1, "Item name is required").max(160),
  sku: z.string().trim().min(1, "SKU is required").max(48),
  category: propCategorySchema,
  condition: propConditionSchema,
  binLocation: z.string().trim().max(160).optional().default(""),
  quantityTotal: z.coerce.number().int().min(1).max(10000),
  replacementValueCents: z.coerce.number().int().min(0).max(50_000_000).nullable().optional(),
  rentalEligible: z.boolean(),
  notes: z.string().trim().max(1000).optional().default(""),
});

export const deletePropInventoryItemSchema = z.object({
  tenant: tenantSlugSchema,
  itemId: positiveIntIdSchema,
});

export const rentalCustomerTypeSchema = z.enum([
  "school",
  "church",
  "community_theater",
  "university",
  "commercial",
  "individual",
]);

export const rentalDepositTierSchema = z.enum([
  "standard",
  "reduced",
  "waived",
  "high_value",
]);

const optionalEmailSchema = z
  .string()
  .trim()
  .max(160)
  .refine(
    (val) => val === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
    "Please enter a valid email address"
  )
  .optional()
  .default("");

const optionalTaxExemptDateSchema = z
  .string()
  .trim()
  .refine(
    (val) => val === "" || /^\d{4}-\d{2}-\d{2}$/.test(val),
    "Date must be in YYYY-MM-DD format"
  )
  .nullable()
  .optional()
  .transform((val) => (val && val.length > 0 ? val : null));

const rentalCustomerFieldsShape = {
  tenant: tenantSlugSchema,
  name: z.string().trim().min(1, "Organization or renter name is required").max(160),
  customerType: rentalCustomerTypeSchema.default("community_theater"),
  contactName: z.string().trim().max(120).optional().default(""),
  contactEmail: optionalEmailSchema,
  contactPhone: z.string().trim().max(40).optional().default(""),
  billingAddress: z.string().trim().max(400).optional().default(""),
  taxExempt: z.boolean().default(false),
  taxExemptCert: z.string().trim().max(80).optional().default(""),
  taxExemptExpires: optionalTaxExemptDateSchema,
  depositTier: rentalDepositTierSchema.default("standard"),
  doNotRent: z.boolean().optional().default(false),
  standingReason: z.string().trim().max(300).optional().default(""),
  notes: z.string().trim().max(1000).optional().default(""),
};

function refineTaxExemptCert(
  data: { taxExempt: boolean; taxExemptCert?: string },
  ctx: z.RefinementCtx
) {
  if (data.taxExempt && (!data.taxExemptCert || data.taxExemptCert.trim().length === 0)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["taxExemptCert"],
      message: "Tax-exempt certificate ID is required when Tax-Exempt is enabled",
    });
  }
}

export const createRentalCustomerSchema = z
  .object(rentalCustomerFieldsShape)
  .superRefine(refineTaxExemptCert);

export const updateRentalCustomerSchema = z
  .object({
    ...rentalCustomerFieldsShape,
    customerId: positiveIntIdSchema,
  })
  .superRefine(refineTaxExemptCert);

export const deleteRentalCustomerSchema = z.object({
  tenant: tenantSlugSchema,
  customerId: positiveIntIdSchema,
});

export const rentalOrderStatusSchema = z.enum([
  "draft",
  "reserved",
  "checked_out",
  "returned",
  "closed",
  "cancelled",
]);

export const rentalRateBasisSchema = z.enum(["daily", "weekly", "flat"]);

const requiredIsoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format");

export const rentalOrderLineInputSchema = z.object({
  propId: positiveIntIdSchema,
  quantity: z.coerce.number().int().min(1, "Quantity must be at least 1").max(1000),
  rateBasis: rentalRateBasisSchema.optional(),
  unitRateOverrideCents: z.coerce
    .number()
    .int()
    .min(0)
    .max(50_000_000)
    .nullable()
    .optional(),
});

export const createRentalOrderSchema = z
  .object({
    tenant: tenantSlugSchema,
    customerId: positiveIntIdSchema,
    status: z.enum(["draft", "reserved"]).default("reserved"),
    pickupOn: requiredIsoDateSchema,
    dueOn: requiredIsoDateSchema,
    discountCents: z.coerce.number().int().min(0).max(50_000_000).default(0),
    taxRateBps: z.coerce.number().int().min(0).max(2500).default(825),
    notes: z.string().trim().max(1000).optional().default(""),
    items: z
      .array(rentalOrderLineInputSchema)
      .min(1, "Select at least one prop or tech item")
      .max(100),
  })
  .superRefine((data, ctx) => {
    if (data.dueOn < data.pickupOn) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dueOn"],
        message: "Return date must be on or after pickup date",
      });
    }
  });

export const updateRentalOrderStatusSchema = z.object({
  tenant: tenantSlugSchema,
  orderId: positiveIntIdSchema,
  status: rentalOrderStatusSchema,
});

export const saveRentalItemRateSchema = z
  .object({
    tenant: tenantSlugSchema,
    rateId: positiveIntIdSchema.optional(),
    itemType: z.enum(["garment", "tech", "prop"]).default("prop"),
    category: z.string().trim().max(64).nullable().optional(),
    dailyCents: z.coerce.number().int().min(0).max(50_000_000).nullable().optional(),
    weeklyCents: z.coerce.number().int().min(0).max(50_000_000).nullable().optional(),
    flatCents: z.coerce.number().int().min(0).max(50_000_000).nullable().optional(),
    depositCents: z.coerce.number().int().min(0).max(50_000_000).default(0),
    bufferDays: z.coerce.number().int().min(0).max(30).default(0),
    active: z.boolean().default(true),
  })
  .superRefine((data, ctx) => {
    if (
      data.dailyCents == null &&
      data.weeklyCents == null &&
      data.flatCents == null
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dailyCents"],
        message: "Provide at least one rate (daily, weekly, or flat)",
      });
    }
  });

export const rentalPaymentMethodSchema = z.enum([
  "stripe",
  "check",
  "ach",
  "po",
  "cash",
]);

export const rentalDepositActionSchema = z.enum([
  "hold",
  "refund",
  "forfeit",
  "pending",
]);

export const returnInspectionConditionSchema = z.enum([
  "returned_good",
  "damaged",
  "missing",
]);

export const recordRentalPaymentSchema = z.object({
  tenant: tenantSlugSchema,
  orderId: positiveIntIdSchema,
  amountCents: z.coerce.number().int().min(1, "Payment amount must be greater than 0").max(50_000_000),
  paymentMethod: rentalPaymentMethodSchema.default("stripe"),
  paymentReference: z.string().trim().max(120).optional().default(""),
});

export const updateRentalDepositSchema = z.object({
  tenant: tenantSlugSchema,
  orderId: positiveIntIdSchema,
  action: rentalDepositActionSchema,
  notes: z.string().trim().max(400).optional().default(""),
});

export const completeRentalReturnInspectionSchema = z.object({
  tenant: tenantSlugSchema,
  orderId: positiveIntIdSchema,
  returnedOn: requiredIsoDateSchema,
  dailyLateRateCents: z.coerce.number().int().min(0).max(5_000_000).default(0),
  lateFeeOverrideCents: z.coerce.number().int().min(0).max(50_000_000).nullable().optional(),
  inspectionNotes: z.string().trim().max(1000).optional().default(""),
  closeOrder: z.boolean().optional().default(true),
  items: z
    .array(
      z.object({
        orderItemId: positiveIntIdSchema,
        condition: returnInspectionConditionSchema,
        quantityAffected: z.coerce.number().int().min(0).max(1000).optional().default(1),
        damageFeeCents: z.coerce.number().int().min(0).max(50_000_000).default(0),
        notes: z.string().trim().max(400).optional().default(""),
      })
    )
    .min(1, "At least one item inspection entry is required"),
});

export const sendRentalInvoiceEmailSchema = z.object({
  tenant: tenantSlugSchema,
  orderId: positiveIntIdSchema,
});


