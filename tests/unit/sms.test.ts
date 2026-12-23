import { readFileSync } from "node:fs";
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildMailboxSmsBody,
  filterOptedInSmsRecipients,
  isValidE164,
  normalizePhoneToE164,
  sendBulkOptedInSms,
  sendSms,
  setSmsProvider,
  type SmsProvider,
} from "../../app/lib/sms.ts";

function read(relativePath: string) {
  return readFileSync(new URL(relativePath, import.meta.url), "utf8");
}

afterEach(() => {
  setSmsProvider(null);
});

describe("phone E.164 normalization", () => {
  it("normalizes 10-digit US numbers, 11-digit 1-prefixed numbers, and valid E.164", () => {
    assert.equal(normalizePhoneToE164("(555) 123-4567"), "+15551234567");
    assert.equal(normalizePhoneToE164("1-555-123-4567"), "+15551234567");
    assert.equal(normalizePhoneToE164("+44 20 7946 0958"), "+442079460958");
    assert.equal(isValidE164("+15551234567"), true);
  });

  it("rejects empty or invalid numbers", () => {
    assert.equal(normalizePhoneToE164(""), null);
    assert.equal(normalizePhoneToE164("12345"), null);
    assert.equal(normalizePhoneToE164("not-a-phone"), null);
    assert.equal(isValidE164("5551234567"), false);
  });
});

describe("filterOptedInSmsRecipients", () => {
  it("skips non-opted-in users, invalid phones, and deduplicates E.164 numbers", () => {
    const result = filterOptedInSmsRecipients([
      { phoneE164: "(555) 111-2222", smsOptIn: true },
      { phoneE164: "+15551112222", smsOptIn: true }, // duplicate
      { phoneE164: "+15553334444", smsOptIn: false }, // not opted in
      { phoneE164: "+15555556666", smsOptIn: null }, // not opted in
      { phoneE164: "invalid", smsOptIn: true }, // invalid phone
      { phoneE164: null, smsOptIn: true }, // missing phone
      { phoneE164: "+15557778888", smsOptIn: true },
    ]);

    assert.deepEqual(result, ["+15551112222", "+15557778888"]);
  });
});

describe("sendSms and sendBulkOptedInSms", () => {
  it("degrades gracefully without throwing when TWILIO_* env vars are absent", async () => {
    const prevSid = process.env.TWILIO_ACCOUNT_SID;
    const prevToken = process.env.TWILIO_AUTH_TOKEN;
    const prevFrom = process.env.TWILIO_FROM_NUMBER;
    delete process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_AUTH_TOKEN;
    delete process.env.TWILIO_FROM_NUMBER;

    try {
      const res = await sendSms("+15551234567", "Rehearsal moved to 6pm.");
      assert.equal(res.ok, true);
      assert.equal(res.skipped, true);
      assert.equal(res.reason, "twilio_not_configured");
    } finally {
      if (prevSid !== undefined) process.env.TWILIO_ACCOUNT_SID = prevSid;
      if (prevToken !== undefined) process.env.TWILIO_AUTH_TOKEN = prevToken;
      if (prevFrom !== undefined) process.env.TWILIO_FROM_NUMBER = prevFrom;
    }
  });

  it("uses injected mock provider and skips non-opted-in users", async () => {
    const sent: Array<{ to: string; body: string }> = [];
    const mockProvider: SmsProvider = {
      async send(to, body) {
        sent.push({ to, body });
        return { ok: true, sid: `SM_MOCK_${sent.length}` };
      },
    };

    const summary = await sendBulkOptedInSms(
      [
        { phoneE164: "(555) 200-1000", smsOptIn: true },
        { phoneE164: "+15552002000", smsOptIn: false },
        { phoneE164: "+15552003000", smsOptIn: undefined },
        { phoneE164: "+15552004000", smsOptIn: true },
      ],
      "Call time is 5:30 PM tonight.",
      { provider: mockProvider }
    );

    assert.deepEqual(summary, { sent: 2, skipped: 2, failed: 0 });
    assert.deepEqual(sent, [
      { to: "+15552001000", body: "Call time is 5:30 PM tonight." },
      { to: "+15552004000", body: "Call time is 5:30 PM tonight." },
    ]);
  });

  it("rejects invalid phone numbers and empty bodies before calling provider", async () => {
    let called = false;
    const mockProvider: SmsProvider = {
      async send() {
        called = true;
        return { ok: true, sid: "SM_SHOULD_NOT_RUN" };
      },
    };
    setSmsProvider(mockProvider);

    const badPhone = await sendSms("bad-number", "Hello");
    assert.equal(badPhone.ok, false);
    assert.equal(badPhone.reason, "invalid_phone");

    const emptyBody = await sendSms("+15551234567", "   ");
    assert.equal(emptyBody.ok, false);
    assert.equal(emptyBody.reason, "empty_body");
    assert.equal(called, false);
  });

  it("formats compact mailbox SMS bodies cleanly", () => {
    const body = buildMailboxSmsBody({
      orgName: "CYT",
      senderName: "Director",
      subject: "Rehearsal Update",
      bodyPreview: "Please arrive 15 minutes early.",
    });
    assert.equal(body, "[CYT] Rehearsal Update\nPlease arrive 15 minutes early.");
  });
});

describe("SMS migration and messaging contracts", () => {
  it("adds phone_e164 and sms_opt_in columns to people in 0023_sms_opt_in.sql", () => {
    const sql = read("../../drizzle/0023_sms_opt_in.sql");
    assert.match(sql, /ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "phone_e164" text;/);
    assert.match(
      sql,
      /ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "sms_opt_in" boolean DEFAULT false NOT NULL;/
    );
  });

  it("documents Twilio environment variables in .env.example", () => {
    const env = read("../../.env.example");
    assert.match(env, /^TWILIO_ACCOUNT_SID=/m);
    assert.match(env, /^TWILIO_AUTH_TOKEN=/m);
    assert.match(env, /^TWILIO_FROM_NUMBER=/m);
  });

  it("wires sendBulkOptedInSms into createMailboxThreadAction behind sendSmsNotification", () => {
    const action = read("../../app/actions/messaging.ts");
    assert.match(action, /if \(input\.sendSmsNotification && result\.recipientSmsCandidates\.length > 0\)/);
    assert.match(action, /await sendBulkOptedInSms\(result\.recipientSmsCandidates, smsBody\)/);
  });
});
