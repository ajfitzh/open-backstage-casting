import {
  pgTable,
  serial,
  integer,
  text,
  boolean,
  real,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { organizations, people } from "./core.ts";
import { productions } from "./productions.ts";
import { assignments } from "./casting.ts";
import type { StageClockState } from "../../app/lib/stage-clock-helpers.ts";
import type { RunTimingEntry } from "../../app/lib/run-of-show-helpers.ts";
import type { LiveCaptionState } from "../../app/lib/captions-helpers.ts";
import type { MusicXmlSyncState } from "../../app/lib/musicxml-sync.ts";

export interface BlockingStageConfig {
  widthFt: number;
  depthFt: number;
  showGrid: boolean;
  showApron: boolean;
  wingPortalsPerSide?: number;
  calibrationScale?: number;
  referenceUnitLabel?: string;
}

export type BlockingSetPieceShape =
  | "rect"
  | "circle"
  | "block"
  | "wedge"
  | "stairs"
  | "custom";

export type BlockingSetPieceVisibility =
  | "onstage"
  | "offstage_sr"
  | "offstage_sl"
  | "offstage_ur"
  | "offstage_ul";

export interface BlockingSetPieceTransition {
  rotateDeltaDeg?: number;
  direction?: "cw" | "ccw";
  durationSec?: number;
}

export interface BlockingSetPieceOverride {
  x?: number;
  y?: number;
  rotation?: number;
  visibility?: BlockingSetPieceVisibility;
  attachedToId?: string | null;
  transition?: BlockingSetPieceTransition;
}

export interface BlockingSetPiece {
  id: string;
  label: string;
  shape: BlockingSetPieceShape;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation?: number;
  color?: string;
  coordSpace?: "normalized" | "feet_center";
  widthFt?: number;
  depthFt?: number;
  heightFt?: number;
  attachedToId?: string;
  visibility?: BlockingSetPieceVisibility;
  transition?: BlockingSetPieceTransition;
}

export type StageZoneKey =
  | "USL"
  | "USC"
  | "USR"
  | "CSL"
  | "CS"
  | "CSR"
  | "DSL"
  | "DSC"
  | "DSR";

export type FixtureType =
  | "ers-spot"
  | "led-wash"
  | "house-puck"
  | "cyc-bar"
  | "effect-bar";

export type FixtureCapability =
  | "dimmer"
  | "rgb-wash"
  | "strobe"
  | "pulse"
  | "thunderstorm"
  | "candle-flicker"
  | "gobo"
  | "zoom";

export type FixtureEffectType =
  | "steady"
  | "strobe"
  | "thunderstorm"
  | "pulse"
  | "candle-flicker";

export interface FixtureEffectConfig {
  type: FixtureEffectType;
  speedHz?: number;
  secondaryColor?: string;
}

export interface VenueLightFixture {
  id: string;
  label: string;
  type: FixtureType;
  dmxChannel?: number;
  mountPositionMeters: { x: number; y: number; z: number };
  defaultTargetNormalized: { x: number; z: number };
  beamAngleDeg: number;
  penumbra: number;
  maxCandela: number;
  colorTempOrHex: string;
  capabilities: FixtureCapability[];
}

export interface VenueLightingRig {
  id: string;
  name: string;
  ambientFill: number;
  ambientColor: string;
  fixtures: VenueLightFixture[];
}

export interface FixtureCueOverride {
  fixtureId: string;
  enabled?: boolean;
  intensity: number;
  color?: string;
  targetNormalized?: { x: number; z: number };
  effect?: FixtureEffectConfig;
}

import type {
  ChoreoDirection,
  ChoreoMoveId,
  ChoreoRippleOffset,
} from "../../app/lib/choreo-motion-helpers.ts";
import type { WingAnchorKey } from "../../app/lib/stage-zones.ts";

export interface BlockingBeat {
  id: string;
  order: number;
  label: string;
  durationSec?: number | null;
  pageRef?: string;
  cueLine?: string;
  notes?: string;
  lightingCue?: string;
  soundCueNumber?: string;
  soundCueTitle?: string;
  audioUrl?: string;
  lightingZones?: Partial<Record<StageZoneKey, string>>;
  fixtureOverrides?: FixtureCueOverride[];
  /** Milestone D4: Beat-level BPM clock (defaults to 112). */
  bpm?: number;
  /** Milestone D4: Choreography count breakdown notes (e.g. "1-4 Step-Touch, 5-8 Jazz Sq"). */
  countNotes?: string;
  /** Milestone D4: Optional rehearsal reference video URL for choreography. */
  referenceVideoUrl?: string;
  /** Optional word-anchored cue trigger (Task 3). */
  triggerAnchor?: {
    lineId?: string;
    wordIndex?: number;
    timingMode?: "word" | "beat" | "transition";
  };
  /** Optional mid-scene wagon / set-piece state overrides keyed by `piece.id`. */
  setPieceStates?: Record<string, BlockingSetPieceOverride>;
  positions: Record<
    string,
    {
      x: number;
      y: number;
      facingDeg?: number;
      choreoMove?: ChoreoMoveId;
      choreoDirection?: ChoreoDirection;
      choreoRippleOffset?: ChoreoRippleOffset;
      entryWing?: WingAnchorKey;
      exitWing?: WingAnchorKey;
    }
  >;
}

export interface SceneBlockingData {
  shareWithCast?: boolean;
  stageConfig?: BlockingStageConfig;
  rigConfig?: VenueLightingRig;
  setPieces: BlockingSetPiece[];
  beats: BlockingBeat[];
  micAssignments?: Record<string, number>;
  musicXmlSync?: MusicXmlSyncState;
}

export interface RunnerAlert {
  id: string;
  actorName: string;
  location: string;
  createdAt: string;
  createdBy: string;
}

export type ScriptLineType = "dialogue" | "stage_direction" | "lyric";

export interface ScriptBlockingToken {
  id: string;
  personId?: number;
  label: string;
  x: number;
  y: number;
  facingDeg?: number;
  color?: string;
}

export interface ScriptLineBlockingState {
  tokens: ScriptBlockingToken[];
  notes?: string;
}

export const events = pgTable(
  "events",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    baserowId: integer("baserow_id"),
    productionId: integer("production_id").references(() => productions.id, {
      onDelete: "cascade",
    }),
    eventDate: text("event_date"),
    startTime: text("start_time"),
    endTime: text("end_time"),
    eventType: text("event_type"),
    isRequired: boolean("is_required").default(false),
    conflictAllowed: boolean("conflict_allowed").default(true),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("events_org_baserow_uidx").on(table.organizationId, table.baserowId),
    index("events_org_prod_idx").on(table.organizationId, table.productionId),
  ]
);

export const scenes = pgTable(
  "scenes",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    baserowId: integer("baserow_id"),
    productionId: integer("production_id").references(() => productions.id, {
      onDelete: "cascade",
    }),
    sceneName: text("scene_name").notNull(),
    act: text("act"),
    sceneSize: text("scene_size"),
    minimumPerformers: integer("minimum_performers"),
    countsTowardMinimum: boolean("counts_toward_minimum").default(true),
    location: text("location"),
    sceneType: text("scene_type"),
    sortOrder: integer("sort_order").default(0),
    musicStatus: text("music_status"),
    danceStatus: text("dance_status"),
    blockingStatus: text("blocking_status"),
    musicLoad: real("music_load"),
    danceLoad: real("dance_load"),
    blockingLoad: real("blocking_load"),
    pages: text("pages"),
    blueprintRoleIds: integer("blueprint_role_ids").array().notNull().default([]),
    blockingData: jsonb("blocking_data").$type<SceneBlockingData>().default({} as SceneBlockingData),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("scenes_org_baserow_uidx").on(table.organizationId, table.baserowId),
    index("scenes_org_prod_idx").on(table.organizationId, table.productionId),
  ]
);

export const sceneAssignments = pgTable(
  "scene_assignments",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    baserowId: integer("baserow_id"),
    productionId: integer("production_id").references(() => productions.id, {
      onDelete: "cascade",
    }),
    sceneId: integer("scene_id").references(() => scenes.id, { onDelete: "cascade" }),
    personId: integer("person_id").references(() => people.id, { onDelete: "cascade" }),
    assignmentId: integer("assignment_id").references(() => assignments.id, {
      onDelete: "set null",
    }),
    countsTowardMinimum: boolean("counts_toward_minimum").default(true),
    notes: text("notes"),
    slotType: text("slot_type"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("scene_assignments_org_baserow_uidx").on(table.organizationId, table.baserowId),
    index("scene_assignments_org_prod_idx").on(table.organizationId, table.productionId),
    index("scene_assignments_org_scene_idx").on(table.organizationId, table.sceneId),
  ]
);

export const scheduleSlots = pgTable(
  "schedule_slots",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    baserowId: integer("baserow_id"),
    productionId: integer("production_id").references(() => productions.id, {
      onDelete: "cascade",
    }),
    eventId: integer("event_id").references(() => events.id, { onDelete: "cascade" }),
    sceneId: integer("scene_id").references(() => scenes.id, { onDelete: "set null" }),
    name: text("name"),
    active: boolean("active").default(true),
    track: text("track"),
    startTime: text("start_time"),
    endTime: text("end_time"),
    duration: integer("duration"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("schedule_slots_org_baserow_uidx").on(table.organizationId, table.baserowId),
    index("schedule_slots_org_event_idx").on(table.organizationId, table.eventId),
  ]
);

export const attendance = pgTable(
  "attendance",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    baserowId: integer("baserow_id"),
    productionId: integer("production_id").references(() => productions.id, {
      onDelete: "cascade",
    }),
    eventId: integer("event_id").references(() => events.id, { onDelete: "set null" }),
    personId: integer("person_id").references(() => people.id, { onDelete: "cascade" }),
    checkedInById: integer("checked_in_by_id").references(() => people.id, {
      onDelete: "set null",
    }),
    checkInTime: text("check_in_time"),
    checkOutTime: text("check_out_time"),
    status: text("status"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("attendance_org_baserow_uidx").on(table.organizationId, table.baserowId),
    index("attendance_org_prod_idx").on(table.organizationId, table.productionId),
  ]
);

export const conflicts = pgTable(
  "conflicts",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    baserowId: integer("baserow_id"),
    productionId: integer("production_id").references(() => productions.id, {
      onDelete: "cascade",
    }),
    eventId: integer("event_id").references(() => events.id, { onDelete: "set null" }),
    personId: integer("person_id").references(() => people.id, { onDelete: "cascade" }),
    conflictType: text("conflict_type"),
    minutesLateEarly: integer("minutes_late_early"),
    submittedVia: text("submitted_via"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("conflicts_org_baserow_uidx").on(table.organizationId, table.baserowId),
    index("conflicts_org_prod_idx").on(table.organizationId, table.productionId),
  ]
);

export const assets = pgTable(
  "assets",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    baserowId: integer("baserow_id"),
    productionId: integer("production_id").references(() => productions.id, {
      onDelete: "cascade",
    }),
    name: text("name").notNull(),
    url: text("url"),
    type: text("type"),
    barcodeSku: text("barcode_sku"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("assets_org_baserow_uidx").on(table.organizationId, table.baserowId),
    index("assets_org_prod_idx").on(table.organizationId, table.productionId),
  ]
);

export const committeePrefs = pgTable(
  "committee_prefs",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    baserowId: integer("baserow_id"),
    productionId: integer("production_id").references(() => productions.id, {
      onDelete: "cascade",
    }),
    parentPersonId: integer("parent_person_id").references(() => people.id, {
      onDelete: "set null",
    }),
    studentPersonId: integer("student_person_id").references(() => people.id, {
      onDelete: "set null",
    }),
    preShow1: text("pre_show_1"),
    preShow2: text("pre_show_2"),
    preShow3: text("pre_show_3"),
    showWeek1: text("show_week_1"),
    showWeek2: text("show_week_2"),
    showWeek3: text("show_week_3"),
    chairInterest: text("chair_interest").array().notNull().default([]),
    notes: text("notes"),
    processed: boolean("processed").default(false),
    assignedPreShow: text("assigned_pre_show"),
    assignedShowWeek: text("assigned_show_week"),
    isChair: boolean("is_chair").default(false),
    ticketsSold: integer("tickets_sold").default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("committee_prefs_org_baserow_uidx").on(table.organizationId, table.baserowId),
    index("committee_prefs_org_prod_idx").on(table.organizationId, table.productionId),
  ]
);

export const committeeReports = pgTable(
  "committee_reports",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    baserowId: integer("baserow_id"),
    productionId: integer("production_id").references(() => productions.id, {
      onDelete: "cascade",
    }),
    submitterId: integer("submitter_id").references(() => people.id, { onDelete: "set null" }),
    name: text("name"),
    committeeName: text("committee_name"),
    reportDate: text("report_date"),
    productionPhase: text("production_phase"),
    progressUpdate: text("progress_update"),
    attendanceNotes: text("attendance_notes"),
    blockersAndNeeds: text("blockers_and_needs"),
    estimatedCompletion: integer("estimated_completion"),
    moneySpentThisWeek: real("money_spent_this_week"),
    receiptUrls: jsonb("receipt_urls").$type<string[]>().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("committee_reports_org_baserow_uidx").on(table.organizationId, table.baserowId),
    index("committee_reports_org_prod_idx").on(table.organizationId, table.productionId),
  ]
);

export const productionLiveState = pgTable(
  "production_live_state",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    productionId: integer("production_id")
      .notNull()
      .references(() => productions.id, { onDelete: "cascade" }),
    currentSceneId: integer("current_scene_id"),
    currentSceneLabel: text("current_scene_label"),
    onDeckSceneId: integer("on_deck_scene_id"),
    onDeckSceneLabel: text("on_deck_scene_label"),
    onDeckCastNames: jsonb("on_deck_cast_names").$type<string[]>().notNull().default([]),
    activeRunnerAlerts: jsonb("active_runner_alerts").$type<RunnerAlert[]>().notNull().default([]),
    stageClock: jsonb("stage_clock").$type<StageClockState | null>().default(null),
    liveCaption: jsonb("live_caption").$type<LiveCaptionState | null>().default(null),
    rehearsalDismissed: boolean("rehearsal_dismissed").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("production_live_state_org_prod_uidx").on(
      table.organizationId,
      table.productionId
    ),
    index("production_live_state_org_idx").on(table.organizationId),
  ]
);

export const studentShowPlots = pgTable(
  "student_show_plots",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    productionId: integer("production_id")
      .notNull()
      .references(() => productions.id, { onDelete: "cascade" }),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    micNumber: text("mic_number"),
    personalProps: text("personal_props"),
    quickChanges: text("quick_changes"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("student_show_plots_org_prod_person_uidx").on(
      table.organizationId,
      table.productionId,
      table.personId
    ),
    index("student_show_plots_org_prod_idx").on(table.organizationId, table.productionId),
  ]
);

export const sceneScriptLines = pgTable(
  "scene_script_lines",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    sceneId: integer("scene_id")
      .notNull()
      .references(() => scenes.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull().default(0),
    lineType: text("line_type").notNull().default("dialogue"),
    characterName: text("character_name"),
    lineText: text("line_text").notNull(),
    blockingState: jsonb("blocking_state")
      .$type<ScriptLineBlockingState | null>()
      .default(null),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("scene_script_lines_org_scene_idx").on(table.organizationId, table.sceneId),
    index("scene_script_lines_scene_order_idx").on(table.sceneId, table.sortOrder),
  ]
);

export const productionRunTimings = pgTable(
  "production_run_timings",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    productionId: integer("production_id")
      .notNull()
      .references(() => productions.id, { onDelete: "cascade" }),
    runLabel: text("run_label").notNull(),
    runType: text("run_type").notNull().default("performance"),
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    entries: jsonb("entries").$type<RunTimingEntry[]>().notNull().default([]),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("production_run_timings_org_prod_idx").on(table.organizationId, table.productionId),
  ]
);

/**
 * Apple TV pairing codes. `organization_id` and `production_id` stay null until
 * a staff member approves the code. Only the SHA-256 hex of the poll token is stored.
 */
export const tvDevicePairings = pgTable(
  "tv_device_pairings",
  {
    id: serial("id").primaryKey(),
    code: text("code").notNull(),
    pollTokenHash: text("poll_token_hash").notNull(),
    organizationId: integer("organization_id"),
    productionId: integer("production_id"),
    status: text("status")
      .$type<"pending" | "approved" | "consumed" | "expired">()
      .notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    approvedByEmail: text("approved_by_email"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("tv_device_pairings_code_status_idx").on(table.code, table.status),
  ]
);

/**
 * APNs device tokens for parent, actor, and staff mobile scopes.
 * `token` is lowercase hex. Upsert is on `(organization_id, token)`.
 */
export const apnsDeviceTokens = pgTable(
  "apns_device_tokens",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    token: text("token").notNull(),
    environment: text("environment").$type<"sandbox" | "production">().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("apns_device_tokens_org_token_uidx").on(table.organizationId, table.token),
    index("apns_device_tokens_org_person_idx").on(table.organizationId, table.personId),
  ]
);

/**
 * Station devices for dedicated kiosks, bridges, paging stations, and backstage displays.
 * Token hash stores SHA-256 hex digest of the station device secret.
 */
export const stationDevices = pgTable(
  "station_devices",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    roomId: text("room_id").notNull(),
    label: text("label").notNull(),
    capabilities: jsonb("capabilities").$type<string[]>().notNull().default([]),
    tokenHash: text("token_hash").notNull(),
    overridePinHash: text("override_pin_hash"),
    lastHeartbeatAt: timestamp("last_heartbeat_at", { withTimezone: true }),
    heartbeatStatus: text("heartbeat_status")
      .$type<"online" | "degraded" | "offline">()
      .notNull()
      .default("offline"),
    heartbeatMeta: jsonb("heartbeat_meta").$type<Record<string, unknown>>(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedByEmail: text("revoked_by_email"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("station_devices_token_hash_uidx").on(table.tokenHash),
    index("station_devices_org_room_idx").on(table.organizationId, table.roomId),
    index("station_devices_org_heartbeat_idx").on(table.organizationId, table.lastHeartbeatAt),
  ]
);

/**
 * Ephemeral six-digit pairing requests for station devices.
 * Only SHA-256 hex digests of poll tokens and optional override PINs are stored.
 */
export const stationDevicePairings = pgTable(
  "station_device_pairings",
  {
    id: serial("id").primaryKey(),
    code: text("code").notNull(),
    pollTokenHash: text("poll_token_hash").notNull(),
    organizationId: integer("organization_id").references(() => organizations.id, {
      onDelete: "cascade",
    }),
    roomId: text("room_id"),
    label: text("label"),
    capabilities: jsonb("capabilities").$type<string[]>(),
    overridePinHash: text("override_pin_hash"),
    status: text("status")
      .$type<"pending" | "approved" | "consumed" | "expired">()
      .notNull(),
    stationDeviceId: integer("station_device_id").references(() => stationDevices.id, {
      onDelete: "set null",
    }),
    approvedByEmail: text("approved_by_email"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("station_device_pairings_code_status_idx").on(table.code, table.status),
    index("station_device_pairings_org_status_idx").on(table.organizationId, table.status),
  ]
);

/**
 * Duty mode and shift grants for volunteers, staff, and runners.
 * Grants access windows for rosters, check-in, and stage operations.
 */
export const shiftGrants = pgTable(
  "shift_grants",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    eventId: integer("event_id").references(() => events.id, {
      onDelete: "set null",
    }),
    productionId: integer("production_id").references(() => productions.id, {
      onDelete: "set null",
    }),
    role: text("role").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    droppedAt: timestamp("dropped_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("shift_grants_org_person_idx").on(table.organizationId, table.personId),
    index("shift_grants_org_event_idx").on(table.organizationId, table.eventId),
    index("shift_grants_org_window_idx").on(table.organizationId, table.startsAt, table.expiresAt),
  ]
);

/**
 * Append-only audit log for check-in, check-out, and undo actions.
 * Later handlers must only INSERT rows; an `undo` references a prior row via `reversesAuditId`.
 */
export const checkInAuditLog = pgTable(
  "check_in_audit_log",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    productionId: integer("production_id").references(() => productions.id, {
      onDelete: "set null",
    }),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    subjectPersonId: integer("subject_person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    action: text("action")
      .$type<"check_in" | "check_out" | "undo">()
      .notNull(),
    actorPersonId: integer("actor_person_id").references(() => people.id, {
      onDelete: "set null",
    }),
    stationDeviceId: integer("station_device_id").references(() => stationDevices.id, {
      onDelete: "set null",
    }),
    shiftGrantId: integer("shift_grant_id").references(() => shiftGrants.id, {
      onDelete: "set null",
    }),
    reversesAuditId: integer("reverses_audit_id"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("check_in_audit_log_org_event_idx").on(table.organizationId, table.eventId),
    index("check_in_audit_log_org_subject_idx").on(table.organizationId, table.subjectPersonId),
    index("check_in_audit_log_reverses_idx").on(table.reversesAuditId),
  ]
);

export type ScriptLineReportIssueType =
  | "typo"
  | "wrong_speaker"
  | "missing_line"
  | "formatting"
  | "other";

export type ScriptLineReportStatus = "open" | "resolved" | "dismissed";

/**
 * Lightweight user-submitted OCR / script typo reports captured from the Script Reader.
 */
export const scriptLineReports = pgTable(
  "script_line_reports",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    productionId: integer("production_id").references(() => productions.id, {
      onDelete: "set null",
    }),
    scriptSlug: text("script_slug").notNull(),
    showTitle: text("show_title").notNull(),
    sceneId: text("scene_id"),
    sceneName: text("scene_name"),
    lineId: text("line_id").notNull(),
    lineSnippet: text("line_snippet").notNull(),
    reporterPersonId: integer("reporter_person_id").references(() => people.id, {
      onDelete: "set null",
    }),
    reporterEmail: text("reporter_email"),
    reporterRole: text("reporter_role"),
    issueType: text("issue_type")
      .$type<ScriptLineReportIssueType>()
      .notNull()
      .default("typo"),
    note: text("note"),
    status: text("status")
      .$type<ScriptLineReportStatus>()
      .notNull()
      .default("open"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("script_line_reports_org_status_idx").on(table.organizationId, table.status),
    index("script_line_reports_org_created_idx").on(table.organizationId, table.createdAt),
    index("script_line_reports_prod_idx").on(table.productionId),
  ]
);

export type ScriptScanSourceType = "pdf" | "images";
export type ScriptScanJobStatus = "queued" | "processing" | "ready" | "failed";

/**
 * Beta queue for user-uploaded PDFs or snapped page photos processed locally
 * on the operator's M4 Pro MacBook worker with Vision OCR + Ollama.
 */
export const scriptScanJobs = pgTable(
  "script_scan_jobs",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    submittedByPersonId: integer("submitted_by_person_id").references(() => people.id, {
      onDelete: "set null",
    }),
    submittedByEmail: text("submitted_by_email"),
    showTitle: text("show_title").notNull(),
    permissionsConfirmed: boolean("permissions_confirmed").notNull().default(false),
    sourceType: text("source_type").$type<ScriptScanSourceType>().notNull(),
    sourceObjectKeys: jsonb("source_object_keys").$type<string[]>().notNull().default([]),
    status: text("status").$type<ScriptScanJobStatus>().notNull().default("queued"),
    resultScriptSlug: text("result_script_slug"),
    editionLabel: text("edition_label"),
    contentHash: text("content_hash"),
    qualityScore: integer("quality_score"),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("script_scan_jobs_org_status_idx").on(table.organizationId, table.status),
    index("script_scan_jobs_org_created_idx").on(table.organizationId, table.createdAt),
    index("script_scan_jobs_org_content_hash_idx").on(table.organizationId, table.contentHash),
  ]
);


