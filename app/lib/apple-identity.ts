// Resolve a Sign in with Apple identity onto an existing workspace person
// without overwriting that person's primary email or Google login.

import {
  createGoogleUserPg,
  findBestPersonForLogin,
  getOrganizationBySlugPg,
} from "@/app/lib/db/core-repo";
import { derivePrimaryAppRole } from "@/app/lib/db/role-helpers";
import {
  captureIdentitySubject,
  findIdentityByLinkedEmail,
  findIdentityByProviderSubject,
  findPersonRowById,
  recordAppleIdentityForPerson,
  touchIdentityLastUsed,
} from "@/app/lib/db/user-identities-repo";
import { toMediaUrl } from "@/app/lib/spaces-media";
import { sanitizePersonEmail } from "@/app/lib/person-email";

export interface AppleSignInIdentity {
  sub: string;
  email?: string | null;
  name?: string | null;
}

export interface ResolvedAppleUser {
  id: string;
  personId: number;
  name: string;
  email: string;
  image: string | null;
  role: string;
  appPassword: string | null;
  created: boolean;
}

export interface AppleIdentityLookups {
  getOrganizationBySlug: typeof getOrganizationBySlugPg;
  findIdentityByProviderSubject: typeof findIdentityByProviderSubject;
  findIdentityByLinkedEmail: typeof findIdentityByLinkedEmail;
  findPersonRowById: typeof findPersonRowById;
  findBestPersonForLogin: typeof findBestPersonForLogin;
  captureIdentitySubject: typeof captureIdentitySubject;
  recordAppleIdentityForPerson: typeof recordAppleIdentityForPerson;
  touchIdentityLastUsed: typeof touchIdentityLastUsed;
  createGoogleUser: typeof createGoogleUserPg;
}

const defaultLookups: AppleIdentityLookups = {
  getOrganizationBySlug: getOrganizationBySlugPg,
  findIdentityByProviderSubject,
  findIdentityByLinkedEmail,
  findPersonRowById,
  findBestPersonForLogin,
  captureIdentitySubject,
  recordAppleIdentityForPerson,
  touchIdentityLastUsed,
  createGoogleUser: createGoogleUserPg,
};

function personLoginEmail(
  person: { email?: string | null; secondaryEmail?: string | null },
  fallback: string
): string {
  return (
    sanitizePersonEmail(person.email) ||
    sanitizePersonEmail(person.secondaryEmail) ||
    fallback
  );
}

function toResolvedUser(
  person: {
    id: number;
    baserowId?: number | null;
    fullName?: string | null;
    firstName?: string | null;
    lastName?: string | null;
    email?: string | null;
    secondaryEmail?: string | null;
    headshotUrl?: string | null;
    roles?: string[] | null;
    passwordHash?: string | null;
  },
  fallbackEmail: string,
  fallbackName: string,
  created: boolean
): ResolvedAppleUser {
  const email = personLoginEmail(person, fallbackEmail);
  return {
    id: (person.baserowId ?? person.id).toString(),
    personId: person.id,
    name:
      person.fullName?.trim() ||
      `${person.firstName || ""} ${person.lastName || ""}`.trim() ||
      fallbackName ||
      email,
    email,
    image: toMediaUrl(person.headshotUrl) || null,
    role: derivePrimaryAppRole(person.roles || []),
    appPassword: person.passwordHash || null,
    created,
  };
}

/**
 * Apple account lookup order:
 * 1. identity.provider_subject = Apple `sub`
 * 2. identity.linked_email = token email (then capture `sub`)
 * 3. existing primary/secondary email match (then record identity + `sub`)
 * 4. optional auto-create, only when none of the above match
 *
 * Never writes people.email.
 */
export async function resolveAppleUserForTenant(
  tenantSlug: string,
  identity: AppleSignInIdentity,
  options?: { autoCreate?: boolean; lookups?: AppleIdentityLookups }
): Promise<ResolvedAppleUser | null> {
  const lookups = options?.lookups ?? defaultLookups;
  const org = await lookups.getOrganizationBySlug(tenantSlug);
  if (!org) return null;

  const sub = (identity.sub || "").trim();
  if (!sub) return null;
  const email = sanitizePersonEmail(identity.email) || "";
  const displayName =
    (identity.name || "").trim() || (email ? email.split("@")[0] : "") || "Member";

  const bySub = await lookups.findIdentityByProviderSubject(org.id, "apple", sub);
  if (bySub) {
    const person =
      (await lookups.findBestPersonForLogin(org.id, email || bySub.linkedEmail || "", sub)) ||
      (await lookups.findPersonRowById(org.id, bySub.personId));
    if (!person) return null;
    await lookups.touchIdentityLastUsed(bySub.id, org.id);
    return toResolvedUser(person, email, displayName, false);
  }

  if (email) {
    const byLinkedEmail = await lookups.findIdentityByLinkedEmail(org.id, "apple", email);
    if (byLinkedEmail) {
      const person =
        (await lookups.findBestPersonForLogin(org.id, email, sub)) ||
        (await lookups.findPersonRowById(org.id, byLinkedEmail.personId));
      if (!person) return null;
      await lookups.captureIdentitySubject({
        identityId: byLinkedEmail.id,
        organizationId: org.id,
        providerSubject: sub,
        linkedEmail: email,
      });
      return toResolvedUser(person, email, displayName, false);
    }

    const byPrimaryEmail = await lookups.findBestPersonForLogin(org.id, email, sub);
    if (byPrimaryEmail) {
      await lookups.recordAppleIdentityForPerson({
        organizationId: org.id,
        personId: byPrimaryEmail.id,
        providerSubject: sub,
        linkedEmail: email,
      });
      return toResolvedUser(byPrimaryEmail, email, displayName, false);
    }
  } else {
    const bySubLookup = await lookups.findBestPersonForLogin(org.id, "", sub);
    if (bySubLookup) {
      return toResolvedUser(bySubLookup, email, displayName, false);
    }
  }

  if (!options?.autoCreate || !email) return null;

  await lookups.createGoogleUser(tenantSlug, {
    email,
    name: displayName,
  });
  const created = await lookups.findBestPersonForLogin(org.id, email, sub);
  if (!created) return null;
  await lookups.recordAppleIdentityForPerson({
    organizationId: org.id,
    personId: created.id,
    providerSubject: sub,
    linkedEmail: email,
  });
  return toResolvedUser(created, email, displayName, true);
}
