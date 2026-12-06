// app/lib/show-archive-helpers.ts
// Pure, framework-free helpers for Milestone G3:
// Comprehensive Show Archive & Revival Blueprint System.
// Strictly strips all student/family PII so archived snapshots and revival
// bundles are safe to share with future creative teams.

export const SHOW_ARCHIVE_SCHEMA_VERSION = "1.0.0" as const;

export type ArchiveRoleTier =
  | "Lead"
  | "Supporting"
  | "Featured"
  | "Ensemble"
  | "Other";

export interface ArchiveRoleBlueprint {
  roleName: string;
  roleType: string;
  tier: ArchiveRoleTier;
  genderNotes: string;
  vocalRange: string;
  castingConstraints: string;
  assignedCount: number;
}

export interface ArchiveSceneSummary {
  sceneName: string;
  act: string;
  sceneType: string;
  isMusicalNumber: boolean;
  sceneSize: string;
  location: string;
  pages: string;
  minimumPerformers: number | null;
  sortOrder: number;
  roleNames: string[];
  beatCount: number;
  lightingCueCount: number;
  soundCueCount: number;
  setPieceCount: number;
}

export interface ArchiveBlockingCueSummary {
  totalScenes: number;
  musicalNumberCount: number;
  totalBeats: number;
  lightingCueCount: number;
  soundCueCount: number;
  scriptCueCount: number;
  setPieceCount: number;
}

export interface ArchiveCreativeTeamRole {
  roleName: string;
  department: string;
  headcount: number;
}

export interface ArchiveRevivalNotes {
  whatWorked: string;
  budgetTips: string;
  setTips: string;
  costumeTips: string;
  warningsForNextTime: string;
  generalSummary: string;
  recommendedCastRange: string;
}

export interface ArchiveShowMetadata {
  title: string;
  season: string;
  year: number | null;
  sessionLabel: string;
  productionType: string;
  venue: string;
  licensor: string;
  firstRehearsalDate: string | null;
  techWeekStart: string | null;
  openingNight: string | null;
  closingNight: string | null;
}

export interface ArchiveCompletenessSection {
  key:
    | "metadata"
    | "cast_roles"
    | "scenes"
    | "blocking_cues"
    | "creative_team"
    | "revival_notes"
    | "revival_tags";
  label: string;
  earned: number;
  possible: number;
  complete: boolean;
}

export type ArchiveCompletenessGrade =
  | "Complete"
  | "Strong"
  | "Partial"
  | "Minimal";

export interface ArchiveCompletenessReport {
  score: number;
  grade: ArchiveCompletenessGrade;
  sections: ArchiveCompletenessSection[];
  missingItems: string[];
}

export interface ArchivePiiAudit {
  strippedFieldCount: number;
  redactedTokenCount: number;
  verifiedClean: boolean;
}

export interface ShowArchiveSnapshot {
  readonly snapshotId: string;
  readonly schemaVersion: typeof SHOW_ARCHIVE_SCHEMA_VERSION;
  readonly archivedAt: string;
  readonly archivedByRole: string;
  readonly sourceProductionId: number | null;
  readonly sourceMasterShowId: number | null;
  readonly metadata: Readonly<ArchiveShowMetadata>;
  readonly roles: readonly Readonly<ArchiveRoleBlueprint>[];
  readonly totalCastCount: number;
  readonly distinctRoleCount: number;
  readonly tierBreakdown: Readonly<Record<ArchiveRoleTier, number>>;
  readonly scenes: readonly Readonly<ArchiveSceneSummary>[];
  readonly blockingSummary: Readonly<ArchiveBlockingCueSummary>;
  readonly creativeTeamRoles: readonly Readonly<ArchiveCreativeTeamRole>[];
  readonly revivalNotes: Readonly<ArchiveRevivalNotes>;
  readonly revivalTags: readonly string[];
  readonly completenessScore: number;
  readonly completeness: Readonly<ArchiveCompletenessReport>;
  readonly piiAudit: Readonly<ArchivePiiAudit>;
}

export interface RevivalRoleBlueprint {
  roleName: string;
  roleType: string;
  tier: ArchiveRoleTier;
  genderNotes: string;
  vocalRange: string;
  castingConstraints: string;
  targetCount: number;
}

export interface RevivalSceneTemplate {
  sceneName: string;
  act: string;
  sceneType: string;
  isMusicalNumber: boolean;
  sceneSize: string;
  location: string;
  pages: string;
  minimumPerformers: number | null;
  sortOrder: number;
  roleNames: string[];
}

export interface RevivalCreativeTeamTemplate {
  roleName: string;
  department: string;
  targetHeadcount: number;
}

export interface RevivalProductionTemplate {
  title: string;
  productionType: string;
  seasonLabel: string;
  sessionLabel: string;
  venue: string;
  licensor: string;
  status: "Planning";
  firstRehearsalDate: null;
  techWeekStart: null;
  openingNight: null;
  closingNight: null;
  sourceProductionId: null;
  assignments: readonly never[];
}

export interface RevivalBlueprintClone {
  blueprintId: string;
  schemaVersion: typeof SHOW_ARCHIVE_SCHEMA_VERSION;
  clonedFromSnapshotId: string;
  clonedAt: string;
  productionTemplate: RevivalProductionTemplate;
  roleBlueprints: RevivalRoleBlueprint[];
  sceneTemplates: RevivalSceneTemplate[];
  creativeTeamRoles: RevivalCreativeTeamTemplate[];
  revivalNotes: ArchiveRevivalNotes;
  revivalTags: string[];
  carriedForwardStats: {
    previousCastCount: number;
    previousSceneCount: number;
    previousMusicalNumberCount: number;
    previousBlockingBeats: number;
  };
}

export interface PortableRevivalBundle {
  bundleFormat: "staged-revival-bundle";
  schemaVersion: typeof SHOW_ARCHIVE_SCHEMA_VERSION;
  exportedAt: string;
  snapshot: ShowArchiveSnapshot;
  revivalBlueprint: RevivalBlueprintClone;
}

export interface RevivalCloneRecord {
  cloneId: string;
  snapshotId: string;
  sourceTitle: string;
  newProductionId: number;
  newTitle: string;
  clonedAt: string;
  clonedByRole: string;
  seededRoleCount: number;
  seededSceneCount: number;
}

export interface OrganizationShowArchiveVaultState {
  snapshots: ShowArchiveSnapshot[];
  revivalClones: RevivalCloneRecord[];
  updatedAt: string;
}

export const DEFAULT_SHOW_ARCHIVE_VAULT_STATE: OrganizationShowArchiveVaultState = {
  snapshots: [],
  revivalClones: [],
  updatedAt: "",
};

// Raw input types accepted by assembleShowArchiveSnapshot.
// Note: even if caller passes extra fields, our sanitizer strips any PII.
export interface RawArchiveRoleInput {
  id?: number | null;
  roleName: string;
  roleType?: string | null;
  castingConstraints?: string | null;
  vocalRange?: string | null;
  assignedCount?: number | null;
  [extraKey: string]: unknown;
}

export interface RawArchiveSceneBeatInput {
  lightingCue?: string | null;
  soundCueNumber?: string | null;
  soundCueTitle?: string | null;
}

export interface RawArchiveSceneInput {
  id?: number | null;
  sceneName: string;
  act?: string | null;
  sceneType?: string | null;
  sceneSize?: string | null;
  location?: string | null;
  pages?: string | null;
  minimumPerformers?: number | null;
  sortOrder?: number | null;
  roleNames?: string[] | null;
  beats?: RawArchiveSceneBeatInput[] | null;
  setPieceCount?: number | null;
  [extraKey: string]: unknown;
}

export interface RawArchiveCreativeTeamInput {
  roleName: string;
  department?: string | null;
  headcount?: number | null;
  [extraKey: string]: unknown;
}

export interface AssembleShowArchiveInput {
  snapshotId?: string;
  archivedAt?: string;
  archivedByRole?: string | null;
  sourceProductionId?: number | null;
  sourceMasterShowId?: number | null;
  title: string;
  season?: string | null;
  year?: number | null;
  sessionLabel?: string | null;
  productionType?: string | null;
  venue?: string | null;
  licensor?: string | null;
  firstRehearsalDate?: string | null;
  techWeekStart?: string | null;
  openingNight?: string | null;
  closingNight?: string | null;
  totalCastCount?: number | null;
  roles?: RawArchiveRoleInput[];
  scenes?: RawArchiveSceneInput[];
  scriptCueCount?: number | null;
  creativeTeamRoles?: RawArchiveCreativeTeamInput[];
  revivalNotes?: Partial<ArchiveRevivalNotes> | null;
  revivalTags?: string[] | null;
  /** Optional extra raw records to verify PII key stripping if passed accidentally. */
  extraMetadata?: Record<string, unknown> | null;
}

export interface ShowArchiveFilterCriteria {
  query?: string;
  seasonOrYear?: string;
  minCastSize?: number | null;
  maxCastSize?: number | null;
  tags?: string[];
  tagMatchMode?: "all" | "any";
  minCompleteness?: number | null;
  sortBy?:
    | "archivedAt_desc"
    | "year_desc"
    | "title_asc"
    | "castSize_desc"
    | "completeness_desc";
}

export interface CloneRevivalBlueprintOptions {
  blueprintId?: string;
  clonedAt?: string;
  newTitle?: string;
  targetSeasonLabel?: string;
  targetSessionLabel?: string;
  targetVenue?: string;
  targetProductionType?: string;
}

// ---------------------------------------------------------------------------
// Strict PII detection & stripping
// ---------------------------------------------------------------------------

export const FORBIDDEN_PII_KEYS: ReadonlySet<string> = new Set([
  "email",
  "secondaryemail",
  "familyemail",
  "guardianemail",
  "signeremail",
  "buyeremail",
  "actoremail",
  "phone",
  "guardianphone",
  "medicalphone",
  "emergencycontactphone",
  "address",
  "secondaryaddress",
  "streetaddress",
  "city",
  "state",
  "zipcode",
  "zip",
  "postalcode",
  "dateofbirth",
  "dob",
  "birthdate",
  "medicalnotes",
  "medicalprovider",
  "medicalinsurance",
  "tylenolapproval",
  "ibuprofenapproval",
  "emergencycontactname",
  "emergencycontact",
  "authorizedpickup",
  "guardianfirstname",
  "guardianlastname",
  "guardianname",
  "parent1id",
  "parent2id",
  "parent3id",
  "parentsignername",
  "studentfirstname",
  "studentlastname",
  "firstname",
  "lastname",
  "fullname",
  "passwordhash",
  "ssn",
  "personid",
  "familyid",
]);

interface PiiRegexRule {
  name: string;
  pattern: RegExp;
}

const PII_TEXT_RULES: readonly PiiRegexRule[] = [
  {
    name: "email",
    pattern: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
  },
  {
    name: "phone",
    pattern:
      /(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\b\d{3})[\s.-]\d{3}[\s.-]\d{4}\b/g,
  },
  {
    name: "dob_label",
    pattern:
      /\b(?:dob|date\s+of\s+birth|birth\s*date|born)\s*[:=-]?\s*(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}[/-]\d{1,2}[/-]\d{1,2}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2},?\s+\d{2,4})/gi,
  },
  {
    name: "street_address",
    pattern:
      /\b\d{1,6}\s+[A-Za-z0-9.\s]{1,35}\s+(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Dr|Drive|Ln|Lane|Ct|Court|Way|Pl|Place|Cir|Circle|Pkwy|Parkway)\b\.?(?:\s*,?\s*[A-Za-z\s]+,?\s*[A-Z]{2}\s*\d{5}(?:-\d{4})?)?/gi,
  },
  {
    name: "guardian_contact",
    pattern:
      /\b(?:guardian|parent\s+contact|emergency\s+contact|authorized\s+pickup)\s*[:=-]\s*[^;\n]+/gi,
  },
  {
    name: "medical_info",
    pattern:
      /\b(?:medical\s+notes?|allerg(?:y|ies)|epipen|epi-pen|inhaler|asthma|medication|insulin|seizure|tylenol|ibuprofen|insurance\s+(?:id|policy|provider))\s*(?:[:=-]\s*[^;\n]+|\b)/gi,
  },
];

export function stripPiiFromText(
  raw: string | null | undefined,
  maxLen = 1200
): { cleaned: string; redactionCount: number } {
  if (!raw || typeof raw !== "string") {
    return { cleaned: "", redactionCount: 0 };
  }
  let text = raw.replace(/\r\n/g, "\n").trim();
  let redactionCount = 0;

  for (const rule of PII_TEXT_RULES) {
    text = text.replace(rule.pattern, () => {
      redactionCount += 1;
      return "[REDACTED]";
    });
  }

  // Collapse repeated adjacent [REDACTED] tokens cleanly.
  text = text.replace(/(?:\[REDACTED\]\s*){2,}/g, "[REDACTED] ").trim();
  if (text.length > maxLen) {
    text = text.slice(0, maxLen).trim();
  }
  return { cleaned: text, redactionCount };
}

function countForbiddenKeysInRecord(record: Record<string, unknown> | null | undefined): number {
  if (!record || typeof record !== "object") return 0;
  let stripped = 0;
  for (const key of Object.keys(record)) {
    const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (FORBIDDEN_PII_KEYS.has(normalized)) {
      stripped += 1;
    }
  }
  return stripped;
}

export function scanForPiiLeaks(value: unknown, path = "$"): string[] {
  const leaks: string[] = [];

  function walk(node: unknown, currentPath: string) {
    if (node == null) return;
    if (typeof node === "string") {
      for (const rule of PII_TEXT_RULES) {
        rule.pattern.lastIndex = 0;
        if (rule.pattern.test(node)) {
          leaks.push(`${currentPath}: matched ${rule.name}`);
        }
      }
      return;
    }
    if (Array.isArray(node)) {
      node.forEach((item, index) => walk(item, `${currentPath}[${index}]`));
      return;
    }
    if (typeof node === "object") {
      for (const [key, val] of Object.entries(node as Record<string, unknown>)) {
        const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, "");
        if (FORBIDDEN_PII_KEYS.has(normalized)) {
          leaks.push(`${currentPath}.${key}: forbidden PII key`);
          continue;
        }
        walk(val, `${currentPath}.${key}`);
      }
    }
  }

  walk(value, path);
  return leaks;
}

// ---------------------------------------------------------------------------
// Normalization helpers
// ---------------------------------------------------------------------------

export function normalizeRoleTier(roleType: string | null | undefined): ArchiveRoleTier {
  const lower = (roleType || "").trim().toLowerCase();
  if (!lower) return "Other";
  if (lower.includes("lead") || lower.includes("principal") || lower.includes("star")) {
    return "Lead";
  }
  if (lower.includes("support") || lower.includes("secondary")) {
    return "Supporting";
  }
  if (lower.includes("feature") || lower.includes("cameo") || lower.includes("minor")) {
    return "Featured";
  }
  if (lower.includes("ensemble") || lower.includes("chorus") || lower.includes("swing")) {
    return "Ensemble";
  }
  return "Other";
}

export function extractGenderNotesFromConstraints(
  constraints: string | null | undefined
): string {
  if (!constraints) return "";
  const lower = constraints.toLowerCase();
  const hints: string[] = [];
  if (/\b(?:female|woman|girl|soprano|alto|mezzo)\b/.test(lower)) {
    hints.push("Female-presenting / Treble");
  }
  if (/\b(?:male|man|boy|tenor|baritone|bass)\b/.test(lower)) {
    hints.push("Male-presenting / Tenor-Bass");
  }
  if (/\b(?:any|flexible|gender[- ]?neutral|open)\b/.test(lower)) {
    hints.push("Flexible / Any gender");
  }
  return hints.join("; ");
}

export function isMusicalSceneType(
  sceneType: string | null | undefined,
  sceneName: string
): boolean {
  const typeLower = (sceneType || "").trim().toLowerCase();
  if (
    typeLower.includes("song") ||
    typeLower.includes("music") ||
    typeLower.includes("number") ||
    typeLower.includes("reprise") ||
    typeLower.includes("finale") ||
    typeLower.includes("overture") ||
    typeLower.includes("dance")
  ) {
    return true;
  }
  const nameLower = sceneName.trim().toLowerCase();
  return (
    nameLower.includes("reprise") ||
    nameLower.includes("overture") ||
    nameLower.includes("finale") ||
    nameLower.startsWith("song:") ||
    nameLower.startsWith("musical:")
  );
}

export function extractYearFromMetadata(input: {
  year?: number | null;
  openingNight?: string | null;
  closingNight?: string | null;
  season?: string | null;
  sessionLabel?: string | null;
}): number | null {
  if (typeof input.year === "number" && Number.isFinite(input.year) && input.year >= 1900 && input.year <= 2200) {
    return Math.trunc(input.year);
  }
  const candidates = [
    input.openingNight,
    input.closingNight,
    input.sessionLabel,
    input.season,
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const match = candidate.match(/\b(19\d{2}|20\d{2}|21\d{2})\b/);
    if (match) {
      return Number(match[1]);
    }
  }
  return null;
}

export function normalizeRevivalTags(tags: readonly string[] | null | undefined): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    if (typeof raw !== "string") continue;
    const { cleaned } = stripPiiFromText(raw, 48);
    const normalized = cleaned
      .toLowerCase()
      .replace(/^#+/, "")
      .replace(/\s+/g, "-")
      .replace(/[^a-z0-9_-]/g, "")
      .trim();
    if (!normalized || normalized === "redacted" || seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
  }
  return out.slice(0, 20);
}

function normalizeIsoDateOrNull(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, 32);
}

function generateDeterministicId(prefix: string, seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, "0");
  return `${prefix}_${hex}`;
}

function deepFreeze<T>(obj: T): T {
  if (obj && typeof obj === "object" && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const value of Object.values(obj as Record<string, unknown>)) {
      deepFreeze(value);
    }
  }
  return obj;
}

// ---------------------------------------------------------------------------
// Completeness scoring (0–100%)
// ---------------------------------------------------------------------------

export function computeArchiveCompleteness(input: {
  metadata: ArchiveShowMetadata;
  roles: readonly ArchiveRoleBlueprint[];
  totalCastCount: number;
  scenes: readonly ArchiveSceneSummary[];
  blockingSummary: ArchiveBlockingCueSummary;
  creativeTeamRoles: readonly ArchiveCreativeTeamRole[];
  revivalNotes: ArchiveRevivalNotes;
  revivalTags: readonly string[];
}): ArchiveCompletenessReport {
  const missingItems: string[] = [];

  // 1. Metadata (20 pts): title(5) + season/year(5) + venue(5) + dates(5)
  let metaEarned = 0;
  if (input.metadata.title.trim()) metaEarned += 5;
  else missingItems.push("Show title");
  if (input.metadata.season.trim() || input.metadata.year !== null) metaEarned += 5;
  else missingItems.push("Season or production year");
  if (input.metadata.venue.trim()) metaEarned += 5;
  else missingItems.push("Performance venue");
  if (input.metadata.openingNight || input.metadata.closingNight) metaEarned += 5;
  else missingItems.push("Opening/closing dates");

  // 2. Role/cast breakdown (20 pts): roles(12) + castCount(8)
  let roleEarned = 0;
  if (input.roles.length > 0) roleEarned += 12;
  else missingItems.push("Role blueprint breakdown");
  if (input.totalCastCount > 0) roleEarned += 8;
  else missingItems.push("Total cast count");

  // 3. Scenes & musical numbers (15 pts)
  const sceneEarned = input.scenes.length > 0 ? 15 : 0;
  if (sceneEarned === 0) missingItems.push("Scene & musical-number breakdown");

  // 4. Blocking & cue telemetry (15 pts)
  const hasBlocking =
    input.blockingSummary.totalBeats > 0 ||
    input.blockingSummary.lightingCueCount > 0 ||
    input.blockingSummary.soundCueCount > 0 ||
    input.blockingSummary.scriptCueCount > 0 ||
    input.blockingSummary.setPieceCount > 0;
  const blockingEarned = hasBlocking ? 15 : 0;
  if (blockingEarned === 0) missingItems.push("Blocking beats or tech cue counts");

  // 5. Creative team roles (10 pts)
  const teamEarned = input.creativeTeamRoles.length > 0 ? 10 : 0;
  if (teamEarned === 0) missingItems.push("Creative/production team roles");

  // 6. Director post-mortem & revival notes (15 pts)
  const noteFields = [
    input.revivalNotes.whatWorked,
    input.revivalNotes.budgetTips,
    input.revivalNotes.setTips,
    input.revivalNotes.costumeTips,
    input.revivalNotes.warningsForNextTime,
    input.revivalNotes.generalSummary,
  ].filter((v) => v.trim().length > 0);
  let notesEarned = 0;
  if (noteFields.length >= 3) notesEarned = 15;
  else if (noteFields.length === 2) notesEarned = 10;
  else if (noteFields.length === 1) notesEarned = 5;
  if (notesEarned < 15) missingItems.push("Director post-mortem & revival notes");

  // 7. Revival tags (5 pts)
  const tagsEarned = input.revivalTags.length > 0 ? 5 : 0;
  if (tagsEarned === 0) missingItems.push("Revival tags");

  const sections: ArchiveCompletenessSection[] = [
    {
      key: "metadata",
      label: "Show Metadata",
      earned: metaEarned,
      possible: 20,
      complete: metaEarned === 20,
    },
    {
      key: "cast_roles",
      label: "Cast & Role Breakdown",
      earned: roleEarned,
      possible: 20,
      complete: roleEarned === 20,
    },
    {
      key: "scenes",
      label: "Scenes & Musical Numbers",
      earned: sceneEarned,
      possible: 15,
      complete: sceneEarned === 15,
    },
    {
      key: "blocking_cues",
      label: "Blocking & Cue Summary",
      earned: blockingEarned,
      possible: 15,
      complete: blockingEarned === 15,
    },
    {
      key: "creative_team",
      label: "Creative Team Roles",
      earned: teamEarned,
      possible: 10,
      complete: teamEarned === 10,
    },
    {
      key: "revival_notes",
      label: "Director Revival Notes",
      earned: notesEarned,
      possible: 15,
      complete: notesEarned === 15,
    },
    {
      key: "revival_tags",
      label: "Revival Tags",
      earned: tagsEarned,
      possible: 5,
      complete: tagsEarned === 5,
    },
  ];

  const score = Math.max(
    0,
    Math.min(
      100,
      sections.reduce((acc, s) => acc + s.earned, 0)
    )
  );

  let grade: ArchiveCompletenessGrade = "Minimal";
  if (score >= 90) grade = "Complete";
  else if (score >= 70) grade = "Strong";
  else if (score >= 40) grade = "Partial";

  return {
    score,
    grade,
    sections,
    missingItems,
  };
}

// ---------------------------------------------------------------------------
// Snapshot Assembly
// ---------------------------------------------------------------------------

export function assembleShowArchiveSnapshot(
  input: AssembleShowArchiveInput
): ShowArchiveSnapshot {
  let strippedFieldCount = countForbiddenKeysInRecord(input.extraMetadata);
  let redactedTokenCount = 0;

  const cleanText = (val: string | null | undefined, maxLen = 1200): string => {
    const res = stripPiiFromText(val, maxLen);
    redactedTokenCount += res.redactionCount;
    return res.cleaned;
  };

  const title = cleanText(input.title, 160) || "Untitled Production";
  const season = cleanText(input.season, 80);
  const sessionLabel = cleanText(input.sessionLabel, 80);
  const productionType = cleanText(input.productionType, 60) || "Main Stage";
  const venue = cleanText(input.venue, 120);
  const licensor = cleanText(input.licensor, 120);

  const openingNight = normalizeIsoDateOrNull(input.openingNight);
  const closingNight = normalizeIsoDateOrNull(input.closingNight);
  const firstRehearsalDate = normalizeIsoDateOrNull(input.firstRehearsalDate);
  const techWeekStart = normalizeIsoDateOrNull(input.techWeekStart);

  const year = extractYearFromMetadata({
    year: input.year,
    openingNight,
    closingNight,
    season,
    sessionLabel,
  });

  const metadata: ArchiveShowMetadata = {
    title,
    season,
    year,
    sessionLabel,
    productionType,
    venue,
    licensor,
    firstRehearsalDate,
    techWeekStart,
    openingNight,
    closingNight,
  };

  // Roles: strictly blueprint metadata + aggregate count (no student names/IDs)
  const rawRoles = Array.isArray(input.roles) ? input.roles : [];
  const tierBreakdown: Record<ArchiveRoleTier, number> = {
    Lead: 0,
    Supporting: 0,
    Featured: 0,
    Ensemble: 0,
    Other: 0,
  };

  const roles: ArchiveRoleBlueprint[] = [];
  let sumRoleAssignments = 0;

  for (const rawRole of rawRoles) {
    strippedFieldCount += countForbiddenKeysInRecord(rawRole);
    const roleName = cleanText(rawRole.roleName, 120);
    if (!roleName) continue;
    const roleType = cleanText(rawRole.roleType, 60) || "Other";
    const tier = normalizeRoleTier(roleType);
    const vocalRange = cleanText(rawRole.vocalRange, 80);
    const castingConstraints = cleanText(rawRole.castingConstraints, 240);
    const genderNotes = extractGenderNotesFromConstraints(
      `${castingConstraints} ${vocalRange}`
    );
    const assignedCount =
      typeof rawRole.assignedCount === "number" &&
      Number.isFinite(rawRole.assignedCount) &&
      rawRole.assignedCount > 0
        ? Math.trunc(rawRole.assignedCount)
        : 0;

    tierBreakdown[tier] += 1;
    sumRoleAssignments += assignedCount;

    roles.push({
      roleName,
      roleType,
      tier,
      genderNotes,
      vocalRange,
      castingConstraints,
      assignedCount,
    });
  }

  const totalCastCount =
    typeof input.totalCastCount === "number" &&
    Number.isFinite(input.totalCastCount) &&
    input.totalCastCount >= 0
      ? Math.trunc(input.totalCastCount)
      : sumRoleAssignments;

  // Scenes & blocking/cue telemetry
  const rawScenes = Array.isArray(input.scenes) ? input.scenes : [];
  let musicalNumberCount = 0;
  let totalBeats = 0;
  let lightingCueCount = 0;
  let soundCueCount = 0;
  let setPieceCount = 0;

  const scenes: ArchiveSceneSummary[] = rawScenes
    .map((rawScene, idx) => {
      strippedFieldCount += countForbiddenKeysInRecord(rawScene);
      const sceneName = cleanText(rawScene.sceneName, 140) || `Scene ${idx + 1}`;
      const act = cleanText(rawScene.act, 40) || "Act 1";
      const sceneType = cleanText(rawScene.sceneType, 60) || "Scene";
      const isMusicalNumber = isMusicalSceneType(sceneType, sceneName);
      const sceneSize = cleanText(rawScene.sceneSize, 40);
      const location = cleanText(rawScene.location, 100);
      const pages = cleanText(rawScene.pages, 40);
      const minimumPerformers =
        typeof rawScene.minimumPerformers === "number" &&
        Number.isFinite(rawScene.minimumPerformers) &&
        rawScene.minimumPerformers >= 0
          ? Math.trunc(rawScene.minimumPerformers)
          : null;
      const sortOrder =
        typeof rawScene.sortOrder === "number" && Number.isFinite(rawScene.sortOrder)
          ? Math.trunc(rawScene.sortOrder)
          : idx;

      const roleNames = Array.isArray(rawScene.roleNames)
        ? Array.from(
            new Set(
              rawScene.roleNames
                .map((rn) => cleanText(rn, 100))
                .filter(Boolean)
            )
          )
        : [];

      const beats = Array.isArray(rawScene.beats) ? rawScene.beats : [];
      const sceneBeatCount = beats.length;
      let sceneLightingCues = 0;
      let sceneSoundCues = 0;
      for (const beat of beats) {
        if (beat?.lightingCue && beat.lightingCue.trim()) sceneLightingCues += 1;
        if (
          (beat?.soundCueNumber && beat.soundCueNumber.trim()) ||
          (beat?.soundCueTitle && beat.soundCueTitle.trim())
        ) {
          sceneSoundCues += 1;
        }
      }
      const sceneSetPieces =
        typeof rawScene.setPieceCount === "number" &&
        Number.isFinite(rawScene.setPieceCount) &&
        rawScene.setPieceCount > 0
          ? Math.trunc(rawScene.setPieceCount)
          : 0;

      if (isMusicalNumber) musicalNumberCount += 1;
      totalBeats += sceneBeatCount;
      lightingCueCount += sceneLightingCues;
      soundCueCount += sceneSoundCues;
      setPieceCount += sceneSetPieces;

      return {
        sceneName,
        act,
        sceneType,
        isMusicalNumber,
        sceneSize,
        location,
        pages,
        minimumPerformers,
        sortOrder,
        roleNames,
        beatCount: sceneBeatCount,
        lightingCueCount: sceneLightingCues,
        soundCueCount: sceneSoundCues,
        setPieceCount: sceneSetPieces,
      };
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const scriptCueCount =
    typeof input.scriptCueCount === "number" &&
    Number.isFinite(input.scriptCueCount) &&
    input.scriptCueCount > 0
      ? Math.trunc(input.scriptCueCount)
      : 0;

  const blockingSummary: ArchiveBlockingCueSummary = {
    totalScenes: scenes.length,
    musicalNumberCount,
    totalBeats,
    lightingCueCount,
    soundCueCount,
    scriptCueCount,
    setPieceCount,
  };

  // Creative / production team roles (role + department + headcount only — no personal names)
  const rawTeam = Array.isArray(input.creativeTeamRoles) ? input.creativeTeamRoles : [];
  const teamMap = new Map<string, ArchiveCreativeTeamRole>();
  for (const item of rawTeam) {
    strippedFieldCount += countForbiddenKeysInRecord(item);
    const roleName = cleanText(item.roleName, 100);
    if (!roleName) continue;
    const department = cleanText(item.department, 80) || "Production";
    const headcount =
      typeof item.headcount === "number" &&
      Number.isFinite(item.headcount) &&
      item.headcount > 0
        ? Math.trunc(item.headcount)
        : 1;
    const key = `${roleName.toLowerCase()}::${department.toLowerCase()}`;
    const existing = teamMap.get(key);
    if (existing) {
      existing.headcount += headcount;
    } else {
      teamMap.set(key, { roleName, department, headcount });
    }
  }
  const creativeTeamRoles = Array.from(teamMap.values()).sort((a, b) =>
    a.roleName.localeCompare(b.roleName)
  );

  // Director post-mortem / revival notes (PII-stripped)
  const rawNotes = input.revivalNotes ?? {};
  const revivalNotes: ArchiveRevivalNotes = {
    whatWorked: cleanText(rawNotes.whatWorked, 1500),
    budgetTips: cleanText(rawNotes.budgetTips, 1500),
    setTips: cleanText(rawNotes.setTips, 1500),
    costumeTips: cleanText(rawNotes.costumeTips, 1500),
    warningsForNextTime: cleanText(rawNotes.warningsForNextTime, 1500),
    generalSummary: cleanText(rawNotes.generalSummary, 1500),
    recommendedCastRange: cleanText(rawNotes.recommendedCastRange, 80),
  };

  const revivalTags = normalizeRevivalTags(input.revivalTags);

  const completeness = computeArchiveCompleteness({
    metadata,
    roles,
    totalCastCount,
    scenes,
    blockingSummary,
    creativeTeamRoles,
    revivalNotes,
    revivalTags,
  });

  const archivedAt = input.archivedAt || new Date().toISOString();
  const archivedByRole = cleanText(input.archivedByRole, 60) || "Director";
  const snapshotId =
    input.snapshotId?.trim() ||
    generateDeterministicId(
      "arch",
      `${input.sourceProductionId ?? "manual"}|${title}|${season}|${archivedAt}`
    );

  const draftSnapshot: ShowArchiveSnapshot = {
    snapshotId,
    schemaVersion: SHOW_ARCHIVE_SCHEMA_VERSION,
    archivedAt,
    archivedByRole,
    sourceProductionId:
      typeof input.sourceProductionId === "number" &&
      Number.isFinite(input.sourceProductionId)
        ? Math.trunc(input.sourceProductionId)
        : null,
    sourceMasterShowId:
      typeof input.sourceMasterShowId === "number" &&
      Number.isFinite(input.sourceMasterShowId)
        ? Math.trunc(input.sourceMasterShowId)
        : null,
    metadata,
    roles,
    totalCastCount,
    distinctRoleCount: roles.length,
    tierBreakdown,
    scenes,
    blockingSummary,
    creativeTeamRoles,
    revivalNotes,
    revivalTags,
    completenessScore: completeness.score,
    completeness,
    piiAudit: {
      strippedFieldCount,
      redactedTokenCount,
      verifiedClean: true,
    },
  };

  const residualLeaks = scanForPiiLeaks(draftSnapshot);
  const finalSnapshot: ShowArchiveSnapshot = {
    ...draftSnapshot,
    piiAudit: {
      strippedFieldCount,
      redactedTokenCount,
      verifiedClean: residualLeaks.length === 0,
    },
  };

  return deepFreeze(finalSnapshot);
}

// ---------------------------------------------------------------------------
// Revival Blueprint Cloning
// ---------------------------------------------------------------------------

export function cloneRevivalBlueprint(
  snapshot: ShowArchiveSnapshot,
  options: CloneRevivalBlueprintOptions = {}
): RevivalBlueprintClone {
  const clonedAt = options.clonedAt || new Date().toISOString();
  const newTitle =
    stripPiiFromText(options.newTitle, 160).cleaned ||
    `${snapshot.metadata.title} (Revival)`;
  const targetSeasonLabel = stripPiiFromText(options.targetSeasonLabel, 80).cleaned;
  const targetSessionLabel = stripPiiFromText(options.targetSessionLabel, 80).cleaned;
  const targetVenue = stripPiiFromText(options.targetVenue, 120).cleaned;
  const targetProductionType =
    stripPiiFromText(options.targetProductionType, 60).cleaned ||
    snapshot.metadata.productionType ||
    "Main Stage";

  const blueprintId =
    options.blueprintId?.trim() ||
    generateDeterministicId(
      "revival",
      `${snapshot.snapshotId}|${newTitle}|${clonedAt}`
    );

  const roleBlueprints: RevivalRoleBlueprint[] = snapshot.roles.map((r) => ({
    roleName: r.roleName,
    roleType: r.roleType,
    tier: r.tier,
    genderNotes: r.genderNotes,
    vocalRange: r.vocalRange,
    castingConstraints: r.castingConstraints,
    targetCount: Math.max(1, r.assignedCount),
  }));

  const sceneTemplates: RevivalSceneTemplate[] = snapshot.scenes.map((s, idx) => ({
    sceneName: s.sceneName,
    act: s.act,
    sceneType: s.sceneType,
    isMusicalNumber: s.isMusicalNumber,
    sceneSize: s.sceneSize,
    location: s.location,
    pages: s.pages,
    minimumPerformers: s.minimumPerformers,
    sortOrder: idx,
    roleNames: [...s.roleNames],
  }));

  const creativeTeamRoles: RevivalCreativeTeamTemplate[] =
    snapshot.creativeTeamRoles.map((t) => ({
      roleName: t.roleName,
      department: t.department,
      targetHeadcount: Math.max(1, t.headcount),
    }));

  return {
    blueprintId,
    schemaVersion: SHOW_ARCHIVE_SCHEMA_VERSION,
    clonedFromSnapshotId: snapshot.snapshotId,
    clonedAt,
    productionTemplate: {
      title: newTitle,
      productionType: targetProductionType,
      seasonLabel: targetSeasonLabel,
      sessionLabel: targetSessionLabel,
      venue: targetVenue,
      licensor: snapshot.metadata.licensor,
      status: "Planning",
      firstRehearsalDate: null,
      techWeekStart: null,
      openingNight: null,
      closingNight: null,
      sourceProductionId: null,
      assignments: [],
    },
    roleBlueprints,
    sceneTemplates,
    creativeTeamRoles,
    revivalNotes: { ...snapshot.revivalNotes },
    revivalTags: [...snapshot.revivalTags],
    carriedForwardStats: {
      previousCastCount: snapshot.totalCastCount,
      previousSceneCount: snapshot.scenes.length,
      previousMusicalNumberCount: snapshot.blockingSummary.musicalNumberCount,
      previousBlockingBeats: snapshot.blockingSummary.totalBeats,
    },
  };
}

export function buildPortableRevivalBundle(
  snapshot: ShowArchiveSnapshot,
  exportedAt = new Date().toISOString()
): PortableRevivalBundle {
  return {
    bundleFormat: "staged-revival-bundle",
    schemaVersion: SHOW_ARCHIVE_SCHEMA_VERSION,
    exportedAt,
    snapshot,
    revivalBlueprint: cloneRevivalBlueprint(snapshot, { clonedAt: exportedAt }),
  };
}

export function serializeRevivalBundleJson(
  snapshot: ShowArchiveSnapshot,
  exportedAt = new Date().toISOString()
): string {
  return JSON.stringify(buildPortableRevivalBundle(snapshot, exportedAt), null, 2);
}

// ---------------------------------------------------------------------------
// Search, Filtering, and Vault State Helpers
// ---------------------------------------------------------------------------

export function filterShowArchives(
  snapshots: readonly ShowArchiveSnapshot[],
  criteria: ShowArchiveFilterCriteria = {}
): ShowArchiveSnapshot[] {
  const query = (criteria.query || "").trim().toLowerCase();
  const seasonOrYear = (criteria.seasonOrYear || "").trim().toLowerCase();
  const minCast =
    typeof criteria.minCastSize === "number" && Number.isFinite(criteria.minCastSize)
      ? criteria.minCastSize
      : null;
  const maxCast =
    typeof criteria.maxCastSize === "number" && Number.isFinite(criteria.maxCastSize)
      ? criteria.maxCastSize
      : null;
  const minCompleteness =
    typeof criteria.minCompleteness === "number" && Number.isFinite(criteria.minCompleteness)
      ? criteria.minCompleteness
      : null;
  const normalizedTags = normalizeRevivalTags(criteria.tags);
  const tagMatchMode = criteria.tagMatchMode ?? "all";

  const filtered = snapshots.filter((snap) => {
    if (query) {
      const haystack = [
        snap.metadata.title,
        snap.metadata.season,
        snap.metadata.venue,
        snap.metadata.licensor,
        snap.metadata.productionType,
        snap.revivalNotes.whatWorked,
        snap.revivalNotes.budgetTips,
        snap.revivalNotes.setTips,
        snap.revivalNotes.costumeTips,
        snap.revivalNotes.warningsForNextTime,
        snap.revivalNotes.generalSummary,
        ...snap.revivalTags,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    if (seasonOrYear) {
      const seasonStr = snap.metadata.season.toLowerCase();
      const yearStr = snap.metadata.year !== null ? String(snap.metadata.year) : "";
      const sessionStr = snap.metadata.sessionLabel.toLowerCase();
      if (
        !seasonStr.includes(seasonOrYear) &&
        !yearStr.includes(seasonOrYear) &&
        !sessionStr.includes(seasonOrYear)
      ) {
        return false;
      }
    }

    if (minCast !== null && snap.totalCastCount < minCast) return false;
    if (maxCast !== null && snap.totalCastCount > maxCast) return false;
    if (minCompleteness !== null && snap.completenessScore < minCompleteness) return false;

    if (normalizedTags.length > 0) {
      const snapTagSet = new Set(snap.revivalTags);
      if (tagMatchMode === "any") {
        if (!normalizedTags.some((t) => snapTagSet.has(t))) return false;
      } else {
        if (!normalizedTags.every((t) => snapTagSet.has(t))) return false;
      }
    }

    return true;
  });

  const sortBy = criteria.sortBy ?? "archivedAt_desc";
  return [...filtered].sort((a, b) => {
    switch (sortBy) {
      case "title_asc":
        return a.metadata.title.localeCompare(b.metadata.title);
      case "castSize_desc":
        return b.totalCastCount - a.totalCastCount || a.metadata.title.localeCompare(b.metadata.title);
      case "completeness_desc":
        return b.completenessScore - a.completenessScore || b.archivedAt.localeCompare(a.archivedAt);
      case "year_desc":
        return (b.metadata.year ?? 0) - (a.metadata.year ?? 0) || a.metadata.title.localeCompare(b.metadata.title);
      case "archivedAt_desc":
      default:
        return b.archivedAt.localeCompare(a.archivedAt);
    }
  });
}

export function addSnapshotToVault(
  state: OrganizationShowArchiveVaultState,
  snapshot: ShowArchiveSnapshot,
  options: { allowDuplicate?: boolean } = {}
):
  | { ok: true; state: OrganizationShowArchiveVaultState }
  | { ok: false; error: string } {
  const existingById = state.snapshots.find((s) => s.snapshotId === snapshot.snapshotId);
  if (existingById) {
    return {
      ok: false,
      error: `Snapshot ${snapshot.snapshotId} already exists in the archive vault.`,
    };
  }

  if (snapshot.sourceProductionId !== null && !options.allowDuplicate) {
    const duplicateProd = state.snapshots.find(
      (s) => s.sourceProductionId === snapshot.sourceProductionId
    );
    if (duplicateProd) {
      return {
        ok: false,
        error: `"${duplicateProd.metadata.title}" (production #${snapshot.sourceProductionId}) is already archived in the vault.`,
      };
    }
  }

  return {
    ok: true,
    state: {
      ...state,
      snapshots: [snapshot, ...state.snapshots],
      updatedAt: snapshot.archivedAt,
    },
  };
}

export function updateSnapshotRevivalMetadata(
  snapshot: ShowArchiveSnapshot,
  updates: {
    revivalNotes?: Partial<ArchiveRevivalNotes>;
    revivalTags?: string[];
  }
): ShowArchiveSnapshot {
  let redactedTokenCount = snapshot.piiAudit.redactedTokenCount;
  const cleanText = (val: string | null | undefined, fallback: string, maxLen = 1500): string => {
    if (val === undefined) return fallback;
    const res = stripPiiFromText(val, maxLen);
    redactedTokenCount += res.redactionCount;
    return res.cleaned;
  };

  const nextNotes: ArchiveRevivalNotes = {
    whatWorked: cleanText(updates.revivalNotes?.whatWorked, snapshot.revivalNotes.whatWorked),
    budgetTips: cleanText(updates.revivalNotes?.budgetTips, snapshot.revivalNotes.budgetTips),
    setTips: cleanText(updates.revivalNotes?.setTips, snapshot.revivalNotes.setTips),
    costumeTips: cleanText(updates.revivalNotes?.costumeTips, snapshot.revivalNotes.costumeTips),
    warningsForNextTime: cleanText(
      updates.revivalNotes?.warningsForNextTime,
      snapshot.revivalNotes.warningsForNextTime
    ),
    generalSummary: cleanText(
      updates.revivalNotes?.generalSummary,
      snapshot.revivalNotes.generalSummary
    ),
    recommendedCastRange: cleanText(
      updates.revivalNotes?.recommendedCastRange,
      snapshot.revivalNotes.recommendedCastRange,
      80
    ),
  };

  const nextTags =
    updates.revivalTags !== undefined
      ? normalizeRevivalTags(updates.revivalTags)
      : [...snapshot.revivalTags];

  const completeness = computeArchiveCompleteness({
    metadata: snapshot.metadata,
    roles: snapshot.roles,
    totalCastCount: snapshot.totalCastCount,
    scenes: snapshot.scenes,
    blockingSummary: snapshot.blockingSummary,
    creativeTeamRoles: snapshot.creativeTeamRoles,
    revivalNotes: nextNotes,
    revivalTags: nextTags,
  });

  const nextSnapshot: ShowArchiveSnapshot = {
    ...snapshot,
    revivalNotes: nextNotes,
    revivalTags: nextTags,
    completenessScore: completeness.score,
    completeness,
    piiAudit: {
      strippedFieldCount: snapshot.piiAudit.strippedFieldCount,
      redactedTokenCount,
      verifiedClean: true,
    },
  };

  const leaks = scanForPiiLeaks(nextSnapshot);
  return deepFreeze({
    ...nextSnapshot,
    piiAudit: {
      ...nextSnapshot.piiAudit,
      verifiedClean: leaks.length === 0,
    },
  });
}

export function normalizeShowArchiveVaultState(
  raw: unknown
): OrganizationShowArchiveVaultState {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_SHOW_ARCHIVE_VAULT_STATE };
  }
  const obj = raw as Partial<OrganizationShowArchiveVaultState>;
  const snapshots = Array.isArray(obj.snapshots)
    ? obj.snapshots.filter(
        (s): s is ShowArchiveSnapshot =>
          Boolean(s) &&
          typeof s === "object" &&
          typeof s.snapshotId === "string" &&
          Boolean(s.metadata) &&
          typeof s.metadata.title === "string"
      )
    : [];
  const revivalClones = Array.isArray(obj.revivalClones)
    ? obj.revivalClones.filter(
        (c): c is RevivalCloneRecord =>
          Boolean(c) &&
          typeof c === "object" &&
          typeof c.cloneId === "string" &&
          typeof c.newProductionId === "number"
      )
    : [];
  return {
    snapshots,
    revivalClones,
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : "",
  };
}

export function collectVaultTagSummary(
  snapshots: readonly ShowArchiveSnapshot[]
): Array<{ tag: string; count: number }> {
  const counts = new Map<string, number>();
  for (const snap of snapshots) {
    for (const tag of snap.revivalTags) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}
