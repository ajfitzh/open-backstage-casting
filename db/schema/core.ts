import { sql } from "drizzle-orm";
import {
  pgTable,
  serial,
  integer,
  text,
  boolean,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
  check,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

export interface AuthorizedPickupEntry {
  name: string;
  relationship?: string;
  phone?: string;
}

import type { VenueLeaseMetadata } from "../../app/lib/venue-lease-helpers.ts";
import type { ProductionMicPlotDcaConfig } from "../../app/lib/mic-plot-helpers.ts";
import type { ScriptCueFlag } from "../../app/lib/script-cue-helpers.ts";
import type { ProductionPresetDeckState } from "../../app/lib/preset-deck-helpers.ts";
import type { ProductionQuickChangeConfig } from "../../app/lib/quick-change-helpers.ts";
import type { ScriptRevisionSnapshot } from "../../app/lib/script-revision-helpers.ts";
import type { ProductionTechRosterConfig } from "../../app/lib/tech-roster-helpers.ts";
import type { RentalCustomerMeta } from "../../app/lib/rental-crm-helpers.ts";
import type { RentalOrderBillingMeta } from "../../app/lib/rental-billing-helpers.ts";
import type { DigitalPlaybillConfig } from "../../app/lib/digital-playbill-helpers.ts";
import type { FohLobbyConfig } from "../../app/lib/foh-lobby-helpers.ts";
import type {
  ProductionVolunteerShiftsState,
  VolunteerClearanceRecord,
} from "../../app/lib/volunteer-shifts-helpers.ts";
import type { OrganizationLedgersState } from "../../app/lib/family-ledger-helpers.ts";
import type { OrganizationShowArchiveVaultState } from "../../app/lib/show-archive-helpers.ts";
import type { OrganizationWorshipPresenterState } from "../../app/lib/worship-presenter-helpers.ts";
import type { MasterCallboardConfig } from "../../app/lib/rehearsal-sheet-importer.ts";

export interface BackupScriptPdfMeta {
  url: string;
  fileName: string;
  storageKey?: string | null;
  uploadedAt: string;
  uploadedByEmail?: string | null;
}

export interface OrganizationSettings {
  primaryColor?: string;
  logoUrl?: string;
  contactEmail?: string;
  websiteUrl?: string;
  timezone?: string;
  waiverText?: string;
  committeeTemplates?: string[];
  venueCostEstimates?: Record<string, number>;
  venueLeases?: Record<string, VenueLeaseMetadata>;
  committeeTargetsByShow?: Record<string, Record<string, number>>;
  committeeBudgetsByShow?: Record<string, Record<string, number>>;
  micPlotDcaByShow?: Record<string, ProductionMicPlotDcaConfig>;
  scriptCuesByShow?: Record<string, ScriptCueFlag[]>;
  presetDeckByShow?: Record<string, ProductionPresetDeckState>;
  quickChangeByShow?: Record<string, ProductionQuickChangeConfig>;
  scriptRevisionsByShow?: Record<string, ScriptRevisionSnapshot[]>;
  backupScriptPdfByShow?: Record<string, BackupScriptPdfMeta>;
  techRosterByShow?: Record<string, ProductionTechRosterConfig>;
  digitalPlaybillByShow?: Record<string, DigitalPlaybillConfig>;
  fohLobbyByShow?: Record<string, FohLobbyConfig>;
  volunteerShiftsByShow?: Record<string, ProductionVolunteerShiftsState>;
  volunteerClearancesByPerson?: Record<string, VolunteerClearanceRecord>;
  familyLedgersState?: OrganizationLedgersState;
  showArchiveVault?: OrganizationShowArchiveVaultState;
  worshipPresenter?: OrganizationWorshipPresenterState;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
  subscriptionStatus?: string | null;
  currentPeriodEnd?: string | null;
  nonRentablePropIds?: number[];
  rentalCustomerMeta?: Record<string, RentalCustomerMeta>;
  rentalOrderBillingMeta?: Record<string, RentalOrderBillingMeta>;
  masterCallboard?: MasterCallboardConfig | null;
  testScenario?: {
    name: string;
    clockNow: string;
    createdAt: string;
    expiresAt: string;
  };
}

import { DEFAULT_ORG_MODULES, type OrgModules } from "../../app/lib/org-modules.ts";

export const organizations = pgTable(
  "organizations",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    organizationType: text("organization_type").default("Theater"),
    plan: text("plan").notNull().default("starter"),
    isHidden: boolean("is_hidden").notNull().default(false),
    enabledModules: jsonb("enabled_modules")
      .$type<OrgModules>()
      .notNull()
      .default(DEFAULT_ORG_MODULES),
    settings: jsonb("settings").$type<OrganizationSettings>().default({}),
    baserowRegistryId: integer("baserow_registry_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("organizations_slug_uidx").on(table.slug),
    uniqueIndex("organizations_baserow_registry_uidx").on(table.baserowRegistryId),
  ]
);

export const families = pgTable(
  "families",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    baserowId: integer("baserow_id"),
    name: text("name"),
    email: text("email"),
    externalFamilyId: text("external_family_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("families_org_baserow_uidx").on(table.organizationId, table.baserowId),
    index("families_org_email_idx").on(table.organizationId, table.email),
  ]
);

export const people = pgTable(
  "people",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    baserowId: integer("baserow_id"),
    familyId: integer("family_id").references(() => families.id, { onDelete: "set null" }),

    firstName: text("first_name").notNull().default(""),
    lastName: text("last_name").notNull().default(""),
    fullName: text("full_name").notNull().default(""),
    email: text("email"),
    secondaryEmail: text("secondary_email"),
    familyEmail: text("family_email"),
    phone: text("phone"),
    phoneE164: text("phone_e164"),
    smsOptIn: boolean("sms_opt_in").notNull().default(false),
    dateOfBirth: text("date_of_birth"),
    gender: text("gender"),
    headshotUrl: text("headshot_url"),
    heightInches: integer("height_inches"),

    roles: text("roles").array().notNull().default([]),
    passwordHash: text("password_hash"),
    attendanceStatus: text("attendance_status"),
    editedBio: text("edited_bio"),

    parent1Id: integer("parent_1_id").references((): AnyPgColumn => people.id, {
      onDelete: "set null",
    }),
    parent2Id: integer("parent_2_id").references((): AnyPgColumn => people.id, {
      onDelete: "set null",
    }),
    parent3Id: integer("parent_3_id").references((): AnyPgColumn => people.id, {
      onDelete: "set null",
    }),

    address: text("address"),
    secondaryAddress: text("secondary_address"),
    city: text("city"),
    state: text("state"),
    zipcode: text("zipcode"),

    tylenolApproval: boolean("tylenol_approval").default(false),
    ibuprofenApproval: boolean("ibuprofen_approval").default(false),
    medicalNotes: text("medical_notes"),
    medicalProvider: text("medical_provider"),
    medicalInsurance: text("medical_insurance"),
    medicalPhone: text("medical_phone"),
    emergencyContactName: text("emergency_contact_name"),
    emergencyContactPhone: text("emergency_contact_phone"),

    school: text("school"),
    placeOfWorship: text("place_of_worship"),
    friendRequest: text("friend_request"),
    tShirtSize: text("t_shirt_size"),
    photoRelease: boolean("photo_release").default(false),
    backgroundCheckDate: text("background_check_date"),
    authorizedPickup: jsonb("authorized_pickup").$type<AuthorizedPickupEntry[]>().default([]),

    externalUserId: text("external_user_id"),
    externalFamilyAccount: text("external_family_account"),

    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("people_org_baserow_uidx").on(table.organizationId, table.baserowId),
    index("people_org_email_idx").on(table.organizationId, table.email),
    index("people_org_secondary_email_idx").on(table.organizationId, table.secondaryEmail),
    index("people_org_family_idx").on(table.organizationId, table.familyId),
  ]
);

export const organizationOnboardingRequests = pgTable(
  "organization_onboarding_requests",
  {
    id: serial("id").primaryKey(),
    organizationName: text("organization_name").notNull(),
    requestedSlug: text("requested_slug").notNull(),
    organizationType: text("organization_type").default("Theater"),
    contactName: text("contact_name").notNull(),
    contactEmail: text("contact_email").notNull(),
    notes: text("notes"),
    status: text("status").notNull().default("pending"),
    createdOrganizationId: integer("created_organization_id").references(() => organizations.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("org_onboarding_slug_idx").on(table.requestedSlug),
    index("org_onboarding_email_idx").on(table.contactEmail),
  ]
);

export const userIdentities = pgTable(
  "user_identities",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    providerSubject: text("provider_subject"),
    linkedEmail: text("linked_email"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("user_identities_org_person_provider_uidx").on(
      table.organizationId,
      table.personId,
      table.provider
    ),
    uniqueIndex("user_identities_org_provider_subject_uidx")
      .on(table.organizationId, table.provider, table.providerSubject)
      .where(sql`${table.providerSubject} is not null`),
    uniqueIndex("user_identities_org_provider_linked_email_uidx")
      .on(table.organizationId, table.provider, sql`lower(${table.linkedEmail})`)
      .where(sql`${table.linkedEmail} is not null`),
    index("user_identities_org_person_idx").on(table.organizationId, table.personId),
    check("user_identities_provider_valid", sql`${table.provider} in ('apple', 'google')`),
  ]
);

export const passwordResetTokens = pgTable(
  "password_reset_tokens",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    purpose: text("purpose").notNull().default("reset"), // "reset" | "invite" | "setup"
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("password_reset_tokens_org_email_idx").on(table.organizationId, table.email),
    index("password_reset_tokens_person_idx").on(table.personId),
  ]
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    actorEmail: text("actor_email").notNull(),
    actorName: text("actor_name"),
    action: text("action").notNull(),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    details: jsonb("details").$type<Record<string, unknown>>().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("audit_logs_org_created_idx").on(table.organizationId, table.createdAt),
    index("audit_logs_org_action_idx").on(table.organizationId, table.action),
  ]
);

export const authRateLimits = pgTable(
  "auth_rate_limits",
  {
    id: serial("id").primaryKey(),
    key: text("key").notNull(),
    attempts: integer("attempts").default(1).notNull(),
    firstAttemptAt: timestamp("first_attempt_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    blockedUntil: timestamp("blocked_until", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("auth_rate_limits_key_uidx").on(table.key),
    index("auth_rate_limits_blocked_until_idx").on(table.blockedUntil),
  ]
);
