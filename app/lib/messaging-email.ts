// app/lib/messaging-email.ts
// Optional Resend email notification for Procare-style mailbox announcements & direct messages.

import { Resend } from "resend";

export interface MailboxEmailPayload {
  orgName: string;
  orgSlug: string;
  senderName: string;
  subject: string;
  bodyPreview: string;
  recipientEmails: string[];
  hasSignupSheet?: boolean;
  hasAttachments?: boolean;
}

function buildMailboxUrl(orgSlug: string): string {
  const base = process.env.NEXT_PUBLIC_APP_URL;
  if (base) {
    try {
      const parsed = new URL(base);
      const host = parsed.host.replace(/^www\./, "");
      return `${parsed.protocol}//${orgSlug}.${host}/messages`;
    } catch {
      // fall through
    }
  }
  return `https://${orgSlug}.open-backstage.org/messages`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function sendMailboxNotificationEmails(payload: MailboxEmailPayload) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || payload.recipientEmails.length === 0) {
    return { sent: 0 };
  }

  const resend = new Resend(apiKey);
  const fromAddress =
    process.env.EMAIL_FROM_ADDRESS || `${payload.orgName} Mailbox <noreply@open-backstage.org>`;
  const mailboxUrl = buildMailboxUrl(payload.orgSlug);

  const badges: string[] = [];
  if (payload.hasSignupSheet) badges.push("Signup Sheet Included");
  if (payload.hasAttachments) badges.push("Secure Attachment Included");

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 14px; color: #1f2937;">
      <p style="margin: 0; font-size: 11px; font-weight: 800; letter-spacing: 0.14em; text-transform: uppercase; color: #2563eb;">
        ${escapeHtml(payload.orgName)} • Family Mailbox
      </p>
      <h1 style="margin: 8px 0 6px; font-size: 20px; color: #111827;">
        ${escapeHtml(payload.subject)}
      </h1>
      <p style="margin: 0 0 14px; font-size: 13px; color: #6b7280;">
        From <strong>${escapeHtml(payload.senderName)}</strong>
      </p>
      ${
        badges.length > 0
          ? `<p style="margin: 0 0 14px; font-size: 12px; font-weight: 700; color: #1d4ed8;">${badges
              .map(escapeHtml)
              .join(" • ")}</p>`
          : ""
      }
      <div style="background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 10px; padding: 14px 16px; font-size: 14px; line-height: 1.5; color: #374151; white-space: pre-wrap;">
        ${escapeHtml(payload.bodyPreview)}
      </div>
      <div style="margin: 22px 0 8px;">
        <a href="${mailboxUrl}" style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 14px; padding: 11px 20px; border-radius: 10px;">
          Open in Mailbox
        </a>
      </div>
      <p style="margin: 14px 0 0; font-size: 11px; color: #9ca3af;">
        For family privacy, secure attachments and signup sheets are only accessible after signing in to Thespis.
      </p>
    </div>
  `;

  // Send in small batches using BCC to keep family email addresses private
  const chunkSize = 40;
  let sent = 0;
  for (let i = 0; i < payload.recipientEmails.length; i += chunkSize) {
    const batch = payload.recipientEmails.slice(i, i + chunkSize);
    try {
      await resend.emails.send({
        from: fromAddress,
        to: [fromAddress],
        bcc: batch,
        subject: `[${payload.orgName}] ${payload.subject}`,
        html,
      });
      sent += batch.length;
    } catch (err) {
      console.error("[MailboxEmail] Failed to send notification batch:", err);
    }
  }

  return { sent };
}
