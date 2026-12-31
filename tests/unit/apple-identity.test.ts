import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  resolveAppleUserForTenant,
  type AppleIdentityLookups,
} from "../../app/lib/apple-identity.ts";

type Person = {
  id: number;
  organizationId: number;
  baserowId: number | null;
  fullName: string;
  firstName: string;
  lastName: string;
  email: string | null;
  secondaryEmail: string | null;
  headshotUrl: string | null;
  roles: string[];
  passwordHash: string | null;
};

type Identity = {
  id: number;
  organizationId: number;
  personId: number;
  provider: "apple" | "google";
  providerSubject: string | null;
  linkedEmail: string | null;
  createdAt: Date;
  lastUsedAt: Date | null;
};

function makeStore(seed?: { people?: Person[]; identities?: Identity[] }) {
  const orgs = [
    { id: 1, slug: "alpha", name: "Alpha" },
    { id: 2, slug: "beta", name: "Beta" },
  ];
  const people = [...(seed?.people ?? [])];
  const identities = [...(seed?.identities ?? [])];
  let nextPersonId = Math.max(0, ...people.map((p) => p.id)) + 1;
  let nextIdentityId = Math.max(0, ...identities.map((i) => i.id)) + 1;
  const createdEmails: string[] = [];

  const lookups: AppleIdentityLookups = {
    getOrganizationBySlug: async (slug: string) =>
      (orgs.find((org) => org.slug === slug) as never) ?? null,
    findIdentityByProviderSubject: async (organizationId, _provider, sub) =>
      identities.find(
        (row) =>
          row.organizationId === organizationId &&
          row.provider === "apple" &&
          row.providerSubject === sub
      ) ?? null,
    findIdentityByLinkedEmail: async (organizationId, _provider, email) => {
      const clean = email.trim().toLowerCase();
      return (
        identities.find(
          (row) =>
            row.organizationId === organizationId &&
            row.provider === "apple" &&
            (row.linkedEmail || "").toLowerCase() === clean
        ) ?? null
      );
    },
    findPersonRowById: async (organizationId, personId) =>
      (people.find(
        (person) => person.organizationId === organizationId && person.id === personId
      ) as never) ?? null,
    findBestPersonForLogin: async (organizationId, lookup, appleSub) => {
      const clean = (lookup || "").trim().toLowerCase();
      const sub = (appleSub || "").trim();
      const matches = people.filter((person) => {
        if (person.organizationId !== organizationId) return false;
        const emailMatch =
          Boolean(clean) &&
          ((person.email || "").toLowerCase() === clean ||
            (person.secondaryEmail || "").toLowerCase() === clean);
        const identityMatch = identities.some(
          (identity) =>
            identity.organizationId === organizationId &&
            identity.personId === person.id &&
            ((clean && (identity.linkedEmail || "").toLowerCase() === clean) ||
              (sub && identity.providerSubject === sub) ||
              (lookup && identity.providerSubject === lookup.trim()))
        );
        return emailMatch || identityMatch;
      });
      const expanded = [...matches];
      for (const person of matches) {
        for (const sibling of people) {
          if (sibling.organizationId !== organizationId) continue;
          if (expanded.some((row) => row.id === sibling.id)) continue;
          const shared =
            (person.email &&
              (sibling.email === person.email || sibling.secondaryEmail === person.email)) ||
            (person.secondaryEmail &&
              (sibling.email === person.secondaryEmail ||
                sibling.secondaryEmail === person.secondaryEmail));
          if (shared) expanded.push(sibling);
        }
      }
      expanded.sort((a, b) => {
        const score = (person: Person) => {
          if (person.roles.includes("Admin")) return 1000;
          if (person.roles.includes("Guest")) return 0;
          return 200;
        };
        return score(b) - score(a) || a.id - b.id;
      });
      return (expanded[0] as never) ?? null;
    },
    captureIdentitySubject: async ({ identityId, organizationId, providerSubject, linkedEmail }) => {
      const row = identities.find(
        (identity) => identity.id === identityId && identity.organizationId === organizationId
      );
      if (!row) return null;
      row.providerSubject = providerSubject;
      row.lastUsedAt = new Date();
      if (linkedEmail) row.linkedEmail = linkedEmail;
      return row;
    },
    recordAppleIdentityForPerson: async ({
      organizationId,
      personId,
      providerSubject,
      linkedEmail,
    }) => {
      const existing = identities.find(
        (row) =>
          row.organizationId === organizationId &&
          row.personId === personId &&
          row.provider === "apple"
      );
      if (existing) {
        existing.providerSubject = providerSubject;
        existing.lastUsedAt = new Date();
        if (linkedEmail) existing.linkedEmail = linkedEmail;
        return existing;
      }
      const created: Identity = {
        id: nextIdentityId++,
        organizationId,
        personId,
        provider: "apple",
        providerSubject,
        linkedEmail: linkedEmail ?? null,
        createdAt: new Date(),
        lastUsedAt: new Date(),
      };
      identities.push(created);
      return created;
    },
    touchIdentityLastUsed: async (identityId, organizationId) => {
      const row = identities.find(
        (identity) => identity.id === identityId && identity.organizationId === organizationId
      );
      if (row) row.lastUsedAt = new Date();
    },
    createGoogleUser: async (tenantSlug, googleUser) => {
      const org = orgs.find((row) => row.slug === tenantSlug);
      if (!org) return null;
      const email = (googleUser.email || "").trim().toLowerCase();
      createdEmails.push(email);
      const created: Person = {
        id: nextPersonId++,
        organizationId: org.id,
        baserowId: null,
        fullName: googleUser.name || "Unknown User",
        firstName: "Unknown",
        lastName: "User",
        email,
        secondaryEmail: null,
        headshotUrl: null,
        roles: ["Guest"],
        passwordHash: null,
      };
      people.push(created);
      return created as never;
    },
  };

  return { lookups, people, identities, createdEmails };
}

const parent: Person = {
  id: 10,
  organizationId: 1,
  baserowId: 100,
  fullName: "Pat Parent",
  firstName: "Pat",
  lastName: "Parent",
  email: "pat.google@example.com",
  secondaryEmail: null,
  headshotUrl: null,
  roles: ["Parent/Guardian"],
  passwordHash: "hash",
};

describe("Apple identity lookup order", () => {
  it("matches an existing Apple sub before email and keeps the primary email", async () => {
    const store = makeStore({
      people: [parent],
      identities: [
        {
          id: 1,
          organizationId: 1,
          personId: 10,
          provider: "apple",
          providerSubject: "apple-sub-1",
          linkedEmail: "pat.apple@icloud.com",
          createdAt: new Date(),
          lastUsedAt: null,
        },
      ],
    });

    const resolved = await resolveAppleUserForTenant(
      "alpha",
      { sub: "apple-sub-1", email: "other@privaterelay.appleid.com" },
      { lookups: store.lookups }
    );

    assert.ok(resolved);
    assert.equal(resolved.email, "pat.google@example.com");
    assert.equal(resolved.personId, 10);
    assert.equal(store.createdEmails.length, 0);
    assert.equal(store.people[0].email, "pat.google@example.com");
  });

  it("matches a staff-linked Apple email, captures sub, and does not create a duplicate Parent", async () => {
    const store = makeStore({
      people: [parent],
      identities: [
        {
          id: 2,
          organizationId: 1,
          personId: 10,
          provider: "apple",
          providerSubject: null,
          linkedEmail: "pat.apple@icloud.com",
          createdAt: new Date(),
          lastUsedAt: null,
        },
      ],
    });

    const resolved = await resolveAppleUserForTenant(
      "alpha",
      { sub: "apple-sub-2", email: "Pat.Apple@iCloud.com", name: "Pat Parent" },
      { autoCreate: true, lookups: store.lookups }
    );

    assert.ok(resolved);
    assert.equal(resolved.email, "pat.google@example.com");
    assert.equal(store.identities[0].providerSubject, "apple-sub-2");
    assert.equal(store.createdEmails.length, 0);
    assert.equal(store.people.length, 1);
  });

  it("falls back to the primary email and records the Apple sub", async () => {
    const store = makeStore({ people: [parent] });

    const resolved = await resolveAppleUserForTenant(
      "alpha",
      { sub: "apple-sub-3", email: "pat.google@example.com" },
      { lookups: store.lookups }
    );

    assert.ok(resolved);
    assert.equal(resolved.personId, 10);
    assert.equal(store.identities.length, 1);
    assert.equal(store.identities[0].providerSubject, "apple-sub-3");
    assert.equal(store.people[0].email, "pat.google@example.com");
  });

  it("does not create a new user when a linked identity already exists", async () => {
    const store = makeStore({
      people: [parent],
      identities: [
        {
          id: 3,
          organizationId: 1,
          personId: 10,
          provider: "apple",
          providerSubject: null,
          linkedEmail: "hidden@privaterelay.appleid.com",
          createdAt: new Date(),
          lastUsedAt: null,
        },
      ],
    });

    const resolved = await resolveAppleUserForTenant(
      "alpha",
      { sub: "apple-sub-4", email: "hidden@privaterelay.appleid.com" },
      { autoCreate: true, lookups: store.lookups }
    );

    assert.ok(resolved);
    assert.equal(store.people.length, 1);
    assert.equal(store.createdEmails.length, 0);
  });

  it("matches a private relay email by sub after the first link", async () => {
    const store = makeStore({
      people: [parent],
      identities: [
        {
          id: 4,
          organizationId: 1,
          personId: 10,
          provider: "apple",
          providerSubject: "apple-sub-relay",
          linkedEmail: "pat.apple@icloud.com",
          createdAt: new Date(),
          lastUsedAt: new Date(),
        },
      ],
    });

    const resolved = await resolveAppleUserForTenant(
      "alpha",
      { sub: "apple-sub-relay", email: "" },
      { lookups: store.lookups }
    );

    assert.ok(resolved);
    assert.equal(resolved.email, "pat.google@example.com");
    assert.equal(store.createdEmails.length, 0);
  });

  it("isolates Apple identities by organization", async () => {
    const betaParent: Person = {
      ...parent,
      id: 20,
      organizationId: 2,
      email: "beta.parent@example.com",
    };
    const store = makeStore({
      people: [parent, betaParent],
      identities: [
        {
          id: 5,
          organizationId: 1,
          personId: 10,
          provider: "apple",
          providerSubject: "shared-sub",
          linkedEmail: "shared.apple@icloud.com",
          createdAt: new Date(),
          lastUsedAt: null,
        },
      ],
    });

    const alpha = await resolveAppleUserForTenant(
      "alpha",
      { sub: "shared-sub", email: "shared.apple@icloud.com" },
      { lookups: store.lookups }
    );
    const beta = await resolveAppleUserForTenant(
      "beta",
      { sub: "shared-sub", email: "shared.apple@icloud.com" },
      { autoCreate: false, lookups: store.lookups }
    );

    assert.equal(alpha?.personId, 10);
    assert.equal(beta, null);
    assert.equal(store.createdEmails.length, 0);
  });

  it("prefers the Admin record when a linked Apple email also matches a Guest row", async () => {
    const guest: Person = {
      ...parent,
      id: 11,
      baserowId: 110,
      fullName: "Pat Guest",
      firstName: "Pat",
      lastName: "Guest",
      roles: ["Guest"],
      passwordHash: null,
    };
    const admin: Person = {
      ...parent,
      id: 12,
      baserowId: 120,
      fullName: "Pat Admin",
      firstName: "Pat",
      lastName: "Admin",
      roles: ["Admin"],
    };
    const store = makeStore({
      people: [guest, admin],
      identities: [
        {
          id: 6,
          organizationId: 1,
          personId: 11,
          provider: "apple",
          providerSubject: null,
          linkedEmail: "pat.apple@icloud.com",
          createdAt: new Date(),
          lastUsedAt: null,
        },
      ],
    });

    const resolved = await resolveAppleUserForTenant(
      "alpha",
      { sub: "apple-sub-admin", email: "pat.apple@icloud.com" },
      { lookups: store.lookups }
    );

    assert.ok(resolved);
    assert.equal(resolved.personId, 12);
    assert.equal(resolved.role, "Admin");
    assert.equal(resolved.email, "pat.google@example.com");
    assert.equal(store.createdEmails.length, 0);
  });

  it("auto-creates only when sub, linked email, and primary email all miss", async () => {
    const store = makeStore({ people: [parent] });
    const resolved = await resolveAppleUserForTenant(
      "alpha",
      { sub: "brand-new-sub", email: "new.apple@icloud.com", name: "New Apple" },
      { autoCreate: true, lookups: store.lookups }
    );
    assert.ok(resolved);
    assert.equal(resolved.created, true);
    assert.equal(store.createdEmails[0], "new.apple@icloud.com");
    assert.equal(store.people.length, 2);
  });
});
