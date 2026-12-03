// app/lib/parent-hub-helpers.ts
// Pure, Node-ESM-compatible helpers for Family Hub & Parent Settings:
// - Full-text agreements catalog & signed agreement extraction (#14)
// - Conflict editability / cutoff lock evaluation (#1, #15)
// - Family rehearsal schedule filtering & formatting (#1)

export type AgreementId =
  | "medical-release"
  | "photo-release"
  | "character-contract"
  | "student-agreement"
  | "parent-agreement"
  | "refund-policy"
  | "illness-attendance"
  | "off-book";

export interface AgreementDocument {
  id: AgreementId;
  title: string;
  shortLabel: string;
  category: "Safety & Legal" | "Conduct" | "Financial & Attendance" | "Production";
  summary: string;
  body: string[];
}

export const AGREEMENT_DOCUMENTS: Record<AgreementId, AgreementDocument> = {
  "medical-release": {
    id: "medical-release",
    title: "Emergency Medical & Liability Release",
    shortLabel: "Medical Release",
    category: "Safety & Legal",
    summary:
      "Authorizes emergency medical care if a parent/guardian cannot be reached and acknowledges participation safety guidelines.",
    body: [
      "As the parent or legal guardian of the participating student, I hereby grant permission for authorized production staff, directors, and designated volunteers to seek and authorize emergency medical care, first aid, ambulance transport, hospitalization, or emergency treatment in the event of an injury or medical emergency when I or my listed emergency contact cannot be reached.",
      "I confirm that all known allergies, medical conditions, medications, and over-the-counter medication permissions listed in my Master Family Profile are accurate and up to date, and I agree to notify Stage Management promptly of any changes.",
      "I understand that I remain financially responsible for any medical expenses incurred on behalf of my student and release the producing organization, its staff, volunteers, and rehearsal/performance venue hosts from liability arising from ordinary participation in theater rehearsals, choreography, staging, and performances, except in cases of gross negligence.",
    ],
  },
  "photo-release": {
    id: "photo-release",
    title: "Photo, Video & Media Release",
    shortLabel: "Photo Release",
    category: "Safety & Legal",
    summary:
      "Grants permission for cast headshots, rehearsal photos, and show recordings to appear in the playbill and organization media.",
    body: [
      "I grant permission for the producing organization to photograph, film, and record my student during auditions, rehearsals, promotional events, and performances for use in the printed show playbill, lobby displays, cast photo galleries, educational archives, and official organization websites or social media channels.",
      "I understand that student headshots and submitted Cast Bios appear in the printed show program, and that no monetary compensation is provided for non-commercial promotional or archival use. If I require a privacy restriction for my student, I will notify the Producer or Stage Manager in writing prior to opening week.",
    ],
  },
  "student-agreement": {
    id: "student-agreement",
    title: "Student Rehearsal & Conduct Agreement",
    shortLabel: "Student Agreement",
    category: "Conduct",
    summary:
      "Commits the student to punctuality, preparation, off-book deadlines, and respectful backstage conduct.",
    body: [
      "As a cast member, I agree to arrive on time and prepared for every called rehearsal with my script, pencil, appropriate rehearsal attire/shoes, and water bottle.",
      "I commit to learning my lines, music, blocking, and choreography by the posted off-book deadlines and practicing outside of rehearsal as needed.",
      "I will treat directors, stage managers, parent volunteers, tech crew, and fellow cast members with kindness and respect, keep rehearsal rooms and backstage areas clean, and follow all safety instructions regarding props, set pieces, and stage equipment.",
    ],
  },
  "parent-agreement": {
    id: "parent-agreement",
    title: "Parent Support, Committee & Release Agreement",
    shortLabel: "Parent Agreement",
    category: "Production",
    summary:
      "Confirms parent support for rehearsal drop-off/pick-up, volunteer committee service, and medical/photo releases.",
    body: [
      "As a participating theater parent/guardian, I agree to support my student by ensuring timely arrival and prompt pick-up for all called rehearsals and performances, and by communicating schedule conflicts promptly through the Family Hub.",
      "I acknowledge the Medical & Liability Release and Photo/Media Release terms for my student and agree to fulfill our household's assigned parent committee or production support responsibilities during rehearsal and show weeks.",
      "I agree to model encouraging, respectful communication with staff, volunteers, and other families to keep the backstage environment welcoming and safe for every student.",
    ],
  },
  "character-contract": {
    id: "character-contract",
    title: "Commitment to Character & Code of Conduct",
    shortLabel: "Character Contract",
    category: "Conduct",
    summary:
      "Upholds positive character, teamwork, anti-bullying standards, and respectful behavior on and off stage.",
    body: [
      "Theater is a collaborative art form that depends on trust, encouragement, and integrity. Every student agrees to uphold high standards of character—demonstrating humility in casting, encouraging castmates regardless of role size, and fostering an inclusive backstage community.",
      "Bullying, harassment, gossip, exclusionary behavior, foul language, or unsafe handling of props, costumes, or venue property will not be tolerated and may result in parent notification, temporary removal from rehearsal, or dismissal from the production without refund.",
      "Students and families agree to respect all rehearsal and theater facilities, follow Stage Management check-in/check-out procedures, and leave every space cleaner than they found it.",
    ],
  },
  "refund-policy": {
    id: "refund-policy",
    title: "Production Fee & Refund Policy",
    shortLabel: "Refund Policy",
    category: "Financial & Attendance",
    summary:
      "Explains production fee payment timelines and the non-refundable policy once casting is finalized.",
    body: [
      "Production participation fees directly cover performance royalties, scripts, costumes, venue rentals, sets, and technical production costs committed immediately upon casting.",
      "Once the cast list is published and a role is accepted, production fees are non-refundable. If a family withdraws before casting is finalized or faces an extraordinary medical hardship, requests may be reviewed in writing by the organization's administration.",
    ],
  },
  "illness-attendance": {
    id: "illness-attendance",
    title: "Attendance & Illness Policy",
    shortLabel: "Attendance & Illness Policy",
    category: "Financial & Attendance",
    summary:
      "Defines excused vs. unexcused absences, mandatory tech/show week attendance, and illness reporting.",
    body: [
      "Consistent attendance is essential for blocking, choreography, and ensemble safety. All known conflicts must be reported in advance via the Family Hub before the rehearsal lock cutoff.",
      "Tech Week, Dress Rehearsals, and Performances are mandatory; conflicts during Tech/Show Week are generally locked and require direct approval from the Director and Stage Manager. More than three (3) unexcused absences may result in recasting or dismissal from the production.",
      "For the health of the entire cast, students with a fever, vomiting, or contagious illness must stay home and notify Stage Management as soon as possible. Sudden illness absences reported promptly are treated as excused.",
    ],
  },
  "off-book": {
    id: "off-book",
    title: "Off-Book & Rehearsal Preparation Commitment",
    shortLabel: "Off-Book Commitment",
    category: "Production",
    summary:
      "Commits the student to memorizing lines, lyrics, and cues by the production's off-book deadline.",
    body: [
      "Being 'off-book' means performing all assigned dialogue, vocal lyrics, and stage cues from memory without holding a script on stage.",
      "I understand that arriving off-book by the published rehearsal deadline allows the cast to focus on acting, choreography, microphones, and lighting cues safely during Tech Week.",
    ],
  },
};

export const AGREEMENT_LIST: AgreementDocument[] = [
  AGREEMENT_DOCUMENTS["medical-release"],
  AGREEMENT_DOCUMENTS["photo-release"],
  AGREEMENT_DOCUMENTS["character-contract"],
  AGREEMENT_DOCUMENTS["student-agreement"],
  AGREEMENT_DOCUMENTS["parent-agreement"],
  AGREEMENT_DOCUMENTS["refund-policy"],
  AGREEMENT_DOCUMENTS["illness-attendance"],
  AGREEMENT_DOCUMENTS["off-book"],
];

export function formatAgreementFullText(
  agreementId: AgreementId,
  organizationWaiverText?: string | null
): string[] {
  const doc = AGREEMENT_DOCUMENTS[agreementId];
  const paragraphs = [...doc.body];
  const custom = (organizationWaiverText || "").trim();
  if (
    custom &&
    (agreementId === "medical-release" ||
      agreementId === "parent-agreement" ||
      agreementId === "character-contract")
  ) {
    paragraphs.push(`Organization Addendum: ${custom}`);
  }
  return paragraphs;
}

export interface SignedAgreementSourceAudition {
  auditionId: number;
  studentId: number;
  studentName: string;
  showTitle: string;
  roleName?: string | null;
  signaturesText?: string | null;
  offBookAgreement?: boolean | null;
  parentHelpAgreement?: boolean | null;
  commitmentToCharacter?: boolean | null;
  signedAtIso?: string | null;
}

export interface SignedAgreementRecord {
  recordKey: string;
  auditionId: number;
  agreementId: AgreementId;
  title: string;
  shortLabel: string;
  category: AgreementDocument["category"];
  studentId: number;
  studentName: string;
  showTitle: string;
  roleName: string | null;
  signedAtIso: string | null;
  signedByLabel: string;
  paragraphs: string[];
}

export function extractSignedAgreements(
  sources: SignedAgreementSourceAudition[],
  organizationWaiverText?: string | null
): SignedAgreementRecord[] {
  const results: SignedAgreementRecord[] = [];
  const seen = new Set<string>();

  const pushAgreement = (
    src: SignedAgreementSourceAudition,
    agreementId: AgreementId,
    signedByLabel: string
  ) => {
    const key = `${src.auditionId}:${agreementId}`;
    if (seen.has(key)) return;
    seen.add(key);
    const doc = AGREEMENT_DOCUMENTS[agreementId];
    results.push({
      recordKey: key,
      auditionId: src.auditionId,
      agreementId,
      title: doc.title,
      shortLabel: doc.shortLabel,
      category: doc.category,
      studentId: src.studentId,
      studentName: src.studentName,
      showTitle: src.showTitle,
      roleName: src.roleName || null,
      signedAtIso: src.signedAtIso || null,
      signedByLabel,
      paragraphs: formatAgreementFullText(agreementId, organizationWaiverText),
    });
  };

  for (const src of sources) {
    const rawSig = (src.signaturesText || "").trim();
    const tokens = new Set(
      rawSig
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
    );
    const hasStudentSig =
      tokens.has("s") || /yes\s*\(s\)/i.test(rawSig) || /student/i.test(rawSig);
    const hasParentSig =
      tokens.has("p") || /yes\s*\(p\)/i.test(rawSig) || /parent/i.test(rawSig);

    if (hasParentSig) {
      pushAgreement(src, "medical-release", "Parent / Guardian");
      pushAgreement(src, "photo-release", "Parent / Guardian");
      pushAgreement(src, "parent-agreement", "Parent / Guardian");
    }
    if (hasStudentSig) {
      pushAgreement(src, "student-agreement", "Student & Parent");
    }
    if (tokens.has("character") || src.commitmentToCharacter) {
      pushAgreement(src, "character-contract", "Student & Parent");
    }
    if (tokens.has("refund")) {
      pushAgreement(src, "refund-policy", "Parent / Guardian");
    }
    if (tokens.has("illness")) {
      pushAgreement(src, "illness-attendance", "Parent / Guardian");
    }
    if (src.offBookAgreement) {
      pushAgreement(src, "off-book", "Student & Parent");
    }
  }

  return results;
}

export function formatSignedTimestamp(iso?: string | null): string {
  if (!iso) return "Signed on file";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Signed on file";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

// ============================================================================
// Conflict Editability, Lock Cutoff & Status Badges (#1, #15)
// ============================================================================

export interface FamilyConflictRecord {
  id: number;
  productionId: number;
  productionTitle: string;
  studentId: number;
  studentName: string;
  eventId: number | null;
  eventDate: string | null;
  eventStartTime: string | null;
  eventEndTime: string | null;
  eventType: string | null;
  conflictAllowed: boolean | null;
  isRequired: boolean | null;
  conflictType: string;
  notes: string;
  submittedVia: string;
  createdAtIso: string;
}

export interface ConflictEditability {
  editable: boolean;
  statusLabel: string;
  statusTone: "amber" | "blue" | "slate";
  lockReason: string | null;
}

function parseIsoDateToUtcMs(dateStr?: string | null): number | null {
  const clean = (dateStr || "").trim();
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Evaluates whether a submitted rehearsal conflict can still be edited/withdrawn
 * by a parent based on mandatory event lock flags and a 24-hour rehearsal cutoff.
 */
export function evaluateConflictEditability(
  conflict: {
    eventDate?: string | null;
    conflictAllowed?: boolean | null;
    isRequired?: boolean | null;
  },
  now: Date = new Date()
): ConflictEditability {
  if (conflict.conflictAllowed === false) {
    return {
      editable: false,
      statusLabel: "Locked — Mandatory Call",
      statusTone: "slate",
      lockReason:
        "This rehearsal or performance is locked against self-service conflict edits. Please message Stage Management directly for changes.",
    };
  }

  const eventUtcMs = parseIsoDateToUtcMs(conflict.eventDate);
  if (eventUtcMs !== null) {
    const todayUtcMs = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate()
    );
    const cutoffMs = todayUtcMs + 24 * 60 * 60 * 1000;
    if (eventUtcMs < todayUtcMs) {
      return {
        editable: false,
        statusLabel: "Locked — Past Date",
        statusTone: "slate",
        lockReason:
          "This rehearsal date has already passed and can no longer be edited or withdrawn.",
      };
    }
    if (eventUtcMs < cutoffMs) {
      return {
        editable: false,
        statusLabel: "Locked — Within 24h Cutoff",
        statusTone: "slate",
        lockReason:
          "Conflict edits lock within 24 hours of rehearsal. Please notify Stage Management directly if plans changed.",
      };
    }
  }

  return {
    editable: true,
    statusLabel: "Submitted to SM",
    statusTone: "amber",
    lockReason: null,
  };
}

// ============================================================================
// Parent Rehearsal Schedule Filtering & Formatting (#1)
// ============================================================================

export interface FamilyRehearsalItem {
  eventId: number;
  productionId: number;
  productionTitle: string;
  eventDate: string;
  startTime: string;
  endTime: string;
  eventType: string;
  isRequired: boolean;
  conflictAllowed: boolean;
  location: string;
  notes: string;
  calledStudents: Array<{
    studentId: number;
    studentName: string;
    roleName: string;
  }>;
  callGroups: string[];
}

export function filterFamilyRehearsalSchedule(
  items: FamilyRehearsalItem[],
  options: {
    studentId?: number | "all";
    includePast?: boolean;
    now?: Date;
  } = {}
): FamilyRehearsalItem[] {
  const { studentId = "all", includePast = false, now = new Date() } = options;
  const todayUtcMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  );

  return items.filter((item) => {
    if (studentId !== "all") {
      const hasStudent = item.calledStudents.some((s) => s.studentId === studentId);
      if (!hasStudent) return false;
    }
    if (!includePast) {
      const evMs = parseIsoDateToUtcMs(item.eventDate);
      if (evMs !== null && evMs < todayUtcMs) return false;
    }
    return true;
  });
}

export function formatRehearsalDateParts(isoDate?: string | null): {
  weekday: string;
  monthShort: string;
  dayNum: string;
  fullLabel: string;
} {
  const ms = parseIsoDateToUtcMs(isoDate);
  if (ms === null) {
    return {
      weekday: "TBD",
      monthShort: "",
      dayNum: "—",
      fullLabel: isoDate || "Date TBD",
    };
  }
  const d = new Date(ms);
  const weekday = d.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
  const monthShort = d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
  const dayNum = String(d.getUTCDate());
  const fullLabel = d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  return { weekday, monthShort, dayNum, fullLabel };
}

export function formatRehearsalTimeRange(
  startTime?: string | null,
  endTime?: string | null
): string {
  const s = (startTime || "").trim();
  const e = (endTime || "").trim();
  if (s && e) return `${s} – ${e}`;
  if (s) return s;
  if (e) return `Until ${e}`;
  return "Time TBD";
}
