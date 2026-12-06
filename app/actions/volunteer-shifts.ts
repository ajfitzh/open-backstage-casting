// app/actions/volunteer-shifts.ts
"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/app/lib/auth-guard";
import { isPostgresEnabled } from "@/db";
import {
  deleteVolunteerShiftPg,
  removeVolunteerFromShiftPg,
  signUpVolunteerForShiftPg,
  updateVolunteerClearancePg,
  updateVolunteerShiftPolicyPg,
  upsertVolunteerShiftPg,
} from "@/app/lib/db/volunteer-shifts-repo";
import type {
  ProductionVolunteerShiftsState,
  StoredClearanceState,
  VolunteerClearanceRecord,
  VolunteerSignupEligibility,
} from "@/app/lib/volunteer-shifts-helpers";

const upsertShiftSchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  productionId: z.number().int().positive(),
  shift: z.object({
    id: z.string().trim().max(64).optional(),
    roleName: z.string().trim().min(2).max(120),
    shiftDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date format."),
    startTime: z.string().trim().regex(/^\d{1,2}:\d{2}$/, "Use HH:MM time format."),
    endTime: z.string().trim().regex(/^\d{1,2}:\d{2}$/, "Use HH:MM time format."),
    location: z.string().trim().max(120).optional().default(""),
    capacity: z.number().int().min(0).max(200),
    allowWaitlist: z.boolean().default(true),
    requiresBackgroundCheck: z.boolean().default(false),
    notes: z.string().trim().max(280).optional().default(""),
  }),
});

const deleteShiftSchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  productionId: z.number().int().positive(),
  shiftId: z.string().trim().min(1).max(64),
});

const updatePolicySchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  productionId: z.number().int().positive(),
  validityMonths: z.number().int().min(1).max(36),
  expiringSoonDays: z.number().int().min(7).max(180),
});

const updateClearanceSchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  productionId: z.number().int().positive(),
  personId: z.number().int().positive(),
  state: z.enum(["cleared", "pending", "revoked", "missing"]),
  clearedDate: z.string().trim().max(32).nullable(),
  expiresDate: z.string().trim().max(32).nullable(),
  providerRef: z.string().trim().max(64).nullable(),
});

const shiftSignupSchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  productionId: z.number().int().positive(),
  shiftId: z.string().trim().min(1).max(64),
  personId: z.number().int().positive(),
});

function revalidateVolunteerRoutes(tenant: string, productionId: number) {
  revalidatePath(`/${tenant}/production/${productionId}/volunteers`);
  revalidatePath(`/${tenant}/production/active/volunteers`);
  revalidatePath(`/${tenant}/production/${productionId}/committees`);
}

export async function upsertVolunteerShiftAction(input: {
  tenant: string;
  productionId: number;
  shift: {
    id?: string;
    roleName: string;
    shiftDate: string;
    startTime: string;
    endTime: string;
    location?: string;
    capacity: number;
    allowWaitlist: boolean;
    requiresBackgroundCheck: boolean;
    notes?: string;
  };
}): Promise<{ success: boolean; state?: ProductionVolunteerShiftsState; error?: string }> {
  const parsed = upsertShiftSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || "Invalid shift details." };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "manage_committees",
    parsed.data.productionId
  );
  if (!guard.ok) return { success: false, error: guard.error };
  if (!isPostgresEnabled()) return { success: false, error: "PostgreSQL is required." };

  const res = await upsertVolunteerShiftPg(
    parsed.data.tenant,
    parsed.data.productionId,
    parsed.data.shift
  );
  if (res.success) {
    revalidateVolunteerRoutes(parsed.data.tenant, parsed.data.productionId);
  }
  return res;
}

export async function deleteVolunteerShiftAction(input: {
  tenant: string;
  productionId: number;
  shiftId: string;
}): Promise<{ success: boolean; state?: ProductionVolunteerShiftsState; error?: string }> {
  const parsed = deleteShiftSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || "Invalid shift ID." };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "manage_committees",
    parsed.data.productionId
  );
  if (!guard.ok) return { success: false, error: guard.error };
  if (!isPostgresEnabled()) return { success: false, error: "PostgreSQL is required." };

  const res = await deleteVolunteerShiftPg(
    parsed.data.tenant,
    parsed.data.productionId,
    parsed.data.shiftId
  );
  if (res.success) {
    revalidateVolunteerRoutes(parsed.data.tenant, parsed.data.productionId);
  }
  return res;
}

export async function updateVolunteerShiftPolicyAction(input: {
  tenant: string;
  productionId: number;
  validityMonths: number;
  expiringSoonDays: number;
}): Promise<{ success: boolean; state?: ProductionVolunteerShiftsState; error?: string }> {
  const parsed = updatePolicySchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || "Invalid policy values." };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "manage_committees",
    parsed.data.productionId
  );
  if (!guard.ok) return { success: false, error: guard.error };
  if (!isPostgresEnabled()) return { success: false, error: "PostgreSQL is required." };

  const res = await updateVolunteerShiftPolicyPg(
    parsed.data.tenant,
    parsed.data.productionId,
    {
      validityMonths: parsed.data.validityMonths,
      expiringSoonDays: parsed.data.expiringSoonDays,
    }
  );
  if (res.success) {
    revalidateVolunteerRoutes(parsed.data.tenant, parsed.data.productionId);
  }
  return res;
}

export async function updateVolunteerClearanceAction(input: {
  tenant: string;
  productionId: number;
  personId: number;
  state: StoredClearanceState;
  clearedDate: string | null;
  expiresDate: string | null;
  providerRef: string | null;
}): Promise<{ success: boolean; clearance?: VolunteerClearanceRecord; error?: string }> {
  const parsed = updateClearanceSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid background-check clearance data.",
    };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "manage_committees",
    parsed.data.productionId
  );
  if (!guard.ok) return { success: false, error: guard.error };
  if (!isPostgresEnabled()) return { success: false, error: "PostgreSQL is required." };

  const res = await updateVolunteerClearancePg(parsed.data.tenant, {
    personId: parsed.data.personId,
    state: parsed.data.state,
    clearedDate: parsed.data.clearedDate,
    expiresDate: parsed.data.expiresDate,
    providerRef: parsed.data.providerRef,
  });
  if (res.success) {
    revalidateVolunteerRoutes(parsed.data.tenant, parsed.data.productionId);
  }
  return res;
}

export async function signUpVolunteerForShiftAction(input: {
  tenant: string;
  productionId: number;
  shiftId: string;
  personId: number;
}): Promise<{
  success: boolean;
  eligibility?: VolunteerSignupEligibility;
  state?: ProductionVolunteerShiftsState;
  error?: string;
}> {
  const parsed = shiftSignupSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || "Invalid sign-up request." };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "manage_committees",
    parsed.data.productionId
  );
  if (!guard.ok) return { success: false, error: guard.error };
  if (!isPostgresEnabled()) return { success: false, error: "PostgreSQL is required." };

  const res = await signUpVolunteerForShiftPg(
    parsed.data.tenant,
    parsed.data.productionId,
    {
      shiftId: parsed.data.shiftId,
      personId: parsed.data.personId,
      assignedBy: guard.user.email || guard.user.name || "coordinator",
    }
  );
  if (res.success) {
    revalidateVolunteerRoutes(parsed.data.tenant, parsed.data.productionId);
  }
  return res;
}

export async function removeVolunteerFromShiftAction(input: {
  tenant: string;
  productionId: number;
  shiftId: string;
  personId: number;
}): Promise<{ success: boolean; state?: ProductionVolunteerShiftsState; error?: string }> {
  const parsed = shiftSignupSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || "Invalid removal request." };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "manage_committees",
    parsed.data.productionId
  );
  if (!guard.ok) return { success: false, error: guard.error };
  if (!isPostgresEnabled()) return { success: false, error: "PostgreSQL is required." };

  const res = await removeVolunteerFromShiftPg(
    parsed.data.tenant,
    parsed.data.productionId,
    {
      shiftId: parsed.data.shiftId,
      personId: parsed.data.personId,
    }
  );
  if (res.success) {
    revalidateVolunteerRoutes(parsed.data.tenant, parsed.data.productionId);
  }
  return res;
}
