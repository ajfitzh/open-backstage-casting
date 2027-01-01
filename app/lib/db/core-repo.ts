// app/lib/db/core-repo.ts
// Phase 1 PostgreSQL repository: Organizations, People, Auth, and Workspace Discovery.

import { and, asc, eq, gt, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { toMediaUrl } from "@/app/lib/spaces-media";
import { formatTenantDisplayName } from "@/app/lib/tenant-utils";
import { generateRawResetToken, hashResetToken } from "@/app/lib/phase1-helpers";
import {
  derivePrimaryAppRole,
  deriveWorkspaceDisplayRole,
} from "./role-helpers";
import { sanitizePersonEmail } from "@/app/lib/person-email";
import { normalizePersonNameFields, splitPersonName } from "@/app/lib/text-hygiene";

export { derivePrimaryAppRole, deriveWorkspaceDisplayRole };

export async function getOrganizationBySlugPg(slug: string) {
  const cleanSlug = (slug || "").trim().toLowerCase();
  if (!cleanSlug) return null;
  const db = getDb();
  const [org] = await db
    .select()
    .from(schema.organizations)
    .where(eq(schema.organizations.slug, cleanSlug))
    .limit(1);
  return org ?? null;
}

export async function listOrganizationsPg() {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.organizations)
    .where(eq(schema.organizations.isHidden, false))
    .orderBy(asc(schema.organizations.name));

  return rows.map((org) => ({
    slug: org.slug,
    name: formatTenantDisplayName(org.slug, org.name),
    peopleTableId: null as string | number | null,
  }));
}

const workspacePersonColumns = {
  slug: schema.organizations.slug,
  orgName: schema.organizations.name,
  isHidden: schema.organizations.isHidden,
  organizationId: schema.people.organizationId,
  personId: schema.people.id,
  email: schema.people.email,
  secondaryEmail: schema.people.secondaryEmail,
  fullName: schema.people.fullName,
  firstName: schema.people.firstName,
  lastName: schema.people.lastName,
  roles: schema.people.roles,
};

type WorkspacePersonRow = {
  slug: string;
  orgName: string;
  isHidden: boolean;
  organizationId: number;
  personId: number;
  email: string | null;
  secondaryEmail: string | null;
  fullName: string | null;
  firstName: string | null;
  lastName: string | null;
  roles: string[] | null;
};

async function expandWorkspaceRowsWithSharedEmails(
  rows: WorkspacePersonRow[]
): Promise<WorkspacePersonRow[]> {
  if (rows.length === 0) return rows;
  const db = getDb();
  const expanded = [...rows];
  const seen = new Set(rows.map((row) => `${row.organizationId}:${row.personId}`));

  for (const row of rows) {
    const emails = [row.email, row.secondaryEmail]
      .map((value) => (value || "").trim().toLowerCase())
      .filter(Boolean);
    for (const email of emails) {
      const siblings = await db
        .select(workspacePersonColumns)
        .from(schema.people)
        .innerJoin(
          schema.organizations,
          eq(schema.people.organizationId, schema.organizations.id)
        )
        .where(
          and(
            eq(schema.people.organizationId, row.organizationId),
            or(eq(schema.people.email, email), eq(schema.people.secondaryEmail, email))
          )
        );
      for (const sibling of siblings) {
        const key = `${sibling.organizationId}:${sibling.personId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        expanded.push(sibling);
      }
    }
  }

  return expanded;
}

function collectWorkspaceMatches(
  rows: WorkspacePersonRow[],
  fallbackName: string
) {
  const bySlug = new Map<
    string,
    { slug: string; name: string; role: string; userName: string }
  >();

  for (const row of rows) {
    const existing = bySlug.get(row.slug);
    const roles = Array.isArray(row.roles) ? row.roles : [];
    const role = deriveWorkspaceDisplayRole(roles);
    const userName =
      row.fullName?.trim() ||
      `${row.firstName || ""} ${row.lastName || ""}`.trim() ||
      fallbackName;

    if (!existing || role === "Admin") {
      bySlug.set(row.slug, {
        slug: row.slug,
        name: formatTenantDisplayName(row.slug, row.orgName),
        role,
        userName,
      });
    }
  }

  return bySlug;
}

export async function findWorkspacesForEmailPg(email: string) {
  const rawLookup = (email || "").trim();
  const cleanEmail = rawLookup.toLowerCase();
  const allOrgs = await listOrganizationsPg();

  if (!cleanEmail) {
    return { matched: [], otherTenants: allOrgs };
  }

  const db = getDb();
  const rows = await db
    .select(workspacePersonColumns)
    .from(schema.people)
    .innerJoin(
      schema.organizations,
      eq(schema.people.organizationId, schema.organizations.id)
    )
    .where(
      or(
        eq(schema.people.email, cleanEmail),
        eq(schema.people.secondaryEmail, cleanEmail)
      )
    );

  const linkedRows = await db
    .select(workspacePersonColumns)
    .from(schema.userIdentities)
    .innerJoin(schema.people, eq(schema.userIdentities.personId, schema.people.id))
    .innerJoin(
      schema.organizations,
      eq(schema.userIdentities.organizationId, schema.organizations.id)
    )
    .where(
      or(
        sql`lower(${schema.userIdentities.linkedEmail}) = ${cleanEmail}`,
        eq(schema.userIdentities.providerSubject, rawLookup)
      )
    );

  const expandedLinkedRows = await expandWorkspaceRowsWithSharedEmails(linkedRows);
  const bySlug = collectWorkspaceMatches(
    [...rows, ...expandedLinkedRows],
    cleanEmail
  );

  const matched = Array.from(bySlug.values()).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  const otherTenants = allOrgs.filter((org) => !bySlug.has(org.slug));

  return { matched, otherTenants };
}

export async function findWorkspacesForAppleSignInPg(input: {
  sub?: string | null;
  email?: string | null;
}) {
  const sub = (input.sub || "").trim();
  const email = (input.email || "").trim().toLowerCase();
  const emailResult = await findWorkspacesForEmailPg(email);
  if (!sub) return emailResult;

  const db = getDb();
  const subRows = await db
    .select(workspacePersonColumns)
    .from(schema.userIdentities)
    .innerJoin(schema.people, eq(schema.userIdentities.personId, schema.people.id))
    .innerJoin(
      schema.organizations,
      eq(schema.userIdentities.organizationId, schema.organizations.id)
    )
    .where(
      and(
        eq(schema.userIdentities.provider, "apple"),
        eq(schema.userIdentities.providerSubject, sub)
      )
    );

  const expandedSubRows = await expandWorkspaceRowsWithSharedEmails(subRows);
  const bySlug = new Map(emailResult.matched.map((workspace) => [workspace.slug, workspace]));
  const subMatches = collectWorkspaceMatches(expandedSubRows, email || sub);
  for (const [slug, workspace] of subMatches) {
    const existing = bySlug.get(slug);
    if (!existing || workspace.role === "Admin") {
      bySlug.set(slug, workspace);
    }
  }

  const matched = Array.from(bySlug.values()).sort((a, b) => a.name.localeCompare(b.name));
  const allOrgs = await listOrganizationsPg();
  return {
    matched,
    otherTenants: allOrgs.filter((org) => !bySlug.has(org.slug)),
  };
}

function scoreEmailAccountCandidate(person: typeof schema.people.$inferSelect): number {
  const primary = derivePrimaryAppRole(person.roles || []);
  let score = 0;
  if (primary === "Admin") score += 1000;
  else if (primary === "Staff") score += 500;
  else if (primary === "Volunteer") score += 300;
  else if (primary === "Parent/Guardian") score += 200;
  else if (primary !== "Guest") score += 100;
  if (person.passwordHash) score += 50;
  return score;
}

async function loadPeopleMatchingEmail(orgId: number, cleanEmail: string) {
  if (!cleanEmail) return [];
  const db = getDb();
  return db
    .select()
    .from(schema.people)
    .where(
      and(
        eq(schema.people.organizationId, orgId),
        or(
          eq(schema.people.email, cleanEmail),
          eq(schema.people.secondaryEmail, cleanEmail)
        )
      )
    )
    .limit(25);
}

async function loadPersonById(orgId: number, personId: number) {
  const db = getDb();
  const [person] = await db
    .select()
    .from(schema.people)
    .where(and(eq(schema.people.organizationId, orgId), eq(schema.people.id, personId)))
    .limit(1);
  return person ?? null;
}

function pickBestPersonCandidate(
  candidates: Array<typeof schema.people.$inferSelect>
) {
  if (candidates.length === 0) return null;
  const ranked = [...candidates].sort((a, b) => {
    const diff = scoreEmailAccountCandidate(b) - scoreEmailAccountCandidate(a);
    return diff !== 0 ? diff : a.id - b.id;
  });
  return ranked[0];
}

async function addIdentityLinkedCandidates(
  orgId: number,
  identities: Array<{ personId: number; linkedEmail: string | null }>,
  candidates: Array<typeof schema.people.$inferSelect>,
  seen: Set<number>
) {
  for (const identity of identities) {
    const linkedPerson = seen.has(identity.personId)
      ? candidates.find((person) => person.id === identity.personId) ??
        (await loadPersonById(orgId, identity.personId))
      : await loadPersonById(orgId, identity.personId);
    if (!linkedPerson) continue;
    if (!seen.has(linkedPerson.id)) {
      candidates.push(linkedPerson);
      seen.add(linkedPerson.id);
    }

    const relatedEmails = [
      identity.linkedEmail,
      linkedPerson.email,
      linkedPerson.secondaryEmail,
    ]
      .map((value) => (value || "").trim().toLowerCase())
      .filter(Boolean);

    for (const relatedEmail of relatedEmails) {
      const siblings = await loadPeopleMatchingEmail(orgId, relatedEmail);
      for (const sibling of siblings) {
        if (seen.has(sibling.id)) continue;
        candidates.push(sibling);
        seen.add(sibling.id);
      }
    }
  }
}

export async function findBestPersonByEmail(orgId: number, cleanEmail: string) {
  return findBestPersonForLogin(orgId, cleanEmail);
}

export async function findBestPersonForLogin(
  orgId: number,
  lookup: string,
  appleSub?: string | null
) {
  const rawLookup = (lookup || "").trim();
  const cleanEmail = rawLookup.toLowerCase();
  const sub = (appleSub || "").trim();
  if (!cleanEmail && !sub) return null;

  const candidates = cleanEmail ? await loadPeopleMatchingEmail(orgId, cleanEmail) : [];
  const seen = new Set(candidates.map((person) => person.id));
  const db = getDb();

  const identityFilters: SQL[] = [];
  if (cleanEmail) {
    identityFilters.push(sql`lower(${schema.userIdentities.linkedEmail}) = ${cleanEmail}`);
    identityFilters.push(eq(schema.userIdentities.providerSubject, rawLookup));
  }
  if (sub) {
    identityFilters.push(eq(schema.userIdentities.providerSubject, sub));
  }

  if (identityFilters.length > 0) {
    const linkedIdentities = await db
      .select({
        personId: schema.userIdentities.personId,
        linkedEmail: schema.userIdentities.linkedEmail,
      })
      .from(schema.userIdentities)
      .where(and(eq(schema.userIdentities.organizationId, orgId), or(...identityFilters)))
      .limit(25);
    await addIdentityLinkedCandidates(orgId, linkedIdentities, candidates, seen);
  }

  return pickBestPersonCandidate(candidates);
}

export async function findUserByEmailPg(tenantSlug: string, email: string) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;

  const cleanEmail = (email || "").trim().toLowerCase();
  if (!cleanEmail) return null;

  const person = await findBestPersonForLogin(org.id, (email || "").trim());
  if (!person) return null;

  return {
    id: (person.baserowId ?? person.id).toString(),
    name:
      person.fullName?.trim() ||
      `${person.firstName || ""} ${person.lastName || ""}`.trim() ||
      cleanEmail,
    email: cleanEmail,
    image: toMediaUrl(person.headshotUrl) || null,
    role: derivePrimaryAppRole(person.roles || []),
    appPassword: person.passwordHash || null,
  };
}

function calculateAgeFromDob(dob: string | null): number {
  if (!dob) return 0;
  const parsed = new Date(dob);
  if (Number.isNaN(parsed.getTime())) return 0;
  const diffMs = Date.now() - parsed.getTime();
  return Math.max(0, Math.floor(diffMs / (365.25 * 24 * 60 * 60 * 1000)));
}

export async function getUserProfilePg(tenantSlug: string, email: string) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;

  const cleanEmail = (email || "").trim().toLowerCase();
  const db = getDb();

  const person = await findBestPersonByEmail(org.id, cleanEmail);
  if (!person) return null;

  let familyMembers: Array<{
    id: number;
    name: string;
    role: string;
    age: number;
    image: string | null;
  }> = [];

  if (person.familyId) {
    const members = await db
      .select()
      .from(schema.people)
      .where(
        and(
          eq(schema.people.organizationId, org.id),
          eq(schema.people.familyId, person.familyId),
          ne(schema.people.id, person.id)
        )
      )
      .limit(20);

    familyMembers = members.map((m) => ({
      id: m.baserowId ?? m.id,
      name: m.fullName || `${m.firstName} ${m.lastName}`.trim() || "Member",
      role: m.roles?.[0] || "Student",
      age: calculateAgeFromDob(m.dateOfBirth),
      image: toMediaUrl(m.headshotUrl) || null,
    }));
  }

  return {
    id: (person.baserowId ?? person.id).toString(),
    name: person.fullName || `${person.firstName} ${person.lastName}`.trim(),
    email: cleanEmail,
    phone: person.phone || "",
    address: [person.address, person.city].filter(Boolean).join(", "),
    dateOfBirth: person.dateOfBirth || "",
    role: person.roles?.[0] || "User",
    image: toMediaUrl(person.headshotUrl) || null,
    familyMembers,
  };
}

export async function createGoogleUserPg(
  tenantSlug: string,
  googleUser: { name?: string | null; email?: string | null; image?: string | null }
) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  const cleanEmail = sanitizePersonEmail(googleUser.email);
  if (!org || !cleanEmail) return null;
  const names = splitPersonName(googleUser.name || "Unknown User");
  const firstName = names.firstName || "User";
  const lastName = names.lastName;
  const fullName = names.fullName || "Unknown User";

  const db = getDb();
  const [created] = await db
    .insert(schema.people)
    .values({
      organizationId: org.id,
      firstName,
      lastName,
      fullName,
      email: cleanEmail,
      headshotUrl: googleUser.image || null,
      roles: ["Guest"],
    })
    .returning();

  return created;
}

export async function getPeoplePg(tenantSlug: string) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return [];

  const db = getDb();
  const rows = await db
    .select()
    .from(schema.people)
    .where(eq(schema.people.organizationId, org.id))
    .orderBy(asc(schema.people.lastName), asc(schema.people.firstName));

  const identities = await db
    .select()
    .from(schema.userIdentities)
    .where(
      and(
        eq(schema.userIdentities.organizationId, org.id),
        eq(schema.userIdentities.provider, "apple")
      )
    );
  const appleByPersonId = new Map(
    identities.map((identity) => [identity.personId, identity])
  );

  return rows.map((row) => {
    const apple = appleByPersonId.get(row.id);
    return {
      id: row.baserowId ?? row.id,
      name: row.fullName || `${row.firstName} ${row.lastName}`.trim() || "Unnamed",
      headshot: toMediaUrl(row.headshotUrl) || null,
      email: row.email || row.secondaryEmail || "",
      phone: row.phone || "",
      roles: row.roles || [],
      linkedAppleEmail: apple?.linkedEmail || "",
      appleSubjectCaptured: Boolean(apple?.providerSubject),
      appleLastUsedAt: apple?.lastUsedAt ? apple.lastUsedAt.toISOString() : null,
    };
  });
}

export async function recordOnboardingRequestPg(input: {
  organizationName: string;
  requestedSlug: string;
  organizationType: string;
  contactName: string;
  contactEmail: string;
  notes?: string;
}) {
  const db = getDb();
  const [created] = await db
    .insert(schema.organizationOnboardingRequests)
    .values({
      organizationName: input.organizationName,
      requestedSlug: input.requestedSlug,
      organizationType: input.organizationType || "Theater",
      contactName: input.contactName,
      contactEmail: input.contactEmail.toLowerCase(),
      notes: input.notes || null,
      status: "pending",
    })
    .returning();
  return created;
}

const DEFAULT_STARTER_POSITIONS = [
  { roleName: "Director", department: "Creative" },
  { roleName: "Music Director", department: "Creative" },
  { roleName: "Choreographer", department: "Creative" },
  { roleName: "Stage Manager", department: "Production" },
  { roleName: "Production Coordinator", department: "Admin" },
];

export async function provisionOrganizationPg(input: {
  organizationName: string;
  slug: string;
  organizationType?: string;
  creatorEmail: string;
  creatorName: string;
  notes?: string;
  isHidden?: boolean;
}) {
  const db = getDb();
  const cleanSlug = input.slug.trim().toLowerCase();
  const cleanEmail = sanitizePersonEmail(input.creatorEmail);
  if (!cleanEmail) {
    return { success: false as const, error: "A valid email address is required." };
  }
  const typedName = input.creatorName.trim();
  const cleanName = typedName || cleanEmail;

  const existing = await getOrganizationBySlugPg(cleanSlug);
  if (existing) {
    return {
      success: false as const,
      error: `The subdomain "${cleanSlug}.open-backstage.org" is already taken. Try a different subdomain.`,
    };
  }

  const [org] = await db
    .insert(schema.organizations)
    .values({
      slug: cleanSlug,
      name: input.organizationName.trim(),
      organizationType: input.organizationType || "Theater",
      plan: "starter",
      isHidden: Boolean(input.isHidden),
      settings: { contactEmail: cleanEmail },
    })
    .returning();

  const names = typedName ? splitPersonName(typedName) : null;
  const firstName = names?.firstName || cleanName || "Admin";
  const lastName = names?.lastName || "";
  const fullName = names?.fullName || cleanName;

  const currentYear = new Date().getFullYear();

  await Promise.all([
    db.insert(schema.people).values({
      organizationId: org.id,
      firstName,
      lastName,
      fullName,
      email: cleanEmail,
      roles: ["Admin"],
    }),
    db.insert(schema.staffPositions).values(
      DEFAULT_STARTER_POSITIONS.map((p) => ({
        organizationId: org.id,
        roleName: p.roleName,
        department: p.department,
      }))
    ),
    db.insert(schema.seasons).values({
      organizationId: org.id,
      name: `${currentYear}–${currentYear + 1} Season`,
      startDate: `${currentYear}-09-01`,
      endDate: `${currentYear + 1}-06-30`,
      status: "Active",
    }),
    db.insert(schema.organizationOnboardingRequests).values({
      organizationName: org.name,
      requestedSlug: org.slug,
      organizationType: org.organizationType || "Theater",
      contactName: cleanName,
      contactEmail: cleanEmail,
      notes: input.notes || null,
      status: "provisioned",
      createdOrganizationId: org.id,
    }),
  ]);

  return {
    success: true as const,
    organization: org,
  };
}

export interface PasswordAccountRecord {
  exists: true;
  organizationId: number;
  personId: number;
  email: string;
  hasPassword: boolean;
  roles: string[];
}

export async function getPasswordAccountPg(
  tenantSlug: string,
  email: string
): Promise<PasswordAccountRecord | { exists: false }> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { exists: false };

  const cleanEmail = (email || "").trim().toLowerCase();
  if (!cleanEmail) return { exists: false };

  const person = await findBestPersonByEmail(org.id, cleanEmail);
  if (!person) return { exists: false };

  return {
    exists: true,
    organizationId: org.id,
    personId: person.id,
    email: (person.email || person.secondaryEmail || cleanEmail).trim().toLowerCase(),
    hasPassword: Boolean(person.passwordHash),
    roles: Array.isArray(person.roles) ? person.roles : [],
  };
}

export async function getTenantAccessProfilePg(tenantSlug: string, email: string) {
  const account = await getPasswordAccountPg(tenantSlug, email);
  if (!account.exists) return null;

  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;
  const person = await findBestPersonByEmail(org.id, account.email);
  if (!person) return null;

  return {
    id: String(person.baserowId ?? person.id),
    email: account.email,
    name:
      person.fullName?.trim() ||
      `${person.firstName || ""} ${person.lastName || ""}`.trim() ||
      account.email,
    roles: account.roles,
  };
}

const SETUP_TOKEN_TTL_MS = 30 * 60 * 1000;

export async function issueAccountSetupTokenPg(tenantSlug: string, email: string) {
  const cleanEmail = (email || "").trim().toLowerCase();
  const account = await getPasswordAccountPg(tenantSlug, cleanEmail);
  if (!account.exists) return { status: "missing" as const };
  if (account.hasPassword) return { status: "has_password" as const };

  const rawToken = generateRawResetToken();
  const db = getDb();
  await db.insert(schema.passwordResetTokens).values({
    organizationId: account.organizationId,
    personId: account.personId,
    email: cleanEmail,
    tokenHash: hashResetToken(rawToken),
    purpose: "setup",
    expiresAt: new Date(Date.now() + SETUP_TOKEN_TTL_MS),
  });

  return { status: "passwordless" as const, token: rawToken };
}

export async function loadPasswordTokenProofPg(
  tenantSlug: string,
  rawToken: string
): Promise<{
  valid: boolean;
  purpose: "reset" | "invite" | "setup" | null;
  email: string | null;
  expired: boolean;
  used: boolean;
}> {
  const empty = {
    valid: false,
    purpose: null as "reset" | "invite" | "setup" | null,
    email: null as string | null,
    expired: false,
    used: false,
  };
  const trimmed = (rawToken || "").trim();
  if (!trimmed) return empty;

  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return empty;

  const db = getDb();
  const [row] = await db
    .select()
    .from(schema.passwordResetTokens)
    .where(
      and(
        eq(schema.passwordResetTokens.organizationId, org.id),
        eq(schema.passwordResetTokens.tokenHash, hashResetToken(trimmed))
      )
    )
    .limit(1);

  if (!row) return empty;

  const purpose =
    row.purpose === "reset" || row.purpose === "invite" || row.purpose === "setup"
      ? row.purpose
      : null;
  const used = Boolean(row.usedAt);
  const expired = row.expiresAt.getTime() <= Date.now();

  return {
    valid: Boolean(purpose) && !used && !expired,
    purpose,
    email: (row.email || "").trim().toLowerCase() || null,
    expired,
    used,
  };
}

export async function commitAuthorizedPasswordChangePg(
  tenantSlug: string,
  email: string,
  hashedPassword: string,
  options: {
    allowOverwrite: boolean;
    upgradeGuest: boolean;
    rawToken?: string | null;
  }
) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { success: false as const, error: "Organization not found." };

  const cleanEmail = (email || "").trim().toLowerCase();
  if (!cleanEmail) return { success: false as const, error: "Account not found." };

  const person = await findBestPersonByEmail(org.id, cleanEmail);
  if (!person) return { success: false as const, error: "Account not found." };

  const hasPassword = Boolean(person.passwordHash);
  if (hasPassword && !options.allowOverwrite) {
    return {
      success: false as const,
      error: "This account already has a password. Sign in or reset your password.",
    };
  }

  const currentRoles = Array.isArray(person.roles) ? person.roles : [];
  let nextRoles: string[] | null = null;
  if (options.upgradeGuest) {
    const guestOnly =
      currentRoles.length > 0 && currentRoles.every((role) => role.trim() === "Guest");
    if (!guestOnly) {
      return {
        success: false as const,
        error: "Only Guest accounts can be upgraded to User.",
      };
    }
    nextRoles = ["User"];
  }

  const rawToken = (options.rawToken || "").trim();
  const db = getDb();
  const claimedAt = new Date();
  const passwordWhere = options.allowOverwrite
    ? and(eq(schema.people.organizationId, org.id), eq(schema.people.id, person.id))
    : and(
        eq(schema.people.organizationId, org.id),
        eq(schema.people.id, person.id),
        or(isNull(schema.people.passwordHash), eq(schema.people.passwordHash, ""))
      );

  try {
    const committed = await db.transaction(async (tx) => {
      if (rawToken) {
        const [claimedToken] = await tx
          .update(schema.passwordResetTokens)
          .set({ usedAt: claimedAt })
          .where(
            and(
              eq(schema.passwordResetTokens.organizationId, org.id),
              eq(schema.passwordResetTokens.personId, person.id),
              eq(schema.passwordResetTokens.email, cleanEmail),
              eq(schema.passwordResetTokens.tokenHash, hashResetToken(rawToken)),
              eq(schema.passwordResetTokens.purpose, "setup"),
              isNull(schema.passwordResetTokens.usedAt),
              gt(schema.passwordResetTokens.expiresAt, claimedAt)
            )
          )
          .returning({
            personId: schema.passwordResetTokens.personId,
          });

        if (!claimedToken || claimedToken.personId !== person.id) {
          return false;
        }
      }

      const updatedPeople = await tx
        .update(schema.people)
        .set({
          passwordHash: hashedPassword,
          ...(nextRoles ? { roles: nextRoles } : {}),
          updatedAt: claimedAt,
        })
        .where(passwordWhere)
        .returning({ id: schema.people.id });

      if (updatedPeople.length !== 1) {
        throw new Error("Password change target account was not updated.");
      }

      return true;
    });

    if (!committed) {
      return {
        success: false as const,
        error: "This link is invalid or has expired. Please request a new one.",
      };
    }

    return { success: true as const };
  } catch (error) {
    console.error("Password change rolled back:", error);
    return { success: false as const, error: "Something went wrong." };
  }
}

export async function registerUserPg(
  tenantSlug: string,
  data: { firstName: string; lastName: string; email: string; hashedPassword: string }
) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { success: false as const, error: "Organization not found." };

  const cleanEmail = sanitizePersonEmail(data.email);
  if (!cleanEmail) return { success: false as const, error: "A valid email address is required." };

  const db = getDb();
  const [existing] = await db
    .select({ id: schema.people.id })
    .from(schema.people)
    .where(
      and(
        eq(schema.people.organizationId, org.id),
        or(eq(schema.people.email, cleanEmail), eq(schema.people.secondaryEmail, cleanEmail))
      )
    )
    .limit(1);

  if (existing) {
    return { success: false as const, error: "An account with this email already exists." };
  }

  const names = normalizePersonNameFields({
    firstName: data.firstName,
    lastName: data.lastName,
  });
  await db.insert(schema.people).values({
    organizationId: org.id,
    firstName: names.firstName || "Member",
    lastName: names.lastName,
    fullName: names.fullName || cleanEmail,
    email: cleanEmail,
    roles: ["User"],
    passwordHash: data.hashedPassword,
  });

  return { success: true as const };
}

type OrganizationSettings = NonNullable<(typeof schema.organizations.$inferSelect)["settings"]>;

export interface OrganizationBillingSummary {
  slug: string;
  name: string;
  plan: string;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  subscriptionStatus: string | null;
  currentPeriodEnd: string | null;
}

export async function getOrganizationBillingPg(
  tenantSlug: string
): Promise<OrganizationBillingSummary | null> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;

  const settings = org.settings || {};
  return {
    slug: org.slug,
    name: formatTenantDisplayName(org.slug, org.name),
    plan: org.plan || "starter",
    stripeCustomerId: typeof settings.stripeCustomerId === "string" ? settings.stripeCustomerId : null,
    stripeSubscriptionId:
      typeof settings.stripeSubscriptionId === "string" ? settings.stripeSubscriptionId : null,
    subscriptionStatus:
      typeof settings.subscriptionStatus === "string" ? settings.subscriptionStatus : null,
    currentPeriodEnd:
      typeof settings.currentPeriodEnd === "string" ? settings.currentPeriodEnd : null,
  };
}

export async function updateOrganizationBillingPg(
  tenantSlug: string,
  patch: {
    plan?: string;
    stripeCustomerId?: string | null;
    stripeSubscriptionId?: string | null;
    subscriptionStatus?: string | null;
    currentPeriodEnd?: string | null;
  }
) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { success: false as const, error: "Organization not found." };

  const currentSettings = org.settings || {};
  const nextSettings: OrganizationSettings = {
    ...currentSettings,
    ...(patch.stripeCustomerId !== undefined ? { stripeCustomerId: patch.stripeCustomerId } : {}),
    ...(patch.stripeSubscriptionId !== undefined
      ? { stripeSubscriptionId: patch.stripeSubscriptionId }
      : {}),
    ...(patch.subscriptionStatus !== undefined
      ? { subscriptionStatus: patch.subscriptionStatus }
      : {}),
    ...(patch.currentPeriodEnd !== undefined ? { currentPeriodEnd: patch.currentPeriodEnd } : {}),
  };

  const db = getDb();
  const [updated] = await db
    .update(schema.organizations)
    .set({
      ...(patch.plan !== undefined ? { plan: patch.plan } : {}),
      settings: nextSettings,
      updatedAt: new Date(),
    })
    .where(eq(schema.organizations.id, org.id))
    .returning();

  const { revalidateCacheTag, tenantConfigCacheTag } = await import("@/app/lib/cache-tags");
  await revalidateCacheTag(tenantConfigCacheTag(org.slug));

  return { success: true as const, organization: updated };
}
