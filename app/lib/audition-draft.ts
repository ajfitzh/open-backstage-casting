// app/lib/audition-draft.ts
// Pure validation helpers for POST /api/v1/auditions/draft (TASK-068).

export interface AuditionDraftPayload {
  productionId: number;
  song?: string;
  monologue?: string;
  vocalRange?: string;
  voiceType?: string;
}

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

function optionalTrimmedString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  return value.trim();
}

export function parseAuditionDraftPayload(
  body: unknown
): { ok: true; data: AuditionDraftPayload } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Request body must be a JSON object." };
  }
  const obj = body as Record<string, unknown>;
  const productionId = parsePositiveInt(obj.productionId);
  if (!productionId) {
    return { ok: false, error: "Valid positive integer productionId is required." };
  }

  return {
    ok: true,
    data: {
      productionId,
      song: optionalTrimmedString(obj.song),
      monologue: optionalTrimmedString(obj.monologue),
      vocalRange: optionalTrimmedString(obj.vocalRange),
      voiceType: optionalTrimmedString(obj.voiceType),
    },
  };
}
