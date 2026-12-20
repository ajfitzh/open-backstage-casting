// app/lib/batch7-finish.ts
// Pure helpers for Batch 7 finish: Ticket Scan (TASK-108), Digital Playbill (TASK-110),
// and Staff Lobby Announcements (TASK-112).

export type TicketScanOutcome = "valid" | "already_used" | "wrong_show" | "not_found";

export interface TicketScanPayload {
  eventId: number;
  qrCode: string;
}

export function parseTicketScanPayload(
  body: unknown
): { ok: true; data: TicketScanPayload } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Request body must be a JSON object." };
  }
  const obj = body as Record<string, unknown>;
  const eventId = obj.eventId;
  if (typeof eventId !== "number" || !Number.isSafeInteger(eventId) || eventId <= 0) {
    return { ok: false, error: "Valid positive integer eventId is required." };
  }
  const qrCode = typeof obj.qrCode === "string" ? obj.qrCode.trim() : "";
  if (!qrCode || qrCode.length > 256) {
    return { ok: false, error: "Valid qrCode string is required." };
  }
  return { ok: true, data: { eventId, qrCode } };
}

export function classifyTicketScan(input: {
  found: boolean;
  matchesShow: boolean;
  alreadyUsed: boolean;
}): TicketScanOutcome {
  if (!input.found) return "not_found";
  if (!input.matchesShow) return "wrong_show";
  if (input.alreadyUsed) return "already_used";
  return "valid";
}

export interface PlaybillBioProjection {
  id: number;
  name: string;
  bio: string;
}

export function parsePositiveId(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function projectPublicPlaybill(input: {
  productionId: number;
  title: string;
  orgName: string;
  synopsis: string | null;
  bios: Array<{ id: number; name: string; bio: string; approved: boolean }>;
}) {
  return {
    productionId: input.productionId,
    title: input.title,
    orgName: input.orgName,
    synopsis: input.synopsis,
    castBios: input.bios
      .filter((b) => b.approved)
      .map((b): PlaybillBioProjection => ({ id: b.id, name: b.name, bio: b.bio })),
  };
}

export interface LobbyAnnouncementPatch {
  message: string;
  published: boolean;
}

const MAX_ANNOUNCEMENT_LENGTH = 500;

export function parseAnnouncementPatch(
  body: unknown
): { ok: true; data: LobbyAnnouncementPatch } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Request body must be a JSON object." };
  }
  const obj = body as Record<string, unknown>;
  const message = typeof obj.message === "string" ? obj.message.trim() : "";
  if (message.length > MAX_ANNOUNCEMENT_LENGTH) {
    return { ok: false, error: `Announcement message must be <= ${MAX_ANNOUNCEMENT_LENGTH} characters.` };
  }
  const published = typeof obj.published === "boolean" ? obj.published : false;
  return { ok: true, data: { message, published } };
}
