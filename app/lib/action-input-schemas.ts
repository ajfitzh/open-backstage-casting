// Zod input schemas for server actions that previously parsed arguments by hand.
// Shared primitives and error formatting stay in action-schemas.ts.
import { z } from "zod";
import {
  emailSchema,
  positiveIntIdSchema,
  tenantSlugSchema,
} from "./action-schemas.ts";

const optText = (max: number) => z.string().max(max).optional();
const optNullableText = (max: number) => z.string().max(max).nullable().optional();
const optId = positiveIntIdSchema.nullable().optional();
const requiredText = (max: number, message: string) =>
  z.string().trim().min(1, message).max(max, message);
const optionalEmail = z
  .union([
    z.literal(""),
    z.string().trim().email("A valid email address is required.").max(254),
  ])
  .optional();

export const tenantOnlySchema = z.object({
  tenant: tenantSlugSchema,
});

export const tenantProductionSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
});

export const optionalProductionSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema.nullish(),
});

export function tenantIdSchema(idField: string) {
  return z.object({
    tenant: tenantSlugSchema,
    [idField]: positiveIntIdSchema,
  });
}

export function tenantIdsSchema(idFields: string[]) {
  const shape: Record<string, z.ZodTypeAny> = { tenant: tenantSlugSchema };
  for (const field of idFields) shape[field] = positiveIntIdSchema;
  return z.object(shape);
}

const personFields = {
  fullName: optText(200),
  email: optionalEmail,
  phone: optText(40),
  dateOfBirth: optText(40),
  gender: optText(40),
  roles: z.array(z.string().trim().max(80)).max(30).optional(),
  address: optText(300),
  city: optText(120),
  medicalNotes: optText(4000),
  emergencyContactName: optText(160),
  emergencyContactPhone: optText(40),
};

export const createPersonAdminSchema = z.object({
  tenant: tenantSlugSchema,
  input: z.object({
    fullName: requiredText(200, "A name is required."),
    email: personFields.email,
    phone: personFields.phone,
    dateOfBirth: personFields.dateOfBirth,
    gender: personFields.gender,
    roles: personFields.roles,
    address: personFields.address,
    city: personFields.city,
    medicalNotes: personFields.medicalNotes,
    emergencyContactName: personFields.emergencyContactName,
    emergencyContactPhone: personFields.emergencyContactPhone,
  }),
});

export const updatePersonAdminSchema = z.object({
  tenant: tenantSlugSchema,
  personId: positiveIntIdSchema,
  input: z.object({
    ...personFields,
    fullName: optText(200),
  }),
});

export const setLinkedAppleEmailSchema = z.object({
  tenant: tenantSlugSchema,
  personId: positiveIntIdSchema,
  linkedEmail: z
    .union([
      z.literal(""),
      z.null(),
      z.string().trim().email("A valid Apple ID email is required.").max(254),
    ])
    .optional(),
});

export const createStaffPositionSchema = z.object({
  tenant: tenantSlugSchema,
  roleName: requiredText(120, "Role name is required."),
  department: optText(120),
});

export const updateShowTeamMemberSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  assignmentId: positiveIntIdSchema,
  input: z.object({
    personId: optId,
    positionId: optId,
  }),
});

export const setSeasonSlotAssignmentSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  roleName: requiredText(120, "Role name is required."),
  personId: positiveIntIdSchema.nullable(),
});

export const addWalkInAuditionSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  input: z.object({
    existingPersonId: optId,
    fullName: optText(200),
    email: personFields.email,
    phone: optText(40),
    slotId: optId,
    status: optText(80),
    paidFees: z.boolean().optional(),
    signedAgreement: z.boolean().optional(),
    auditionNumber: optText(40),
    vocalRange: optText(80),
    preferredRoles: optText(2000),
  }),
});

export const updateAuditionAdminSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  auditionId: positiveIntIdSchema,
  input: z.object({
    status: optText(80),
    paidFees: z.boolean().optional(),
    productionFeeStatus: optText(80),
    signedAgreement: z.boolean().optional(),
    measurementsTaken: z.boolean().optional(),
    auditionNumber: optText(40),
    slotId: optId,
    vocalRange: optText(80),
    hairColor: optText(80),
    preferredRoles: optText(2000),
    otherTalents: optText(4000),
    adminNotes: optText(8000),
  }),
});

export const dropOrSwapCastMemberSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  personId: positiveIntIdSchema,
  replacementPersonId: optId,
});

export const addCommitteeVolunteerLinkedSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  input: z.object({
    existingPersonId: optId,
    name: optText(200),
    email: personFields.email,
    phone: optText(40),
    assignedPreShow: optNullableText(200),
    assignedShowWeek: optNullableText(200),
    isChair: z.boolean().optional(),
  }),
});

export const updateProductionDetailsSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  input: z.object({
    title: optText(300),
    status: optText(40),
    location: optText(200),
    productionFee: z.number().finite().min(0).max(1_000_000).optional(),
    ticketPriceStandard: z.number().finite().min(0).max(1_000_000).optional(),
    ticketPriceAtDoor: z.number().finite().min(0).max(1_000_000).optional(),
    seasonId: optId,
    firstRehearsalDate: optNullableText(40),
    openingNight: optNullableText(40),
    closingNight: optNullableText(40),
  }),
});

export const createShowEventSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  input: z.object({
    eventDate: requiredText(40, "Event date is required."),
    startTime: optText(20),
    endTime: optText(20),
    eventType: requiredText(80, "Event type is required."),
    isRequired: z.boolean().optional(),
    notes: optText(8000),
  }),
});

export const createShowSceneSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  input: z.object({
    sceneName: requiredText(200, "Scene name is required."),
    act: optText(80),
    sceneType: optText(80),
    sortOrder: z.number().int().min(0).max(100_000).optional(),
    pages: optText(80),
  }),
});

export const updateShowSceneSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  sceneId: positiveIntIdSchema,
  input: z.object({
    sceneName: optText(200),
    act: optText(80),
    sceneType: optText(80),
    sortOrder: z.number().int().min(0).max(100_000).optional(),
  }),
});

export const createShowConflictSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  input: z.object({
    personId: positiveIntIdSchema,
    eventId: optId,
    conflictType: requiredText(80, "Conflict type is required."),
    notes: optText(4000),
  }),
});

export const createAcademyClassSchema = z.object({
  tenant: tenantSlugSchema,
  input: z.object({
    className: requiredText(200, "Class name is required."),
    sessionId: optId,
    sessionName: optText(200),
    teacherId: optId,
    spaceId: optId,
    location: optText(200),
    day: optText(40),
    timeSlot: optText(40),
    minAge: z.number().int().min(0).max(120).nullable().optional(),
    maxAge: z.number().int().min(0).max(120).nullable().optional(),
    type: optText(80),
    status: optText(80),
  }),
});

export const updateAcademyClassSchema = z.object({
  tenant: tenantSlugSchema,
  classId: positiveIntIdSchema,
  input: z.object({
    className: optText(200),
    teacherId: optId,
    spaceId: optId,
    location: optText(200),
    day: optText(40),
    timeSlot: optText(40),
    minAge: z.number().int().min(0).max(120).nullable().optional(),
    maxAge: z.number().int().min(0).max(120).nullable().optional(),
    type: optText(80),
    status: optText(80),
  }),
});

export const saveClassAttendanceSchema = z.object({
  tenant: tenantSlugSchema,
  classId: positiveIntIdSchema,
  dateIso: requiredText(40, "Attendance date is required."),
  statuses: z.record(z.string().regex(/^\d+$/, "Invalid student id."), z.string().max(40)).refine(
    (value) => Object.keys(value).length <= 2000,
    "Too many attendance rows."
  ),
});

export const updateMyProfileSchema = z.object({
  tenant: tenantSlugSchema,
  data: z.object({
    fullName: optText(200),
    phone: optText(40),
    address: optText(300),
    city: optText(120),
    dateOfBirth: optText(40),
    headshotUrl: optText(2000),
  }),
});

export const updateUserRolesSchema = z.object({
  tenant: tenantSlugSchema,
  personId: positiveIntIdSchema,
  roles: z.array(z.string().trim().min(1).max(80)).max(30),
});

export const setProductionStatusSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  status: z.string().trim().min(1, "Production status is required.").max(40),
});

export const createProductionSchema = z.object({
  tenant: tenantSlugSchema,
  data: z.object({
    title: z.string().max(300),
    status: optText(40),
    location: optText(200),
    productionFee: z.number().finite().min(0, "Production fee must be a valid non-negative number.").max(1_000_000).optional(),
    seasonId: optId,
    masterShowId: optId,
  }),
});

export const createAuditionSlotSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  data: z.object({
    timeLabel: z.string().max(160),
    dateTime: optText(40),
    capacity: z.number().int().min(1, "Capacity must be between 1 and 500.").max(500, "Capacity must be between 1 and 500."),
  }),
});

export const assignShowTeamMemberSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  personId: positiveIntIdSchema,
  positionId: positiveIntIdSchema,
});

export const updateProductionImageSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  imageUrl: z.string().trim().max(2000).nullable(),
});

export const registerUserSchema = z.object({
  tenant: tenantSlugSchema,
  data: z.object({
    firstName: requiredText(80, "First name is required."),
    lastName: requiredText(80, "Last name is required."),
    email: emailSchema,
    password: z.string().min(8, "Password must be at least 8 characters long.").max(128, "Password is too long."),
  }),
});

export const setAccountPasswordSchema = z.object({
  tenant: tenantSlugSchema,
  email: emailSchema,
  rawPassword: z.string().min(1, "Password is required.").max(128, "Password is too long."),
  rawToken: z.string().max(500).nullable().optional(),
});

export const upgradeGuestToUserSchema = z.object({
  tenant: tenantSlugSchema,
  email: emailSchema,
  passwordRaw: z.string().min(1, "Password is required.").max(128, "Password is too long."),
  rawToken: z.string().max(500).nullable().optional(),
});

export const toggleAttendanceSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  personId: positiveIntIdSchema,
  eventId: positiveIntIdSchema,
  action: z.enum(["IN", "OUT", "ABSENT"], { message: "Attendance action must be IN, OUT, or ABSENT." }),
  clientTimestamp: z.string().max(40).nullable().optional(),
});

export const saveCheckInSchema = z.object({
  tenant: tenantSlugSchema,
  auditionId: positiveIntIdSchema,
  status: z.string().trim().min(1, "Check-in status is required.").max(80),
  lobbyNote: z.string().max(4000),
  performerId: optId,
  updatedName: optText(200),
  updatedPhone: optText(40),
  updatedEmail: optionalEmail,
});

export const previewCallSheetSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  calledNames: z.array(z.string().max(200)).max(2000),
  eventDate: optText(40),
});

export const sendCallSheetEmailSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  productionTitle: z.string().max(300),
  eventTitle: z.string().max(300),
  eventDate: z.string().max(40),
  timeRange: z.string().max(80),
  location: z.string().max(300),
  calledNames: z.array(z.string().max(200)).max(2000),
  scenesSummary: z.array(z.string().max(300)).max(500),
  reminders: z.string().max(8000),
  cleanupCrew: optText(500),
});

export const createEquipmentItemSchema = z.object({
  tenant: tenantSlugSchema,
  input: z.object({
    department: requiredText(80, "Department is required."),
    sku: optText(80),
    name: requiredText(200, "Equipment name is required."),
    modelName: optText(200),
    manufacturer: optText(200),
    category: optText(80),
    serialNumber: optText(120),
    status: optText(80),
    location: optText(200),
    photoUrl: optNullableText(2000),
    notes: optText(4000),
  }),
});

export const updateEquipmentStatusSchema = z.object({
  tenant: tenantSlugSchema,
  equipmentId: positiveIntIdSchema,
  status: requiredText(80, "Equipment status is required."),
  location: optText(200),
  assignment: z
    .object({
      productionId: optId,
      personId: optId,
      clearAssignment: z.boolean().optional(),
    })
    .optional(),
});

export const lookupEquipmentBySkuSchema = z.object({
  tenant: tenantSlugSchema,
  skuOrQr: requiredText(200, "A SKU or QR value is required."),
  productionId: positiveIntIdSchema.nullish(),
});

export const studentAuditionEditSchema = z.object({
  tenant: tenantSlugSchema,
  studentId: positiveIntIdSchema,
  productionId: positiveIntIdSchema,
});

export const familyMembersSchema = z.object({
  tenant: tenantSlugSchema,
  email: emailSchema,
});

export const studentMasterProfileSchema = z.object({
  tenant: tenantSlugSchema,
  personId: positiveIntIdSchema,
  data: z.object({
    dateOfBirth: optText(40),
    address: optText(300),
    emergencyContact: optText(300),
    emergencyContactName: optText(160),
    emergencyContactPhone: optText(40),
    tShirtSize: optText(20),
    allergies: optText(4000),
    tylenol: z.boolean().optional(),
    ibuprofen: z.boolean().optional(),
    headshotUrl: optText(2000),
    phoneE164: optText(40),
    smsOptIn: z.boolean().optional(),
  }),
});

export const auditionDetailsUpdateSchema = z
  .object({
    hairColor: optText(80),
    preferredRoles: optText(2000),
    voiceType: optText(80),
    acceptAnyRole: z.boolean().optional(),
    stageRomance: z.boolean().optional(),
    acceptRomance: z.boolean().optional(),
    willingToAlterAppearance: z.boolean().optional(),
    fearOfHeights: z.boolean().nullish(),
    otherTalents: optText(4000),
    songTitle: optText(300),
    musicFileUrl: optNullableText(2000),
    grade: optText(40),
    headshotUrl: optNullableText(2000),
    height: z.union([z.string().max(20), z.number().finite()]).optional(),
    fullName: optText(200),
  })
  .passthrough();

export const updateAuditionDetailsSchema = z.object({
  tenant: tenantSlugSchema,
  auditionId: positiveIntIdSchema,
  updateData: auditionDetailsUpdateSchema,
});

export const galleryPhotoSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  payload: z.object({
    name: z.string().max(200),
    url: z.string().trim().min(1, "Invalid image URL.").max(2000),
    type: optText(40),
    setAsCover: z.boolean().optional(),
  }),
});

const attachmentSchema = z.object({
  objectKey: requiredText(500, "Attachment key is required."),
  fileName: requiredText(300, "Attachment name is required."),
  contentType: requiredText(160, "Attachment type is required."),
  sizeBytes: z.number().int().min(0).max(50_000_000),
});

const signupSlotSchema = z.object({
  label: requiredText(200, "Signup slot label is required."),
  slotDate: optText(40),
  slotTime: optText(40),
  capacity: z.number().int().min(1).max(500).optional(),
  notes: optText(2000),
});

export const createMailboxThreadSchema = z.object({
  tenant: tenantSlugSchema,
  input: z.object({
    kind: z.enum([
      "direct",
      "class_announcement",
      "production_announcement",
      "org_announcement",
      "signup_sheet",
    ]),
    replyPolicy: z.enum(["open_two_way", "private_replies_only", "announcement_no_replies"]).optional(),
    subject: requiredText(200, "Subject is required."),
    body: z.string().max(20_000),
    recipientPersonIds: z.array(positiveIntIdSchema).max(500).optional(),
    classId: optId,
    productionId: optId,
    studentPersonId: optId,
    audienceType: z.enum(["direct", "class", "production", "all_families", "staff_only"]).optional(),
    attachments: z.array(attachmentSchema).max(20).optional(),
    signupSheet: z
      .object({
        title: requiredText(200, "Signup sheet title is required."),
        description: optText(4000),
        allowMultipleSlotsPerFamily: z.boolean().optional(),
        closesAt: optNullableText(40),
        slots: z.array(signupSlotSchema).min(1, "Add at least one signup slot.").max(200),
      })
      .nullable()
      .optional(),
    sendEmailNotification: z.boolean().optional(),
    sendSmsNotification: z.boolean().optional(),
  }),
});

export const replyMailboxThreadSchema = z.object({
  tenant: tenantSlugSchema,
  input: z.object({
    threadId: positiveIntIdSchema,
    body: z.string().trim().min(1, "Message body is required.").max(20_000),
    targetParentPersonId: optId,
    attachments: z.array(attachmentSchema).max(20).optional(),
  }),
});

export const claimSignupSlotSchema = z.object({
  tenant: tenantSlugSchema,
  slotId: positiveIntIdSchema,
  options: z
    .object({
      note: optText(2000),
      studentPersonId: optId,
    })
    .optional(),
});

export const toggleThreadArchiveSchema = z.object({
  tenant: tenantSlugSchema,
  threadId: positiveIntIdSchema,
  archived: z.boolean(),
});

export const toggleThreadPinSchema = z.object({
  tenant: tenantSlugSchema,
  threadId: positiveIntIdSchema,
  pinned: z.boolean(),
});

export const orgRequestSchema = z.object({
  organizationName: z.string().max(200),
  desiredSlug: optText(80),
  contactName: z.string().max(160),
  contactEmail: z.string().max(254),
  organizationType: z.string().max(80),
  notes: optText(4000),
});

export const instantOrganizationSchema = z.object({
  organizationName: z.string().max(200),
  desiredSlug: optText(80),
  organizationType: optText(80),
  notes: optText(4000),
});

export const requestPasswordResetSchema = z.object({
  tenant: tenantSlugSchema,
  email: z.string().trim().email("Please enter a valid email address.").max(254),
});

export const sendAdminInviteSchema = z.object({
  tenant: tenantSlugSchema,
  personExternalId: positiveIntIdSchema,
  purpose: z.enum(["invite", "reset"]).optional(),
});

export const completePasswordResetSchema = z.object({
  tenant: tenantSlugSchema,
  rawToken: z.string().trim().min(1, "Missing reset token.").max(500),
  newPassword: z.string().min(1, "Password is required.").max(128, "Password is too long."),
});

export const searchPeopleForMergeSchema = z.object({
  tenant: tenantSlugSchema,
  query: z.string().max(200),
});

export const mergePeopleSchema = z.object({
  tenant: tenantSlugSchema,
  winnerId: positiveIntIdSchema,
  loserId: positiveIntIdSchema,
});

export const personProfileLookupSchema = z.object({
  tenant: tenantSlugSchema,
  lookup: z.object({
    personId: optId,
    name: optNullableText(200),
    email: optNullableText(254),
    productionId: optId,
  }),
  productionId: optId,
});

export const organizationBrandingSchema = z.object({
  tenant: tenantSlugSchema,
  input: z.object({
    primaryColor: z.string().max(40),
    logoUrl: z.string().max(2000),
    contactEmail: z.string().max(254),
    websiteUrl: z.string().max(2000),
    timezone: z.string().max(80),
    waiverText: z.string().max(20_000),
    committeeTemplates: z.string().max(20_000),
  }),
});

export const saveClassroomSpaceSchema = z.object({
  tenant: tenantSlugSchema,
  input: z.object({
    id: optId,
    venueId: positiveIntIdSchema.nullable(),
    roomName: requiredText(200, "Room name is required."),
    capacity: z.number().int().min(0).max(100_000).nullable(),
    squareFootage: z.number().finite().min(0).max(1_000_000).nullable(),
    floorType: optNullableText(80),
  }),
});

export const assignClassToSpaceSchema = z.object({
  tenant: tenantSlugSchema,
  classId: positiveIntIdSchema,
  input: z.object({
    spaceId: optId,
    day: optText(40),
    time: optText(40),
    location: optText(200),
    status: optText(80),
  }),
});

export const saveVenueRentalRateSchema = z.object({
  tenant: tenantSlugSchema,
  venueId: positiveIntIdSchema,
  flatRate: z.number().finite().min(0).max(1_000_000),
  hourlyRate: z.number().finite().min(0).max(1_000_000).nullable().optional(),
});

export const nightlyReportSchema = z.object({
  tenant: tenantSlugSchema,
  emails: z.array(emailSchema).min(1, "At least one recipient email is required.").max(50),
  eventName: requiredText(300, "Event name is required."),
  date: requiredText(40, "Report date is required."),
  absences: z.array(z.object({ name: z.string().max(200), status: z.string().max(80) })).max(2000),
  scenes: z.array(z.string().max(300)).max(500),
  notes: z.string().max(20_000),
});

export const assignSeasonSlotSchema = z.object({
  tenant: tenantSlugSchema,
  input: z.object({
    seasonId: z.number().refine((n) => Number.isInteger(n) && n > 0, "Please select or create a season first."),
    masterShowId: z.number().refine((n) => Number.isInteger(n) && n > 0, "Invalid catalog show."),
    term: z.enum(["Fall", "Winter", "Spring", "Summer"], { message: "Invalid season slot." }),
    track: z.enum(["Main Stage", "Lite"], { message: "Invalid season slot." }),
  }),
});

export const createPlanningSeasonSchema = z.object({
  tenant: tenantSlugSchema,
  input: z.object({
    name: z.string().max(200),
    startDate: optNullableText(40),
    endDate: optNullableText(40),
  }),
});

export const createShowPerformanceSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  input: z.object({
    label: requiredText(200, "Performance label is required."),
    performanceDate: requiredText(40, "Performance date is required."),
    doorsOpenAt: optText(40),
    totalInventory: z.number().int().min(0).max(100_000),
    ticketPrice: z.number().finite().min(0).max(1_000_000),
  }),
});

export const togglePerformanceSalesSchema = z.object({
  tenant: tenantSlugSchema,
  performanceId: positiveIntIdSchema,
  salesOpen: z.boolean(),
});

export const scanDoorTicketSchema = z.object({
  tenant: tenantSlugSchema,
  codeOrQr: requiredText(200, "A ticket code is required."),
  expectedPerformanceId: optId,
});

export const workspaceSlugSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(1, "Invalid organization slug.")
    .max(80)
    .regex(/^[a-zA-Z0-9-]+$/, "Invalid organization slug."),
});

export const qrPayloadSchema = z.string().trim().min(1, "QR payload is required.").max(2048, "QR payload is too long.");

export const updateLiveShowCuesSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  payload: z.object({
    currentSceneId: positiveIntIdSchema.nullable(),
    currentSceneLabel: z.string().max(200).nullable(),
    onDeckSceneId: positiveIntIdSchema.nullable(),
    onDeckSceneLabel: z.string().max(200).nullable(),
    onDeckCastNames: z.array(z.string().max(200)).max(500),
  }),
});

export const toggleRehearsalDismissedSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  dismissed: z.boolean(),
});

export const triggerRunnerAlertSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  actorName: z.string().trim().min(1, "Actor name and location are required.").max(200),
  location: z.string().trim().min(1, "Actor name and location are required.").max(200),
});

export const clearRunnerAlertSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  alertId: requiredText(80, "Alert id is required."),
});

export const saveStudentShowPlotSchema = z.object({
  tenant: tenantSlugSchema,
  productionId: positiveIntIdSchema,
  personId: positiveIntIdSchema,
  data: z.object({
    micNumber: optNullableText(40),
    personalProps: optNullableText(4000),
    quickChanges: optNullableText(4000),
  }),
});

export const seatDraftSchema = z.object({
  id: positiveIntIdSchema.optional(),
  section: z.string().max(80),
  rowLabel: z.string().max(20),
  seatNumber: z.number().int().min(0).max(10_000),
  status: z.enum(["available", "accessible", "vip", "blocked"]),
  gridX: z.number().finite(),
  gridY: z.number().finite(),
});

export const saveVenueSeatsSchema = z.object({
  tenant: tenantSlugSchema,
  venueId: positiveIntIdSchema,
  seats: z.array(seatDraftSchema).max(20_000),
});

export const scriptRevisionsQuerySchema = tenantProductionSchema;
