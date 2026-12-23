// app/lib/sms.ts
// Optional SMS notification layer using Twilio REST API with a clean provider
// interface. Gracefully logs and no-ops when TWILIO_* env vars are absent.

export const MAX_SMS_BODY_LENGTH = 1600;
const E164_REGEX = /^\+[1-9]\d{7,14}$/;

export interface SmsSendResult {
  ok: boolean;
  sid?: string;
  skipped?: boolean;
  reason?: "twilio_not_configured" | "invalid_phone" | "empty_body" | "provider_error";
  error?: string;
}

export interface SmsProvider {
  send(to: string, body: string): Promise<SmsSendResult>;
}

export interface SmsRecipientCandidate {
  phoneE164?: string | null;
  smsOptIn?: boolean | null;
}

let customProvider: SmsProvider | null = null;

/**
 * Allows unit tests to inject a mock SMS provider without hitting Twilio.
 */
export function setSmsProvider(provider: SmsProvider | null): void {
  customProvider = provider;
}

export function isValidE164(value: string | null | undefined): value is string {
  return typeof value === "string" && E164_REGEX.test(value.trim());
}

/**
 * Normalizes a US/international phone input into E.164 format (e.g. "+15551234567").
 * Returns null when the input cannot be safely normalized.
 */
export function normalizePhoneToE164(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith("+")) {
    const compact = `+${trimmed.slice(1).replace(/\D/g, "")}`;
    return E164_REGEX.test(compact) ? compact : null;
  }

  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 10) {
    return `+1${digits}`;
  }
  if (digits.length === 11 && digits.startsWith("1")) {
    return `+${digits}`;
  }

  return null;
}

/**
 * Filters a list of people down to unique, valid E.164 phone numbers that
 * have explicitly opted in to SMS notifications.
 */
export function filterOptedInSmsRecipients(
  candidates: SmsRecipientCandidate[]
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const c of candidates) {
    if (!c.smsOptIn) continue;
    const normalized = normalizePhoneToE164(c.phoneE164);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
  }

  return result;
}

export function buildMailboxSmsBody(input: {
  orgName: string;
  senderName: string;
  subject: string;
  bodyPreview: string;
}): string {
  const header = `[${input.orgName}] ${input.subject}`.trim();
  const detail = input.bodyPreview.trim();
  const combined = detail ? `${header}\n${detail}` : header;
  if (combined.length <= 320) return combined;
  return `${combined.slice(0, 317)}...`;
}

function getTwilioConfig(): {
  accountSid: string;
  authToken: string;
  fromNumber: string;
} | null {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim() || "";
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim() || "";
  const fromNumber = process.env.TWILIO_FROM_NUMBER?.trim() || "";

  if (!accountSid || !authToken || !fromNumber) return null;
  return { accountSid, authToken, fromNumber };
}

export function isSmsConfigured(): boolean {
  return Boolean(customProvider || getTwilioConfig());
}

async function sendViaTwilio(to: string, body: string): Promise<SmsSendResult> {
  const config = getTwilioConfig();
  if (!config) {
    console.info(`[SMS] Twilio not configured; skipping SMS to ${to} (${body.length} chars)`);
    return { ok: true, skipped: true, reason: "twilio_not_configured" };
  }

  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
    config.accountSid
  )}/Messages.json`;

  const authHeader = Buffer.from(`${config.accountSid}:${config.authToken}`).toString("base64");
  const formBody = new URLSearchParams({
    To: to,
    From: config.fromNumber,
    Body: body,
  });

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Basic ${authHeader}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: formBody.toString(),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.error(`[SMS] Twilio API error (${res.status}):`, text.slice(0, 300));
      return {
        ok: false,
        reason: "provider_error",
        error: `Twilio responded with status ${res.status}`,
      };
    }

    const data = (await res.json().catch(() => ({}))) as { sid?: string };
    return { ok: true, sid: data.sid };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[SMS] Twilio request failed:", message);
    return { ok: false, reason: "provider_error", error: message };
  }
}

/**
 * Sends a single SMS message to an E.164 phone number.
 * Degrades gracefully when Twilio credentials are not configured.
 */
export async function sendSms(
  to: string,
  body: string,
  options?: { provider?: SmsProvider }
): Promise<SmsSendResult> {
  const normalizedTo = normalizePhoneToE164(to);
  if (!normalizedTo) {
    return { ok: false, skipped: true, reason: "invalid_phone", error: "Invalid E.164 phone number." };
  }

  const trimmedBody = (body || "").trim().slice(0, MAX_SMS_BODY_LENGTH);
  if (!trimmedBody) {
    return { ok: false, skipped: true, reason: "empty_body", error: "SMS body cannot be empty." };
  }

  const provider = options?.provider ?? customProvider;
  if (provider) {
    return provider.send(normalizedTo, trimmedBody);
  }

  return sendViaTwilio(normalizedTo, trimmedBody);
}

/**
 * Sends an SMS notification only to opted-in recipients with valid E.164 numbers.
 */
export async function sendBulkOptedInSms(
  candidates: SmsRecipientCandidate[],
  body: string,
  options?: { provider?: SmsProvider }
): Promise<{ sent: number; skipped: number; failed: number }> {
  const eligible = filterOptedInSmsRecipients(candidates);
  const skipped = Math.max(0, candidates.length - eligible.length);
  let sent = 0;
  let failed = 0;

  for (const phone of eligible) {
    const res = await sendSms(phone, body, options);
    if (res.skipped) {
      // e.g. Twilio not configured in dev/CI
      continue;
    }
    if (res.ok) {
      sent += 1;
    } else {
      failed += 1;
    }
  }

  return { sent, skipped, failed };
}
