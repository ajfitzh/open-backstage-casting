// app/lib/db/donors-repo.ts
// PostgreSQL repository for Donor & Sponsor Tracking with strict org isolation.

import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { DonationRow, DonationStatus, DonationType } from "@/db/schema/donors";
import { getOrganizationBySlugPg } from "./core-repo";
import {
  computeDonationSummary,
  MAX_DONATION_MESSAGE_LENGTH,
} from "@/app/lib/donations-helpers";

export interface RecordPaidDonationInput {
  organizationId: number;
  productionId?: number | null;
  personId?: number | null;
  donorName: string;
  email: string;
  amountCents: number;
  currency?: string;
  type: DonationType;
  sponsorTier?: string | null;
  stripePaymentIntentId?: string | null;
  isAnonymous?: boolean;
  message?: string | null;
}

export interface DonationWithProduction {
  id: number;
  organizationId: number;
  productionId: number | null;
  productionTitle: string | null;
  personId: number | null;
  donorName: string;
  email: string;
  amountCents: number;
  currency: string;
  type: DonationType;
  sponsorTier: string | null;
  status: DonationStatus;
  stripePaymentIntentId: string | null;
  isAnonymous: boolean;
  message: string | null;
  createdAt: Date;
}

/**
 * Normalizes and validates donation fields before persistence.
 */
export function normalizeDonationRecord(input: RecordPaidDonationInput) {
  const donorName = input.donorName.trim() || "Supporter";
  const email = input.email.trim().toLowerCase();
  const amountCents = Math.floor(Number(input.amountCents));
  const currency = (input.currency || "usd").trim().toLowerCase() || "usd";
  const message = input.message?.trim()
    ? input.message.trim().slice(0, MAX_DONATION_MESSAGE_LENGTH)
    : null;
  const sponsorTier = input.sponsorTier?.trim() || null;
  const stripePaymentIntentId = input.stripePaymentIntentId?.trim() || null;

  if (!Number.isInteger(input.organizationId) || input.organizationId <= 0) {
    return { ok: false as const, error: "Valid organizationId is required." };
  }
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    return { ok: false as const, error: "Donation amount must be a positive number of cents." };
  }
  if (!email) {
    return { ok: false as const, error: "Donor email is required." };
  }

  return {
    ok: true as const,
    values: {
      organizationId: input.organizationId,
      productionId:
        input.productionId && Number.isInteger(input.productionId) && input.productionId > 0
          ? input.productionId
          : null,
      personId:
        input.personId && Number.isInteger(input.personId) && input.personId > 0
          ? input.personId
          : null,
      donorName,
      email,
      amountCents,
      currency,
      type: input.type,
      sponsorTier,
      status: "paid" as const,
      stripePaymentIntentId,
      isAnonymous: Boolean(input.isAnonymous),
      message,
    },
  };
}

/**
 * Idempotently records a paid donation (safe for Stripe webhook retries when
 * `stripePaymentIntentId` is supplied).
 */
export async function recordPaidDonationPg(
  input: RecordPaidDonationInput
): Promise<
  | { success: true; donation: DonationRow; alreadyRecorded: boolean }
  | { success: false; error: string }
> {
  const normalized = normalizeDonationRecord(input);
  if (!normalized.ok) {
    return { success: false, error: normalized.error };
  }

  const db = getDb();
  const { values } = normalized;

  if (values.stripePaymentIntentId) {
    const [inserted] = await db
      .insert(schema.donations)
      .values(values)
      .onConflictDoNothing({ target: schema.donations.stripePaymentIntentId })
      .returning();

    if (inserted) {
      return { success: true, donation: inserted, alreadyRecorded: false };
    }

    const [existing] = await db
      .select()
      .from(schema.donations)
      .where(
        and(
          eq(schema.donations.organizationId, values.organizationId),
          eq(schema.donations.stripePaymentIntentId, values.stripePaymentIntentId)
        )
      )
      .limit(1);

    if (existing) {
      return { success: true, donation: existing, alreadyRecorded: true };
    }

    return {
      success: false,
      error: "Payment intent is already recorded for another organization.",
    };
  }

  const [inserted] = await db.insert(schema.donations).values(values).returning();
  return { success: true, donation: inserted, alreadyRecorded: false };
}

/**
 * Looks up a donation by Stripe PaymentIntent ID scoped to the tenant organization.
 */
export async function getDonationByPaymentIntentPg(
  tenantSlug: string,
  stripePaymentIntentId: string
): Promise<DonationRow | null> {
  if (!stripePaymentIntentId) return null;
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;

  const db = getDb();
  const [row] = await db
    .select()
    .from(schema.donations)
    .where(
      and(
        eq(schema.donations.organizationId, org.id),
        eq(schema.donations.stripePaymentIntentId, stripePaymentIntentId)
      )
    )
    .limit(1);

  return row ?? null;
}

/**
 * Lists donations & sponsors for an organization with production titles and
 * rolled-up totals per production.
 */
export async function listDonationsByOrgPg(
  tenantSlug: string,
  options?: { productionId?: number | null }
) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;

  const db = getDb();
  const prodRows = await db
    .select({
      id: schema.productions.id,
      title: schema.productions.title,
    })
    .from(schema.productions)
    .where(eq(schema.productions.organizationId, org.id))
    .orderBy(desc(schema.productions.id));

  const prodTitleMap = new Map(prodRows.map((p) => [p.id, p.title]));

  const conditions = [eq(schema.donations.organizationId, org.id)];
  if (
    options?.productionId &&
    Number.isInteger(options.productionId) &&
    options.productionId > 0
  ) {
    conditions.push(eq(schema.donations.productionId, options.productionId));
  }

  const donationRows = await db
    .select()
    .from(schema.donations)
    .where(and(...conditions))
    .orderBy(desc(schema.donations.createdAt), desc(schema.donations.id));

  const donations: DonationWithProduction[] = donationRows.map((row) => ({
    id: row.id,
    organizationId: row.organizationId,
    productionId: row.productionId,
    productionTitle: row.productionId ? prodTitleMap.get(row.productionId) ?? null : null,
    personId: row.personId,
    donorName: row.donorName,
    email: row.email,
    amountCents: row.amountCents,
    currency: row.currency,
    type: row.type,
    sponsorTier: row.sponsorTier,
    status: row.status,
    stripePaymentIntentId: row.stripePaymentIntentId,
    isAnonymous: row.isAnonymous,
    message: row.message,
    createdAt: row.createdAt,
  }));

  const summary = computeDonationSummary(donations);

  return {
    org: {
      id: org.id,
      name: org.name,
      slug: org.slug,
    },
    donations,
    productions: prodRows,
    summary,
  };
}

/**
 * Updates a donation status within the caller's organization (e.g. paid -> refunded).
 */
export async function updateDonationStatusPg(
  tenantSlug: string,
  donationId: number,
  status: DonationStatus
): Promise<{ success: true; donation: DonationRow } | { success: false; error: string }> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { success: false, error: "Organization not found." };

  const db = getDb();
  const [updated] = await db
    .update(schema.donations)
    .set({ status })
    .where(
      and(
        eq(schema.donations.organizationId, org.id),
        eq(schema.donations.id, donationId)
      )
    )
    .returning();

  if (!updated) {
    return { success: false, error: "Donation not found." };
  }

  return { success: true, donation: updated };
}
