// app/lib/db/messaging-repo.ts
// Procare-style Messaging & Mailbox PostgreSQL Repository (Neon + Drizzle).

import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type {
  MessageParticipantRole,
  MessageReplyPolicy,
  MessageThreadKind,
} from "@/db/schema/messaging";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import {
  buildMessagePreview,
  classifyMessagingPersona,
  evaluateReplyPolicy,
  isMessageVisibleToViewer,
  validateSignupClaim,
  validateThreadCreationPolicy,
  type MessagingPersona,
} from "@/app/lib/messaging-helpers";
import { notifyNewMailboxMessage } from "@/app/lib/apns-dispatch";

export interface MailboxPersonSummary {
  id: number;
  name: string;
  email: string | null;
  roles: string[];
  persona: MessagingPersona;
  title?: string;
}

export interface MailboxClassOption {
  id: number;
  name: string;
  schedule: string;
  teacherId: number | null;
  teacherName: string | null;
}

export interface MailboxProductionOption {
  id: number;
  title: string;
  status: string | null;
}

export interface MailboxChildSummary {
  id: number;
  name: string;
  classIds: number[];
}

export interface MailboxAttachmentDTO {
  id: number;
  messageId: number;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface MailboxSignupClaimDTO {
  id: number;
  slotId: number;
  personId: number;
  personName: string;
  studentPersonId: number | null;
  studentName: string | null;
  note: string | null;
  createdAt: string;
}

export interface MailboxSignupSlotDTO {
  id: number;
  label: string;
  slotDate: string | null;
  slotTime: string | null;
  capacity: number;
  notes: string | null;
  claims: MailboxSignupClaimDTO[];
  claimedByViewer: boolean;
}

export interface MailboxSignupSheetDTO {
  id: number;
  title: string;
  description: string | null;
  allowMultipleSlotsPerFamily: boolean;
  closesAt: string | null;
  isClosed: boolean;
  slots: MailboxSignupSlotDTO[];
}

export interface MailboxMessageDTO {
  id: number;
  threadId: number;
  senderPersonId: number | null;
  senderName: string;
  senderPersona: MessagingPersona;
  senderRoles: string[];
  body: string;
  isPrivateReply: boolean;
  visibleToPersonId: number | null;
  visibleToPersonName: string | null;
  attachments: MailboxAttachmentDTO[];
  createdAt: string;
}

export interface MailboxThreadSummaryDTO {
  id: number;
  kind: MessageThreadKind;
  replyPolicy: MessageReplyPolicy;
  subject: string;
  classId: number | null;
  className: string | null;
  productionId: number | null;
  productionTitle: string | null;
  studentPersonId: number | null;
  studentName: string | null;
  isPinned: boolean;
  isArchived: boolean;
  isUnread: boolean;
  lastMessageAt: string;
  lastMessagePreview: string;
  createdByName: string;
  participantCount: number;
  attachmentCount: number;
  hasSignupSheet: boolean;
  signupFilledCount: number;
  signupTotalCapacity: number;
  counterpartyLabel: string;
}

export interface MailboxThreadDetailDTO {
  thread: MailboxThreadSummaryDTO;
  participants: MailboxPersonSummary[];
  messages: MailboxMessageDTO[];
  signupSheets: MailboxSignupSheetDTO[];
  canReply: boolean;
  replyWillBePrivate: boolean;
  replyDisabledReason: string | null;
}

export interface MailboxContextDTO {
  orgId: number;
  orgName: string;
  orgSlug: string;
  viewer: MailboxPersonSummary;
  children: MailboxChildSummary[];
  coordinatorContacts: MailboxPersonSummary[];
  parentContacts: MailboxPersonSummary[];
  classes: MailboxClassOption[];
  productions: MailboxProductionOption[];
}

export interface PendingAttachmentInput {
  objectKey: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}

export interface CreateSignupSheetInput {
  title: string;
  description?: string;
  allowMultipleSlotsPerFamily?: boolean;
  closesAt?: string | null;
  slots: {
    label: string;
    slotDate?: string;
    slotTime?: string;
    capacity?: number;
    notes?: string;
  }[];
}

export interface CreateThreadInput {
  kind: MessageThreadKind;
  replyPolicy?: MessageReplyPolicy;
  subject: string;
  body: string;
  recipientPersonIds?: number[];
  classId?: number | null;
  productionId?: number | null;
  studentPersonId?: number | null;
  audienceType?: "direct" | "class" | "production" | "all_families" | "staff_only";
  attachments?: PendingAttachmentInput[];
  signupSheet?: CreateSignupSheetInput | null;
  sendEmailNotification?: boolean;
  sendSmsNotification?: boolean;
}

function formatPersonName(p: {
  fullName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
}): string {
  const full = p.fullName?.trim();
  if (full) return full;
  const combined = `${p.firstName || ""} ${p.lastName || ""}`.trim();
  if (combined) return combined;
  return p.email?.trim() || "Member";
}

function summarizeStaffTitle(roles: string[]): string {
  const priority = [
    "Executive Director",
    "Education Coordinator",
    "Production Coordinator",
    "Admin",
    "Finance Manager",
    "Director",
    "Stage Manager",
    "Teacher",
    "Staff",
  ];
  for (const label of priority) {
    if (roles.some((r) => r.toLowerCase() === label.toLowerCase())) {
      return label;
    }
  }
  return roles[0] || "Staff";
}

async function resolvePersonByEmail(orgId: number, email: string) {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return null;
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.people)
    .where(
      and(
        eq(schema.people.organizationId, orgId),
        or(
          sql`lower(${schema.people.email}) = ${cleanEmail}`,
          sql`lower(${schema.people.secondaryEmail}) = ${cleanEmail}`
        )
      )
    );
  if (rows.length === 0) return null;

  // Prefer staff/parent records over student records when a family shares an email
  const scored = rows.map((row) => {
    const persona = classifyMessagingPersona(row.roles);
    let score = persona === "staff" ? 300 : persona === "parent" ? 200 : 100;
    if (row.email?.toLowerCase() === cleanEmail) score += 20;
    return { row, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0].row;
}

async function getLinkedChildrenForParent(orgId: number, parentId: number, familyId: number | null) {
  const db = getDb();
  const conditions = [
    eq(schema.people.parent1Id, parentId),
    eq(schema.people.parent2Id, parentId),
    eq(schema.people.parent3Id, parentId),
  ];
  if (familyId) {
    conditions.push(eq(schema.people.familyId, familyId));
  }

  const familyPeople = await db
    .select()
    .from(schema.people)
    .where(and(eq(schema.people.organizationId, orgId), or(...conditions)));

  return familyPeople.filter((p) => {
    if (p.id === parentId) return false;
    const isDirectChild =
      p.parent1Id === parentId || p.parent2Id === parentId || p.parent3Id === parentId;
    if (isDirectChild) return true;
    // In same family, include student-persona rows
    return classifyMessagingPersona(p.roles) === "student";
  });
}

async function resolveParentIdsForStudents(orgId: number, studentIds: number[]): Promise<number[]> {
  if (studentIds.length === 0) return [];
  const db = getDb();
  const students = await db
    .select()
    .from(schema.people)
    .where(
      and(eq(schema.people.organizationId, orgId), inArray(schema.people.id, studentIds))
    );

  const parentIds = new Set<number>();
  const familyIds = new Set<number>();
  const fallbackEmails = new Set<string>();

  for (const s of students) {
    if (s.parent1Id) parentIds.add(s.parent1Id);
    if (s.parent2Id) parentIds.add(s.parent2Id);
    if (s.parent3Id) parentIds.add(s.parent3Id);
    if (s.familyId) familyIds.add(s.familyId);
    if (s.familyEmail?.trim()) fallbackEmails.add(s.familyEmail.trim().toLowerCase());
  }

  if (familyIds.size > 0) {
    const familyMembers = await db
      .select()
      .from(schema.people)
      .where(
        and(
          eq(schema.people.organizationId, orgId),
          inArray(schema.people.familyId, Array.from(familyIds))
        )
      );
    for (const m of familyMembers) {
      const persona = classifyMessagingPersona(m.roles);
      if (persona === "parent" || persona === "staff") {
        parentIds.add(m.id);
      }
    }
  }

  if (fallbackEmails.size > 0) {
    const emailMatches = await db
      .select()
      .from(schema.people)
      .where(
        and(
          eq(schema.people.organizationId, orgId),
          inArray(sql`lower(${schema.people.email})`, Array.from(fallbackEmails))
        )
      );
    for (const m of emailMatches) {
      if (classifyMessagingPersona(m.roles) !== "student") {
        parentIds.add(m.id);
      }
    }
  }

  return Array.from(parentIds);
}

export async function getMessagingContextPg(
  tenantSlug: string,
  email: string
): Promise<MailboxContextDTO | null> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;

  const viewerRow = await resolvePersonByEmail(org.id, email);
  if (!viewerRow) return null;

  const db = getDb();
  const [linkedChildren, allOrgPeople, orgClasses, orgProductions] = await Promise.all([
    getLinkedChildrenForParent(org.id, viewerRow.id, viewerRow.familyId),
    db
      .select({
        id: schema.people.id,
        fullName: schema.people.fullName,
        firstName: schema.people.firstName,
        lastName: schema.people.lastName,
        email: schema.people.email,
        roles: schema.people.roles,
        parent1Id: schema.people.parent1Id,
      })
      .from(schema.people)
      .where(eq(schema.people.organizationId, org.id))
      .orderBy(asc(schema.people.lastName), asc(schema.people.firstName)),
    db
      .select({
        id: schema.classes.id,
        className: schema.classes.className,
        day: schema.classes.day,
        timeSlot: schema.classes.timeSlot,
        teacherId: schema.classes.teacherId,
        status: schema.classes.status,
      })
      .from(schema.classes)
      .where(eq(schema.classes.organizationId, org.id))
      .orderBy(asc(schema.classes.className)),
    db
      .select({
        id: schema.productions.id,
        title: schema.productions.title,
        status: schema.productions.status,
      })
      .from(schema.productions)
      .where(eq(schema.productions.organizationId, org.id))
      .orderBy(desc(schema.productions.id)),
  ]);

  const viewerPersona = classifyMessagingPersona(viewerRow.roles, {
    hasLinkedChildren: linkedChildren.length > 0,
  });

  const childIds = linkedChildren.map((c) => c.id);
  const childEnrollments =
    childIds.length > 0
      ? await db
          .select({
            studentId: schema.classEnrollments.studentId,
            classId: schema.classEnrollments.classId,
          })
          .from(schema.classEnrollments)
          .where(
            and(
              eq(schema.classEnrollments.organizationId, org.id),
              inArray(schema.classEnrollments.studentId, childIds)
            )
          )
      : [];

  const classIdsByChild = new Map<number, number[]>();
  for (const e of childEnrollments) {
    const arr = classIdsByChild.get(e.studentId) || [];
    arr.push(e.classId);
    classIdsByChild.set(e.studentId, arr);
  }

  const personById = new Map(allOrgPeople.map((p) => [p.id, p]));
  const teacherIds = new Set(
    orgClasses.map((c) => c.teacherId).filter((id): id is number => Boolean(id))
  );

  // Build parentIds set so adults linked as parents get classified as "parent" even if roles array is sparse
  const referencedParentIds = new Set<number>();
  for (const p of allOrgPeople) {
    if (p.parent1Id) referencedParentIds.add(p.parent1Id);
  }

  const coordinatorContacts: MailboxPersonSummary[] = [];
  const parentContacts: MailboxPersonSummary[] = [];

  for (const p of allOrgPeople) {
    const roles = Array.isArray(p.roles) ? p.roles : [];
    const persona =
      teacherIds.has(p.id)
        ? "staff"
        : classifyMessagingPersona(roles, {
            hasLinkedChildren: referencedParentIds.has(p.id),
          });

    const summary: MailboxPersonSummary = {
      id: p.id,
      name: formatPersonName(p),
      email: p.email,
      roles,
      persona,
      title:
        persona === "staff"
          ? teacherIds.has(p.id) && roles.length === 0
            ? "Class Teacher"
            : summarizeStaffTitle(roles)
          : "Parent / Guardian",
    };

    if (persona === "staff") {
      coordinatorContacts.push(summary);
    } else if (persona === "parent" && viewerPersona === "staff") {
      parentContacts.push(summary);
    }
  }

  const classesList: MailboxClassOption[] = orgClasses.map((c) => {
    const teacher = c.teacherId ? personById.get(c.teacherId) : null;
    return {
      id: c.id,
      name: c.className,
      schedule: [c.day, c.timeSlot].filter(Boolean).join(" • ") || "Schedule TBD",
      teacherId: c.teacherId,
      teacherName: teacher ? formatPersonName(teacher) : null,
    };
  });

  return {
    orgId: org.id,
    orgName: org.name,
    orgSlug: org.slug,
    viewer: {
      id: viewerRow.id,
      name: formatPersonName(viewerRow),
      email: viewerRow.email,
      roles: Array.isArray(viewerRow.roles) ? viewerRow.roles : [],
      persona: viewerPersona,
      title:
        viewerPersona === "staff"
          ? summarizeStaffTitle(Array.isArray(viewerRow.roles) ? viewerRow.roles : [])
          : viewerPersona === "parent"
            ? "Parent / Guardian"
            : "Student",
    },
    children: linkedChildren.map((c) => ({
      id: c.id,
      name: formatPersonName(c),
      classIds: classIdsByChild.get(c.id) || [],
    })),
    coordinatorContacts,
    parentContacts,
    classes: classesList,
    productions: orgProductions.map((p) => ({
      id: p.id,
      title: p.title,
      status: p.status,
    })),
  };
}

export async function listThreadsForUserPg(
  tenantSlug: string,
  email: string
): Promise<{
  context: MailboxContextDTO;
  threads: MailboxThreadSummaryDTO[];
  unreadCount: number;
} | null> {
  const context = await getMessagingContextPg(tenantSlug, email);
  if (!context) return null;

  const db = getDb();
  const viewerId = context.viewer.id;
  const isStaff = context.viewer.persona === "staff";
  const isStudent = context.viewer.persona === "student";

  // 1. Find threads where viewer is an explicit participant
  const participations = await db
    .select()
    .from(schema.messageThreadParticipants)
    .where(
      and(
        eq(schema.messageThreadParticipants.organizationId, context.orgId),
        eq(schema.messageThreadParticipants.personId, viewerId)
      )
    );

  const participationByThread = new Map(participations.map((p) => [p.threadId, p]));
  const threadIds = new Set<number>(participations.map((p) => p.threadId));

  // 2. For student accounts (read-only bulletins), show class & production announcements for their enrolled classes/shows
  if (isStudent) {
    const [studentEnrollments, studentAssignments] = await Promise.all([
      db
        .select({ classId: schema.classEnrollments.classId })
        .from(schema.classEnrollments)
        .where(
          and(
            eq(schema.classEnrollments.organizationId, context.orgId),
            eq(schema.classEnrollments.studentId, viewerId)
          )
        ),
      db
        .select({ productionId: schema.assignments.productionId })
        .from(schema.assignments)
        .where(
          and(
            eq(schema.assignments.organizationId, context.orgId),
            eq(schema.assignments.personId, viewerId)
          )
        ),
    ]);

    const enrolledClassIds = studentEnrollments.map((e) => e.classId);
    const castProdIds = studentAssignments
      .map((a) => a.productionId)
      .filter((id): id is number => Boolean(id));

    const bulletinConditions = [eq(schema.messageThreads.kind, "org_announcement")];
    if (enrolledClassIds.length > 0) {
      bulletinConditions.push(
        and(
          eq(schema.messageThreads.kind, "class_announcement"),
          inArray(schema.messageThreads.classId, enrolledClassIds)
        )!
      );
    }
    if (castProdIds.length > 0) {
      bulletinConditions.push(
        and(
          eq(schema.messageThreads.kind, "production_announcement"),
          inArray(schema.messageThreads.productionId, castProdIds)
        )!
      );
    }

    const bulletins = await db
      .select({ id: schema.messageThreads.id })
      .from(schema.messageThreads)
      .where(
        and(
          eq(schema.messageThreads.organizationId, context.orgId),
          or(...bulletinConditions)
        )
      );
    for (const b of bulletins) threadIds.add(b.id);
  }

  // 3. Admins / Executive Directors / Education Coordinators also see org-wide announcements & signup sheets
  const hasOversight =
    isStaff &&
    context.viewer.roles.some((r) =>
      ["admin", "executive director", "education coordinator", "production coordinator"].includes(
        r.toLowerCase()
      )
    );

  if (hasOversight) {
    const orgAnnouncements = await db
      .select({ id: schema.messageThreads.id })
      .from(schema.messageThreads)
      .where(
        and(
          eq(schema.messageThreads.organizationId, context.orgId),
          inArray(schema.messageThreads.kind, [
            "class_announcement",
            "production_announcement",
            "org_announcement",
            "signup_sheet",
          ])
        )
      )
      .orderBy(desc(schema.messageThreads.lastMessageAt))
      .limit(100);
    for (const row of orgAnnouncements) threadIds.add(row.id);
  }

  const allThreadIds = Array.from(threadIds);
  if (allThreadIds.length === 0) {
    return { context, threads: [], unreadCount: 0 };
  }

  const [
    threadRows,
    allParticipants,
    attachmentCounts,
    sheets,
    slots,
    claims,
  ] = await Promise.all([
    db
      .select()
      .from(schema.messageThreads)
      .where(
        and(
          eq(schema.messageThreads.organizationId, context.orgId),
          inArray(schema.messageThreads.id, allThreadIds)
        )
      )
      .orderBy(
        desc(schema.messageThreads.isPinned),
        desc(schema.messageThreads.lastMessageAt)
      ),
    db
      .select({
        threadId: schema.messageThreadParticipants.threadId,
        personId: schema.messageThreadParticipants.personId,
        participantRole: schema.messageThreadParticipants.participantRole,
        fullName: schema.people.fullName,
        firstName: schema.people.firstName,
        lastName: schema.people.lastName,
        email: schema.people.email,
      })
      .from(schema.messageThreadParticipants)
      .innerJoin(
        schema.people,
        eq(schema.messageThreadParticipants.personId, schema.people.id)
      )
      .where(inArray(schema.messageThreadParticipants.threadId, allThreadIds)),
    db
      .select({
        threadId: schema.messageAttachments.threadId,
        count: sql<number>`count(*)::int`,
      })
      .from(schema.messageAttachments)
      .where(inArray(schema.messageAttachments.threadId, allThreadIds))
      .groupBy(schema.messageAttachments.threadId),
    db
      .select()
      .from(schema.messageSignupSheets)
      .where(inArray(schema.messageSignupSheets.threadId, allThreadIds)),
    db
      .select({
        id: schema.messageSignupSlots.id,
        sheetId: schema.messageSignupSlots.sheetId,
        capacity: schema.messageSignupSlots.capacity,
      })
      .from(schema.messageSignupSlots)
      .where(eq(schema.messageSignupSlots.organizationId, context.orgId)),
    db
      .select({
        slotId: schema.messageSignupClaims.slotId,
      })
      .from(schema.messageSignupClaims)
      .where(eq(schema.messageSignupClaims.organizationId, context.orgId)),
  ]);

  const classMap = new Map(context.classes.map((c) => [c.id, c.name]));
  const prodMap = new Map(context.productions.map((p) => [p.id, p.title]));

  // Look up student names + creator names referenced by threads
  const referencedPeopleIds = new Set<number>();
  for (const t of threadRows) {
    if (t.studentPersonId) referencedPeopleIds.add(t.studentPersonId);
    if (t.createdByPersonId) referencedPeopleIds.add(t.createdByPersonId);
  }
  const refPeople =
    referencedPeopleIds.size > 0
      ? await db
          .select({
            id: schema.people.id,
            fullName: schema.people.fullName,
            firstName: schema.people.firstName,
            lastName: schema.people.lastName,
            email: schema.people.email,
          })
          .from(schema.people)
          .where(inArray(schema.people.id, Array.from(referencedPeopleIds)))
      : [];
  const refPersonName = new Map(refPeople.map((p) => [p.id, formatPersonName(p)]));

  const participantsByThread = new Map<number, typeof allParticipants>();
  for (const p of allParticipants) {
    const arr = participantsByThread.get(p.threadId) || [];
    arr.push(p);
    participantsByThread.set(p.threadId, arr);
  }

  const attachCountByThread = new Map(attachmentCounts.map((a) => [a.threadId, a.count]));

  const claimsCountBySlot = new Map<number, number>();
  for (const c of claims) {
    claimsCountBySlot.set(c.slotId, (claimsCountBySlot.get(c.slotId) || 0) + 1);
  }
  const slotsBySheet = new Map<number, { capacity: number; filled: number }>();
  for (const s of slots) {
    const prev = slotsBySheet.get(s.sheetId) || { capacity: 0, filled: 0 };
    prev.capacity += Math.max(1, s.capacity);
    prev.filled += claimsCountBySlot.get(s.id) || 0;
    slotsBySheet.set(s.sheetId, prev);
  }

  const signupSummaryByThread = new Map<
    number,
    { hasSheet: boolean; filled: number; capacity: number }
  >();
  for (const sh of sheets) {
    const stats = slotsBySheet.get(sh.id) || { capacity: 0, filled: 0 };
    const prev = signupSummaryByThread.get(sh.threadId) || {
      hasSheet: true,
      filled: 0,
      capacity: 0,
    };
    prev.hasSheet = true;
    prev.filled += stats.filled;
    prev.capacity += stats.capacity;
    signupSummaryByThread.set(sh.threadId, prev);
  }

  let unreadCount = 0;
  const summaries: MailboxThreadSummaryDTO[] = threadRows.map((t) => {
    const part = participationByThread.get(t.id);
    const isArchived = Boolean(part?.isArchived || t.isArchived);
    const isUnread =
      !isArchived &&
      (!part?.lastReadAt ||
        new Date(t.lastMessageAt).getTime() > new Date(part.lastReadAt).getTime());
    if (isUnread) unreadCount += 1;

    const tParts = participantsByThread.get(t.id) || [];
    const others = tParts.filter((p) => p.personId !== viewerId);

    let counterpartyLabel = "Coordinator";
    if (t.kind === "direct") {
      counterpartyLabel =
        others.length > 0
          ? others.map((o) => formatPersonName(o)).slice(0, 2).join(", ") +
            (others.length > 2 ? ` +${others.length - 2}` : "")
          : refPersonName.get(t.createdByPersonId || 0) || "Direct Message";
    } else if (t.kind === "class_announcement") {
      counterpartyLabel = t.classId ? classMap.get(t.classId) || "Class Bulletin" : "Class Bulletin";
    } else if (t.kind === "production_announcement") {
      counterpartyLabel = t.productionId
        ? prodMap.get(t.productionId) || "Production Cast"
        : "Production Cast";
    } else if (t.kind === "signup_sheet") {
      counterpartyLabel = t.classId
        ? `${classMap.get(t.classId) || "Class"} Signup`
        : t.productionId
          ? `${prodMap.get(t.productionId) || "Show"} Signup`
          : "Volunteer Signup Sheet";
    } else {
      counterpartyLabel = `${context.orgName} Announcement`;
    }

    const signupStats = signupSummaryByThread.get(t.id);

    return {
      id: t.id,
      kind: t.kind,
      replyPolicy: t.replyPolicy,
      subject: t.subject,
      classId: t.classId,
      className: t.classId ? classMap.get(t.classId) || null : null,
      productionId: t.productionId,
      productionTitle: t.productionId ? prodMap.get(t.productionId) || null : null,
      studentPersonId: t.studentPersonId,
      studentName: t.studentPersonId ? refPersonName.get(t.studentPersonId) || null : null,
      isPinned: t.isPinned,
      isArchived,
      isUnread,
      lastMessageAt: t.lastMessageAt.toISOString(),
      lastMessagePreview: t.lastMessagePreview || "",
      createdByName: refPersonName.get(t.createdByPersonId || 0) || "Staff",
      participantCount: tParts.length,
      attachmentCount: attachCountByThread.get(t.id) || 0,
      hasSignupSheet: Boolean(signupStats?.hasSheet),
      signupFilledCount: signupStats?.filled || 0,
      signupTotalCapacity: signupStats?.capacity || 0,
      counterpartyLabel,
    };
  });

  return { context, threads: summaries, unreadCount };
}

export async function getThreadDetailPg(
  tenantSlug: string,
  email: string,
  threadId: number
): Promise<MailboxThreadDetailDTO | null> {
  const listResult = await listThreadsForUserPg(tenantSlug, email);
  if (!listResult) return null;

  const summary = listResult.threads.find((t) => t.id === threadId);
  if (!summary) return null;

  const { context } = listResult;
  const db = getDb();
  const viewerId = context.viewer.id;
  const viewerIsStaff = context.viewer.persona === "staff";

  // Mark read if participant exists
  await db
    .update(schema.messageThreadParticipants)
    .set({ lastReadAt: new Date() })
    .where(
      and(
        eq(schema.messageThreadParticipants.organizationId, context.orgId),
        eq(schema.messageThreadParticipants.threadId, threadId),
        eq(schema.messageThreadParticipants.personId, viewerId)
      )
    );

  const [partRows, messageRows, attachmentRows, sheetRows] = await Promise.all([
    db
      .select({
        personId: schema.messageThreadParticipants.personId,
        participantRole: schema.messageThreadParticipants.participantRole,
        fullName: schema.people.fullName,
        firstName: schema.people.firstName,
        lastName: schema.people.lastName,
        email: schema.people.email,
        roles: schema.people.roles,
      })
      .from(schema.messageThreadParticipants)
      .innerJoin(
        schema.people,
        eq(schema.messageThreadParticipants.personId, schema.people.id)
      )
      .where(eq(schema.messageThreadParticipants.threadId, threadId)),
    db
      .select()
      .from(schema.messages)
      .where(
        and(
          eq(schema.messages.organizationId, context.orgId),
          eq(schema.messages.threadId, threadId)
        )
      )
      .orderBy(asc(schema.messages.createdAt)),
    db
      .select()
      .from(schema.messageAttachments)
      .where(
        and(
          eq(schema.messageAttachments.organizationId, context.orgId),
          eq(schema.messageAttachments.threadId, threadId)
        )
      )
      .orderBy(asc(schema.messageAttachments.createdAt)),
    db
      .select()
      .from(schema.messageSignupSheets)
      .where(
        and(
          eq(schema.messageSignupSheets.organizationId, context.orgId),
          eq(schema.messageSignupSheets.threadId, threadId)
        )
      )
      .orderBy(asc(schema.messageSignupSheets.createdAt)),
  ]);

  const sheetIds = sheetRows.map((s) => s.id);
  const slotRows =
    sheetIds.length > 0
      ? await db
          .select()
          .from(schema.messageSignupSlots)
          .where(inArray(schema.messageSignupSlots.sheetId, sheetIds))
          .orderBy(asc(schema.messageSignupSlots.sortOrder), asc(schema.messageSignupSlots.id))
      : [];

  const slotIds = slotRows.map((s) => s.id);
  const claimRows =
    slotIds.length > 0
      ? await db
          .select()
          .from(schema.messageSignupClaims)
          .where(inArray(schema.messageSignupClaims.slotId, slotIds))
          .orderBy(asc(schema.messageSignupClaims.createdAt))
      : [];

  // Resolve all people referenced in messages & claims
  const peopleIds = new Set<number>();
  for (const m of messageRows) {
    if (m.senderPersonId) peopleIds.add(m.senderPersonId);
    if (m.visibleToPersonId) peopleIds.add(m.visibleToPersonId);
  }
  for (const c of claimRows) {
    peopleIds.add(c.personId);
    if (c.studentPersonId) peopleIds.add(c.studentPersonId);
  }

  const refPeopleRows =
    peopleIds.size > 0
      ? await db
          .select({
            id: schema.people.id,
            fullName: schema.people.fullName,
            firstName: schema.people.firstName,
            lastName: schema.people.lastName,
            email: schema.people.email,
            roles: schema.people.roles,
          })
          .from(schema.people)
          .where(inArray(schema.people.id, Array.from(peopleIds)))
      : [];
  const personMap = new Map(refPeopleRows.map((p) => [p.id, p]));

  const attachmentsByMessage = new Map<number, MailboxAttachmentDTO[]>();
  for (const a of attachmentRows) {
    const arr = attachmentsByMessage.get(a.messageId) || [];
    arr.push({
      id: a.id,
      messageId: a.messageId,
      fileName: a.fileName,
      contentType: a.contentType,
      sizeBytes: a.sizeBytes,
      createdAt: a.createdAt.toISOString(),
    });
    attachmentsByMessage.set(a.messageId, arr);
  }

  // Filter private replies using Procare visibility rules
  const visibleMessages: MailboxMessageDTO[] = messageRows
    .filter((m) =>
      isMessageVisibleToViewer({
        isPrivateReply: m.isPrivateReply,
        visibleToPersonId: m.visibleToPersonId,
        senderPersonId: m.senderPersonId,
        viewerPersonId: viewerId,
        viewerIsStaff,
      })
    )
    .map((m) => {
      const sender = m.senderPersonId ? personMap.get(m.senderPersonId) : null;
      const senderRoles = sender && Array.isArray(sender.roles) ? sender.roles : [];
      const visibleTo = m.visibleToPersonId ? personMap.get(m.visibleToPersonId) : null;
      return {
        id: m.id,
        threadId: m.threadId,
        senderPersonId: m.senderPersonId,
        senderName: sender ? formatPersonName(sender) : "Staff Coordinator",
        senderPersona: sender ? classifyMessagingPersona(senderRoles) : "staff",
        senderRoles,
        body: m.body,
        isPrivateReply: m.isPrivateReply,
        visibleToPersonId: m.visibleToPersonId,
        visibleToPersonName: visibleTo ? formatPersonName(visibleTo) : null,
        attachments: attachmentsByMessage.get(m.id) || [],
        createdAt: m.createdAt.toISOString(),
      };
    });

  // Build signup sheets
  const claimsBySlot = new Map<number, MailboxSignupClaimDTO[]>();
  for (const c of claimRows) {
    const p = personMap.get(c.personId);
    const st = c.studentPersonId ? personMap.get(c.studentPersonId) : null;
    const arr = claimsBySlot.get(c.slotId) || [];
    arr.push({
      id: c.id,
      slotId: c.slotId,
      personId: c.personId,
      personName: p ? formatPersonName(p) : "Family",
      studentPersonId: c.studentPersonId,
      studentName: st ? formatPersonName(st) : null,
      note: c.note,
      createdAt: c.createdAt.toISOString(),
    });
    claimsBySlot.set(c.slotId, arr);
  }

  const slotsBySheet = new Map<number, MailboxSignupSlotDTO[]>();
  for (const sl of slotRows) {
    const slotClaims = claimsBySlot.get(sl.id) || [];
    const arr = slotsBySheet.get(sl.sheetId) || [];
    arr.push({
      id: sl.id,
      label: sl.label,
      slotDate: sl.slotDate,
      slotTime: sl.slotTime,
      capacity: sl.capacity,
      notes: sl.notes,
      claims: slotClaims,
      claimedByViewer: slotClaims.some((c) => c.personId === viewerId),
    });
    slotsBySheet.set(sl.sheetId, arr);
  }

  const nowMs = Date.now();
  const signupSheets: MailboxSignupSheetDTO[] = sheetRows.map((sh) => ({
    id: sh.id,
    title: sh.title,
    description: sh.description,
    allowMultipleSlotsPerFamily: sh.allowMultipleSlotsPerFamily,
    closesAt: sh.closesAt ? sh.closesAt.toISOString() : null,
    isClosed: Boolean(sh.closesAt && sh.closesAt.getTime() < nowMs),
    slots: slotsBySheet.get(sh.id) || [],
  }));

  // For parent privacy on broadcast threads, only expose staff/coordinators + self in participant list
  const visibleParticipants: MailboxPersonSummary[] = partRows
    .filter((p) => {
      if (viewerIsStaff) return true;
      if (p.personId === viewerId) return true;
      return p.participantRole === "coordinator" || p.participantRole === "staff";
    })
    .map((p) => {
      const roles = Array.isArray(p.roles) ? p.roles : [];
      const persona =
        p.participantRole === "coordinator" || p.participantRole === "staff"
          ? "staff"
          : "parent";
      return {
        id: p.personId,
        name: formatPersonName(p),
        email: viewerIsStaff ? p.email : null,
        roles,
        persona,
        title: persona === "staff" ? summarizeStaffTitle(roles) : "Parent / Guardian",
      };
    });

  const replyEval = evaluateReplyPolicy({
    senderPersona: context.viewer.persona,
    replyPolicy: summary.replyPolicy,
    threadKind: summary.kind,
  });

  return {
    thread: { ...summary, isUnread: false },
    participants: visibleParticipants,
    messages: visibleMessages,
    signupSheets,
    canReply: replyEval.ok,
    replyWillBePrivate: replyEval.ok ? replyEval.isPrivateReply : false,
    replyDisabledReason: replyEval.ok ? null : replyEval.error,
  };
}

export async function createThreadPg(
  tenantSlug: string,
  email: string,
  input: CreateThreadInput
): Promise<
  | {
      ok: true;
      threadId: number;
      recipientEmails: string[];
      recipientSmsCandidates: Array<{ phoneE164: string | null; smsOptIn: boolean }>;
      orgName: string;
      senderName: string;
    }
  | { ok: false; error: string }
> {
  const context = await getMessagingContextPg(tenantSlug, email);
  if (!context) return { ok: false, error: "Could not resolve your organization profile." };

  const subject = input.subject.trim();
  const body = input.body.trim();
  if (!subject) return { ok: false, error: "Subject is required." };
  if (!body) return { ok: false, error: "Message body is required." };

  const db = getDb();
  const viewerId = context.viewer.id;
  const senderPersona = context.viewer.persona;

  // Determine target recipient IDs based on kind/audience
  const recipientIds = new Set<number>();

  if (input.kind === "direct") {
    for (const id of input.recipientPersonIds || []) {
      if (Number.isInteger(id) && id > 0 && id !== viewerId) {
        recipientIds.add(id);
      }
    }
  } else if (input.audienceType === "class" && input.classId) {
    const enrollments = await db
      .select({ studentId: schema.classEnrollments.studentId })
      .from(schema.classEnrollments)
      .where(
        and(
          eq(schema.classEnrollments.organizationId, context.orgId),
          eq(schema.classEnrollments.classId, input.classId)
        )
      );
    const parentIds = await resolveParentIdsForStudents(
      context.orgId,
      enrollments.map((e) => e.studentId)
    );
    for (const pid of parentIds) recipientIds.add(pid);

    // Include class teacher if assigned
    const cls = context.classes.find((c) => c.id === input.classId);
    if (cls?.teacherId) recipientIds.add(cls.teacherId);
  } else if (input.audienceType === "production" && input.productionId) {
    const castRows = await db
      .select({ personId: schema.assignments.personId })
      .from(schema.assignments)
      .where(
        and(
          eq(schema.assignments.organizationId, context.orgId),
          eq(schema.assignments.productionId, input.productionId)
        )
      );
    const studentIds = castRows
      .map((r) => r.personId)
      .filter((id): id is number => Boolean(id));
    const parentIds = await resolveParentIdsForStudents(context.orgId, studentIds);
    for (const pid of parentIds) recipientIds.add(pid);
  } else if (input.audienceType === "staff_only") {
    for (const s of context.coordinatorContacts) recipientIds.add(s.id);
  } else if (input.audienceType === "all_families") {
    for (const p of context.parentContacts) recipientIds.add(p.id);
  } else {
    for (const id of input.recipientPersonIds || []) {
      if (Number.isInteger(id) && id > 0 && id !== viewerId) {
        recipientIds.add(id);
      }
    }
  }

  // Validate recipient personas against Procare policy
  const coordinatorIdSet = new Set(context.coordinatorContacts.map((c) => c.id));
  const parentIdSet = new Set(context.parentContacts.map((p) => p.id));

  const recipientPersonas: MessagingPersona[] = Array.from(recipientIds).map((id) => {
    if (coordinatorIdSet.has(id)) return "staff";
    if (parentIdSet.has(id)) return "parent";
    return "student";
  });

  const policyCheck = validateThreadCreationPolicy({
    senderPersona,
    kind: input.kind,
    recipientPersonas,
  });
  if (!policyCheck.ok) {
    return policyCheck;
  }

  const effectiveReplyPolicy: MessageReplyPolicy =
    input.kind === "direct"
      ? "open_two_way"
      : input.replyPolicy || "private_replies_only";

  const now = new Date();
  const [thread] = await db
    .insert(schema.messageThreads)
    .values({
      organizationId: context.orgId,
      kind: input.kind,
      replyPolicy: effectiveReplyPolicy,
      subject,
      classId: input.classId || null,
      productionId: input.productionId || null,
      studentPersonId: input.studentPersonId || null,
      createdByPersonId: viewerId,
      lastMessageAt: now,
      lastMessagePreview: buildMessagePreview(body),
    })
    .returning();

  // Add sender + all recipients as participants
  const participantValues: {
    organizationId: number;
    threadId: number;
    personId: number;
    participantRole: MessageParticipantRole;
    lastReadAt: Date | null;
  }[] = [
    {
      organizationId: context.orgId,
      threadId: thread.id,
      personId: viewerId,
      participantRole: senderPersona === "staff" ? "coordinator" : "parent",
      lastReadAt: now,
    },
  ];

  for (const rid of recipientIds) {
    if (rid === viewerId) continue;
    participantValues.push({
      organizationId: context.orgId,
      threadId: thread.id,
      personId: rid,
      participantRole: coordinatorIdSet.has(rid) ? "coordinator" : "parent",
      lastReadAt: null,
    });
  }

  await db
    .insert(schema.messageThreadParticipants)
    .values(participantValues)
    .onConflictDoNothing();

  // Insert opening message
  const [message] = await db
    .insert(schema.messages)
    .values({
      organizationId: context.orgId,
      threadId: thread.id,
      senderPersonId: viewerId,
      body,
      isPrivateReply: false,
      visibleToPersonId: null,
    })
    .returning();

  // Attach secure attachments if provided
  if (input.attachments && input.attachments.length > 0) {
    await db.insert(schema.messageAttachments).values(
      input.attachments.map((att) => ({
        organizationId: context.orgId,
        threadId: thread.id,
        messageId: message.id,
        uploadedByPersonId: viewerId,
        objectKey: att.objectKey,
        fileName: att.fileName,
        contentType: att.contentType,
        sizeBytes: att.sizeBytes,
      }))
    );
  }

  // Create embedded signup sheet if provided (staff only)
  if (
    senderPersona === "staff" &&
    input.signupSheet &&
    input.signupSheet.title.trim() &&
    input.signupSheet.slots.length > 0
  ) {
    const validSlots = input.signupSheet.slots.filter((s) => s.label.trim());
    if (validSlots.length > 0) {
      const closesAtDate = input.signupSheet.closesAt
        ? new Date(input.signupSheet.closesAt)
        : null;
      const [sheet] = await db
        .insert(schema.messageSignupSheets)
        .values({
          organizationId: context.orgId,
          threadId: thread.id,
          messageId: message.id,
          title: input.signupSheet.title.trim(),
          description: input.signupSheet.description?.trim() || null,
          allowMultipleSlotsPerFamily:
            input.signupSheet.allowMultipleSlotsPerFamily ?? true,
          closesAt:
            closesAtDate && !Number.isNaN(closesAtDate.getTime()) ? closesAtDate : null,
          createdByPersonId: viewerId,
        })
        .returning();

      await db.insert(schema.messageSignupSlots).values(
        validSlots.map((slot, idx) => ({
          organizationId: context.orgId,
          sheetId: sheet.id,
          label: slot.label.trim(),
          slotDate: slot.slotDate?.trim() || null,
          slotTime: slot.slotTime?.trim() || null,
          capacity: Math.max(1, Number(slot.capacity) || 1),
          notes: slot.notes?.trim() || null,
          sortOrder: idx,
        }))
      );
    }
  }

  // Collect recipient emails / SMS candidates for optional notifications
  let recipientEmails: string[] = [];
  let recipientSmsCandidates: Array<{ phoneE164: string | null; smsOptIn: boolean }> = [];
  if ((input.sendEmailNotification || input.sendSmsNotification) && recipientIds.size > 0) {
    const recRows = await db
      .select({
        email: schema.people.email,
        phoneE164: schema.people.phoneE164,
        phone: schema.people.phone,
        smsOptIn: schema.people.smsOptIn,
      })
      .from(schema.people)
      .where(
        and(
          eq(schema.people.organizationId, context.orgId),
          inArray(schema.people.id, Array.from(recipientIds))
        )
      );
    if (input.sendEmailNotification) {
      recipientEmails = Array.from(
        new Set(
          recRows
            .map((r) => r.email?.trim().toLowerCase())
            .filter((e): e is string => Boolean(e && e.includes("@")))
        )
      );
    }
    if (input.sendSmsNotification) {
      recipientSmsCandidates = recRows.map((r) => ({
        phoneE164: r.phoneE164 || r.phone || null,
        smsOptIn: Boolean(r.smsOptIn),
      }));
    }
  }

  try {
    await notifyNewMailboxMessage({
      organizationId: context.orgId,
      threadId: thread.id,
      messageId: message.id,
    });
  } catch {
    // A push failure must not change a successful thread write.
  }

  return {
    ok: true,
    threadId: thread.id,
    recipientEmails,
    recipientSmsCandidates,
    orgName: context.orgName,
    senderName: context.viewer.name,
  };
}

export async function postReplyPg(
  tenantSlug: string,
  email: string,
  input: {
    threadId: number;
    body: string;
    targetParentPersonId?: number | null;
    attachments?: PendingAttachmentInput[];
  }
): Promise<{ ok: true; messageId: number } | { ok: false; error: string }> {
  const detail = await getThreadDetailPg(tenantSlug, email, input.threadId);
  if (!detail) return { ok: false, error: "Conversation not found or access denied." };

  const context = await getMessagingContextPg(tenantSlug, email);
  if (!context) return { ok: false, error: "Profile not found." };

  const body = input.body.trim();
  if (!body && (!input.attachments || input.attachments.length === 0)) {
    return { ok: false, error: "Enter a message or attach a file." };
  }

  const replyCheck = evaluateReplyPolicy({
    senderPersona: context.viewer.persona,
    replyPolicy: detail.thread.replyPolicy,
    threadKind: detail.thread.kind,
  });
  if (!replyCheck.ok) return replyCheck;

  const isStaffReplyToPrivateParent =
    context.viewer.persona === "staff" &&
    Boolean(input.targetParentPersonId) &&
    detail.thread.kind !== "direct";

  const isPrivateReply = replyCheck.isPrivateReply || isStaffReplyToPrivateParent;
  const visibleToPersonId = replyCheck.isPrivateReply
    ? context.viewer.id
    : isStaffReplyToPrivateParent
      ? input.targetParentPersonId || null
      : null;

  const db = getDb();
  const now = new Date();

  const [msg] = await db
    .insert(schema.messages)
    .values({
      organizationId: context.orgId,
      threadId: input.threadId,
      senderPersonId: context.viewer.id,
      body: body || "Shared a secure attachment.",
      isPrivateReply,
      visibleToPersonId,
    })
    .returning();

  if (input.attachments && input.attachments.length > 0) {
    await db.insert(schema.messageAttachments).values(
      input.attachments.map((att) => ({
        organizationId: context.orgId,
        threadId: input.threadId,
        messageId: msg.id,
        uploadedByPersonId: context.viewer.id,
        objectKey: att.objectKey,
        fileName: att.fileName,
        contentType: att.contentType,
        sizeBytes: att.sizeBytes,
      }))
    );
  }

  // Ensure sender is a participant with updated lastReadAt
  await db
    .insert(schema.messageThreadParticipants)
    .values({
      organizationId: context.orgId,
      threadId: input.threadId,
      personId: context.viewer.id,
      participantRole: context.viewer.persona === "staff" ? "coordinator" : "parent",
      lastReadAt: now,
    })
    .onConflictDoUpdate({
      target: [
        schema.messageThreadParticipants.threadId,
        schema.messageThreadParticipants.personId,
      ],
      set: { lastReadAt: now, isArchived: false },
    });

  await db
    .update(schema.messageThreads)
    .set({
      lastMessageAt: now,
      lastMessagePreview: isPrivateReply
        ? "Private reply with coordinator"
        : buildMessagePreview(body || "Shared a secure attachment."),
      updatedAt: now,
    })
    .where(eq(schema.messageThreads.id, input.threadId));

  try {
    await notifyNewMailboxMessage({
      organizationId: context.orgId,
      threadId: input.threadId,
      messageId: msg.id,
    });
  } catch {
    // A push failure must not change a successful reply write.
  }

  return { ok: true, messageId: msg.id };
}

export async function claimSignupSlotPg(
  tenantSlug: string,
  email: string,
  slotId: number,
  options?: { note?: string; studentPersonId?: number | null }
): Promise<{ ok: true } | { ok: false; error: string }> {
  const context = await getMessagingContextPg(tenantSlug, email);
  if (!context) return { ok: false, error: "Profile not found." };

  const db = getDb();
  const [slot] = await db
    .select()
    .from(schema.messageSignupSlots)
    .where(
      and(
        eq(schema.messageSignupSlots.organizationId, context.orgId),
        eq(schema.messageSignupSlots.id, slotId)
      )
    )
    .limit(1);
  if (!slot) return { ok: false, error: "Signup slot not found." };

  const [sheet] = await db
    .select()
    .from(schema.messageSignupSheets)
    .where(eq(schema.messageSignupSheets.id, slot.sheetId))
    .limit(1);
  if (!sheet) return { ok: false, error: "Signup sheet not found." };

  const existingClaims = await db
    .select()
    .from(schema.messageSignupClaims)
    .where(eq(schema.messageSignupClaims.slotId, slotId));

  const validation = validateSignupClaim({
    persona: context.viewer.persona,
    currentClaimsCount: existingClaims.length,
    capacity: slot.capacity,
    alreadyClaimed: existingClaims.some((c) => c.personId === context.viewer.id),
    closesAt: sheet.closesAt,
  });
  if (!validation.ok) return validation;

  if (!sheet.allowMultipleSlotsPerFamily) {
    const sheetSlots = await db
      .select({ id: schema.messageSignupSlots.id })
      .from(schema.messageSignupSlots)
      .where(eq(schema.messageSignupSlots.sheetId, sheet.id));
    const sheetSlotIds = sheetSlots.map((s) => s.id);
    if (sheetSlotIds.length > 0) {
      const priorClaim = await db
        .select({ id: schema.messageSignupClaims.id })
        .from(schema.messageSignupClaims)
        .where(
          and(
            inArray(schema.messageSignupClaims.slotId, sheetSlotIds),
            eq(schema.messageSignupClaims.personId, context.viewer.id)
          )
        )
        .limit(1);
      if (priorClaim.length > 0) {
        return {
          ok: false,
          error: "This signup sheet allows one spot per family. Release your current spot first to switch.",
        };
      }
    }
  }

  await db.insert(schema.messageSignupClaims).values({
    organizationId: context.orgId,
    slotId,
    personId: context.viewer.id,
    studentPersonId: options?.studentPersonId || null,
    note: options?.note?.trim() || null,
  });

  return { ok: true };
}

export async function unclaimSignupSlotPg(
  tenantSlug: string,
  email: string,
  slotId: number
): Promise<{ ok: true } | { ok: false; error: string }> {
  const context = await getMessagingContextPg(tenantSlug, email);
  if (!context) return { ok: false, error: "Profile not found." };

  const db = getDb();
  await db
    .delete(schema.messageSignupClaims)
    .where(
      and(
        eq(schema.messageSignupClaims.organizationId, context.orgId),
        eq(schema.messageSignupClaims.slotId, slotId),
        eq(schema.messageSignupClaims.personId, context.viewer.id)
      )
    );

  return { ok: true };
}

export async function toggleThreadArchivePg(
  tenantSlug: string,
  email: string,
  threadId: number,
  archived: boolean
) {
  const context = await getMessagingContextPg(tenantSlug, email);
  if (!context) return { ok: false as const, error: "Profile not found." };

  const db = getDb();
  await db
    .insert(schema.messageThreadParticipants)
    .values({
      organizationId: context.orgId,
      threadId,
      personId: context.viewer.id,
      participantRole: context.viewer.persona === "staff" ? "coordinator" : "parent",
      isArchived: archived,
      lastReadAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [
        schema.messageThreadParticipants.threadId,
        schema.messageThreadParticipants.personId,
      ],
      set: { isArchived: archived },
    });

  return { ok: true as const };
}

export async function toggleThreadPinPg(
  tenantSlug: string,
  email: string,
  threadId: number,
  pinned: boolean
) {
  const context = await getMessagingContextPg(tenantSlug, email);
  if (!context) return { ok: false as const, error: "Profile not found." };
  if (context.viewer.persona !== "staff") {
    return { ok: false as const, error: "Only staff coordinators can pin announcements." };
  }

  const db = getDb();
  await db
    .update(schema.messageThreads)
    .set({ isPinned: pinned, updatedAt: new Date() })
    .where(
      and(
        eq(schema.messageThreads.organizationId, context.orgId),
        eq(schema.messageThreads.id, threadId)
      )
    );
  return { ok: true as const };
}

export async function getUnreadMailboxCountPg(
  tenantSlug: string,
  email: string
): Promise<number> {
  try {
    const org = await getOrganizationBySlugPg(tenantSlug);
    if (!org) return 0;
    const viewer = await resolvePersonByEmail(org.id, email);
    if (!viewer) return 0;

    const db = getDb();
    const rows = await db
      .select({
        lastReadAt: schema.messageThreadParticipants.lastReadAt,
        isArchived: schema.messageThreadParticipants.isArchived,
        lastMessageAt: schema.messageThreads.lastMessageAt,
        threadArchived: schema.messageThreads.isArchived,
      })
      .from(schema.messageThreadParticipants)
      .innerJoin(
        schema.messageThreads,
        eq(schema.messageThreadParticipants.threadId, schema.messageThreads.id)
      )
      .where(
        and(
          eq(schema.messageThreadParticipants.organizationId, org.id),
          eq(schema.messageThreadParticipants.personId, viewer.id)
        )
      );

    return rows.filter(
      (r) =>
        !r.isArchived &&
        !r.threadArchived &&
        (!r.lastReadAt ||
          new Date(r.lastMessageAt).getTime() > new Date(r.lastReadAt).getTime())
    ).length;
  } catch {
    return 0;
  }
}

export async function getAuthorizedAttachmentPg(
  tenantSlug: string,
  email: string,
  attachmentId: number
) {
  const context = await getMessagingContextPg(tenantSlug, email);
  if (!context) return null;

  const db = getDb();
  const [attachment] = await db
    .select()
    .from(schema.messageAttachments)
    .where(
      and(
        eq(schema.messageAttachments.organizationId, context.orgId),
        eq(schema.messageAttachments.id, attachmentId)
      )
    )
    .limit(1);
  if (!attachment) return null;

  // Verify the viewer can access the attachment's thread & message
  const detail = await getThreadDetailPg(tenantSlug, email, attachment.threadId);
  if (!detail) return null;

  const visibleMsg = detail.messages.find((m) => m.id === attachment.messageId);
  if (!visibleMsg) return null;

  return attachment;
}
