// app/lib/mobile-intercom.ts
// Pure validation and room-scoping helpers for POST /api/v1/intercom/mobile-token (TASK-065).

export type IntercomChannel = "crew" | "stage_management" | "booth";

export interface MobileIntercomRequest {
  eventId: number;
  channel: IntercomChannel;
}

const ALLOWED_CHANNELS = new Set<IntercomChannel>([
  "crew",
  "stage_management",
  "booth",
]);

function parsePositiveInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
    return value;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const parsed = Number.parseInt(value.trim(), 10);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

export function parseMobileIntercomRequest(
  body: unknown
): { ok: true; data: MobileIntercomRequest } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Request body must be a JSON object." };
  }
  const obj = body as Record<string, unknown>;
  const eventId = parsePositiveInt(obj.eventId);
  if (!eventId) {
    return { ok: false, error: "Valid positive integer eventId is required." };
  }
  const rawChannel = typeof obj.channel === "string" ? obj.channel.trim() : "crew";
  if (!ALLOWED_CHANNELS.has(rawChannel as IntercomChannel)) {
    return {
      ok: false,
      error: "channel must be one of crew, stage_management, booth.",
    };
  }
  return {
    ok: true,
    data: { eventId, channel: rawChannel as IntercomChannel },
  };
}

/**
 * Builds a tenant- and production-scoped intercom room name that is strictly
 * separate from TV stage-feed rooms (`${tenant}-feed-stage`).
 */
export function buildIntercomRoomName(
  tenant: string,
  productionId: number,
  channel: IntercomChannel
): string {
  const safeTenant = tenant.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "-");
  return `${safeTenant}-intercom-${productionId}-${channel}`;
}
