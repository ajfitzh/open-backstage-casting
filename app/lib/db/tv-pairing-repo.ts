import crypto from "node:crypto";
import { and, desc, eq, gt } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";

const DUMMY_POLL_TOKEN_HASH = "0".repeat(64);

export type TvPairPollDecision =
  | { outcome: "pending" }
  | { outcome: "expired" }
  | {
      outcome: "approved";
      id: number;
      tenant: string;
      productionId: number;
      approvedByEmail: string | null;
    };

export function hashTvPollToken(pollToken: string): string {
  return crypto.createHash("sha256").update(pollToken).digest("hex");
}

function asDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function hashesEqual(storedHex: string, providedHex: string): boolean {
  const right = Buffer.from(providedHex);
  const left =
    storedHex.length === providedHex.length ? Buffer.from(storedHex) : Buffer.from(DUMMY_POLL_TOKEN_HASH);
  if (left.length !== right.length) {
    return false;
  }
  return crypto.timingSafeEqual(left, right);
}

export async function hasUnexpiredPendingTvCode(code: string, now = new Date()): Promise<boolean> {
  const db = getDb();
  const [row] = await db
    .select({ id: schema.tvDevicePairings.id })
    .from(schema.tvDevicePairings)
    .where(
      and(
        eq(schema.tvDevicePairings.code, code),
        eq(schema.tvDevicePairings.status, "pending"),
        gt(schema.tvDevicePairings.expiresAt, now)
      )
    )
    .limit(1);
  return Boolean(row);
}

export async function insertPendingTvPairing(input: {
  code: string;
  pollTokenHash: string;
  expiresAt: Date;
}): Promise<{ id: number; code: string; expiresAt: Date }> {
  const db = getDb();
  const [row] = await db
    .insert(schema.tvDevicePairings)
    .values({
      code: input.code,
      pollTokenHash: input.pollTokenHash,
      status: "pending",
      expiresAt: input.expiresAt,
    })
    .returning({
      id: schema.tvDevicePairings.id,
      code: schema.tvDevicePairings.code,
      expiresAt: schema.tvDevicePairings.expiresAt,
    });

  if (!row) {
    throw new Error("Could not insert TV pairing.");
  }

  return { id: row.id, code: row.code, expiresAt: asDate(row.expiresAt) };
}

export async function findTenantProductionForTvPair(
  tenantSlug: string,
  productionId: number
): Promise<
  | { ok: true; organizationId: number }
  | { ok: false; reason: "workspace" | "production" }
> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { ok: false, reason: "workspace" };

  const db = getDb();
  const [production] = await db
    .select({ id: schema.productions.id })
    .from(schema.productions)
    .where(
      and(eq(schema.productions.id, productionId), eq(schema.productions.organizationId, org.id))
    )
    .limit(1);

  if (!production) return { ok: false, reason: "production" };
  return { ok: true, organizationId: org.id };
}

export async function approvePendingTvPairing(input: {
  code: string;
  organizationId: number;
  productionId: number;
  approvedByEmail: string;
  now?: Date;
}): Promise<boolean> {
  const now = input.now ?? new Date();
  const db = getDb();
  const [candidate] = await db
    .select({ id: schema.tvDevicePairings.id })
    .from(schema.tvDevicePairings)
    .where(
      and(
        eq(schema.tvDevicePairings.code, input.code),
        eq(schema.tvDevicePairings.status, "pending"),
        gt(schema.tvDevicePairings.expiresAt, now)
      )
    )
    .orderBy(desc(schema.tvDevicePairings.createdAt))
    .limit(1);

  if (!candidate) return false;

  const [updated] = await db
    .update(schema.tvDevicePairings)
    .set({
      organizationId: input.organizationId,
      productionId: input.productionId,
      approvedByEmail: input.approvedByEmail,
      status: "approved",
    })
    .where(
      and(
        eq(schema.tvDevicePairings.id, candidate.id),
        eq(schema.tvDevicePairings.status, "pending"),
        gt(schema.tvDevicePairings.expiresAt, now)
      )
    )
    .returning({ id: schema.tvDevicePairings.id });

  return Boolean(updated);
}

export async function resolveTvPairPoll(
  code: string,
  pollToken: string,
  now = new Date()
): Promise<TvPairPollDecision> {
  const db = getDb();
  const rows = await db
    .select({
      id: schema.tvDevicePairings.id,
      pollTokenHash: schema.tvDevicePairings.pollTokenHash,
      productionId: schema.tvDevicePairings.productionId,
      status: schema.tvDevicePairings.status,
      expiresAt: schema.tvDevicePairings.expiresAt,
      approvedByEmail: schema.tvDevicePairings.approvedByEmail,
      tenantSlug: schema.organizations.slug,
    })
    .from(schema.tvDevicePairings)
    .leftJoin(
      schema.organizations,
      eq(schema.tvDevicePairings.organizationId, schema.organizations.id)
    )
    .where(eq(schema.tvDevicePairings.code, code))
    .orderBy(desc(schema.tvDevicePairings.createdAt))
    .limit(8);

  const providedHex = hashTvPollToken(pollToken);
  const targets = rows.length > 0 ? rows : [null];
  let matched: (typeof rows)[number] | null = null;

  for (let index = 0; index < targets.length; index += 1) {
    const row = rows[index];
    const stored = row?.pollTokenHash ?? DUMMY_POLL_TOKEN_HASH;
    const equal = hashesEqual(stored, providedHex);
    if (equal && row && matched === null) {
      matched = row;
    }
  }

  if (!matched) {
    return { outcome: "pending" };
  }

  const expiresAt = asDate(matched.expiresAt);
  const timedOut = expiresAt.getTime() <= now.getTime();
  if (matched.status === "consumed" || matched.status === "expired" || timedOut) {
    return { outcome: "expired" };
  }

  if (
    matched.status === "approved" &&
    typeof matched.productionId === "number" &&
    matched.productionId > 0 &&
    matched.tenantSlug
  ) {
    return {
      outcome: "approved",
      id: matched.id,
      tenant: matched.tenantSlug,
      productionId: matched.productionId,
      approvedByEmail: matched.approvedByEmail,
    };
  }

  return { outcome: "pending" };
}

export async function consumeApprovedTvPairing(id: number): Promise<boolean> {
  const db = getDb();
  const [updated] = await db
    .update(schema.tvDevicePairings)
    .set({ status: "consumed" })
    .where(and(eq(schema.tvDevicePairings.id, id), eq(schema.tvDevicePairings.status, "approved")))
    .returning({ id: schema.tvDevicePairings.id });
  return Boolean(updated);
}
