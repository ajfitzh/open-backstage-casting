// Pure, framework-free Digital Playbill assembly and normalization helpers (Milestone F1).
// Strict TypeScript types (no `any`), safe text/URL sanitization, cast grouping with
// double-casting support, graceful bio/headshot fallbacks, and visibility toggles.

export type CastBillingTier = "principal" | "supporting" | "ensemble";
export type CastGroupingMode = "tier" | "billing" | "alphabetical";
export type PlaybillTabId = "cast" | "bios" | "program" | "crew";

export interface DigitalPlaybillVisibility {
  showDirectorsNote: boolean;
  showCastList: boolean;
  showCastBios: boolean;
  showHeadshots: boolean;
  showCreativeTeam: boolean;
  showMusicalNumbers: boolean;
  showAcknowledgments: boolean;
}

export interface DigitalPlaybillConfig {
  directorsNote: string;
  directorsNoteAuthor: string;
  acknowledgments: string;
  sponsors: string[];
  runtimeNote: string;
  intermissionNote: string;
  castGroupingMode: CastGroupingMode;
  visibility: DigitalPlaybillVisibility;
  updatedAt?: string;
}

export const DEFAULT_PLAYBILL_VISIBILITY: Readonly<DigitalPlaybillVisibility> = {
  showDirectorsNote: true,
  showCastList: true,
  showCastBios: true,
  showHeadshots: true,
  showCreativeTeam: true,
  showMusicalNumbers: true,
  showAcknowledgments: true,
};

export const DEFAULT_DIGITAL_PLAYBILL_CONFIG: Readonly<DigitalPlaybillConfig> = {
  directorsNote: "",
  directorsNoteAuthor: "",
  acknowledgments: "",
  sponsors: [],
  runtimeNote: "",
  intermissionNote: "",
  castGroupingMode: "tier",
  visibility: { ...DEFAULT_PLAYBILL_VISIBILITY },
};

export interface PlaybillPerformanceInput {
  id: number;
  label?: string | null;
  performanceDate?: string | null;
  doorsOpenAt?: string | null;
}

export interface PlaybillCastAssignmentInput {
  assignmentId: number;
  personId: number | null;
  actorName: string;
  roleName: string;
  roleType?: string | null;
  castTrack?: string | null;
  billingOrder?: number | null;
  headshotUrl?: string | null;
  programBio?: string | null;
  editedBio?: string | null;
  congratsAd?: string | null;
}

export interface PlaybillCrewMemberInput {
  id: number;
  personId?: number | null;
  name: string;
  roleName: string;
  department?: string | null;
  headshotUrl?: string | null;
  bio?: string | null;
}

export interface PlaybillSceneInput {
  id: number;
  sceneName: string;
  act?: string | null;
  sceneType?: string | null;
  location?: string | null;
  sortOrder?: number | null;
}

export interface DigitalPlaybillInput {
  productionId: number;
  tenantSlug: string;
  organizationName: string;
  organizationLogoUrl?: string | null;
  accentColor?: string | null;
  title: string;
  seasonName?: string | null;
  sessionLabel?: string | null;
  productionType?: string | null;
  venueName?: string | null;
  venueAddress?: string | null;
  openingNight?: string | null;
  closingNight?: string | null;
  showImageUrl?: string | null;
  performances?: PlaybillPerformanceInput[];
  castAssignments: PlaybillCastAssignmentInput[];
  crewMembers?: PlaybillCrewMemberInput[];
  scenes?: PlaybillSceneInput[];
}

export interface PlaybillCoverMetadata {
  productionId: number;
  tenantSlug: string;
  organizationName: string;
  organizationLogoUrl: string | null;
  accentColor: string;
  title: string;
  subtitle: string | null;
  dateRangeLabel: string | null;
  openingNight: string | null;
  closingNight: string | null;
  venueName: string | null;
  venueAddress: string | null;
  showImageUrl: string | null;
  runtimeNote: string | null;
  intermissionNote: string | null;
  performances: Array<{
    id: number;
    label: string;
    performanceDate: string | null;
    doorsOpenAt: string | null;
  }>;
}

export interface PlaybillRolePerformer {
  personId: number | null;
  actorName: string;
  castTrack: string | null;
  initials: string;
  headshotUrl: string | null;
}

export interface PlaybillCastRoleEntry {
  roleKey: string;
  roleName: string;
  tier: CastBillingTier;
  billingOrder: number;
  isDoubleCast: boolean;
  performers: PlaybillRolePerformer[];
}

export interface PlaybillCastGroup {
  id: string;
  label: string;
  tier: CastBillingTier | "all";
  roles: PlaybillCastRoleEntry[];
}

export interface PlaybillPerformerBio {
  personKey: string;
  personId: number | null;
  actorName: string;
  initials: string;
  headshotUrl: string | null;
  hasHeadshot: boolean;
  roles: string[];
  castTracks: string[];
  tier: CastBillingTier;
  bio: string | null;
  hasBio: boolean;
  bioFallback: string;
  congratsAd: string | null;
}

export interface PlaybillCrewDepartmentGroup {
  department: string;
  members: Array<{
    id: number;
    name: string;
    roleName: string;
    initials: string;
    headshotUrl: string | null;
    bio: string | null;
  }>;
}

export interface PlaybillProgramAct {
  actLabel: string;
  entries: Array<{
    id: number;
    title: string;
    isMusicalNumber: boolean;
    sceneTypeLabel: string | null;
    location: string | null;
    sortOrder: number;
  }>;
}

export interface PlaybillSectionTab {
  id: PlaybillTabId;
  label: string;
  count: number;
}

export interface AssembledDigitalPlaybill {
  cover: PlaybillCoverMetadata;
  directorsNote: {
    visible: boolean;
    body: string | null;
    author: string | null;
  };
  castSection: {
    visible: boolean;
    groupingMode: CastGroupingMode;
    availableTracks: string[];
    hasDoubleCasting: boolean;
    totalPerformers: number;
    groups: PlaybillCastGroup[];
  };
  biosSection: {
    visible: boolean;
    showHeadshots: boolean;
    entries: PlaybillPerformerBio[];
  };
  programSection: {
    visible: boolean;
    totalEntries: number;
    musicalNumberCount: number;
    acts: PlaybillProgramAct[];
  };
  crewSection: {
    visible: boolean;
    totalMembers: number;
    departments: PlaybillCrewDepartmentGroup[];
  };
  acknowledgmentsSection: {
    visible: boolean;
    body: string | null;
    sponsors: string[];
  };
  tabs: PlaybillSectionTab[];
  config: DigitalPlaybillConfig;
}

const DEFAULT_ACCENT_COLOR = "#f59e0b";
const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const HTML_TAG_RE = /<[^>]*>/g;
const SCRIPT_STYLE_BLOCK_RE = /<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi;
const CONTROL_CHAR_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export interface SanitizeTextOptions {
  maxLength?: number;
  preserveParagraphs?: boolean;
}

/**
 * Strips script/style blocks, HTML tags, and control characters, normalizes whitespace,
 * and clamps length safely so patron-facing text is always clean and readable.
 */
export function sanitizePlaybillText(
  input: string | null | undefined,
  options: SanitizeTextOptions = {}
): string {
  if (typeof input !== "string" || input.length === 0) {
    return "";
  }

  const maxLength =
    typeof options.maxLength === "number" && options.maxLength > 0
      ? Math.floor(options.maxLength)
      : 4000;
  const preserveParagraphs = options.preserveParagraphs === true;

  let cleaned = input
    .replace(SCRIPT_STYLE_BLOCK_RE, " ")
    .replace(HTML_TAG_RE, " ")
    .replace(CONTROL_CHAR_RE, "")
    .replace(/\r\n?/g, "\n");

  if (preserveParagraphs) {
    cleaned = cleaned
      .split("\n")
      .map((line) => line.replace(/[ \t]+/g, " ").trim())
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  } else {
    cleaned = cleaned.replace(/\s+/g, " ").trim();
  }

  if (cleaned.length > maxLength) {
    cleaned = `${cleaned.slice(0, Math.max(1, maxLength - 1)).trimEnd()}…`;
  }

  return cleaned;
}

/**
 * Allows only safe http(s) URLs or root-relative paths for playbill artwork/headshots.
 * Rejects javascript:, data:, vbscript:, and malformed URLs.
 */
export function sanitizePlaybillUrl(input: string | null | undefined): string | null {
  if (typeof input !== "string") return null;
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 2048) return null;

  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeAccentColor(input: string | null | undefined): string {
  if (typeof input === "string" && HEX_COLOR_RE.test(input.trim())) {
    return input.trim();
  }
  return DEFAULT_ACCENT_COLOR;
}

export function buildPerformerInitials(name: string): string {
  const clean = sanitizePlaybillText(name, { maxLength: 120 });
  if (!clean) return "?";
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  const first = parts[0]?.[0] ?? "";
  const last = parts[parts.length - 1]?.[0] ?? "";
  return `${first}${last}`.toUpperCase() || "?";
}

export function normalizeCastTrack(track: string | null | undefined): string | null {
  const clean = sanitizePlaybillText(track, { maxLength: 60 });
  if (!clean) return null;
  const lower = clean.toLowerCase();
  if (
    lower === "all" ||
    lower === "both" ||
    lower === "all shows" ||
    lower === "default" ||
    lower === "full cast"
  ) {
    return null;
  }
  return clean;
}

export function classifyRoleTier(
  roleType?: string | null,
  roleName?: string | null
): CastBillingTier {
  const typeLower = sanitizePlaybillText(roleType, { maxLength: 80 }).toLowerCase();
  const nameLower = sanitizePlaybillText(roleName, { maxLength: 120 }).toLowerCase();

  if (
    typeLower.includes("lead") ||
    typeLower.includes("principal") ||
    typeLower.includes("starring") ||
    typeLower.includes("main")
  ) {
    return "principal";
  }

  if (
    typeLower.includes("support") ||
    typeLower.includes("featured") ||
    typeLower.includes("secondary") ||
    typeLower.includes("cameo") ||
    typeLower.includes("minor")
  ) {
    return "supporting";
  }

  if (
    typeLower.includes("ensemble") ||
    typeLower.includes("chorus") ||
    typeLower.includes("swing") ||
    typeLower.includes("dancer") ||
    typeLower.includes("understudy")
  ) {
    return "ensemble";
  }

  // Fallback heuristics when roleType is blank
  if (
    !nameLower ||
    nameLower.includes("ensemble") ||
    nameLower.includes("chorus") ||
    nameLower.includes("townspeople") ||
    nameLower.includes("villager") ||
    nameLower.includes("dancer") ||
    nameLower.includes("swing")
  ) {
    return "ensemble";
  }

  return "supporting";
}

const TIER_RANK: Readonly<Record<CastBillingTier, number>> = {
  principal: 0,
  supporting: 1,
  ensemble: 2,
};

const TIER_LABELS: Readonly<Record<CastBillingTier, string>> = {
  principal: "Principal Cast",
  supporting: "Supporting & Featured Roles",
  ensemble: "Ensemble",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function normalizeDigitalPlaybillConfig(raw: unknown): DigitalPlaybillConfig {
  if (!isRecord(raw)) {
    return {
      ...DEFAULT_DIGITAL_PLAYBILL_CONFIG,
      sponsors: [],
      visibility: { ...DEFAULT_PLAYBILL_VISIBILITY },
    };
  }

  const rawVis = isRecord(raw.visibility) ? raw.visibility : {};
  const readBool = (key: keyof DigitalPlaybillVisibility): boolean => {
    const val = rawVis[key];
    return typeof val === "boolean" ? val : DEFAULT_PLAYBILL_VISIBILITY[key];
  };

  const rawGrouping = raw.castGroupingMode;
  const castGroupingMode: CastGroupingMode =
    rawGrouping === "tier" || rawGrouping === "billing" || rawGrouping === "alphabetical"
      ? rawGrouping
      : DEFAULT_DIGITAL_PLAYBILL_CONFIG.castGroupingMode;

  const sponsors: string[] = Array.isArray(raw.sponsors)
    ? raw.sponsors
        .map((item) =>
          typeof item === "string" ? sanitizePlaybillText(item, { maxLength: 140 }) : ""
        )
        .filter((item) => item.length > 0)
        .slice(0, 40)
    : [];

  const updatedAt =
    typeof raw.updatedAt === "string" && raw.updatedAt.trim().length > 0
      ? raw.updatedAt.trim()
      : undefined;

  return {
    directorsNote: sanitizePlaybillText(
      typeof raw.directorsNote === "string" ? raw.directorsNote : "",
      { maxLength: 3500, preserveParagraphs: true }
    ),
    directorsNoteAuthor: sanitizePlaybillText(
      typeof raw.directorsNoteAuthor === "string" ? raw.directorsNoteAuthor : "",
      { maxLength: 120 }
    ),
    acknowledgments: sanitizePlaybillText(
      typeof raw.acknowledgments === "string" ? raw.acknowledgments : "",
      { maxLength: 3000, preserveParagraphs: true }
    ),
    sponsors,
    runtimeNote: sanitizePlaybillText(
      typeof raw.runtimeNote === "string" ? raw.runtimeNote : "",
      { maxLength: 120 }
    ),
    intermissionNote: sanitizePlaybillText(
      typeof raw.intermissionNote === "string" ? raw.intermissionNote : "",
      { maxLength: 140 }
    ),
    castGroupingMode,
    visibility: {
      showDirectorsNote: readBool("showDirectorsNote"),
      showCastList: readBool("showCastList"),
      showCastBios: readBool("showCastBios"),
      showHeadshots: readBool("showHeadshots"),
      showCreativeTeam: readBool("showCreativeTeam"),
      showMusicalNumbers: readBool("showMusicalNumbers"),
      showAcknowledgments: readBool("showAcknowledgments"),
    },
    ...(updatedAt ? { updatedAt } : {}),
  };
}

function formatDateRangeLabel(
  openingNight: string | null,
  closingNight: string | null
): string | null {
  if (openingNight && closingNight) {
    if (openingNight === closingNight) return openingNight;
    return `${openingNight} – ${closingNight}`;
  }
  return openingNight || closingNight || null;
}

function isMusicalScene(sceneType: string | null, sceneName: string): boolean {
  const typeLower = (sceneType || "").toLowerCase();
  const nameLower = sceneName.toLowerCase();
  return (
    typeLower.includes("song") ||
    typeLower.includes("music") ||
    typeLower.includes("number") ||
    typeLower.includes("overture") ||
    typeLower.includes("reprise") ||
    typeLower.includes("finale") ||
    nameLower.includes("overture") ||
    nameLower.includes("reprise") ||
    nameLower.includes("entr'acte") ||
    nameLower.includes("finale")
  );
}

function normalizeActLabel(act: string | null | undefined): string {
  const clean = sanitizePlaybillText(act, { maxLength: 60 });
  if (!clean) return "Program";
  if (/^\d+$/.test(clean)) return `Act ${clean}`;
  if (/^i+$/i.test(clean)) return `Act ${clean.toUpperCase()}`;
  return clean;
}

function actSortWeight(actLabel: string): number {
  const lower = actLabel.toLowerCase();
  if (lower.includes("prologue") || lower.includes("overture")) return 0;
  if (lower.includes("act 1") || lower.includes("act i") && !lower.includes("act ii")) return 1;
  if (lower.includes("act 2") || lower.includes("act ii") && !lower.includes("act iii")) return 2;
  if (lower.includes("act 3") || lower.includes("act iii")) return 3;
  if (lower.includes("epilogue") || lower.includes("finale")) return 4;
  return 5;
}

function departmentSortWeight(department: string): number {
  const lower = department.toLowerCase();
  if (lower.includes("direct") || lower.includes("artistic")) return 0;
  if (lower.includes("music") || lower.includes("orchestra") || lower.includes("vocal")) return 1;
  if (lower.includes("choreo") || lower.includes("dance")) return 2;
  if (lower.includes("stage manag") || lower.includes("production")) return 3;
  if (lower.includes("design") || lower.includes("scenic") || lower.includes("lighting") || lower.includes("sound") || lower.includes("costume")) return 4;
  if (lower.includes("tech") || lower.includes("crew") || lower.includes("booth")) return 5;
  return 6;
}

function inferDepartment(department: string | null | undefined, roleName: string): string {
  const cleanDept = sanitizePlaybillText(department, { maxLength: 80 });
  if (cleanDept) return cleanDept;

  const lower = roleName.toLowerCase();
  if (lower.includes("music") || lower.includes("conductor") || lower.includes("accompan")) {
    return "Music Direction";
  }
  if (lower.includes("choreo") || lower.includes("dance")) {
    return "Choreography";
  }
  if (lower.includes("director")) {
    return "Direction";
  }
  if (lower.includes("stage manager") || lower.includes("producer")) {
    return "Production & Stage Management";
  }
  if (
    lower.includes("light") ||
    lower.includes("sound") ||
    lower.includes("set") ||
    lower.includes("scenic") ||
    lower.includes("costume") ||
    lower.includes("prop") ||
    lower.includes("hair") ||
    lower.includes("makeup")
  ) {
    return "Design & Technical";
  }
  return "Creative & Production Team";
}

export function buildPlaybillPublicPath(productionId: number): string {
  return `/playbill/${productionId}`;
}

/**
 * Pure Digital Playbill assembler. Normalizes raw production, cast, bio, crew,
 * and scene/song inputs into a patron-ready structured playbill with visibility
 * controls, double-casting support, and safe fallbacks.
 */
export function assembleDigitalPlaybill(
  input: DigitalPlaybillInput,
  configOverride?: Partial<DigitalPlaybillConfig>
): AssembledDigitalPlaybill {
  const config = normalizeDigitalPlaybillConfig(
    configOverride
      ? {
          ...DEFAULT_DIGITAL_PLAYBILL_CONFIG,
          ...configOverride,
          visibility: {
            ...DEFAULT_PLAYBILL_VISIBILITY,
            ...(configOverride.visibility ?? {}),
          },
        }
      : DEFAULT_DIGITAL_PLAYBILL_CONFIG
  );

  const title = sanitizePlaybillText(input.title, { maxLength: 180 }) || "Untitled Production";
  const organizationName =
    sanitizePlaybillText(input.organizationName, { maxLength: 140 }) || "Staged Theater";
  const seasonName = sanitizePlaybillText(input.seasonName, { maxLength: 100 });
  const sessionLabel = sanitizePlaybillText(input.sessionLabel, { maxLength: 100 });
  const productionType = sanitizePlaybillText(input.productionType, { maxLength: 80 });
  const subtitleParts = [seasonName, sessionLabel, productionType].filter(
    (part, idx, arr) => part.length > 0 && arr.indexOf(part) === idx
  );

  const openingNight = sanitizePlaybillText(input.openingNight, { maxLength: 60 }) || null;
  const closingNight = sanitizePlaybillText(input.closingNight, { maxLength: 60 }) || null;

  const performances = (input.performances ?? [])
    .map((perf) => ({
      id: perf.id,
      label: sanitizePlaybillText(perf.label, { maxLength: 120 }) || "Performance",
      performanceDate: sanitizePlaybillText(perf.performanceDate, { maxLength: 80 }) || null,
      doorsOpenAt: sanitizePlaybillText(perf.doorsOpenAt, { maxLength: 60 }) || null,
    }))
    .sort((a, b) => (a.performanceDate ?? "").localeCompare(b.performanceDate ?? ""));

  const cover: PlaybillCoverMetadata = {
    productionId: input.productionId,
    tenantSlug: sanitizePlaybillText(input.tenantSlug, { maxLength: 80 }),
    organizationName,
    organizationLogoUrl: sanitizePlaybillUrl(input.organizationLogoUrl),
    accentColor: sanitizeAccentColor(input.accentColor),
    title,
    subtitle: subtitleParts.length > 0 ? subtitleParts.join(" · ") : null,
    dateRangeLabel: formatDateRangeLabel(openingNight, closingNight),
    openingNight,
    closingNight,
    venueName: sanitizePlaybillText(input.venueName, { maxLength: 140 }) || null,
    venueAddress: sanitizePlaybillText(input.venueAddress, { maxLength: 220 }) || null,
    showImageUrl: sanitizePlaybillUrl(input.showImageUrl),
    runtimeNote: config.runtimeNote || null,
    intermissionNote: config.intermissionNote || null,
    performances,
  };

  // --- Cast Roles & Double-Casting Assembly ---
  const roleMap = new Map<string, PlaybillCastRoleEntry>();
  const trackSet = new Set<string>();
  const performerMap = new Map<
    string,
    {
      personId: number | null;
      actorName: string;
      headshotUrl: string | null;
      roles: string[];
      castTracks: string[];
      tier: CastBillingTier;
      bio: string | null;
      congratsAd: string | null;
    }
  >();

  let assignmentIndex = 0;
  for (const raw of input.castAssignments) {
    assignmentIndex += 1;
    const actorName = sanitizePlaybillText(raw.actorName, { maxLength: 120 });
    if (!actorName) continue;

    const roleName = sanitizePlaybillText(raw.roleName, { maxLength: 120 }) || "Ensemble";
    const tier = classifyRoleTier(raw.roleType, roleName);
    const castTrack = normalizeCastTrack(raw.castTrack);
    if (castTrack) trackSet.add(castTrack);

    const headshotUrl = config.visibility.showHeadshots
      ? sanitizePlaybillUrl(raw.headshotUrl)
      : null;

    const billingOrder =
      typeof raw.billingOrder === "number" && Number.isFinite(raw.billingOrder)
        ? raw.billingOrder
        : assignmentIndex;

    const roleKey = `${tier}::${roleName.toLowerCase()}`;
    const existingRole = roleMap.get(roleKey);
    const performerEntry: PlaybillRolePerformer = {
      personId: raw.personId,
      actorName,
      castTrack,
      initials: buildPerformerInitials(actorName),
      headshotUrl,
    };

    if (existingRole) {
      const alreadyListed = existingRole.performers.some(
        (p) =>
          (p.personId !== null && p.personId === raw.personId) ||
          (p.actorName.toLowerCase() === actorName.toLowerCase() && p.castTrack === castTrack)
      );
      if (!alreadyListed) {
        existingRole.performers.push(performerEntry);
      }
      if (billingOrder < existingRole.billingOrder) {
        existingRole.billingOrder = billingOrder;
      }
    } else {
      roleMap.set(roleKey, {
        roleKey,
        roleName,
        tier,
        billingOrder,
        isDoubleCast: false,
        performers: [performerEntry],
      });
    }

    // Aggregate per-performer bio card
    const personKey =
      raw.personId !== null && Number.isFinite(raw.personId)
        ? `person:${raw.personId}`
        : `name:${actorName.toLowerCase()}`;

    const bestBio =
      sanitizePlaybillText(raw.programBio, { maxLength: 1500, preserveParagraphs: true }) ||
      sanitizePlaybillText(raw.editedBio, { maxLength: 1500, preserveParagraphs: true }) ||
      null;
    const congratsAd =
      sanitizePlaybillText(raw.congratsAd, { maxLength: 500, preserveParagraphs: true }) || null;

    const existingPerformer = performerMap.get(personKey);
    if (existingPerformer) {
      if (!existingPerformer.roles.includes(roleName)) {
        existingPerformer.roles.push(roleName);
      }
      if (castTrack && !existingPerformer.castTracks.includes(castTrack)) {
        existingPerformer.castTracks.push(castTrack);
      }
      if (TIER_RANK[tier] < TIER_RANK[existingPerformer.tier]) {
        existingPerformer.tier = tier;
      }
      if (!existingPerformer.headshotUrl && headshotUrl) {
        existingPerformer.headshotUrl = headshotUrl;
      }
      if (!existingPerformer.bio && bestBio) {
        existingPerformer.bio = bestBio;
      }
      if (!existingPerformer.congratsAd && congratsAd) {
        existingPerformer.congratsAd = congratsAd;
      }
    } else {
      performerMap.set(personKey, {
        personId: raw.personId,
        actorName,
        headshotUrl,
        roles: [roleName],
        castTracks: castTrack ? [castTrack] : [],
        tier,
        bio: bestBio,
        congratsAd,
      });
    }
  }

  let hasDoubleCasting = trackSet.size > 1;
  const allRoles: PlaybillCastRoleEntry[] = Array.from(roleMap.values()).map((entry) => {
    const sortedPerformers = [...entry.performers].sort((a, b) => {
      const trackCmp = (a.castTrack ?? "").localeCompare(b.castTrack ?? "");
      if (trackCmp !== 0) return trackCmp;
      return a.actorName.localeCompare(b.actorName);
    });
    const isDoubleCast =
      sortedPerformers.length > 1 &&
      (entry.tier !== "ensemble" ||
        sortedPerformers.some((p) => p.castTrack !== null));
    if (isDoubleCast) hasDoubleCasting = true;
    return {
      ...entry,
      isDoubleCast,
      performers: sortedPerformers,
    };
  });

  const castGroups: PlaybillCastGroup[] = [];
  if (config.castGroupingMode === "tier") {
    const tiers: CastBillingTier[] = ["principal", "supporting", "ensemble"];
    for (const tier of tiers) {
      const tierRoles = allRoles
        .filter((r) => r.tier === tier)
        .sort((a, b) => a.billingOrder - b.billingOrder || a.roleName.localeCompare(b.roleName));
      if (tierRoles.length > 0) {
        castGroups.push({
          id: tier,
          label: TIER_LABELS[tier],
          tier,
          roles: tierRoles,
        });
      }
    }
  } else if (config.castGroupingMode === "billing") {
    const sorted = [...allRoles].sort(
      (a, b) =>
        a.billingOrder - b.billingOrder ||
        TIER_RANK[a.tier] - TIER_RANK[b.tier] ||
        a.roleName.localeCompare(b.roleName)
    );
    if (sorted.length > 0) {
      castGroups.push({
        id: "billing",
        label: "Cast (In Order of Billing)",
        tier: "all",
        roles: sorted,
      });
    }
  } else {
    const sorted = [...allRoles].sort((a, b) => a.roleName.localeCompare(b.roleName));
    if (sorted.length > 0) {
      castGroups.push({
        id: "alphabetical",
        label: "Cast (Alphabetical by Role)",
        tier: "all",
        roles: sorted,
      });
    }
  }

  // --- Cast Bios & Headshots ---
  const bioEntries: PlaybillPerformerBio[] = Array.from(performerMap.entries())
    .map(([personKey, p]) => {
      const roleSummary = p.roles.join(" / ");
      return {
        personKey,
        personId: p.personId,
        actorName: p.actorName,
        initials: buildPerformerInitials(p.actorName),
        headshotUrl: p.headshotUrl,
        hasHeadshot: p.headshotUrl !== null,
        roles: p.roles,
        castTracks: p.castTracks.sort((a, b) => a.localeCompare(b)),
        tier: p.tier,
        bio: p.bio,
        hasBio: p.bio !== null,
        bioFallback: `${p.actorName} is thrilled to appear as ${roleSummary} in ${title}.`,
        congratsAd: p.congratsAd,
      };
    })
    .sort((a, b) => a.actorName.localeCompare(b.actorName));

  // --- Musical Numbers / Act-Scene Synopsis ---
  const actMap = new Map<string, PlaybillProgramAct["entries"]>();
  let musicalNumberCount = 0;
  let totalProgramEntries = 0;

  const sortedScenes = [...(input.scenes ?? [])].sort(
    (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.id - b.id
  );

  for (const scene of sortedScenes) {
    const sceneTitle = sanitizePlaybillText(scene.sceneName, { maxLength: 160 });
    if (!sceneTitle) continue;

    const actLabel = normalizeActLabel(scene.act);
    const sceneTypeLabel = sanitizePlaybillText(scene.sceneType, { maxLength: 60 }) || null;
    const isMusicalNumber = isMusicalScene(sceneTypeLabel, sceneTitle);
    if (isMusicalNumber) musicalNumberCount += 1;
    totalProgramEntries += 1;

    const entries = actMap.get(actLabel) ?? [];
    entries.push({
      id: scene.id,
      title: sceneTitle,
      isMusicalNumber,
      sceneTypeLabel,
      location: sanitizePlaybillText(scene.location, { maxLength: 100 }) || null,
      sortOrder: scene.sortOrder ?? entries.length,
    });
    actMap.set(actLabel, entries);
  }

  const acts: PlaybillProgramAct[] = Array.from(actMap.entries())
    .sort(([a], [b]) => actSortWeight(a) - actSortWeight(b) || a.localeCompare(b))
    .map(([actLabel, entries]) => ({
      actLabel,
      entries,
    }));

  // --- Creative / Production Team ---
  const deptMap = new Map<string, PlaybillCrewDepartmentGroup["members"]>();
  let totalCrewMembers = 0;
  const seenCrewKeys = new Set<string>();

  for (const member of input.crewMembers ?? []) {
    const name = sanitizePlaybillText(member.name, { maxLength: 120 });
    const roleName = sanitizePlaybillText(member.roleName, { maxLength: 120 });
    if (!name || !roleName) continue;

    const dedupeKey = `${name.toLowerCase()}::${roleName.toLowerCase()}`;
    if (seenCrewKeys.has(dedupeKey)) continue;
    seenCrewKeys.add(dedupeKey);

    const department = inferDepartment(member.department, roleName);
    const list = deptMap.get(department) ?? [];
    list.push({
      id: member.id,
      name,
      roleName,
      initials: buildPerformerInitials(name),
      headshotUrl: config.visibility.showHeadshots
        ? sanitizePlaybillUrl(member.headshotUrl)
        : null,
      bio:
        sanitizePlaybillText(member.bio, { maxLength: 1000, preserveParagraphs: true }) || null,
    });
    deptMap.set(department, list);
    totalCrewMembers += 1;
  }

  const departments: PlaybillCrewDepartmentGroup[] = Array.from(deptMap.entries())
    .sort(([a], [b]) => departmentSortWeight(a) - departmentSortWeight(b) || a.localeCompare(b))
    .map(([department, members]) => ({
      department,
      members: members.sort(
        (a, b) => a.roleName.localeCompare(b.roleName) || a.name.localeCompare(b.name)
      ),
    }));

  // --- Section Visibility Resolution ---
  const directorsNoteVisible =
    config.visibility.showDirectorsNote && config.directorsNote.length > 0;
  const castVisible = config.visibility.showCastList && castGroups.length > 0;
  const biosVisible = config.visibility.showCastBios && bioEntries.length > 0;
  const programVisible = config.visibility.showMusicalNumbers && acts.length > 0;
  const crewVisible = config.visibility.showCreativeTeam && departments.length > 0;
  const acknowledgmentsVisible =
    config.visibility.showAcknowledgments &&
    (config.acknowledgments.length > 0 || config.sponsors.length > 0);

  const tabs: PlaybillSectionTab[] = [];
  if (castVisible) {
    tabs.push({ id: "cast", label: "Cast", count: performerMap.size });
  }
  if (biosVisible) {
    tabs.push({ id: "bios", label: "Bios", count: bioEntries.length });
  }
  if (programVisible) {
    tabs.push({
      id: "program",
      label: musicalNumberCount > 0 ? "Songs & Scenes" : "Scenes",
      count: totalProgramEntries,
    });
  }
  if (crewVisible) {
    tabs.push({ id: "crew", label: "Crew", count: totalCrewMembers });
  }

  return {
    cover,
    directorsNote: {
      visible: directorsNoteVisible,
      body: directorsNoteVisible ? config.directorsNote : null,
      author: directorsNoteVisible && config.directorsNoteAuthor ? config.directorsNoteAuthor : null,
    },
    castSection: {
      visible: castVisible,
      groupingMode: config.castGroupingMode,
      availableTracks: Array.from(trackSet).sort((a, b) => a.localeCompare(b)),
      hasDoubleCasting,
      totalPerformers: performerMap.size,
      groups: castGroups,
    },
    biosSection: {
      visible: biosVisible,
      showHeadshots: config.visibility.showHeadshots,
      entries: bioEntries,
    },
    programSection: {
      visible: programVisible,
      totalEntries: totalProgramEntries,
      musicalNumberCount,
      acts,
    },
    crewSection: {
      visible: crewVisible,
      totalMembers: totalCrewMembers,
      departments,
    },
    acknowledgmentsSection: {
      visible: acknowledgmentsVisible,
      body: acknowledgmentsVisible && config.acknowledgments ? config.acknowledgments : null,
      sponsors: acknowledgmentsVisible ? config.sponsors : [],
    },
    tabs,
    config,
  };
}
