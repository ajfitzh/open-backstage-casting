// app/actions/show-archive-vault.ts
"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/app/lib/auth-guard";
import { isPostgresEnabled } from "@/db";
import {
  archiveProductionToVaultPg,
  cloneRevivalBlueprintToProductionPg,
  deleteArchiveSnapshotPg,
  updateArchiveRevivalNotesPg,
} from "@/app/lib/db/show-archive-vault-repo";
import type {
  ArchiveRevivalNotes,
  OrganizationShowArchiveVaultState,
  RevivalBlueprintClone,
  RevivalCloneRecord,
  ShowArchiveSnapshot,
} from "@/app/lib/show-archive-helpers";

const revivalNotesSchema = z
  .object({
    whatWorked: z.string().max(1500).optional(),
    budgetTips: z.string().max(1500).optional(),
    setTips: z.string().max(1500).optional(),
    costumeTips: z.string().max(1500).optional(),
    warningsForNextTime: z.string().max(1500).optional(),
    generalSummary: z.string().max(1500).optional(),
    recommendedCastRange: z.string().max(80).optional(),
  })
  .optional();

const archiveProductionSchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  productionId: z.number().int().positive(),
  revivalNotes: revivalNotesSchema,
  revivalTags: z.array(z.string().max(48)).max(20).optional(),
  allowDuplicate: z.boolean().optional(),
});

const updateNotesSchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  snapshotId: z.string().trim().min(1).max(64),
  revivalNotes: revivalNotesSchema,
  revivalTags: z.array(z.string().max(48)).max(20).optional(),
});

const deleteSnapshotSchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  snapshotId: z.string().trim().min(1).max(64),
});

const cloneRevivalSchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  snapshotId: z.string().trim().min(1).max(64),
  newTitle: z.string().trim().min(1).max(160).optional(),
  seasonId: z.number().int().positive().nullable().optional(),
  sessionLabel: z.string().trim().max(80).optional(),
  venueId: z.number().int().positive().nullable().optional(),
  productionType: z.string().trim().max(60).optional(),
});

function revalidateVaultRoutes(tenant: string) {
  revalidatePath(`/${tenant}/archive-vault`);
  revalidatePath(`/${tenant}/season-planner`);
}

export async function archiveProductionAction(input: {
  tenant: string;
  productionId: number;
  revivalNotes?: Partial<ArchiveRevivalNotes>;
  revivalTags?: string[];
  allowDuplicate?: boolean;
}): Promise<
  | { success: true; snapshot: ShowArchiveSnapshot; vault: OrganizationShowArchiveVaultState }
  | { success: false; error: string }
> {
  const parsed = archiveProductionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid archive request.",
    };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "manage_casting",
    parsed.data.productionId
  );
  if (!guard.ok) {
    return { success: false, error: guard.error };
  }

  if (!isPostgresEnabled()) {
    return { success: false, error: "Show Archive Vault requires PostgreSQL." };
  }

  const res = await archiveProductionToVaultPg(parsed.data.tenant, {
    productionId: parsed.data.productionId,
    revivalNotes: parsed.data.revivalNotes,
    revivalTags: parsed.data.revivalTags,
    archivedByRole: guard.user.role || "Director",
    allowDuplicate: parsed.data.allowDuplicate,
  });

  if (res.success) {
    revalidateVaultRoutes(parsed.data.tenant);
  }
  return res;
}

export async function updateArchiveNotesAction(input: {
  tenant: string;
  snapshotId: string;
  revivalNotes?: Partial<ArchiveRevivalNotes>;
  revivalTags?: string[];
}): Promise<
  | { success: true; snapshot: ShowArchiveSnapshot; vault: OrganizationShowArchiveVaultState }
  | { success: false; error: string }
> {
  const parsed = updateNotesSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid revival notes update.",
    };
  }

  const guard = await requirePermission(parsed.data.tenant, "manage_casting");
  if (!guard.ok) {
    return { success: false, error: guard.error };
  }

  if (!isPostgresEnabled()) {
    return { success: false, error: "Show Archive Vault requires PostgreSQL." };
  }

  const res = await updateArchiveRevivalNotesPg(parsed.data.tenant, {
    snapshotId: parsed.data.snapshotId,
    revivalNotes: parsed.data.revivalNotes,
    revivalTags: parsed.data.revivalTags,
  });

  if (res.success) {
    revalidateVaultRoutes(parsed.data.tenant);
  }
  return res;
}

export async function deleteArchiveSnapshotAction(input: {
  tenant: string;
  snapshotId: string;
}): Promise<
  | { success: true; vault: OrganizationShowArchiveVaultState }
  | { success: false; error: string }
> {
  const parsed = deleteSnapshotSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid delete request.",
    };
  }

  const guard = await requirePermission(parsed.data.tenant, "manage_casting");
  if (!guard.ok) {
    return { success: false, error: guard.error };
  }

  if (!isPostgresEnabled()) {
    return { success: false, error: "Show Archive Vault requires PostgreSQL." };
  }

  const res = await deleteArchiveSnapshotPg(
    parsed.data.tenant,
    parsed.data.snapshotId
  );

  if (res.success) {
    revalidateVaultRoutes(parsed.data.tenant);
  }
  return res;
}

export async function cloneRevivalBlueprintAction(input: {
  tenant: string;
  snapshotId: string;
  newTitle?: string;
  seasonId?: number | null;
  sessionLabel?: string;
  venueId?: number | null;
  productionType?: string;
}): Promise<
  | {
      success: true;
      productionId: number;
      blueprint: RevivalBlueprintClone;
      cloneRecord: RevivalCloneRecord;
      vault: OrganizationShowArchiveVaultState;
    }
  | { success: false; error: string }
> {
  const parsed = cloneRevivalSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid revival clone request.",
    };
  }

  const guard = await requirePermission(parsed.data.tenant, "manage_casting");
  if (!guard.ok) {
    return { success: false, error: guard.error };
  }

  if (!isPostgresEnabled()) {
    return { success: false, error: "Show Archive Vault requires PostgreSQL." };
  }

  const res = await cloneRevivalBlueprintToProductionPg(parsed.data.tenant, {
    snapshotId: parsed.data.snapshotId,
    newTitle: parsed.data.newTitle,
    seasonId: parsed.data.seasonId ?? null,
    sessionLabel: parsed.data.sessionLabel,
    venueId: parsed.data.venueId ?? null,
    productionType: parsed.data.productionType,
    clonedByRole: guard.user.role || "Director",
  });

  if (res.success) {
    revalidateVaultRoutes(parsed.data.tenant);
  }
  return res;
}
