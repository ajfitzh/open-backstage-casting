// app/actions/committees.ts
"use server";

import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { revalidatePath, revalidateTag } from "next/cache";
import { requireAuthenticatedUser, requirePermission } from "@/app/lib/auth-guard";
import { tenantConfigCacheTag } from "@/app/lib/cache-tags";
import {
  addCommitteeVolunteerPg,
  deleteCommitteeVolunteerPg,
  saveCommitteeAssignmentsPg,
  submitCommitteeReportPg,
  updateCommitteeVolunteerPg,
} from "@/app/lib/db/operations-repo";
import {
  addCommitteeVolunteerSchema,
  deleteCommitteeVolunteerSchema,
  formatZodError,
  saveCommitteeAssignmentsSchema,
  saveCommitteeBudgetsSchema,
  saveCommitteeTargetsSchema,
  saveVenueCostEstimatesSchema,
  submitCommitteeReportSchema,
  updateCommitteeVolunteerSchema,
} from "@/app/lib/action-schemas";

export interface SubmitCommitteeReportInput {
  productionId?: number | string | null;
  submitterId?: number | string | null;
  committeeName: string;
  phase?: string;
  progressUpdate?: string;
  attendanceNotes?: string;
  blockers?: string;
  completion?: number | string;
  moneySpent?: number | string;
}

export async function submitCommitteeReport(
  tenant: string,
  data: SubmitCommitteeReportInput
) {
  const parsed = submitCommitteeReportSchema.safeParse({ tenant, data });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const authGuard = await requireAuthenticatedUser();
  if (!authGuard.ok) return { success: false as const, error: authGuard.error };

  try {
    return await submitCommitteeReportPg(parsed.data.tenant, parsed.data.data);
  } catch (error) {
    console.error("Report Submission Error:", error);
    return { success: false as const, error: "An unexpected error occurred." };
  }
}

export async function saveCommitteeAssignments(
  tenant: string,
  phase: "Pre-Show" | "Show Week",
  assignments: Record<number, string>,
  chairs: Record<number, boolean>
) {
  const parsed = saveCommitteeAssignmentsSchema.safeParse({
    tenant,
    phase,
    assignments,
    chairs,
  });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "manage_committees");
  if (!guard.ok) return { success: false as const, error: guard.error };

  if (process.env.ENABLE_DRY_RUN === "true") {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return { success: true };
  }

  try {
    const res = await saveCommitteeAssignmentsPg(
      parsed.data.tenant,
      parsed.data.phase,
      parsed.data.assignments as Record<number, string>,
      parsed.data.chairs as Record<number, boolean>
    );
    if (res.success) {
      revalidatePath("/[tenant]/(main)/(staff)/committees", "page");
    }
    return res;
  } catch (error) {
    console.error("Committee Assignment Save Error:", error);
    return { success: false as const, error: "Failed to save committee assignments." };
  }
}

export async function addCommitteeVolunteer(
  tenant: string,
  data: { name: string; email: string; phone: string }
) {
  const parsed = addCommitteeVolunteerSchema.safeParse({ tenant, data });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "manage_committees");
  if (!guard.ok) return { success: false as const, error: guard.error };

  try {
    const res = await addCommitteeVolunteerPg(parsed.data.tenant, parsed.data.data);
    revalidatePath("/[tenant]/(main)/(staff)/committees", "page");
    return res;
  } catch (error) {
    console.error("Add Committee Volunteer Error:", error);
    return { success: false as const, error: "Failed to add committee volunteer." };
  }
}

export async function updateCommitteeVolunteer(
  tenant: string,
  rowId: number,
  data: { name: string; email: string; phone: string }
) {
  const parsed = updateCommitteeVolunteerSchema.safeParse({ tenant, rowId, data });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "manage_committees");
  if (!guard.ok) return { success: false as const, error: guard.error };

  try {
    const res = await updateCommitteeVolunteerPg(
      parsed.data.tenant,
      parsed.data.rowId,
      parsed.data.data
    );
    revalidatePath("/[tenant]/(main)/(staff)/committees", "page");
    return res;
  } catch (error) {
    console.error("Update Committee Volunteer Error:", error);
    return { success: false as const, error: "Failed to update committee volunteer." };
  }
}

export async function deleteCommitteeVolunteer(tenant: string, rowId: number) {
  const parsed = deleteCommitteeVolunteerSchema.safeParse({ tenant, rowId });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "manage_committees");
  if (!guard.ok) return { success: false as const, error: guard.error };

  try {
    const res = await deleteCommitteeVolunteerPg(parsed.data.tenant, parsed.data.rowId);
    revalidatePath("/[tenant]/(main)/(staff)/committees", "page");
    return res;
  } catch (error) {
    console.error("Delete Committee Volunteer Error:", error);
    return { success: false as const, error: "Failed to delete committee volunteer." };
  }
}

export async function saveCommitteeTargetsAction(
  tenant: string,
  productionId: number,
  targets: Record<string, number>
) {
  const parsed = saveCommitteeTargetsSchema.safeParse({ tenant, productionId, targets });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "manage_committees");
  if (!guard.ok) return { success: false as const, error: guard.error };

  try {
    const org = await getOrganizationBySlugPg(parsed.data.tenant);
    if (!org) return { success: false as const, error: "Organization not found." };

    const cleanTargets: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed.data.targets)) {
      if (typeof v === "number" && Number.isFinite(v) && v >= 0) {
        cleanTargets[k] = Math.round(v);
      }
    }

    const currentSettings = (org.settings || {}) as Record<string, any>;
    const existingByShow = (currentSettings.committeeTargetsByShow || {}) as Record<
      string,
      Record<string, number>
    >;

    const db = getDb();
    await db
      .update(schema.organizations)
      .set({
        settings: {
          ...currentSettings,
          committeeTargetsByShow: {
            ...existingByShow,
            [String(parsed.data.productionId)]: cleanTargets,
          },
        },
        updatedAt: new Date(),
      })
      .where(eq(schema.organizations.id, org.id));

    revalidateTag(tenantConfigCacheTag(org.slug));
    return { success: true as const };
  } catch (error) {
    console.error("Save Committee Targets Error:", error);
    return { success: false as const, error: "Failed to save committee targets." };
  }
}

export async function saveVenueCostEstimatesAction(
  tenant: string,
  estimates: Record<number, number>
) {
  const parsed = saveVenueCostEstimatesSchema.safeParse({ tenant, estimates });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requireAuthenticatedUser();
  if (!guard.ok) return { success: false as const, error: guard.error };

  try {
    const org = await getOrganizationBySlugPg(parsed.data.tenant);
    if (!org) return { success: false as const, error: "Organization not found." };

    const cleanEstimates: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed.data.estimates)) {
      if (typeof v === "number" && Number.isFinite(v) && v >= 0) {
        cleanEstimates[String(k)] = Math.round(v);
      }
    }

    const currentSettings = (org.settings || {}) as Record<string, any>;
    const db = getDb();
    await db
      .update(schema.organizations)
      .set({
        settings: {
          ...currentSettings,
          venueCostEstimates: cleanEstimates,
        },
        updatedAt: new Date(),
      })
      .where(eq(schema.organizations.id, org.id));

    revalidateTag(tenantConfigCacheTag(org.slug));
    return { success: true as const };
  } catch (error) {
    console.error("Save Venue Cost Estimates Error:", error);
    return { success: false as const, error: "Failed to save venue cost estimates." };
  }
}

export async function saveCommitteeBudgetsAction(
  tenant: string,
  productionId: number,
  budgets: Record<string, number>
) {
  const parsed = saveCommitteeBudgetsSchema.safeParse({ tenant, productionId, budgets });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "manage_committees",
    parsed.data.productionId
  );
  if (!guard.ok) return { success: false as const, error: guard.error };

  try {
    const org = await getOrganizationBySlugPg(parsed.data.tenant);
    if (!org) return { success: false as const, error: "Organization not found." };

    const cleanBudgets: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed.data.budgets)) {
      const cleanName = k.trim();
      if (cleanName && typeof v === "number" && Number.isFinite(v) && v >= 0) {
        cleanBudgets[cleanName] = Math.round(v);
      }
    }

    const currentSettings = (org.settings || {}) as Record<string, unknown>;
    const existingByShow = (currentSettings.committeeBudgetsByShow || {}) as Record<
      string,
      Record<string, number>
    >;

    const db = getDb();
    await db
      .update(schema.organizations)
      .set({
        settings: {
          ...currentSettings,
          committeeBudgetsByShow: {
            ...existingByShow,
            [String(parsed.data.productionId)]: cleanBudgets,
          },
        },
        updatedAt: new Date(),
      })
      .where(eq(schema.organizations.id, org.id));

    revalidateTag(tenantConfigCacheTag(org.slug));
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/committees/reports`);
    return { success: true as const, budgets: cleanBudgets };
  } catch (error) {
    console.error("Save Committee Budgets Error:", error);
    return { success: false as const, error: "Failed to save committee budgets." };
  }
}

