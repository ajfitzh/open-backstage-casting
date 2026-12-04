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
