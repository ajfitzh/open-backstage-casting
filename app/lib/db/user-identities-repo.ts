// Org-scoped linked identities (Sign in with Apple / Google) separate from people.email.

import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getOrganizationBySlugPg } from "./core-repo";
import { resolveOrgRowByPkThenBaserowId } from "./id-resolution";
import { sanitizePersonEmail } from "@/app/lib/person-email";

export type IdentityProvider = "apple" | "google";

export interface UserIdentityRecord {
  id: number;
  organizationId: number;
  personId: number;
  provider: IdentityProvider;
  providerSubject: string | null;
  linkedEmail: string | null;
  createdAt: Date;
  lastUsedAt: Date | null;
}

function asProvider(value: string): IdentityProvider | null {
  return value === "apple" || value === "google" ? value : null;
}

function toRecord(row: typeof schema.userIdentities.$inferSelect): UserIdentityRecord | null {
  const provider = asProvider(row.provider);
  if (!provider) return null;
  return {
    id: row.id,
    organizationId: row.organizationId,
    personId: row.personId,
    provider,
    providerSubject: row.providerSubject,
    linkedEmail: row.linkedEmail,
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
  };
}

export async function findIdentityByProviderSubject(
  organizationId: number,
  provider: IdentityProvider,
  providerSubject: string
): Promise<UserIdentityRecord | null> {
  const sub = (providerSubject || "").trim();
  if (!organizationId || !sub) return null;
  const db = getDb();
  const [row] = await db
    .select()
    .from(schema.userIdentities)
    .where(
      and(
        eq(schema.userIdentities.organizationId, organizationId),
        eq(schema.userIdentities.provider, provider),
        eq(schema.userIdentities.providerSubject, sub)
      )
    )
    .limit(1);
  return row ? toRecord(row) : null;
}

export async function findIdentityByLinkedEmail(
  organizationId: number,
  provider: IdentityProvider,
  email: string
): Promise<UserIdentityRecord | null> {
  const cleanEmail = sanitizePersonEmail(email);
  if (!organizationId || !cleanEmail) return null;
  const db = getDb();
  const [row] = await db
    .select()
    .from(schema.userIdentities)
    .where(
      and(
        eq(schema.userIdentities.organizationId, organizationId),
        eq(schema.userIdentities.provider, provider),
        sql`lower(${schema.userIdentities.linkedEmail}) = ${cleanEmail}`
      )
    )
    .limit(1);
  return row ? toRecord(row) : null;
}

export async function findIdentitiesByLinkedEmailAnyProvider(
  organizationId: number,
  email: string
): Promise<UserIdentityRecord[]> {
  const cleanEmail = sanitizePersonEmail(email);
  if (!organizationId || !cleanEmail) return [];
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.userIdentities)
    .where(
      and(
        eq(schema.userIdentities.organizationId, organizationId),
        sql`lower(${schema.userIdentities.linkedEmail}) = ${cleanEmail}`
      )
    );
  return rows.map(toRecord).filter((row): row is UserIdentityRecord => row !== null);
}

export async function listAppleIdentitiesForOrg(
  organizationId: number
): Promise<UserIdentityRecord[]> {
  if (!organizationId) return [];
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.userIdentities)
    .where(
      and(
        eq(schema.userIdentities.organizationId, organizationId),
        eq(schema.userIdentities.provider, "apple")
      )
    );
  return rows.map(toRecord).filter((row): row is UserIdentityRecord => row !== null);
}

export async function getAppleIdentityForPerson(
  tenantSlug: string,
  personExternalId: number
): Promise<UserIdentityRecord | null> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;
  const person = await resolveOrgRowByPkThenBaserowId(
    getDb(),
    schema.people,
    org.id,
    personExternalId
  );
  if (!person) return null;
  const db = getDb();
  const [row] = await db
    .select()
    .from(schema.userIdentities)
    .where(
      and(
        eq(schema.userIdentities.organizationId, org.id),
        eq(schema.userIdentities.personId, person.id),
        eq(schema.userIdentities.provider, "apple")
      )
    )
    .limit(1);
  return row ? toRecord(row) : null;
}

export async function findPersonRowById(organizationId: number, personId: number) {
  if (!organizationId || !personId) return null;
  const db = getDb();
  const [person] = await db
    .select()
    .from(schema.people)
    .where(and(eq(schema.people.organizationId, organizationId), eq(schema.people.id, personId)))
    .limit(1);
  return person ?? null;
}

export async function captureIdentitySubject(input: {
  identityId: number;
  organizationId: number;
  providerSubject: string;
  linkedEmail?: string | null;
}): Promise<UserIdentityRecord | null> {
  const sub = (input.providerSubject || "").trim();
  if (!input.identityId || !input.organizationId || !sub) return null;
  const db = getDb();
  const now = new Date();
  const [updated] = await db
    .update(schema.userIdentities)
    .set({
      providerSubject: sub,
      lastUsedAt: now,
      ...(input.linkedEmail ? { linkedEmail: sanitizePersonEmail(input.linkedEmail) } : {}),
    })
    .where(
      and(
        eq(schema.userIdentities.id, input.identityId),
        eq(schema.userIdentities.organizationId, input.organizationId)
      )
    )
    .returning();
  return updated ? toRecord(updated) : null;
}

export async function touchIdentityLastUsed(
  identityId: number,
  organizationId: number
): Promise<void> {
  if (!identityId || !organizationId) return;
  const db = getDb();
  await db
    .update(schema.userIdentities)
    .set({ lastUsedAt: new Date() })
    .where(
      and(
        eq(schema.userIdentities.id, identityId),
        eq(schema.userIdentities.organizationId, organizationId)
      )
    );
}

export async function recordAppleIdentityForPerson(input: {
  organizationId: number;
  personId: number;
  providerSubject: string;
  linkedEmail?: string | null;
}): Promise<UserIdentityRecord | null> {
  const sub = (input.providerSubject || "").trim();
  if (!input.organizationId || !input.personId || !sub) return null;

  const existingForPerson = await getAppleIdentityRow(input.organizationId, input.personId);
  if (existingForPerson) {
    return captureIdentitySubject({
      identityId: existingForPerson.id,
      organizationId: input.organizationId,
      providerSubject: sub,
      linkedEmail: input.linkedEmail ?? existingForPerson.linkedEmail,
    });
  }

  const db = getDb();
  try {
    const [created] = await db
      .insert(schema.userIdentities)
      .values({
        organizationId: input.organizationId,
        personId: input.personId,
        provider: "apple",
        providerSubject: sub,
        linkedEmail: sanitizePersonEmail(input.linkedEmail) || null,
        lastUsedAt: new Date(),
      })
      .returning();
    return created ? toRecord(created) : null;
  } catch {
    const raced = await findIdentityByProviderSubject(input.organizationId, "apple", sub);
    return raced;
  }
}

async function getAppleIdentityRow(organizationId: number, personId: number) {
  const db = getDb();
  const [row] = await db
    .select()
    .from(schema.userIdentities)
    .where(
      and(
        eq(schema.userIdentities.organizationId, organizationId),
        eq(schema.userIdentities.personId, personId),
        eq(schema.userIdentities.provider, "apple")
      )
    )
    .limit(1);
  return row ?? null;
}

export async function setLinkedAppleEmailPg(
  tenantSlug: string,
  personExternalId: number,
  linkedEmail: string | null
): Promise<
  | { success: true; identity: UserIdentityRecord | null; personId: number }
  | { success: false; error: string }
> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { success: false, error: "Organization not found." };

  const person = await resolveOrgRowByPkThenBaserowId(
    getDb(),
    schema.people,
    org.id,
    personExternalId
  );
  if (!person) return { success: false, error: "Person not found." };

  const cleanEmail = linkedEmail == null || linkedEmail.trim() === ""
    ? null
    : sanitizePersonEmail(linkedEmail);
  if (linkedEmail && linkedEmail.trim() && !cleanEmail) {
    return { success: false, error: "A valid Apple ID email is required." };
  }

  const db = getDb();
  const existing = await getAppleIdentityRow(org.id, person.id);

  if (!cleanEmail) {
    if (existing) {
      await db
        .delete(schema.userIdentities)
        .where(
          and(
            eq(schema.userIdentities.organizationId, org.id),
            eq(schema.userIdentities.id, existing.id)
          )
        );
    }
    return { success: true, identity: null, personId: person.id };
  }

  const claimed = await findIdentityByLinkedEmail(org.id, "apple", cleanEmail);
  if (claimed && claimed.personId !== person.id) {
    return {
      success: false,
      error: "That Apple ID email is already linked to another person in this workspace.",
    };
  }

  if (existing) {
    const emailChanged =
      (existing.linkedEmail || "").trim().toLowerCase() !== cleanEmail;
    const [updated] = await db
      .update(schema.userIdentities)
      .set({
        linkedEmail: cleanEmail,
        ...(emailChanged ? { providerSubject: null, lastUsedAt: null } : {}),
      })
      .where(
        and(
          eq(schema.userIdentities.organizationId, org.id),
          eq(schema.userIdentities.id, existing.id)
        )
      )
      .returning();
    return {
      success: true,
      identity: updated ? toRecord(updated) : toRecord(existing),
      personId: person.id,
    };
  }

  try {
    const [created] = await db
      .insert(schema.userIdentities)
      .values({
        organizationId: org.id,
        personId: person.id,
        provider: "apple",
        providerSubject: null,
        linkedEmail: cleanEmail,
      })
      .returning();
    return {
      success: true,
      identity: created ? toRecord(created) : null,
      personId: person.id,
    };
  } catch {
    return {
      success: false,
      error: "That Apple ID email is already linked to another person in this workspace.",
    };
  }
}

export async function findWorkspaceRowsForLinkedEmail(email: string) {
  const cleanEmail = sanitizePersonEmail(email);
  if (!cleanEmail) return [];
  const db = getDb();
  return db
    .select({
      slug: schema.organizations.slug,
      orgName: schema.organizations.name,
      isHidden: schema.organizations.isHidden,
      fullName: schema.people.fullName,
      firstName: schema.people.firstName,
      lastName: schema.people.lastName,
      roles: schema.people.roles,
    })
    .from(schema.userIdentities)
    .innerJoin(schema.people, eq(schema.userIdentities.personId, schema.people.id))
    .innerJoin(
      schema.organizations,
      eq(schema.userIdentities.organizationId, schema.organizations.id)
    )
    .where(sql`lower(${schema.userIdentities.linkedEmail}) = ${cleanEmail}`);
}
