// Pure, framework-free Front-of-House Lobby Display & Patron Check-In helpers (Milestone F3).
// Strict TypeScript types (no `any`), zero framework/DB imports, browser- and Node-safe.

export type LobbyDisplayStatus =
  | "doors-open"
  | "curtain-countdown"
  | "act-in-progress"
  | "intermission"
  | "post-show";

export type LobbyStatusOverride = "auto" | LobbyDisplayStatus;

export type LobbySlideKind =
  | "poster-countdown"
  | "playbill-qr"
  | "cast-spotlight"
  | "sponsors-announcements";

export interface FohLobbyConfig {
  activePerformanceId: number | null;
  statusOverride: LobbyStatusOverride;
  intermissionMinutes: number;
  intermissionEndsAt: string | null;
  slideDurationSeconds: number;
  welcomeHeadline: string;
  concessionsNote: string;
  announcements: string[];
  showPlaybillQrSlide: boolean;
  showCastSpotlightSlide: boolean;
  showSponsorsSlide: boolean;
  updatedAt?: string;
}

export const DEFAULT_FOH_LOBBY_CONFIG: Readonly<FohLobbyConfig> = {
  activePerformanceId: null,
  statusOverride: "auto",
  intermissionMinutes: 15,
  intermissionEndsAt: null,
  slideDurationSeconds: 12,
  welcomeHeadline: "",
  concessionsNote: "",
  announcements: [],
  showPlaybillQrSlide: true,
  showCastSpotlightSlide: true,
  showSponsorsSlide: true,
};

export interface LobbyPerformanceSummary {
  id: number;
  label: string;
  performanceDate: string | null;
  doorsOpenAt: string | null;
}

export interface LobbyCastSpotlight {
  personId: number | null;
  actorName: string;
  roleName: string;
  castTrack: string | null;
  headshotUrl: string | null;
  initials: string;
}

export interface LobbyDisplayState {
  status: LobbyDisplayStatus;
  phaseLabel: string;
  subLabel: string;
  isOverridden: boolean;
  curtainTimeMs: number | null;
  doorsTimeMs: number | null;
  countdownSeconds: number | null;
  countdownFormatted: string;
  countdownHuman: string;
}

export interface LobbyPosterSlide {
  id: string;
  kind: "poster-countdown";
  title: string;
  organizationName: string;
  venueName: string | null;
  showImageUrl: string | null;
  welcomeHeadline: string | null;
}

export interface LobbyPlaybillQrSlide {
  id: string;
  kind: "playbill-qr";
  title: string;
  organizationName: string;
  playbillUrl: string;
  headline: string;
  subheadline: string;
}

export interface LobbyCastSpotlightSlide {
  id: string;
  kind: "cast-spotlight";
  heading: string;
  pageNumber: number;
  totalPages: number;
  spotlights: LobbyCastSpotlight[];
}

export interface LobbySponsorsAnnouncementsSlide {
  id: string;
  kind: "sponsors-announcements";
  heading: string;
  sponsors: string[];
  announcements: string[];
  concessionsNote: string | null;
}

export type LobbySlide =
  | LobbyPosterSlide
  | LobbyPlaybillQrSlide
  | LobbyCastSpotlightSlide
  | LobbySponsorsAnnouncementsSlide;

export interface PatronTicketRecord {
  id: number;
  orderId: number;
  performanceId: number;
  code: string;
  qrCodeValue: string;
  holderName: string;
  buyerName: string;
  buyerEmail: string;
  seatLabel: string | null;
  status: string;
  checkedInAt: string | null;
  checkedInBy: string | null;
}

export interface NormalizedTicketLookup {
  normalizedCode: string | null;
  tenant: string | null;
  isQrUri: boolean;
}

export type TicketScanEvaluation =
  | {
      outcome: "not_found";
      lookupCode: string;
      message: string;
    }
  | {
      outcome: "invalid_status";
      ticket: PatronTicketRecord;
      message: string;
    }
  | {
      outcome: "wrong_performance";
      ticket: PatronTicketRecord;
      message: string;
    }
  | {
      outcome: "duplicate_scan";
      ticket: PatronTicketRecord;
      checkedInAt: string | null;
      checkedInBy: string | null;
      message: string;
    }
  | {
      outcome: "ready_to_admit";
      ticket: PatronTicketRecord;
      message: string;
    };

export interface PartyCheckInCounts {
  orderId: number;
  totalInParty: number;
  checkedInCount: number;
  remainingCount: number;
  seats: string[];
}

export interface HouseAttendanceRollup {
  capacity: number;
  expectedCount: number;
  checkedInCount: number;
  remainingToArriveCount: number;
  voidedCount: number;
  unsoldSeats: number;
  checkInRatePercent: number;
  occupancyRatePercent: number;
  isSoldOut: boolean;
  allArrived: boolean;
}

const VALID_STATUS_OVERRIDES: ReadonlySet<string> = new Set<LobbyStatusOverride>([
  "auto",
  "doors-open",
  "curtain-countdown",
  "act-in-progress",
  "intermission",
  "post-show",
]);

const INACTIVE_TICKET_STATUSES: ReadonlySet<string> = new Set([
  "void",
  "canceled",
  "cancelled",
  "refunded",
]);

const HTML_TAG_RE = /<[^>]*>/g;
const SCRIPT_STYLE_BLOCK_RE = /<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi;
const CONTROL_CHAR_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function sanitizeLobbyText(
  input: string | null | undefined,
  maxLength = 240
): string {
  if (typeof input !== "string" || input.length === 0) return "";
  const limit = Number.isFinite(maxLength) && maxLength > 0 ? Math.floor(maxLength) : 240;
  let cleaned = input
    .replace(SCRIPT_STYLE_BLOCK_RE, " ")
    .replace(HTML_TAG_RE, " ")
    .replace(CONTROL_CHAR_RE, "")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length > limit) {
    cleaned = `${cleaned.slice(0, Math.max(1, limit - 1)).trimEnd()}…`;
  }
  return cleaned;
}

export function sanitizeLobbyUrl(input: string | null | undefined): string | null {
  if (typeof input !== "string") return null;
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return trimmed;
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

export function normalizeFohLobbyConfig(raw: unknown): FohLobbyConfig {
  if (!isRecord(raw)) {
    return {
      ...DEFAULT_FOH_LOBBY_CONFIG,
      announcements: [],
    };
  }

  const rawPerfId =
    typeof raw.activePerformanceId === "number" &&
    Number.isInteger(raw.activePerformanceId) &&
    raw.activePerformanceId > 0
      ? raw.activePerformanceId
      : null;

  const statusOverride: LobbyStatusOverride =
    typeof raw.statusOverride === "string" && VALID_STATUS_OVERRIDES.has(raw.statusOverride)
      ? (raw.statusOverride as LobbyStatusOverride)
      : DEFAULT_FOH_LOBBY_CONFIG.statusOverride;

  const rawIntermissionMin = Number(raw.intermissionMinutes);
  const intermissionMinutes =
    Number.isFinite(rawIntermissionMin) && rawIntermissionMin >= 5 && rawIntermissionMin <= 45
      ? Math.round(rawIntermissionMin)
      : DEFAULT_FOH_LOBBY_CONFIG.intermissionMinutes;

  const rawSlideDuration = Number(raw.slideDurationSeconds);
  const slideDurationSeconds =
    Number.isFinite(rawSlideDuration) && rawSlideDuration >= 5 && rawSlideDuration <= 60
      ? Math.round(rawSlideDuration)
      : DEFAULT_FOH_LOBBY_CONFIG.slideDurationSeconds;

  const intermissionEndsAt =
    typeof raw.intermissionEndsAt === "string" &&
    Number.isFinite(Date.parse(raw.intermissionEndsAt))
      ? new Date(Date.parse(raw.intermissionEndsAt)).toISOString()
      : null;

  const announcements: string[] = Array.isArray(raw.announcements)
    ? raw.announcements
        .map((item) => (typeof item === "string" ? sanitizeLobbyText(item, 220) : ""))
        .filter((item) => item.length > 0)
        .slice(0, 12)
    : [];

  const updatedAt =
    typeof raw.updatedAt === "string" && raw.updatedAt.trim().length > 0
      ? raw.updatedAt.trim()
      : undefined;

  return {
    activePerformanceId: rawPerfId,
    statusOverride,
    intermissionMinutes,
    intermissionEndsAt,
    slideDurationSeconds,
    welcomeHeadline: sanitizeLobbyText(
      typeof raw.welcomeHeadline === "string" ? raw.welcomeHeadline : "",
      140
    ),
    concessionsNote: sanitizeLobbyText(
      typeof raw.concessionsNote === "string" ? raw.concessionsNote : "",
      220
    ),
    announcements,
    showPlaybillQrSlide:
      typeof raw.showPlaybillQrSlide === "boolean"
        ? raw.showPlaybillQrSlide
        : DEFAULT_FOH_LOBBY_CONFIG.showPlaybillQrSlide,
    showCastSpotlightSlide:
      typeof raw.showCastSpotlightSlide === "boolean"
        ? raw.showCastSpotlightSlide
        : DEFAULT_FOH_LOBBY_CONFIG.showCastSpotlightSlide,
    showSponsorsSlide:
      typeof raw.showSponsorsSlide === "boolean"
        ? raw.showSponsorsSlide
        : DEFAULT_FOH_LOBBY_CONFIG.showSponsorsSlide,
    ...(updatedAt ? { updatedAt } : {}),
  };
}

export function buildLobbyDisplayPublicPath(
  productionId: number,
  performanceId?: number | null
): string {
  const base = `/lobby/${productionId}`;
  if (typeof performanceId === "number" && Number.isInteger(performanceId) && performanceId > 0) {
    return `${base}?performanceId=${performanceId}`;
  }
  return base;
}

// ============================================================================
// LOBBY DISPLAY STATUS & COUNTDOWN
// ============================================================================

const TIME_ONLY_RE = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i;

function parseDateTimeMs(raw: string | null | undefined): number | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Normalize "YYYY-MM-DD HH:MM" to ISO-like "YYYY-MM-DDTHH:MM" for deterministic parsing
  const normalized = /^\d{4}-\d{2}-\d{2}\s+\d{1,2}:\d{2}/.test(trimmed)
    ? trimmed.replace(/\s+/, "T")
    : trimmed;

  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parsePerformanceTimestamps(
  performanceDate: string | null | undefined,
  doorsOpenAt?: string | null
): { curtainMs: number | null; doorsMs: number | null } {
  const curtainMs = parseDateTimeMs(performanceDate);
  if (curtainMs === null) {
    return { curtainMs: null, doorsMs: null };
  }

  if (typeof doorsOpenAt === "string" && doorsOpenAt.trim().length > 0) {
    const trimmedDoors = doorsOpenAt.trim();
    const timeMatch = trimmedDoors.match(TIME_ONLY_RE);
    if (timeMatch) {
      let hours = Number(timeMatch[1]);
      const minutes = Number(timeMatch[2]);
      const seconds = timeMatch[3] ? Number(timeMatch[3]) : 0;
      const meridiem = timeMatch[4]?.toLowerCase();
      if (meridiem === "pm" && hours < 12) hours += 12;
      if (meridiem === "am" && hours === 12) hours = 0;

      if (hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59) {
        const d = new Date(curtainMs);
        d.setHours(hours, minutes, seconds, 0);
        return { curtainMs, doorsMs: d.getTime() };
      }
    }

    const fullDoorsMs = parseDateTimeMs(trimmedDoors);
    if (fullDoorsMs !== null) {
      return { curtainMs, doorsMs: fullDoorsMs };
    }
  }

  // Default doors open 45 minutes before curtain
  return { curtainMs, doorsMs: curtainMs - 45 * 60 * 1000 };
}

export function formatCountdown(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return "--:--";
  const clamped = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  if (hrs > 0) {
    return `${hrs}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function formatCountdownHuman(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return "Showtime TBA";
  const clamped = Math.max(0, Math.floor(seconds));
  if (clamped === 0) return "Curtain now";
  if (clamped < 60) return `${clamped} sec`;
  const totalMinutes = Math.ceil(clamped / 60);
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins} min`;
}

const STATUS_META: Readonly<
  Record<LobbyDisplayStatus, { phaseLabel: string; defaultSubLabel: string }>
> = {
  "doors-open": {
    phaseLabel: "Lobby Doors Open",
    defaultSubLabel: "Please take your seats before curtain",
  },
  "curtain-countdown": {
    phaseLabel: "Curtain Countdown",
    defaultSubLabel: "House lights dimming soon — please silence devices",
  },
  "act-in-progress": {
    phaseLabel: "Performance in Progress",
    defaultSubLabel: "Late seating at usher discretion",
  },
  intermission: {
    phaseLabel: "Intermission",
    defaultSubLabel: "Concessions & restrooms open in the lobby",
  },
  "post-show": {
    phaseLabel: "Thank You for Coming!",
    defaultSubLabel: "We hope you enjoyed the performance",
  },
};

export interface ComputeLobbyDisplayStateInput {
  performanceDate?: string | null;
  doorsOpenAt?: string | null;
  nowMs: number;
  statusOverride?: LobbyStatusOverride;
  runtimeMinutes?: number;
  actOneMinutes?: number;
  intermissionMinutes?: number;
  intermissionEndsAt?: string | null;
  curtainCountdownLeadMinutes?: number;
}

export function computeLobbyDisplayState(
  input: ComputeLobbyDisplayStateInput
): LobbyDisplayState {
  const { curtainMs, doorsMs } = parsePerformanceTimestamps(
    input.performanceDate,
    input.doorsOpenAt
  );
  const override = input.statusOverride ?? "auto";
  const runtimeMin =
    typeof input.runtimeMinutes === "number" && input.runtimeMinutes > 0
      ? input.runtimeMinutes
      : 120;
  const intermissionMin =
    typeof input.intermissionMinutes === "number" && input.intermissionMinutes >= 0
      ? input.intermissionMinutes
      : 15;
  const actOneMin =
    typeof input.actOneMinutes === "number" && input.actOneMinutes > 0
      ? input.actOneMinutes
      : Math.max(20, Math.round((runtimeMin - intermissionMin) / 2));
  const leadMin =
    typeof input.curtainCountdownLeadMinutes === "number" &&
    input.curtainCountdownLeadMinutes > 0
      ? input.curtainCountdownLeadMinutes
      : 30;

  // Manual override from FOH Control
  if (override !== "auto") {
    let countdownSeconds: number | null = null;
    let subLabel = STATUS_META[override].defaultSubLabel;

    if (override === "intermission") {
      const endsMs = parseDateTimeMs(input.intermissionEndsAt);
      if (endsMs !== null) {
        countdownSeconds = Math.max(0, Math.floor((endsMs - input.nowMs) / 1000));
        subLabel =
          countdownSeconds > 0
            ? "Act II begins shortly — please return to your seats"
            : "Act II resuming now";
      }
    } else if (
      (override === "doors-open" || override === "curtain-countdown") &&
      curtainMs !== null &&
      curtainMs > input.nowMs
    ) {
      countdownSeconds = Math.max(0, Math.floor((curtainMs - input.nowMs) / 1000));
    }

    return {
      status: override,
      phaseLabel: STATUS_META[override].phaseLabel,
      subLabel,
      isOverridden: true,
      curtainTimeMs: curtainMs,
      doorsTimeMs: doorsMs,
      countdownSeconds,
      countdownFormatted: formatCountdown(countdownSeconds),
      countdownHuman: formatCountdownHuman(countdownSeconds),
    };
  }

  // Missing or unparseable performance time
  if (curtainMs === null) {
    return {
      status: "doors-open",
      phaseLabel: "Welcome to the Theater",
      subLabel: "Showtime details available at the box office",
      isOverridden: false,
      curtainTimeMs: null,
      doorsTimeMs: null,
      countdownSeconds: null,
      countdownFormatted: "--:--",
      countdownHuman: "Showtime TBA",
    };
  }

  const deltaToCurtainMs = curtainMs - input.nowMs;
  if (deltaToCurtainMs > 0) {
    const countdownSeconds = Math.floor(deltaToCurtainMs / 1000);
    const isCountdown = deltaToCurtainMs <= leadMin * 60 * 1000;
    const status: LobbyDisplayStatus = isCountdown ? "curtain-countdown" : "doors-open";
    return {
      status,
      phaseLabel: STATUS_META[status].phaseLabel,
      subLabel: STATUS_META[status].defaultSubLabel,
      isOverridden: false,
      curtainTimeMs: curtainMs,
      doorsTimeMs: doorsMs,
      countdownSeconds,
      countdownFormatted: formatCountdown(countdownSeconds),
      countdownHuman: formatCountdownHuman(countdownSeconds),
    };
  }

  const elapsedMs = input.nowMs - curtainMs;
  const actOneEndMs = actOneMin * 60 * 1000;
  const intermissionEndMs = (actOneMin + intermissionMin) * 60 * 1000;
  const totalRuntimeMs = runtimeMin * 60 * 1000;

  if (elapsedMs < actOneEndMs) {
    return {
      status: "act-in-progress",
      phaseLabel: "Act I in Progress",
      subLabel: STATUS_META["act-in-progress"].defaultSubLabel,
      isOverridden: false,
      curtainTimeMs: curtainMs,
      doorsTimeMs: doorsMs,
      countdownSeconds: null,
      countdownFormatted: "--:--",
      countdownHuman: "Act I",
    };
  }

  if (intermissionMin > 0 && elapsedMs < intermissionEndMs) {
    const remainingSec = Math.max(0, Math.floor((intermissionEndMs - elapsedMs) / 1000));
    return {
      status: "intermission",
      phaseLabel: "Intermission",
      subLabel: "Act II begins shortly — concessions open in the lobby",
      isOverridden: false,
      curtainTimeMs: curtainMs,
      doorsTimeMs: doorsMs,
      countdownSeconds: remainingSec,
      countdownFormatted: formatCountdown(remainingSec),
      countdownHuman: formatCountdownHuman(remainingSec),
    };
  }

  if (elapsedMs < totalRuntimeMs) {
    return {
      status: "act-in-progress",
      phaseLabel: intermissionMin > 0 ? "Act II in Progress" : "Performance in Progress",
      subLabel: STATUS_META["act-in-progress"].defaultSubLabel,
      isOverridden: false,
      curtainTimeMs: curtainMs,
      doorsTimeMs: doorsMs,
      countdownSeconds: null,
      countdownFormatted: "--:--",
      countdownHuman: intermissionMin > 0 ? "Act II" : "In Progress",
    };
  }

  return {
    status: "post-show",
    phaseLabel: STATUS_META["post-show"].phaseLabel,
    subLabel: STATUS_META["post-show"].defaultSubLabel,
    isOverridden: false,
    curtainTimeMs: curtainMs,
    doorsTimeMs: doorsMs,
    countdownSeconds: 0,
    countdownFormatted: "00:00",
    countdownHuman: "Show Complete",
  };
}

// ============================================================================
// ROTATING SLIDE SEQUENCES
// ============================================================================

export interface BuildLobbySlideSequenceInput {
  title: string;
  organizationName: string;
  venueName?: string | null;
  showImageUrl?: string | null;
  playbillUrl: string;
  castSpotlights: readonly LobbyCastSpotlight[];
  sponsors: readonly string[];
  announcements: readonly string[];
  config?: Partial<FohLobbyConfig>;
}

const SPOTLIGHTS_PER_SLIDE = 6;
const MAX_SPOTLIGHT_SLIDES = 3;

export function buildLobbySlideSequence(
  input: BuildLobbySlideSequenceInput
): LobbySlide[] {
  const cfg = normalizeFohLobbyConfig({
    ...DEFAULT_FOH_LOBBY_CONFIG,
    ...(input.config ?? {}),
    announcements:
      input.config?.announcements ?? Array.from(input.announcements),
  });

  const title = sanitizeLobbyText(input.title, 160) || "Tonight's Performance";
  const organizationName =
    sanitizeLobbyText(input.organizationName, 140) || "Staged Theater";
  const venueName = sanitizeLobbyText(input.venueName, 140) || null;
  const showImageUrl = sanitizeLobbyUrl(input.showImageUrl);

  const slides: LobbySlide[] = [
    {
      id: "poster-countdown",
      kind: "poster-countdown",
      title,
      organizationName,
      venueName,
      showImageUrl,
      welcomeHeadline: cfg.welcomeHeadline || null,
    },
  ];

  const cleanPlaybillUrl = sanitizeLobbyUrl(input.playbillUrl);
  if (cfg.showPlaybillQrSlide && cleanPlaybillUrl) {
    slides.push({
      id: "playbill-qr",
      kind: "playbill-qr",
      title,
      organizationName,
      playbillUrl: cleanPlaybillUrl,
      headline: "Scan for Tonight's Digital Playbill",
      subheadline: "Full cast list, performer bios, musical numbers & creative team on your phone",
    });
  }

  if (cfg.showCastSpotlightSlide && input.castSpotlights.length > 0) {
    const cleanedSpotlights = input.castSpotlights
      .map((member) => ({
        personId: member.personId,
        actorName: sanitizeLobbyText(member.actorName, 100),
        roleName: sanitizeLobbyText(member.roleName, 100) || "Ensemble",
        castTrack: sanitizeLobbyText(member.castTrack, 60) || null,
        headshotUrl: sanitizeLobbyUrl(member.headshotUrl),
        initials: sanitizeLobbyText(member.initials, 4) || "?",
      }))
      .filter((member) => member.actorName.length > 0);

    const totalPages = Math.min(
      MAX_SPOTLIGHT_SLIDES,
      Math.ceil(cleanedSpotlights.length / SPOTLIGHTS_PER_SLIDE)
    );
    for (let page = 0; page < totalPages; page++) {
      const start = page * SPOTLIGHTS_PER_SLIDE;
      const chunk = cleanedSpotlights.slice(start, start + SPOTLIGHTS_PER_SLIDE);
      if (chunk.length > 0) {
        slides.push({
          id: `cast-spotlight-${page + 1}`,
          kind: "cast-spotlight",
          heading: totalPages > 1 ? `Cast Spotlight (${page + 1}/${totalPages})` : "Cast Spotlight",
          pageNumber: page + 1,
          totalPages,
          spotlights: chunk,
        });
      }
    }
  }

  const cleanSponsors = input.sponsors
    .map((s) => sanitizeLobbyText(s, 140))
    .filter((s) => s.length > 0)
    .slice(0, 24);
  const cleanAnnouncements = cfg.announcements;
  const concessionsNote = cfg.concessionsNote || null;

  if (
    cfg.showSponsorsSlide &&
    (cleanSponsors.length > 0 || cleanAnnouncements.length > 0 || concessionsNote !== null)
  ) {
    slides.push({
      id: "sponsors-announcements",
      kind: "sponsors-announcements",
      heading:
        cleanSponsors.length > 0 && cleanAnnouncements.length > 0
          ? "Lobby Announcements & Sponsors"
          : cleanSponsors.length > 0
            ? "Thank You to Our Sponsors"
            : "Lobby Announcements",
      sponsors: cleanSponsors,
      announcements: cleanAnnouncements,
      concessionsNote,
    });
  }

  return slides;
}

export function getActiveSlideIndex(
  slideCount: number,
  elapsedSeconds: number,
  slideDurationSeconds: number
): number {
  if (!Number.isFinite(slideCount) || slideCount <= 1) return 0;
  const safeDuration =
    Number.isFinite(slideDurationSeconds) && slideDurationSeconds > 0
      ? slideDurationSeconds
      : DEFAULT_FOH_LOBBY_CONFIG.slideDurationSeconds;
  const safeElapsed = Number.isFinite(elapsedSeconds) && elapsedSeconds > 0 ? elapsedSeconds : 0;
  return Math.floor(safeElapsed / safeDuration) % Math.floor(slideCount);
}

export function getNextSlideIndex(
  currentIndex: number,
  slideCount: number,
  delta: 1 | -1 = 1
): number {
  if (!Number.isFinite(slideCount) || slideCount <= 1) return 0;
  const count = Math.floor(slideCount);
  const normalizedCurrent = ((Math.floor(currentIndex) % count) + count) % count;
  return (normalizedCurrent + delta + count) % count;
}

export function selectDefaultPerformanceId(
  performances: ReadonlyArray<{ id: number; performanceDate?: string | null }>,
  nowMs: number,
  preferredId?: number | null
): number | null {
  if (performances.length === 0) return null;
  if (
    typeof preferredId === "number" &&
    performances.some((p) => p.id === preferredId)
  ) {
    return preferredId;
  }

  const windowStartMs = nowMs - 4 * 60 * 60 * 1000;
  let bestUpcoming: { id: number; diff: number } | null = null;

  for (const perf of performances) {
    const ms = parseDateTimeMs(perf.performanceDate);
    if (ms === null) continue;
    if (ms >= windowStartMs) {
      const diff = Math.abs(ms - nowMs);
      if (!bestUpcoming || diff < bestUpcoming.diff) {
        bestUpcoming = { id: perf.id, diff };
      }
    }
  }

  if (bestUpcoming) return bestUpcoming.id;
  return performances[0].id;
}

// ============================================================================
// PATRON TICKET CHECK-IN, DUPLICATE DETECTION & ATTENDANCE ROLLUPS
// ============================================================================

const TICKET_QR_URI_RE = /^openbackstage:\/\/([^/]+)\/ticket\/([A-Z0-9-]+)$/i;
const COMPACT_OBT_RE = /^OBT[-_\s]?([A-Z0-9]{4})[-_\s]?([A-Z0-9]{4})$/i;
const GENERIC_CONFIRMATION_CODE_RE = /^[A-Z0-9]{4,24}(?:-[A-Z0-9]{2,12})*$/;

export function normalizeTicketLookupCode(raw: string): NormalizedTicketLookup {
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  if (!trimmed) {
    return { normalizedCode: null, tenant: null, isQrUri: false };
  }

  const uriMatch = trimmed.match(TICKET_QR_URI_RE);
  if (uriMatch) {
    const tenant = uriMatch[1].trim().toLowerCase();
    const rawCode = decodeURIComponent(uriMatch[2]).trim().toUpperCase();
    const compact = rawCode.match(COMPACT_OBT_RE);
    return {
      normalizedCode: compact ? `OBT-${compact[1]}-${compact[2]}` : rawCode,
      tenant,
      isQrUri: true,
    };
  }

  // Reject non-ticket openbackstage:// URIs (e.g. student badges or equipment tags)
  if (/^openbackstage:\/\//i.test(trimmed)) {
    return { normalizedCode: null, tenant: null, isQrUri: false };
  }

  const upper = trimmed.toUpperCase();
  const compactMatch = upper.match(COMPACT_OBT_RE);
  if (compactMatch) {
    return {
      normalizedCode: `OBT-${compactMatch[1]}-${compactMatch[2]}`,
      tenant: null,
      isQrUri: false,
    };
  }

  if (GENERIC_CONFIRMATION_CODE_RE.test(upper)) {
    return {
      normalizedCode: upper,
      tenant: null,
      isQrUri: false,
    };
  }

  return { normalizedCode: null, tenant: null, isQrUri: false };
}

export function isInactiveTicketStatus(status: string | null | undefined): boolean {
  return INACTIVE_TICKET_STATUSES.has((status || "").trim().toLowerCase());
}

export function matchPatronTickets(
  tickets: readonly PatronTicketRecord[],
  rawQuery: string
): PatronTicketRecord[] {
  const trimmed = typeof rawQuery === "string" ? rawQuery.trim() : "";
  if (!trimmed) return [...tickets];

  const lowerQuery = trimmed.toLowerCase();
  const { normalizedCode } = normalizeTicketLookupCode(trimmed);

  const scored: Array<{ ticket: PatronTicketRecord; rank: number }> = [];
  for (const ticket of tickets) {
    const codeUpper = ticket.code.toUpperCase();
    const qrLower = ticket.qrCodeValue.toLowerCase();
    const holderLower = ticket.holderName.toLowerCase();
    const buyerLower = ticket.buyerName.toLowerCase();
    const emailLower = ticket.buyerEmail.toLowerCase();
    const seatLower = (ticket.seatLabel || "").toLowerCase();

    let rank = -1;
    if (normalizedCode && codeUpper === normalizedCode) {
      rank = 0;
    } else if (qrLower === lowerQuery || codeUpper.includes(trimmed.toUpperCase())) {
      rank = 1;
    } else if (holderLower.includes(lowerQuery) || buyerLower.includes(lowerQuery)) {
      rank = 2;
    } else if (emailLower.includes(lowerQuery) || seatLower.includes(lowerQuery)) {
      rank = 3;
    }

    if (rank >= 0) {
      scored.push({ ticket, rank });
    }
  }

  scored.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    const aChecked = a.ticket.status === "checked_in" ? 1 : 0;
    const bChecked = b.ticket.status === "checked_in" ? 1 : 0;
    if (aChecked !== bChecked) return aChecked - bChecked;
    return a.ticket.holderName.localeCompare(b.ticket.holderName);
  });

  return scored.map((entry) => entry.ticket);
}

export function evaluateTicketScan(
  ticket: PatronTicketRecord | null,
  options: { expectedPerformanceId?: number | null; lookupCode: string }
): TicketScanEvaluation {
  if (!ticket) {
    return {
      outcome: "not_found",
      lookupCode: options.lookupCode,
      message: `No ticket found for "${options.lookupCode}".`,
    };
  }

  if (isInactiveTicketStatus(ticket.status)) {
    return {
      outcome: "invalid_status",
      ticket,
      message: `Ticket ${ticket.code} is ${ticket.status} and cannot be admitted.`,
    };
  }

  if (
    typeof options.expectedPerformanceId === "number" &&
    options.expectedPerformanceId > 0 &&
    ticket.performanceId !== options.expectedPerformanceId
  ) {
    return {
      outcome: "wrong_performance",
      ticket,
      message: `Wrong showtime: ${ticket.holderName}'s ticket (${ticket.code}) is for a different performance.`,
    };
  }

  if (ticket.status === "checked_in") {
    return {
      outcome: "duplicate_scan",
      ticket,
      checkedInAt: ticket.checkedInAt,
      checkedInBy: ticket.checkedInBy,
      message: `Duplicate scan: ${ticket.holderName} (${ticket.code}) is already checked in.`,
    };
  }

  return {
    outcome: "ready_to_admit",
    ticket,
    message: `Ready to admit ${ticket.holderName} (${ticket.code}).`,
  };
}

export function computePartyCheckInCounts(
  tickets: readonly PatronTicketRecord[],
  orderId: number
): PartyCheckInCounts {
  const party = tickets.filter(
    (t) => t.orderId === orderId && !isInactiveTicketStatus(t.status)
  );
  const checkedInCount = party.filter((t) => t.status === "checked_in").length;
  const seats = party
    .map((t) => t.seatLabel)
    .filter((s): s is string => typeof s === "string" && s.trim().length > 0);

  return {
    orderId,
    totalInParty: party.length,
    checkedInCount,
    remainingCount: Math.max(0, party.length - checkedInCount),
    seats,
  };
}

export function computeHouseAttendanceRollup(input: {
  totalCapacity: number | null | undefined;
  tickets: readonly PatronTicketRecord[];
}): HouseAttendanceRollup {
  const capacity = Math.max(0, Math.floor(Number(input.totalCapacity ?? 0)) || 0);

  let expectedCount = 0;
  let checkedInCount = 0;
  let voidedCount = 0;

  for (const ticket of input.tickets) {
    if (isInactiveTicketStatus(ticket.status)) {
      voidedCount += 1;
      continue;
    }
    expectedCount += 1;
    if (ticket.status === "checked_in") {
      checkedInCount += 1;
    }
  }

  const remainingToArriveCount = Math.max(0, expectedCount - checkedInCount);
  const unsoldSeats = Math.max(0, capacity - expectedCount);
  const checkInRatePercent =
    expectedCount > 0 ? Math.min(100, Math.round((checkedInCount / expectedCount) * 100)) : 0;
  const occupancyRatePercent =
    capacity > 0 ? Math.min(100, Math.round((expectedCount / capacity) * 100)) : 0;

  return {
    capacity,
    expectedCount,
    checkedInCount,
    remainingToArriveCount,
    voidedCount,
    unsoldSeats,
    checkInRatePercent,
    occupancyRatePercent,
    isSoldOut: capacity > 0 && expectedCount >= capacity,
    allArrived: expectedCount > 0 && checkedInCount >= expectedCount,
  };
}
