"use server";
import {
  assignSeasonSlotSchema,
  createPlanningSeasonSchema,
  tenantIdSchema,
} from "@/app/lib/action-input-schemas";
import { formatZodError } from "@/app/lib/action-schemas";

import { revalidatePath } from "next/cache";
import { requireStaffAccess } from "@/app/lib/auth-guard";
import {
  assignShowToSeasonSlotPg,
  createPlanningSeasonPg,
  removePlannedShowPg,
} from "@/app/lib/db/season-planner-repo";
import {
  SEASON_TERMS,
  SLOT_TRACKS,
  type PlannedProduction,
  type SeasonOption,
  type SeasonTerm,
  type SlotTrack,
} from "@/app/lib/season-planner-helpers";

export async function assignShowToSeasonSlotAction(
  tenant: string,
  input: {
    seasonId: number;
    masterShowId: number;
    term: SeasonTerm;
    track: SlotTrack;
  }
): Promise<
  { ok: true; production: PlannedProduction } | { ok: false; error: string }
> {
  const parsed = assignSeasonSlotSchema.safeParse({ tenant, input });
  if (!parsed.success) return { ok: false, error: formatZodError(parsed.error) };

  const guard = await requireStaffAccess(tenant);
  if (!guard.ok) return { ok: false, error: guard.error };

  if (!Number.isFinite(input.seasonId) || input.seasonId <= 0) {
    return { ok: false, error: "Please select or create a season first." };
  }
  if (!Number.isFinite(input.masterShowId) || input.masterShowId <= 0) {
    return { ok: false, error: "Invalid catalog show." };
  }
  if (!SEASON_TERMS.includes(input.term) || !SLOT_TRACKS.includes(input.track)) {
    return { ok: false, error: "Invalid season slot." };
  }

  try {
    const production = await assignShowToSeasonSlotPg(tenant, input);
    revalidatePath(`/${tenant}/season-planner`);
    return { ok: true, production };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to assign show to slot.",
    };
  }
}

export async function removePlannedShowAction(
  tenant: string,
  productionId: number
): Promise<{ ok: true; deletedId: number } | { ok: false; error: string }> {
  const parsed = tenantIdSchema("productionId").safeParse({ tenant, productionId });
  if (!parsed.success) return { ok: false, error: formatZodError(parsed.error) };

  const guard = await requireStaffAccess(tenant);
  if (!guard.ok) return { ok: false, error: guard.error };

  if (!Number.isFinite(productionId) || productionId <= 0) {
    return { ok: false, error: "Invalid production ID." };
  }

  try {
    const res = await removePlannedShowPg(tenant, productionId);
    revalidatePath(`/${tenant}/season-planner`);
    return { ok: true, deletedId: res.deletedId };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to remove planned show.",
    };
  }
}

export async function createPlanningSeasonAction(
  tenant: string,
  input: {
    name: string;
    startDate?: string | null;
    endDate?: string | null;
  }
): Promise<{ ok: true; season: SeasonOption } | { ok: false; error: string }> {
  const parsed = createPlanningSeasonSchema.safeParse({ tenant, input });
  if (!parsed.success) return { ok: false, error: formatZodError(parsed.error) };

  const guard = await requireStaffAccess(tenant);
  if (!guard.ok) return { ok: false, error: guard.error };

  if (!input.name || !input.name.trim()) {
    return { ok: false, error: "Season name is required." };
  }

  try {
    const season = await createPlanningSeasonPg(tenant, input);
    revalidatePath(`/${tenant}/season-planner`);
    return { ok: true, season };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to create planning season.",
    };
  }
}
