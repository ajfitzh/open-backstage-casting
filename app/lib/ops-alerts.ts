/**
 * Lightweight production ops alerting utility.
 *
 * Formats concise alerts compatible with both Discord (`content`) and Slack (`text`)
 * incoming webhooks, applies per-fingerprint and global rate limiting to prevent
 * alert storms, and acts as a safe no-op when `OPS_ALERT_WEBHOOK_URL` is unset.
 */

export type OpsAlertSeverity = "error" | "warn" | "info";

export interface OpsAlertInput {
  source: string;
  title: string;
  message: string;
  severity?: OpsAlertSeverity;
  fingerprint?: string;
  metadata?: Record<string, string | number | boolean | null | undefined>;
  timestamp?: Date | string;
}

export interface OpsAlertWebhookPayload {
  /** Discord incoming webhook message field (max 2000 chars). */
  content: string;
  /** Slack incoming webhook message field. */
  text: string;
}

export interface OpsAlertRateLimitConfig {
  /** Per-fingerprint cooldown window in milliseconds (default: 60s). */
  cooldownMs?: number;
  /** Sliding window for the global alert cap in milliseconds (default: 60s). */
  globalWindowMs?: number;
  /** Maximum total alerts allowed within globalWindowMs (default: 10). */
  maxGlobalPerWindow?: number;
  /** Clock provider for deterministic unit testing. */
  now?: () => number;
}

export interface SendOpsAlertOptions {
  webhookUrl?: string;
  fetchImpl?: typeof fetch;
  rateLimiter?: OpsAlertRateLimiter;
  timeoutMs?: number;
}

export interface SendOpsAlertResult {
  sent: boolean;
  reason?: "unconfigured" | "rate_limited" | "http_error" | "network_error";
  status?: number;
}

const MAX_PAYLOAD_LENGTH = 1_900;
const MAX_TRACKED_FINGERPRINTS = 250;
const DEFAULT_COOLDOWN_MS = 60_000;
const DEFAULT_GLOBAL_WINDOW_MS = 60_000;
const DEFAULT_MAX_GLOBAL_PER_WINDOW = 10;
const DEFAULT_TIMEOUT_MS = 5_000;

const SENSITIVE_KEY_PATTERN = /(secret|token|password|passwd|authorization|cookie|api[-_]?key|private[-_]?key)/i;

function truncate(value: string, maxLen: number): string {
  if (value.length <= maxLen) return value;
  return `${value.slice(0, Math.max(0, maxLen - 1))}…`;
}

function sanitizeLine(value: string): string {
  return value.replace(/\r\n?/g, "\n").trim();
}

export function deriveOpsAlertFingerprint(input: Pick<OpsAlertInput, "source" | "title" | "fingerprint">): string {
  if (input.fingerprint && input.fingerprint.trim().length > 0) {
    return input.fingerprint.trim();
  }
  return `${input.source.trim()}:${input.title.trim()}`;
}

export function formatOpsAlertMessage(input: OpsAlertInput): string {
  const severity = (input.severity ?? "error").toUpperCase();
  const timestamp =
    input.timestamp instanceof Date
      ? input.timestamp.toISOString()
      : typeof input.timestamp === "string" && input.timestamp.trim().length > 0
        ? input.timestamp.trim()
        : new Date().toISOString();

  const header = `[${severity}] [${sanitizeLine(input.source)}] ${sanitizeLine(input.title)}`;
  const body = sanitizeLine(input.message);

  const lines: string[] = [header];
  if (body) {
    lines.push(truncate(body, 900));
  }

  if (input.metadata) {
    const metaEntries: string[] = [];
    for (const [key, rawVal] of Object.entries(input.metadata)) {
      if (rawVal === undefined || rawVal === null || rawVal === "") continue;
      const safeVal = SENSITIVE_KEY_PATTERN.test(key)
        ? "[REDACTED]"
        : truncate(String(rawVal).replace(/\s+/g, " ").trim(), 200);
      metaEntries.push(`${key}=${safeVal}`);
    }
    if (metaEntries.length > 0) {
      lines.push(`Context: ${metaEntries.join(" | ")}`);
    }
  }

  lines.push(`Time: ${timestamp}`);

  return truncate(lines.join("\n"), MAX_PAYLOAD_LENGTH);
}

export function buildOpsAlertWebhookPayload(input: OpsAlertInput): OpsAlertWebhookPayload {
  const formatted = formatOpsAlertMessage(input);
  return {
    content: formatted,
    text: formatted,
  };
}

export class OpsAlertRateLimiter {
  private readonly cooldownMs: number;
  private readonly globalWindowMs: number;
  private readonly maxGlobalPerWindow: number;
  private readonly now: () => number;
  private readonly lastSentByKey = new Map<string, number>();
  private globalTimestamps: number[] = [];

  constructor(config: OpsAlertRateLimitConfig = {}) {
    this.cooldownMs = config.cooldownMs ?? DEFAULT_COOLDOWN_MS;
    this.globalWindowMs = config.globalWindowMs ?? DEFAULT_GLOBAL_WINDOW_MS;
    this.maxGlobalPerWindow = config.maxGlobalPerWindow ?? DEFAULT_MAX_GLOBAL_PER_WINDOW;
    this.now = config.now ?? (() => Date.now());
  }

  /**
   * Returns true and records the event if the alert is permitted to send.
   * Returns false if suppressed by per-fingerprint cooldown or global cap.
   */
  allow(fingerprint: string): boolean {
    const current = this.now();

    // Prune expired global timestamps
    const globalCutoff = current - this.globalWindowMs;
    this.globalTimestamps = this.globalTimestamps.filter((ts) => ts > globalCutoff);
    if (this.globalTimestamps.length >= this.maxGlobalPerWindow) {
      return false;
    }

    // Check per-fingerprint cooldown
    const lastSent = this.lastSentByKey.get(fingerprint);
    if (lastSent !== undefined && current - lastSent < this.cooldownMs) {
      return false;
    }

    // Bound map size to prevent unbounded memory growth
    if (this.lastSentByKey.size >= MAX_TRACKED_FINGERPRINTS) {
      const keyCutoff = current - this.cooldownMs;
      for (const [key, ts] of this.lastSentByKey.entries()) {
        if (ts <= keyCutoff) {
          this.lastSentByKey.delete(key);
        }
      }
      if (this.lastSentByKey.size >= MAX_TRACKED_FINGERPRINTS) {
        const oldestKey = this.lastSentByKey.keys().next().value;
        if (oldestKey !== undefined) {
          this.lastSentByKey.delete(oldestKey);
        }
      }
    }

    this.lastSentByKey.set(fingerprint, current);
    this.globalTimestamps.push(current);
    return true;
  }

  reset(): void {
    this.lastSentByKey.clear();
    this.globalTimestamps = [];
  }
}

const defaultRateLimiter = new OpsAlertRateLimiter();

export function resetDefaultOpsAlertRateLimiter(): void {
  defaultRateLimiter.reset();
}

export async function sendOpsAlert(
  input: OpsAlertInput,
  options: SendOpsAlertOptions = {}
): Promise<SendOpsAlertResult> {
  const webhookUrl = (options.webhookUrl ?? process.env.OPS_ALERT_WEBHOOK_URL ?? "").trim();
  if (!webhookUrl) {
    return { sent: false, reason: "unconfigured" };
  }

  const limiter = options.rateLimiter ?? defaultRateLimiter;
  const fingerprint = deriveOpsAlertFingerprint(input);
  if (!limiter.allow(fingerprint)) {
    return { sent: false, reason: "rate_limited" };
  }

  const payload = buildOpsAlertWebhookPayload(input);
  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  try {
    const response = await fetchFn(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal:
        typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
          ? AbortSignal.timeout(timeoutMs)
          : undefined,
    });

    if (!response.ok) {
      console.error("[Ops Alerts] Webhook returned non-2xx status:", response.status);
      return { sent: false, reason: "http_error", status: response.status };
    }

    return { sent: true, status: response.status };
  } catch (error: unknown) {
    console.error(
      "[Ops Alerts] Failed to dispatch webhook alert:",
      error instanceof Error ? error.message : String(error)
    );
    return { sent: false, reason: "network_error" };
  }
}
