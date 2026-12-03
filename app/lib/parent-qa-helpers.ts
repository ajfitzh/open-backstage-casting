// app/lib/parent-qa-helpers.ts
// Pure helpers for parent-facing QA ergonomics:
// - Kid-specific blocking focus & sibling fallback notices
// - Family profile deep-link target parsing
// - Safe inline Content-Disposition resolution for photo previews
// - webcal:// calendar subscription URLs & helper copy

export const QR_PASS_SUBTITLE =
  "Show this code to a staff member at drop-off and pick-up to check your student in.";

export const CALENDAR_COPY_INSTRUCTIONS =
  "Calendar link copied! In Apple Calendar, go to File → New Calendar Subscription; in Google Calendar, go to Other Calendars (+) → From URL and paste.";

export const CAST_BIO_HELPER_CAPTION =
  "Cast Bios appear in the printed program next to your student's headshot (max 100 words).";

export const CAST_BIO_TOOLTIP_COPY =
  "Cast Bios appear in the printed program next to your student's headshot. Share past roles, hobbies, or a quick thank-you note.";

export const CONGRATS_AD_HELPER_CAPTION =
  "Congrats Ads are short family shout-outs printed in the show playbill.";

export const CONGRATS_AD_TOOLTIP_COPY =
  "Congrats Ads are short family shout-outs printed in the show playbill — cheer on your student with a proud note from family or friends.";

export function buildFamilyProfileStudentHref(studentId: number | string): string {
  const clean = encodeURIComponent(String(studentId).trim());
  return `/settings/family?student=${clean}#student-${clean}`;
}

export function parseTargetStudentIdFromLocation(
  hash?: string | null,
  search?: string | null
): string | null {
  const cleanHash = (hash || "").trim();
  const hashMatch = cleanHash.match(/^#?student-(.+)$/i);
  if (hashMatch && hashMatch[1]) {
    try {
      const decoded = decodeURIComponent(hashMatch[1]).trim();
      if (decoded) return decoded;
    } catch {
      const raw = hashMatch[1].trim();
      if (raw) return raw;
    }
  }

  const cleanSearch = (search || "").trim();
  if (cleanSearch) {
    try {
      const params = new URLSearchParams(cleanSearch.startsWith("?") ? cleanSearch : `?${cleanSearch}`);
      const fromQuery = (params.get("student") || params.get("studentId") || "").trim();
      if (fromQuery) return fromQuery;
    } catch {
      // Ignore malformed query string
    }
  }

  return null;
}

export function buildKidBlockingHref(
  productionId: number | string,
  studentId?: number | string | null
): string {
  const base = `/production/${encodeURIComponent(String(productionId))}/blocking`;
  if (studentId == null || String(studentId).trim() === "") {
    return base;
  }
  return `${base}?studentId=${encodeURIComponent(String(studentId).trim())}`;
}

export interface BlockingViewerCastMember {
  personId: number;
  name: string;
}

export interface BlockingViewerHouseholdMember {
  id: number;
  name: string;
  firstName?: string | null;
}

export interface BlockingFocusBanner {
  tone: "warning" | "info";
  message: string;
}

export interface BlockingFocusResolution {
  highlightedPersonIds: number[];
  focusBanner: BlockingFocusBanner | null;
  focusedStudentName: string | null;
}

function getFirstName(fullName?: string | null, explicitFirstName?: string | null): string {
  const direct = (explicitFirstName || "").trim();
  if (direct) return direct;
  const cleaned = (fullName || "").trim();
  if (!cleaned) return "This student";
  return cleaned.split(/\s+/)[0] || cleaned;
}

function formatNameList(names: string[]): string {
  if (names.length === 0) return "";
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

export function resolveBlockingFocusForViewer(params: {
  requestedStudentId?: number | string | null;
  cast: BlockingViewerCastMember[];
  householdMembers: BlockingViewerHouseholdMember[];
  userPersonIds?: number[];
  userName?: string | null;
}): BlockingFocusResolution {
  const {
    requestedStudentId,
    cast,
    householdMembers,
    userPersonIds = [],
    userName = null,
  } = params;

  const castByPersonId = new Map<number, BlockingViewerCastMember>();
  const castByNormalizedName = new Map<string, BlockingViewerCastMember>();
  for (const actor of cast) {
    castByPersonId.set(actor.personId, actor);
    const normalized = actor.name.trim().toLowerCase();
    if (normalized) castByNormalizedName.set(normalized, actor);
  }

  // Collect all household members who ARE cast in this production
  const householdCastActors: BlockingViewerCastMember[] = [];
  const seenCastIds = new Set<number>();
  const addCastActor = (actor: BlockingViewerCastMember | undefined) => {
    if (!actor || seenCastIds.has(actor.personId)) return;
    seenCastIds.add(actor.personId);
    householdCastActors.push(actor);
  };

  for (const uid of userPersonIds) {
    if (Number.isFinite(uid) && uid > 0) addCastActor(castByPersonId.get(uid));
  }
  if (userName) {
    addCastActor(castByNormalizedName.get(userName.trim().toLowerCase()));
  }
  for (const member of householdMembers) {
    addCastActor(castByPersonId.get(member.id));
    const norm = member.name.trim().toLowerCase();
    if (norm) addCastActor(castByNormalizedName.get(norm));
  }

  const parsedRequestedId =
    requestedStudentId != null && String(requestedStudentId).trim() !== ""
      ? Number(requestedStudentId)
      : null;

  // No specific child requested: highlight all cast household members (existing behavior)
  if (!parsedRequestedId || !Number.isFinite(parsedRequestedId) || parsedRequestedId <= 0) {
    return {
      highlightedPersonIds: householdCastActors.map((a) => a.personId),
      focusBanner: null,
      focusedStudentName: null,
    };
  }

  const requestedMember = householdMembers.find((m) => m.id === parsedRequestedId) || null;
  const matchedCastActor =
    castByPersonId.get(parsedRequestedId) ||
    (requestedMember
      ? castByNormalizedName.get(requestedMember.name.trim().toLowerCase())
      : undefined);

  // Requested child IS cast in this production -> focus strictly on them
  if (matchedCastActor) {
    return {
      highlightedPersonIds: [matchedCastActor.personId],
      focusBanner: null,
      focusedStudentName: getFirstName(matchedCastActor.name, requestedMember?.firstName),
    };
  }

  // Requested child is NOT cast in this production yet
  const requestedFirstName = requestedMember
    ? getFirstName(requestedMember.name, requestedMember.firstName)
    : "This student";

  if (householdCastActors.length > 0) {
    const siblingFirstNames = householdCastActors.map((actor) => {
      const hm = householdMembers.find(
        (m) =>
          m.id === actor.personId ||
          m.name.trim().toLowerCase() === actor.name.trim().toLowerCase()
      );
      return getFirstName(actor.name, hm?.firstName);
    });
    const siblingLabel = formatNameList(siblingFirstNames);
    const possessive = siblingLabel.endsWith("s") ? `${siblingLabel}'` : `${siblingLabel}'s`;
    return {
      highlightedPersonIds: householdCastActors.map((a) => a.personId),
      focusBanner: {
        tone: "warning",
        message: `${requestedFirstName} isn't cast in this show yet — showing ${possessive} blocking.`,
      },
      focusedStudentName: null,
    };
  }

  return {
    highlightedPersonIds: [],
    focusBanner: {
      tone: "info",
      message: `${requestedFirstName} isn't cast in this show yet — viewing general show blocking.`,
    },
    focusedStudentName: null,
  };
}

const PREVIEWABLE_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
]);

const PREVIEWABLE_IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|avif)$/i;

/**
 * Identifies raster photo formats safe to display inline inside an <img> lightbox.
 * Intentionally excludes SVG (image/svg+xml) to prevent script execution when served inline.
 */
export function isPreviewableImageType(
  contentType?: string | null,
  fileName?: string | null
): boolean {
  const normalizedType = (contentType || "").split(";")[0].trim().toLowerCase();
  if (normalizedType === "image/svg+xml") return false;
  if (PREVIEWABLE_IMAGE_MIMES.has(normalizedType)) return true;
  if (!normalizedType && fileName) {
    return PREVIEWABLE_IMAGE_EXT_RE.test(fileName.trim());
  }
  return false;
}

export function resolveAttachmentContentDisposition(params: {
  contentType?: string | null;
  fileName: string;
  forceDownload?: boolean;
}): string {
  const safeName = (params.fileName || "file").replace(/["\r\n]/g, "").trim() || "file";
  const shouldInline =
    !params.forceDownload && isPreviewableImageType(params.contentType, safeName);
  return `${shouldInline ? "inline" : "attachment"}; filename="${safeName}"`;
}

export function buildWebcalUrl(origin: string, feedPath: string): string {
  const cleanFeed = (feedPath || "").trim();
  if (!cleanFeed) return "";
  if (/^webcal:\/\//i.test(cleanFeed)) return cleanFeed;
  if (/^https?:\/\//i.test(cleanFeed)) {
    return cleanFeed.replace(/^https?:\/\//i, "webcal://");
  }
  const cleanOrigin = (origin || "").trim().replace(/\/+$/, "");
  if (!cleanOrigin) return cleanFeed;
  const normalizedPath = cleanFeed.startsWith("/") ? cleanFeed : `/${cleanFeed}`;
  return `${cleanOrigin}${normalizedPath}`.replace(/^https?:\/\//i, "webcal://");
}

// ============================================================================
// iPad / Safari Camera Permission Guidance (#6, #7, #8)
// ============================================================================

export type CameraErrorCode = "denied" | "not_found" | "unsupported" | "unavailable";

export interface CameraPermissionGuidance {
  code: CameraErrorCode;
  title: string;
  message: string;
}

export function getCameraPermissionGuidance(error?: unknown): CameraPermissionGuidance {
  const errObj = error as { name?: string; message?: string } | null | undefined;
  const name = String(errObj?.name || "").trim();
  const msg = String(errObj?.message || "").toLowerCase();

  if (
    name === "NotAllowedError" ||
    name === "PermissionDeniedError" ||
    name === "SecurityError" ||
    msg.includes("permission") ||
    msg.includes("denied")
  ) {
    return {
      code: "denied",
      title: "Camera access is blocked in your browser settings",
      message:
        "Live camera access was blocked (common on iPadOS Safari). You can enable Camera in Safari Settings (tap aA or the settings icon in the address bar), or use \"Take Photo or Choose from Library\" below instead.",
    };
  }

  if (
    name === "NotFoundError" ||
    name === "DevicesNotFoundError" ||
    name === "OverconstrainedError"
  ) {
    return {
      code: "not_found",
      title: "No live camera detected",
      message:
        "We couldn't find an available camera on this device. Use \"Take Photo or Choose from Library\" below to snap a photo with your device's camera or pick one from your library.",
    };
  }

  if (name === "UnsupportedError" || msg.includes("not supported") || msg.includes("mediadevices")) {
    return {
      code: "unsupported",
      title: "Live camera preview isn't available in this browser",
      message:
        "Use \"Take Photo or Choose from Library\" below to capture a photo directly or select one from your photo library.",
    };
  }

  return {
    code: "unavailable",
    title: "Couldn't open live camera",
    message:
      "Your camera may be in use by another app or blocked by browser settings. Use \"Take Photo or Choose from Library\" below as a reliable fallback.",
  };
}

// ============================================================================
// Audition Backing Track Fallback Validation (#6)
// ============================================================================

export const DEFERRED_TRACK_DEFAULT_SONG = "TBD — Bringing Accompaniment";
export const DEFERRED_TRACK_LABEL = "I'll upload my track later / bringing accompaniment";

export function validateAuditionPerformanceStep(formData: {
  usePresetSong?: boolean;
  songTitle?: string | null;
  musicFileName?: string | null;
  trackDeferred?: boolean;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  const songTitle = (formData.songTitle || "").trim();
  const musicFileName = (formData.musicFileName || "").trim();

  if (formData.usePresetSong) {
    if (!songTitle) {
      errors.songTitle = "Please select a preset or house accompaniment option.";
    }
    return errors;
  }

  if (formData.trackDeferred) {
    return errors;
  }

  if (!songTitle) {
    errors.songTitle =
      "Please enter a song title, choose an Easy-Start preset, or check \"I'll upload my track later\".";
  }

  if (!musicFileName) {
    errors.musicFile =
      "Upload an MP3, paste a link, pick a built-in preset, or check \"I'll upload my track later / bringing accompaniment\".";
  }

  return errors;
}

// ============================================================================
// Date of Birth Normalization & Validation (#8, #11)
// ============================================================================

export function normalizeDateOfBirthInput(raw?: string | null): string {
  const trimmed = (raw || "").trim();
  if (!trimmed || trimmed.toLowerCase() === "not set") return "";

  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  const usMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (usMatch) {
    const month = usMatch[1].padStart(2, "0");
    const day = usMatch[2].padStart(2, "0");
    const year = usMatch[3];
    return `${year}-${month}-${day}`;
  }

  return "";
}

export function validateDateOfBirth(
  raw?: string | null,
  now: Date = new Date()
): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = (raw || "").trim();
  if (!trimmed || trimmed.toLowerCase() === "not set") {
    return { ok: true, value: "" };
  }

  const normalized = normalizeDateOfBirthInput(trimmed);
  if (!normalized) {
    return { ok: false, error: "Please enter a valid date of birth (YYYY-MM-DD)." };
  }

  const [y, m, d] = normalized.split("-").map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getUTCFullYear() !== y ||
    parsed.getUTCMonth() !== m - 1 ||
    parsed.getUTCDate() !== d
  ) {
    return { ok: false, error: "Please enter a valid calendar date." };
  }

  if (y < 1900) {
    return { ok: false, error: "Date of birth must be after 1900." };
  }

  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (parsed.getTime() > todayUtc) {
    return { ok: false, error: "Date of birth cannot be in the future." };
  }

  return { ok: true, value: normalized };
}

// ============================================================================
// Split Emergency Contact Name & Phone Helpers (#9)
// ============================================================================

export function formatPhoneNumberInput(raw?: string | null): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";

  const digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+")) {
    if (digits.length === 11 && digits.startsWith("1")) {
      return `(${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7, 11)}`;
    }
    return `+${digits.slice(0, 15)}`;
  }

  if (digits.length === 11 && digits.startsWith("1")) {
    return `(${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7, 11)}`;
  }
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6, 10)}`;
  }
  return `+${digits.slice(0, 15)}`;
}

export function validateEmergencyContactPhone(
  raw?: string | null
): { ok: true; formatted: string } | { ok: false; error: string } {
  const trimmed = (raw || "").trim();
  if (!trimmed) return { ok: true, formatted: "" };

  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) {
    return {
      ok: false,
      error: "Please enter a valid 10-digit phone number (e.g., (555) 123-4567).",
    };
  }
  return { ok: true, formatted: formatPhoneNumberInput(trimmed) };
}

const LEGACY_PHONE_RE = /(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}/;

/**
 * Backward-compatible parser for emergency contacts:
 * - Preserves explicit split columns when present
 * - Automatically splits legacy combined strings such as "Jane Doe - (555) 123-4567"
 */
export function parseLegacyEmergencyContact(
  combinedOrName?: string | null,
  explicitPhone?: string | null
): { name: string; phone: string } {
  const rawName = (combinedOrName || "").trim();
  const rawPhone = (explicitPhone || "").trim();

  if (rawPhone) {
    // Strip duplicated phone from legacy name if both were stored together
    const cleanedName = rawName
      .replace(LEGACY_PHONE_RE, "")
      .replace(/[\s\-–—•,:/|()]+$/g, "")
      .replace(/^[\s\-–—•,:/|]+/g, "")
      .trim();
    return {
      name: cleanedName || rawName,
      phone: formatPhoneNumberInput(rawPhone),
    };
  }

  if (!rawName) return { name: "", phone: "" };

  const match = rawName.match(LEGACY_PHONE_RE);
  if (!match) {
    return { name: rawName, phone: "" };
  }

  const extractedPhone = formatPhoneNumberInput(match[0]);
  const extractedName = rawName
    .replace(match[0], " ")
    .replace(/\s*[-–—•,:/|]\s*$/g, "")
    .replace(/^\s*[-–—•,:/|]\s*/g, "")
    .replace(/\(\s*\)/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  return {
    name: extractedName,
    phone: extractedPhone,
  };
}

