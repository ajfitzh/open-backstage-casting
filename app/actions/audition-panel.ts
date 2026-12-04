// app/actions/audition-panel.ts
"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/app/lib/auth-guard";
import { getUserProductionRole } from "@/app/lib/baserow";
import {
  bulkCreateAuditionSlotsPg,
  getAuditionDeckDataPg,
  saveAuditionVideoPg,
  saveGroupDanceVideoPg,
  saveJudgeBallotPg,
  updateCallbackStatusPg,
} from "@/app/lib/db/audition-panel-repo";
import type { AuditionRound, VideoKind } from "@/app/lib/audition-workflow-helpers";
import {
  bulkCreateAuditionSlotsSchema,
  fetchAuditionDeckDataSchema,
  formatZodError,
  saveAuditionVideoSchema,
  saveGroupDanceVideoSchema,
  saveJudgeBallotSchema,
  toggleCallbackSelectionSchema,
} from "@/app/lib/action-schemas";

export async function fetchAuditionDeckData(
  tenant: string,
  productionId: number,
  callbacksOnly = false
) {
  const parsed = fetchAuditionDeckDataSchema.safeParse({ tenant, productionId, callbacksOnly });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_auditions", parsed.data.productionId);
  if (!guard.ok) return { success: false as const, error: guard.error };

  const data = await getAuditionDeckDataPg(parsed.data.tenant, parsed.data.productionId, {
    callbacksOnly: parsed.data.callbacksOnly ?? false,
  });
  if (!data) return { success: false as const, error: "Organization not found." };

  return { success: true as const, ...data };
}

export async function saveJudgeBallotAction(
  tenant: string,
  productionId: number,
  auditionId: number,
  input: {
    round?: AuditionRound;
    judgeRoleOverride?: string;
    vocalScore?: number | null;
    actingScore?: number | null;
    danceScore?: number | null;
    stagePresenceScore?: number | null;
    callbackVote?: string | null;
    suggestedRoles?: string;
    notes?: string;
  }
) {
  const parsed = saveJudgeBallotSchema.safeParse({ tenant, productionId, auditionId, input });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_auditions", parsed.data.productionId);
  if (!guard.ok) return { success: false as const, error: guard.error };

  let effectiveRole = parsed.data.input.judgeRoleOverride?.trim() || "";
  if (!effectiveRole && guard.user.id && !Number.isNaN(Number(guard.user.id))) {
    const prodRole = await getUserProductionRole(
      parsed.data.tenant,
      Number(guard.user.id),
      parsed.data.productionId
    );
    if (prodRole) effectiveRole = prodRole;
  }
  if (!effectiveRole) effectiveRole = guard.user.role || "Judge";

  const res = await saveJudgeBallotPg(
    parsed.data.tenant,
    parsed.data.productionId,
    parsed.data.auditionId,
    {
      email: guard.user.email,
      name: guard.user.name || guard.user.email,
      role: effectiveRole,
    },
    parsed.data.input
  );

  if (res.success) {
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/auditions`);
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/callbacks`);
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/casting`);
  }

  return res;
}

export async function saveAuditionVideoAction(
  tenant: string,
  productionId: number,
  auditionId: number,
  videoKind: VideoKind,
  videoUrl: string | null
) {
  const parsed = saveAuditionVideoSchema.safeParse({
    tenant,
    productionId,
    auditionId,
    videoKind,
    videoUrl,
  });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_auditions", parsed.data.productionId);
  if (!guard.ok) return { success: false as const, error: guard.error };

  const normalizedUrl = parsed.data.videoUrl ? parsed.data.videoUrl : null;
  const res = await saveAuditionVideoPg(
    parsed.data.tenant,
    parsed.data.auditionId,
    parsed.data.videoKind,
    normalizedUrl
  );
  if (res.success) {
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/auditions`);
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/callbacks`);
  }
  return res;
}

export async function saveGroupDanceVideoAction(
  tenant: string,
  productionId: number,
  auditionIds: number[],
  videoUrl: string | null
) {
  const parsed = saveGroupDanceVideoSchema.safeParse({
    tenant,
    productionId,
    auditionIds,
    videoUrl,
  });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_auditions", parsed.data.productionId);
  if (!guard.ok) return { success: false as const, error: guard.error };

  const normalizedUrl = parsed.data.videoUrl ? parsed.data.videoUrl : null;
  const res = await saveGroupDanceVideoPg(
    parsed.data.tenant,
    parsed.data.auditionIds,
    normalizedUrl
  );
  if (res.success) {
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/auditions`);
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/callbacks`);
  }
  return res;
}

export async function toggleCallbackSelectionAction(
  tenant: string,
  productionId: number,
  auditionId: number,
  isCalledBack: boolean,
  callbackGroup?: string
) {
  const parsed = toggleCallbackSelectionSchema.safeParse({
    tenant,
    productionId,
    auditionId,
    isCalledBack,
    callbackGroup,
  });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_auditions", parsed.data.productionId);
  if (!guard.ok) return { success: false as const, error: guard.error };

  const res = await updateCallbackStatusPg(
    parsed.data.tenant,
    parsed.data.auditionId,
    parsed.data.isCalledBack,
    parsed.data.callbackGroup
  );
  if (res.success) {
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/auditions`);
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/callbacks`);
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/roster`);
  }
  return res;
}

export async function bulkCreateAuditionSlotsAction(
  tenant: string,
  productionId: number,
  slots: Array<{ timeLabel: string; dateTime: string; capacity: number }>
) {
  const parsed = bulkCreateAuditionSlotsSchema.safeParse({ tenant, productionId, slots });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_auditions", parsed.data.productionId);
  if (!guard.ok) return { success: false as const, error: guard.error };

  const res = await bulkCreateAuditionSlotsPg(
    parsed.data.tenant,
    parsed.data.productionId,
    parsed.data.slots
  );
  if (res.success) {
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/auditions`);
    revalidatePath(`/${parsed.data.tenant}/audition-form`);
  }
  return res;
}
