import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { sendPanelCallbackInvitesSchema } from "../../app/lib/action-schemas.ts";
import {
  buildCallbackInviteEmail,
  evaluateCallbackResendGuard,
  resolveCallbackRecipientEmails,
} from "../../app/lib/audition-email.ts";

describe("sendPanelCallbackInvitesSchema Zod validation", () => {
  it("accepts a valid callback invite payload", () => {
    const res = sendPanelCallbackInvitesSchema.safeParse({
      tenant: "cytf",
      productionId: 42,
      auditionIds: [101, 102, 103],
      callbackDetails: {
        dateTime: "Saturday, May 9 • 9:00 AM – 12:30 PM",
        location: "Kingdom Baptist — Sanctuary",
        prepNotes: "Bring jazz shoes and review pages 14-18.",
        confirmResend: false,
      },
    });
    assert.equal(res.success, true);
  });

  it("rejects empty auditionIds, invalid IDs, missing dateTime/location, and oversized notes", () => {
    assert.equal(
      sendPanelCallbackInvitesSchema.safeParse({
        tenant: "cytf",
        productionId: 42,
        auditionIds: [],
        callbackDetails: { dateTime: "Sat 9am", location: "Room 101" },
      }).success,
      false
    );

    assert.equal(
      sendPanelCallbackInvitesSchema.safeParse({
        tenant: "cytf",
        productionId: 42,
        auditionIds: [-5],
        callbackDetails: { dateTime: "Sat 9am", location: "Room 101" },
      }).success,
      false
    );

    assert.equal(
      sendPanelCallbackInvitesSchema.safeParse({
        tenant: "cytf",
        productionId: 42,
        auditionIds: [101],
        callbackDetails: { dateTime: "   ", location: "Room 101" },
      }).success,
      false
    );

    assert.equal(
      sendPanelCallbackInvitesSchema.safeParse({
        tenant: "cytf",
        productionId: 42,
        auditionIds: [101],
        callbackDetails: {
          dateTime: "Sat 9am",
          location: "Room 101",
          prepNotes: "x".repeat(3001),
        },
      }).success,
      false
    );
  });
});

describe("DB recipient email resolution", () => {
  it("combines and deduplicates student + guardian emails across people and families rows", () => {
    const emails = resolveCallbackRecipientEmails(
      {
        email: "Student@Example.com ",
        familyEmail: "parent1@example.com",
        secondaryEmail: "STUDENT@example.com",
      },
      {
        primaryEmail: "parent1@example.com",
        secondaryEmail: "parent2@example.com",
      }
    );
    assert.deepEqual(emails, [
      "student@example.com",
      "parent1@example.com",
      "parent2@example.com",
    ]);
  });

  it("skips blank and malformed email values", () => {
    const emails = resolveCallbackRecipientEmails(
      {
        email: "not-an-email",
        familyEmail: "   ",
        secondaryEmail: "guardian@theater.org",
      },
      null
    );
    assert.deepEqual(emails, ["guardian@theater.org"]);
  });
});

describe("callback invite HTML escaping & notification timestamp guard", () => {
  it("HTML-escapes all dynamic fields and strips CRLF from email subjects", () => {
    const { subject, html } = buildCallbackInviteEmail({
      orgName: "CYT <Fredericksburg> & Co",
      showTitle: "Peter Pan\r\nBcc: attacker@evil.com",
      studentName: `Ava <script>alert("xss")</script>`,
      callbackGroup: `Wendy & "Lost Boys"`,
      dateTime: "Sat 9:00 AM <Main>",
      location: `Sanctuary & "Room B"`,
      prepNotes: `<img src=x onerror=alert(1)> Bring water`,
      portalUrl: "https://cytf.open-backstage.org/portal",
    });

    assert.equal(subject.includes("\r"), false);
    assert.equal(subject.includes("\n"), false);
    assert.equal(html.includes("<script>"), false);
    assert.equal(html.includes("<img src=x"), false);
    assert.equal(html.includes("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;"), true);
    assert.equal(html.includes("CYT &lt;Fredericksburg&gt; &amp; Co"), true);
    assert.equal(html.includes("Wendy &amp; &quot;Lost Boys&quot;"), true);
    assert.equal(html.includes("Sanctuary &amp; &quot;Room B&quot;"), true);
  });

  it("blocks resending to already-notified performers unless confirmResend is true", () => {
    const recipients = [
      { studentName: "Ava", callbackNotifiedAt: "2027-05-01T14:00:00.000Z" },
      { studentName: "Liam", callbackNotifiedAt: null },
    ];

    const blocked = evaluateCallbackResendGuard(recipients, false);
    assert.equal(blocked.blocked, true);
    assert.deepEqual(blocked.alreadyNotifiedNames, ["Ava"]);

    const confirmed = evaluateCallbackResendGuard(recipients, true);
    assert.equal(confirmed.blocked, false);
    assert.deepEqual(confirmed.alreadyNotifiedNames, ["Ava"]);

    const freshOnly = evaluateCallbackResendGuard(
      [{ studentName: "Liam", callbackNotifiedAt: null }],
      false
    );
    assert.equal(freshOnly.blocked, false);
    assert.deepEqual(freshOnly.alreadyNotifiedNames, []);
  });

  it("includes Drizzle migration for auditions.callback_notified_at", () => {
    const migrationPath = path.resolve(
      process.cwd(),
      "drizzle/0008_audition_callback_notified_at.sql"
    );
    const sql = fs.readFileSync(migrationPath, "utf8");
    assert.match(sql, /ALTER TABLE "auditions" ADD COLUMN "callback_notified_at"/i);
  });
});
