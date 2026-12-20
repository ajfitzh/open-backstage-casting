// app/lib/api-observability.ts
// Privacy-minimized structured API observability helper (TASK-150).
// Never logs PII, emails, bearer tokens, raw QR codes, signed URLs, or PINs.

const SENSITIVE_KEY_PATTERN =
  /(token|authorization|cookie|password|pin|qr|signedurl|presigned|email|phone|address|secret)/i;

export interface ApiLogEvent {
  event: "api.request";
  route: string;
  method: string;
  status: number;
  durationMs: number;
  tenant: string;
  timestamp: string;
  meta?: Record<string, string | number | boolean>;
}

export function sanitizeRoutePath(rawPath: string): string {
  const withoutQuery = rawPath.split("?")[0] ?? rawPath;
  return withoutQuery.replaceAll(/\/\d+/g, "/:id").slice(0, 128);
}

export function redactLogMeta(
  input?: Record<string, unknown>
): Record<string, string | number | boolean> | undefined {
  if (!input) return undefined;
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(input)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) continue;
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      out[key] = typeof value === "string" ? value.slice(0, 120) : value;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function buildPrivacyMinimizedApiLog(input: {
  route: string;
  method: string;
  status: number;
  durationMs: number;
  tenant: string;
  meta?: Record<string, unknown>;
}): ApiLogEvent {
  return {
    event: "api.request",
    route: sanitizeRoutePath(input.route),
    method: input.method.toUpperCase(),
    status: input.status,
    durationMs: Math.max(0, Math.round(input.durationMs)),
    tenant: input.tenant.trim().toLowerCase().slice(0, 64),
    timestamp: new Date().toISOString(),
    ...(redactLogMeta(input.meta) ? { meta: redactLogMeta(input.meta) } : {}),
  };
}
