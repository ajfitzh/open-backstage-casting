// Pure helpers for safely formatting outbound audition & role-acceptance emails.

export function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function sanitizeEmailSubject(value: string | null | undefined): string {
  return String(value ?? "")
    .replace(/[\r\n\u0000-\u001f\u007f]+/g, " ")
    .trim();
}

export function buildRoleAcceptanceEmail(input: {
  studentName: string;
  roleName: string;
  showTitle: string;
}): { subject: string; html: string } {
  const studentName = input.studentName.trim() || "Student";
  const roleName = input.roleName.trim() || "Cast Member";
  const showTitle = input.showTitle.trim() || "Our Upcoming Production";

  const safeStudentName = escapeHtml(studentName);
  const safeRoleName = escapeHtml(roleName);
  const safeShowTitle = escapeHtml(showTitle);

  return {
    subject: sanitizeEmailSubject(`🎭 Role Accepted: ${studentName} in ${showTitle}!`),
    html: `<div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e5e7eb; border-radius: 12px;">
              <h2 style="color: #059669; font-style: italic; text-transform: uppercase;">Welcome to the Cast! 🎉</h2>
              <p style="font-size: 16px; color: #374151;">Hi there,</p>
              <p style="font-size: 16px; color: #374151;">This email confirms that you have officially accepted the role of <strong>${safeRoleName}</strong> for <strong>${safeStudentName}</strong> in our upcoming production of <em>${safeShowTitle}</em>.</p>
              
              <div style="background-color: #f3f4f6; padding: 15px; border-radius: 8px; margin: 20px 0;">
                  <h3 style="margin-top: 0; color: #374151;">Digital Agreements Confirmed:</h3>
                  <ul style="margin: 0; color: #4b5563; font-size: 14px;">
                     <li>✅ Student Conduct Agreement</li>
                     <li>✅ Parent Committee & Medical Release</li>
                     <li>✅ Non-Refundable Production Fee Policy</li>
                     <li>✅ Attendance & Illness Policy</li>
                  </ul>
              </div>

              <p style="font-size: 16px; color: #374151;"><strong>Next Steps:</strong> Check your Family Hub for the official rehearsal schedule and to submit your program bio!</p>
              
              <p style="font-size: 16px; color: #374151;">We can't wait to get started!</p>
              <p style="font-size: 14px; color: #6b7280; font-weight: bold; text-transform: uppercase;">- The Directing Team</p>
          </div>`,
  };
}

export function buildAuditionConfirmationEmail(input: {
  firstName: string;
  lastName: string;
  showTitle: string;
  auditionNumber: string | number;
  slotLabel: string;
  songTitle?: string | null;
}): { subject: string; html: string } {
  const firstName = input.firstName.trim() || "Student";
  const lastName = input.lastName.trim();
  const showTitle = input.showTitle.trim() || "Our Upcoming Production";
  const songTitle = input.songTitle?.trim() || "None";

  const safeFullName = escapeHtml(`${firstName}${lastName ? ` ${lastName}` : ""}`);
  const safeShowTitle = escapeHtml(showTitle);
  const safeAuditionNumber = escapeHtml(input.auditionNumber);
  const safeSlotLabel = escapeHtml(input.slotLabel);
  const safeSongTitle = escapeHtml(songTitle);

  return {
    subject: sanitizeEmailSubject(`🎭 Audition Confirmed: ${firstName} for ${showTitle}!`),
    html: `<div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e5e7eb; border-radius: 12px;">
              <h2 style="color: #2563eb; font-style: italic; text-transform: uppercase;">You're on the list! 🌟</h2>
              <p style="font-size: 16px; color: #374151;">This email confirms that <strong>${safeFullName}</strong> is officially registered to audition for <em>${safeShowTitle}</em>.</p>
              <div style="background-color: #f3f4f6; padding: 15px; border-radius: 8px; margin: 20px 0;">
                <ul style="margin: 0; color: #4b5563; font-size: 14px; list-style-type: none; padding-left: 0; line-height: 1.6;">
                  <li>🔢 <strong>Audition Number:</strong> ${safeAuditionNumber}</li>
                  <li>🕒 <strong>Time:</strong> ${safeSlotLabel}</li>
                  <li>🎵 <strong>Song:</strong> ${safeSongTitle}</li>
                </ul>
              </div>
              <p style="font-size: 16px; color: #374151;">Break a leg!</p>
            </div>`,
  };
}

export interface CallbackInviteDetails {
  dateTime: string;
  location: string;
  prepNotes?: string;
  confirmResend?: boolean;
}

const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Extracts deduplicated, validated student + guardian email addresses strictly
 * from trusted database records (`people` + optional `families` row).
 */
export function resolveCallbackRecipientEmails(
  person: {
    email?: string | null;
    familyEmail?: string | null;
    secondaryEmail?: string | null;
  } | null | undefined,
  family?: {
    email?: string | null;
    primaryEmail?: string | null;
    secondaryEmail?: string | null;
  } | null
): string[] {
  const rawCandidates = [
    person?.email,
    person?.familyEmail,
    person?.secondaryEmail,
    family?.email,
    family?.primaryEmail,
    family?.secondaryEmail,
  ];
  const seen = new Set<string>();
  const emails: string[] = [];

  for (const raw of rawCandidates) {
    const clean = (raw || "").trim().toLowerCase();
    if (!clean || seen.has(clean)) continue;
    if (!SIMPLE_EMAIL_RE.test(clean)) continue;
    seen.add(clean);
    emails.push(clean);
  }
  return emails;
}

/**
 * Prevents accidental duplicate callback invite emails unless `confirmResend` is explicitly true.
 */
export function evaluateCallbackResendGuard(
  recipients: ReadonlyArray<{ studentName: string; callbackNotifiedAt: string | null }>,
  confirmResend: boolean
): { blocked: boolean; alreadyNotifiedNames: string[] } {
  const alreadyNotifiedNames = recipients
    .filter((r) => Boolean(r.callbackNotifiedAt))
    .map((r) => r.studentName);
  return {
    blocked: alreadyNotifiedNames.length > 0 && !confirmResend,
    alreadyNotifiedNames,
  };
}

export function buildCallbackInviteEmail(input: {
  orgName: string;
  showTitle: string;
  studentName: string;
  callbackGroup?: string | null;
  dateTime: string;
  location: string;
  prepNotes?: string | null;
  portalUrl?: string | null;
}): { subject: string; html: string } {
  const orgName = input.orgName.trim() || "Open Backstage";
  const showTitle = input.showTitle.trim() || "Our Upcoming Production";
  const studentName = input.studentName.trim() || "Performer";
  const dateTime = input.dateTime.trim();
  const location = input.location.trim();
  const callbackGroup = input.callbackGroup?.trim() || "";
  const prepNotes = input.prepNotes?.trim() || "";
  const portalUrl = input.portalUrl?.trim() || "";

  const safeOrgName = escapeHtml(orgName);
  const safeShowTitle = escapeHtml(showTitle);
  const safeStudentName = escapeHtml(studentName);
  const safeCallbackGroup = escapeHtml(callbackGroup);
  const safeDateTime = escapeHtml(dateTime);
  const safeLocation = escapeHtml(location);
  const safePrepNotes = escapeHtml(prepNotes);
  const safePortalUrl = escapeHtml(portalUrl);

  const groupRow = safeCallbackGroup
    ? `<li style="margin-bottom:6px;">🎭 <strong>Callback Group / Roles:</strong> ${safeCallbackGroup}</li>`
    : "";

  const prepBlock = safePrepNotes
    ? `<div style="background-color:#f9fafb;border:1px solid #e5e7eb;padding:14px 16px;border-radius:10px;margin:18px 0;">
        <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#6d28d9;margin-bottom:6px;">Preparation &amp; Materials</div>
        <p style="margin:0;font-size:14px;color:#374151;line-height:1.6;white-space:pre-wrap;">${safePrepNotes}</p>
      </div>`
    : "";

  const ctaBlock = safePortalUrl
    ? `<p style="margin-top:22px;"><a href="${safePortalUrl}" style="display:inline-block;background:#6d28d9;color:#ffffff;text-decoration:none;font-weight:700;padding:11px 20px;border-radius:10px;font-size:14px;">Open Family Portal</a></p>`
    : "";

  return {
    subject: sanitizeEmailSubject(`🎭 Callback Invitation: ${studentName} — ${showTitle}`),
    html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:600px;margin:0 auto;padding:24px;border:1px solid #e4e4e7;border-radius:14px;background:#ffffff;">
      <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#6d28d9;margin-bottom:6px;">${safeOrgName} • Callbacks</div>
      <h2 style="margin:0 0 12px;color:#18181b;font-size:22px;">You&apos;ve Been Called Back!</h2>
      <p style="font-size:15px;color:#27272a;line-height:1.6;margin:0 0 16px;">
        Congratulations! <strong>${safeStudentName}</strong> has been invited to callbacks for <em>${safeShowTitle}</em>.
      </p>
      <div style="background-color:#f5f3ff;border:1px solid #ddd6fe;padding:15px 18px;border-radius:10px;margin:16px 0;">
        <ul style="margin:0;padding-left:0;list-style-type:none;font-size:14px;color:#27272a;line-height:1.6;">
          <li style="margin-bottom:6px;">🗓️ <strong>Date &amp; Time:</strong> ${safeDateTime}</li>
          <li style="margin-bottom:6px;">📍 <strong>Location / Room:</strong> ${safeLocation}</li>
          ${groupRow}
        </ul>
      </div>
      ${prepBlock}
      ${ctaBlock}
      <p style="margin-top:20px;font-size:13px;color:#71717a;">Break a leg! — The ${safeOrgName} Directing Team</p>
    </div>`,
  };
}

