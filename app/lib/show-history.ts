// Member-only show history helpers. Past productions stay scoped to the
// signed-in person's organization; these functions never accept a tenant
// override from the client.

export const SHOW_HISTORY_YEAR_WINDOW = 20;
export const SHOW_HISTORY_DEFAULT_LIMIT = 8;
export const SHOW_HISTORY_MAX_LIMIT = 20;

const PAST_STATUSES = new Set([
  "archived",
  "completed",
  "complete",
  "closed",
  "cancelled",
  "canceled",
]);

const ACTIVE_STATUSES = new Set([
  "active",
  "upcoming",
  "planning",
  "in rehearsal",
  "show week",
  "on sale",
  "auditions open",
  "tech / show week",
]);

export interface ShowHistoryProductionInput {
  id: number;
  title: string;
  status: string | null;
  sessionLabel: string | null;
  openingNight: string | null;
  closingNight: string | null;
  showImageUrl: string | null;
  historicalCastSize: number | null;
  seasonName: string | null;
}

export interface ShowHistoryCastMember {
  personId: number | null;
  name: string;
  role: string;
  roleHistoryAvailable: boolean;
}

export interface ActorHistoryItem {
  assignmentId: number;
  productionId: number;
  title: string;
  season: string;
  year: number | null;
  role: string;
}

export interface RoleHistoryItem {
  assignmentId: number;
  personId: number;
  actorName: string;
  productionId: number;
  title: string;
  season: string;
  year: number | null;
}

export interface ShowHistoryMediaItem {
  id: number;
  caption: string | null;
  url: string;
  type: string;
}

export interface ShowHistorySummary {
  id: number;
  title: string;
  season: string;
  year: number | null;
  session: string;
  status: string;
  posterUrl: string | null;
  photoCount: number;
  castCount: number;
}

export interface ShowHistoryDetail extends ShowHistorySummary {
  openingNight: string | null;
  closingNight: string | null;
  venue: string;
  cast: ShowHistoryCastMember[];
  media: ShowHistoryMediaItem[];
}

export function parseIsoDate(value: string | null | undefined): Date | null {
  const raw = (value || "").trim();
  if (!raw) return null;
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return new Date(Date.UTC(year, month - 1, day));
}

export function extractYearFromText(value: string | null | undefined): number | null {
  const raw = (value || "").trim();
  if (!raw) return null;
  const match = raw.match(/\b(19|20)\d{2}\b/);
  if (!match) return null;
  return Number(match[0]);
}

export function productionYear(input: {
  closingNight?: string | null;
  openingNight?: string | null;
  seasonName?: string | null;
  sessionLabel?: string | null;
}): number | null {
  const closing = parseIsoDate(input.closingNight);
  if (closing) return closing.getUTCFullYear();
  const opening = parseIsoDate(input.openingNight);
  if (opening) return opening.getUTCFullYear();
  return (
    extractYearFromText(input.seasonName) ?? extractYearFromText(input.sessionLabel)
  );
}

export function normalizeStatus(status: string | null | undefined): string {
  return (status || "").trim().toLowerCase();
}

export function isPastProduction(
  input: {
    status?: string | null;
    openingNight?: string | null;
    closingNight?: string | null;
  },
  now: Date = new Date()
): boolean {
  const status = normalizeStatus(input.status);
  if (PAST_STATUSES.has(status)) return true;

  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const closing = parseIsoDate(input.closingNight);
  if (closing && closing.getTime() < today) return true;

  if (ACTIVE_STATUSES.has(status)) return false;

  const opening = parseIsoDate(input.openingNight);
  if (!closing && opening && opening.getTime() < today && status !== "active") {
    return true;
  }

  return false;
}

export function isWithinHistoryWindow(
  year: number | null,
  now: Date = new Date(),
  windowYears: number = SHOW_HISTORY_YEAR_WINDOW
): boolean {
  if (year == null) return true;
  const oldest = now.getUTCFullYear() - windowYears;
  return year >= oldest;
}

export function compareShowHistoryNewestFirst(
  a: { year: number | null; closingNight?: string | null; openingNight?: string | null; id: number },
  b: { year: number | null; closingNight?: string | null; openingNight?: string | null; id: number }
): number {
  const aDate =
    parseIsoDate(a.closingNight)?.getTime() ??
    parseIsoDate(a.openingNight)?.getTime() ??
    (a.year != null ? Date.UTC(a.year, 11, 31) : 0);
  const bDate =
    parseIsoDate(b.closingNight)?.getTime() ??
    parseIsoDate(b.openingNight)?.getTime() ??
    (b.year != null ? Date.UTC(b.year, 11, 31) : 0);
  if (aDate !== bDate) return bDate - aDate;
  return b.id - a.id;
}

export function parseShowHistoryLimit(raw: string | null): number {
  if (!raw) return SHOW_HISTORY_DEFAULT_LIMIT;
  if (!/^\d+$/.test(raw.trim())) return SHOW_HISTORY_DEFAULT_LIMIT;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return SHOW_HISTORY_DEFAULT_LIMIT;
  return Math.min(parsed, SHOW_HISTORY_MAX_LIMIT);
}

export function parseShowHistoryCursor(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function parsePositiveId(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function paginateShowHistory<T extends { id: number }>(
  items: T[],
  options: { limit: number; cursor: number | null }
): { items: T[]; nextCursor: number | null } {
  let start = 0;
  if (options.cursor != null) {
    const index = items.findIndex((item) => item.id === options.cursor);
    start = index >= 0 ? index + 1 : items.length;
  }
  const page = items.slice(start, start + options.limit);
  const last = page[page.length - 1];
  const hasMore = start + page.length < items.length;
  return {
    items: page,
    nextCursor: hasMore && last ? last.id : null,
  };
}

export function seasonLabel(input: {
  seasonName?: string | null;
  sessionLabel?: string | null;
  year?: number | null;
}): string {
  const season = (input.seasonName || "").trim();
  if (season) return season;
  const session = (input.sessionLabel || "").trim();
  if (session) return session;
  if (input.year != null) return String(input.year);
  return "Past season";
}

export function isAllowedHistoryMediaUrl(url: string): boolean {
  const value = url.trim();
  if (!value) return false;
  if (value.startsWith("/qa/show-history/")) return true;
  if (value.startsWith("/api/media/")) return true;
  if (value.startsWith("/api/v1/show-history/asset")) return true;
  return /^https:\/\//i.test(value);
}

/** Private Spaces gallery URLs go through the member-only v1 asset proxy. */
export function toShowHistoryClientMediaUrl(url: string | null): string | null {
  if (!url) return null;
  const value = url.trim();
  if (!value) return null;
  if (value.startsWith("/api/media/")) {
    const key = value.slice("/api/media/".length);
    if (!key) return null;
    return `/api/v1/show-history/asset?key=${encodeURIComponent(key)}`;
  }
  return value;
}

export function parseShowHistoryAssetKey(raw: string | null): string | null {
  const value = (raw || "").trim();
  if (!value) return null;
  let decoded = value;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return null;
  }
  if (decoded.includes("..") || decoded.startsWith("/") || decoded.includes("\\")) {
    return null;
  }
  if (!/^[a-zA-Z0-9._\-\/]+$/.test(decoded)) return null;
  return decoded;
}

const ENSEMBLE_ROLE_KEYS = new Set([
  "chorus",
  "ensemble",
  "featured dancer",
  "featured dancers",
  "townsperson",
  "townspeople",
  "villager",
  "villagers",
  "dancer",
  "dancers",
  "singer",
  "singers",
  "company",
]);

export function normalizeHistoryKey(value: string | null | undefined): string {
  return (value || "").trim().replace(/\s+/g, " ").toLowerCase();
}

export function isEnsembleRoleName(role: string | null | undefined): boolean {
  const key = normalizeHistoryKey(role);
  if (!key) return true;
  if (ENSEMBLE_ROLE_KEYS.has(key)) return true;
  return key.startsWith("ensemble ") || key.startsWith("chorus ");
}

export function roleHistoryAvailable(
  role: string | null | undefined,
  sharedCountInProduction: number
): boolean {
  if (isEnsembleRoleName(role)) return false;
  return sharedCountInProduction > 0 && sharedCountInProduction <= 2;
}

export interface ActorHistorySourceRow {
  assignmentId: number;
  productionId: number | null;
  title: string;
  status: string | null;
  openingNight: string | null;
  closingNight: string | null;
  sessionLabel: string | null;
  seasonName: string | null;
  roleName: string | null;
}

export interface RoleHistorySourceRow extends ActorHistorySourceRow {
  personId: number | null;
  fullName: string | null;
  firstName: string | null;
  lastName: string | null;
}

function listedSeason(
  row: {
    status: string | null;
    openingNight: string | null;
    closingNight: string | null;
    sessionLabel: string | null;
    seasonName: string | null;
  },
  now: Date
): { year: number | null; season: string } | null {
  if (
    !isPastProduction(
      {
        status: row.status,
        openingNight: row.openingNight,
        closingNight: row.closingNight,
      },
      now
    )
  ) {
    return null;
  }
  const year = productionYear({
    closingNight: row.closingNight,
    openingNight: row.openingNight,
    seasonName: row.seasonName,
    sessionLabel: row.sessionLabel,
  });
  if (!isWithinHistoryWindow(year, now)) return null;
  return {
    year,
    season: seasonLabel({
      seasonName: row.seasonName,
      sessionLabel: row.sessionLabel,
      year,
    }),
  };
}

export function buildActorHistoryItems(
  rows: ActorHistorySourceRow[],
  now: Date = new Date()
): ActorHistoryItem[] {
  const items: Array<ActorHistoryItem & { closingNight: string | null; openingNight: string | null }> =
    [];
  for (const row of rows) {
    if (row.productionId == null) continue;
    const listed = listedSeason(row, now);
    if (!listed) continue;
    items.push({
      assignmentId: row.assignmentId,
      productionId: row.productionId,
      title: row.title,
      season: listed.season,
      year: listed.year,
      role: row.roleName || "Cast",
      closingNight: row.closingNight,
      openingNight: row.openingNight,
    });
  }
  items.sort((a, b) =>
    compareShowHistoryNewestFirst(
      { id: a.assignmentId, year: a.year, closingNight: a.closingNight, openingNight: a.openingNight },
      { id: b.assignmentId, year: b.year, closingNight: b.closingNight, openingNight: b.openingNight }
    )
  );
  return items.map(({ closingNight: _c, openingNight: _o, ...item }) => item);
}

export function buildRoleHistoryItems(
  rows: RoleHistorySourceRow[],
  showTitle: string,
  roleName: string,
  now: Date = new Date()
): { title: string; role: string; items: RoleHistoryItem[] } | null {
  const titleKey = normalizeHistoryKey(showTitle);
  const roleKey = normalizeHistoryKey(roleName);
  if (!titleKey || !roleKey) return null;

  const matched = rows.filter(
    (row) =>
      row.productionId != null &&
      row.personId != null &&
      normalizeHistoryKey(row.title) === titleKey &&
      normalizeHistoryKey(row.roleName || "Cast") === roleKey
  );

  const countsByProduction = new Map<number, number>();
  for (const row of matched) {
    const productionId = row.productionId!;
    countsByProduction.set(productionId, (countsByProduction.get(productionId) ?? 0) + 1);
  }
  const anyNamedProduction = matched.some((row) =>
    roleHistoryAvailable(row.roleName, countsByProduction.get(row.productionId!) ?? 0)
  );
  if (!anyNamedProduction) return null;

  const items: Array<RoleHistoryItem & { closingNight: string | null; openingNight: string | null }> =
    [];
  for (const row of matched) {
    if (!roleHistoryAvailable(row.roleName, countsByProduction.get(row.productionId!) ?? 0)) {
      continue;
    }
    const listed = listedSeason(row, now);
    if (!listed) continue;
    const actorName =
      row.fullName?.trim() || `${row.firstName || ""} ${row.lastName || ""}`.trim();
    if (!actorName) continue;
    items.push({
      assignmentId: row.assignmentId,
      personId: row.personId!,
      actorName,
      productionId: row.productionId!,
      title: row.title,
      season: listed.season,
      year: listed.year,
      closingNight: row.closingNight,
      openingNight: row.openingNight,
    });
  }

  items.sort((a, b) =>
    compareShowHistoryNewestFirst(
      { id: a.assignmentId, year: a.year, closingNight: a.closingNight, openingNight: a.openingNight },
      { id: b.assignmentId, year: b.year, closingNight: b.closingNight, openingNight: b.openingNight }
    )
  );

  return {
    title: matched[0]?.title || showTitle.trim(),
    role: matched[0]?.roleName || roleName.trim(),
    items: items.map(({ closingNight: _c, openingNight: _o, ...item }) => item),
  };
}

export function memberCanReadShowHistory(input: {
  authenticated: boolean;
  memberOfTokenOrg: boolean;
}): { ok: true } | { ok: false; status: 401 | 403; error: string } {
  if (!input.authenticated) {
    return { ok: false, status: 401, error: "Sign in required." };
  }
  if (!input.memberOfTokenOrg) {
    return {
      ok: false,
      status: 403,
      error: "Show history is available to members of this organization.",
    };
  }
  return { ok: true };
}
