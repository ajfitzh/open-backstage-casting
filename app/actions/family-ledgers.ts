// app/actions/family-ledgers.ts
"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/app/lib/auth-guard";
import { isPostgresEnabled } from "@/db";
import {
  addFamilyLedgerEntryPg,
  deleteFamilyLedgerEntryPg,
  issueFamilySeasonPassPg,
  redeemFamilySeasonPassPg,
  restoreFamilySeasonPassRedemptionPg,
  toggleRevokeFamilySeasonPassPg,
  updateSiblingDiscountRulePg,
} from "@/app/lib/db/family-ledgers-repo";
import type {
  LedgerEntryCategory,
  OrganizationLedgersState,
  SiblingDiscountRule,
} from "@/app/lib/family-ledger-helpers";

const categorySchema = z.enum([
  "tuition",
  "production-fee",
  "season-pass",
  "ticket-credit",
  "costume-fee",
  "scholarship-credit",
  "payment",
  "refund",
]);

const addEntrySchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  familyId: z.number().int().positive(),
  seasonId: z.number().int().positive().nullable().optional(),
  productionId: z.number().int().positive().nullable().optional(),
  productionTitle: z.string().trim().max(140).nullable().optional(),
  category: categorySchema,
  description: z.string().trim().min(2).max(200),
  amountCents: z.number().int().positive().max(100_000_000),
  entryDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date format."),
  dueDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  referenceNote: z.string().trim().max(120).nullable().optional(),
});

const deleteEntrySchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  entryId: z.string().trim().min(1).max(64),
});

const issuePassSchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  familyId: z.number().int().positive(),
  seasonId: z.number().int().positive().nullable().optional(),
  seasonLabel: z.string().trim().max(100),
  passName: z.string().trim().min(2).max(140),
  totalCredits: z.number().int().min(1).max(500),
  expiresDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  priceCents: z.number().int().min(0).max(100_000_000),
  postChargeToLedger: z.boolean().default(true),
});

const redeemPassSchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  passId: z.string().trim().min(1).max(64),
  credits: z.number().int().min(1).max(100),
  productionId: z.number().int().positive().nullable().optional(),
  productionTitle: z.string().trim().min(1).max(140),
  performanceLabel: z.string().trim().max(120).optional(),
});

const restoreRedemptionSchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  passId: z.string().trim().min(1).max(64),
  redemptionId: z.string().trim().min(1).max(64),
});

const toggleRevokeSchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  passId: z.string().trim().min(1).max(64),
  revoked: z.boolean(),
});

const siblingRuleSchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  rule: z.object({
    mode: z.enum(["percent", "flat"]),
    secondChildValue: z.number().int().min(0).max(1_000_000),
    thirdPlusChildValue: z.number().int().min(0).max(1_000_000),
  }),
});

function revalidateLedgerRoutes(tenant: string) {
  revalidatePath(`/${tenant}/reports/ledgers`);
  revalidatePath(`/${tenant}/reports`);
}

export async function addFamilyLedgerEntryAction(input: {
  tenant: string;
  familyId: number;
  seasonId?: number | null;
  productionId?: number | null;
  productionTitle?: string | null;
  category: LedgerEntryCategory;
  description: string;
  amountCents: number;
  entryDate: string;
  dueDate?: string | null;
  referenceNote?: string | null;
}): Promise<{ success: boolean; state?: OrganizationLedgersState; error?: string }> {
  const parsed = addEntrySchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid ledger entry.",
    };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_financials");
  if (!guard.ok) return { success: false, error: guard.error };
  if (!isPostgresEnabled()) return { success: false, error: "PostgreSQL is required." };

  const res = await addFamilyLedgerEntryPg(parsed.data.tenant, {
    ...parsed.data,
    createdBy: guard.user.email || guard.user.name || "finance",
  });
  if (res.success) revalidateLedgerRoutes(parsed.data.tenant);
  return res;
}

export async function deleteFamilyLedgerEntryAction(input: {
  tenant: string;
  entryId: string;
}): Promise<{ success: boolean; state?: OrganizationLedgersState; error?: string }> {
  const parsed = deleteEntrySchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || "Invalid entry ID." };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_financials");
  if (!guard.ok) return { success: false, error: guard.error };
  if (!isPostgresEnabled()) return { success: false, error: "PostgreSQL is required." };

  const res = await deleteFamilyLedgerEntryPg(parsed.data.tenant, parsed.data.entryId);
  if (res.success) revalidateLedgerRoutes(parsed.data.tenant);
  return res;
}

export async function issueFamilySeasonPassAction(input: {
  tenant: string;
  familyId: number;
  seasonId?: number | null;
  seasonLabel: string;
  passName: string;
  totalCredits: number;
  expiresDate?: string | null;
  priceCents: number;
  postChargeToLedger: boolean;
}): Promise<{ success: boolean; state?: OrganizationLedgersState; error?: string }> {
  const parsed = issuePassSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid season pass details.",
    };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_financials");
  if (!guard.ok) return { success: false, error: guard.error };
  if (!isPostgresEnabled()) return { success: false, error: "PostgreSQL is required." };

  const res = await issueFamilySeasonPassPg(parsed.data.tenant, {
    ...parsed.data,
    issuedBy: guard.user.email || guard.user.name || "finance",
  });
  if (res.success) revalidateLedgerRoutes(parsed.data.tenant);
  return res;
}

export async function redeemFamilySeasonPassAction(input: {
  tenant: string;
  passId: string;
  credits: number;
  productionId?: number | null;
  productionTitle: string;
  performanceLabel?: string;
}): Promise<{ success: boolean; state?: OrganizationLedgersState; error?: string }> {
  const parsed = redeemPassSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid credit redemption request.",
    };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_financials");
  if (!guard.ok) return { success: false, error: guard.error };
  if (!isPostgresEnabled()) return { success: false, error: "PostgreSQL is required." };

  const res = await redeemFamilySeasonPassPg(parsed.data.tenant, {
    ...parsed.data,
    redeemedBy: guard.user.email || guard.user.name || "finance",
  });
  if (res.success) revalidateLedgerRoutes(parsed.data.tenant);
  return res;
}

export async function restoreFamilySeasonPassRedemptionAction(input: {
  tenant: string;
  passId: string;
  redemptionId: string;
}): Promise<{ success: boolean; state?: OrganizationLedgersState; error?: string }> {
  const parsed = restoreRedemptionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid restore request.",
    };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_financials");
  if (!guard.ok) return { success: false, error: guard.error };
  if (!isPostgresEnabled()) return { success: false, error: "PostgreSQL is required." };

  const res = await restoreFamilySeasonPassRedemptionPg(parsed.data.tenant, {
    passId: parsed.data.passId,
    redemptionId: parsed.data.redemptionId,
  });
  if (res.success) revalidateLedgerRoutes(parsed.data.tenant);
  return res;
}

export async function toggleRevokeFamilySeasonPassAction(input: {
  tenant: string;
  passId: string;
  revoked: boolean;
}): Promise<{ success: boolean; state?: OrganizationLedgersState; error?: string }> {
  const parsed = toggleRevokeSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Invalid pass status update." };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_financials");
  if (!guard.ok) return { success: false, error: guard.error };
  if (!isPostgresEnabled()) return { success: false, error: "PostgreSQL is required." };

  const res = await toggleRevokeFamilySeasonPassPg(
    parsed.data.tenant,
    parsed.data.passId,
    parsed.data.revoked
  );
  if (res.success) revalidateLedgerRoutes(parsed.data.tenant);
  return res;
}

export async function updateSiblingDiscountRuleAction(input: {
  tenant: string;
  rule: SiblingDiscountRule;
}): Promise<{ success: boolean; state?: OrganizationLedgersState; error?: string }> {
  const parsed = siblingRuleSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid sibling discount rule.",
    };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_financials");
  if (!guard.ok) return { success: false, error: guard.error };
  if (!isPostgresEnabled()) return { success: false, error: "PostgreSQL is required." };

  const res = await updateSiblingDiscountRulePg(parsed.data.tenant, parsed.data.rule);
  if (res.success) revalidateLedgerRoutes(parsed.data.tenant);
  return res;
}
