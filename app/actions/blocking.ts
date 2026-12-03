"use server";

import { revalidatePath } from "next/cache";
import { isPostgresEnabled } from "@/db";
import type {
  SceneBlockingData,
  ScriptLineBlockingState,
  ScriptLineType,
} from "@/db/schema/operations";
import type { VenueStageProfile } from "@/db/schema/productions";
import { requirePermission, requireStaffAccess } from "@/app/lib/auth-guard";
import {
  bulkImportSceneScriptPg,
  deleteScriptLinePg,
  reorderScriptLinesPg,
  saveLineBlockingPg,
  saveSceneBlockingDataPg,
  saveVenueStageProfilePg,
  upsertScriptLinePg,
} from "@/app/lib/db/blocking-repo";
import {
  parseScriptText,
  type SceneScriptLineDto,
} from "@/app/lib/blocking-script";

export async function saveSceneBlockingAction(
  tenant: string,
  productionId: number,
  sceneId: number,
  blockingData: SceneBlockingData
): Promise<{ ok: boolean; blockingData?: SceneBlockingData; error?: string }> {
  if (!Number.isFinite(productionId) || productionId <= 0) {
    return { ok: false, error: "Invalid production ID." };
  }
  if (!Number.isFinite(sceneId) || sceneId <= 0) {
    return { ok: false, error: "Invalid scene ID." };
  }

  const authResult = await requirePermission(tenant, "manage_casting", productionId);
  if (!authResult.ok) {
    return { ok: false, error: authResult.error };
  }

  if (!isPostgresEnabled()) {
    return { ok: false, error: "Database is not enabled for blocking storage." };
  }

  try {
    const result = await saveSceneBlockingDataPg(
      tenant,
      productionId,
      sceneId,
      blockingData
    );
    if (!result.ok) {
      return result;
    }

    revalidatePath(`/${tenant}/production/${productionId}/blocking`);
    revalidatePath(`/${tenant}/production/active/blocking`);
    return { ok: true, blockingData: result.blockingData };
  } catch (err) {
    console.error("[Blocking] Failed to save scene blocking:", err);
    return { ok: false, error: "Failed to save blocking changes." };
  }
}

export async function bulkImportSceneScript(
  tenant: string,
  productionId: number,
  sceneId: number,
  rawText: string,
  mode: "replace" | "append" = "replace"
): Promise<{ ok: boolean; lines?: SceneScriptLineDto[]; error?: string }> {
  if (!Number.isFinite(productionId) || productionId <= 0) {
    return { ok: false, error: "Invalid production ID." };
  }
  if (!Number.isFinite(sceneId) || sceneId <= 0) {
    return { ok: false, error: "Invalid scene ID." };
  }

  const authResult = await requirePermission(tenant, "manage_casting", productionId);
  if (!authResult.ok) {
    return { ok: false, error: authResult.error };
  }
  if (!isPostgresEnabled()) {
    return { ok: false, error: "Database is not enabled for script storage." };
  }

  const parsedLines = parseScriptText(rawText);
  if (parsedLines.length === 0) {
    return { ok: false, error: "No script lines could be parsed from the input." };
  }

  try {
    const result = await bulkImportSceneScriptPg(
      tenant,
      productionId,
      sceneId,
      parsedLines,
      mode
    );
    if (!result.ok) {
      return result;
    }

    revalidatePath(`/${tenant}/production/${productionId}/blocking`);
    revalidatePath(`/${tenant}/production/active/blocking`);
    return { ok: true, lines: result.lines };
  } catch (err) {
    console.error("[Blocking] Failed to bulk import script:", err);
    return { ok: false, error: "Failed to import script lines." };
  }
}

export async function saveLineBlocking(
  tenant: string,
  productionId: number,
  lineId: number,
  blockingState: ScriptLineBlockingState | null
): Promise<{ ok: boolean; line?: SceneScriptLineDto; error?: string }> {
  if (!Number.isFinite(productionId) || productionId <= 0) {
    return { ok: false, error: "Invalid production ID." };
  }
  if (!Number.isFinite(lineId) || lineId <= 0) {
    return { ok: false, error: "Invalid script line ID." };
  }

  const authResult = await requirePermission(tenant, "manage_casting", productionId);
  if (!authResult.ok) {
    return { ok: false, error: authResult.error };
  }
  if (!isPostgresEnabled()) {
    return { ok: false, error: "Database is not enabled for script storage." };
  }

  try {
    const result = await saveLineBlockingPg(tenant, lineId, blockingState);
    if (!result.ok) {
      return result;
    }

    revalidatePath(`/${tenant}/production/${productionId}/blocking`);
    revalidatePath(`/${tenant}/production/active/blocking`);
    return { ok: true, line: result.line };
  } catch (err) {
    console.error("[Blocking] Failed to save line blocking:", err);
    return { ok: false, error: "Failed to save blocking keyframe." };
  }
}

export async function upsertScriptLine(
  tenant: string,
  productionId: number,
  input: {
    id?: number;
    sceneId: number;
    sortOrder?: number;
    lineType?: ScriptLineType;
    characterName?: string | null;
    lineText: string;
    blockingState?: ScriptLineBlockingState | null;
  }
): Promise<{ ok: boolean; line?: SceneScriptLineDto; error?: string }> {
  if (!Number.isFinite(productionId) || productionId <= 0) {
    return { ok: false, error: "Invalid production ID." };
  }
  if (!Number.isFinite(input.sceneId) || input.sceneId <= 0) {
    return { ok: false, error: "Invalid scene ID." };
  }

  const authResult = await requirePermission(tenant, "manage_casting", productionId);
  if (!authResult.ok) {
    return { ok: false, error: authResult.error };
  }
  if (!isPostgresEnabled()) {
    return { ok: false, error: "Database is not enabled for script storage." };
  }

  try {
    const result = await upsertScriptLinePg(tenant, productionId, input);
    if (!result.ok) {
      return result;
    }

    revalidatePath(`/${tenant}/production/${productionId}/blocking`);
    revalidatePath(`/${tenant}/production/active/blocking`);
    return { ok: true, line: result.line };
  } catch (err) {
    console.error("[Blocking] Failed to upsert script line:", err);
    return { ok: false, error: "Failed to save script line." };
  }
}

export async function deleteScriptLine(
  tenant: string,
  productionId: number,
  lineId: number
): Promise<{ ok: boolean; error?: string }> {
  if (!Number.isFinite(productionId) || productionId <= 0) {
    return { ok: false, error: "Invalid production ID." };
  }
  if (!Number.isFinite(lineId) || lineId <= 0) {
    return { ok: false, error: "Invalid script line ID." };
  }

  const authResult = await requirePermission(tenant, "manage_casting", productionId);
  if (!authResult.ok) {
    return { ok: false, error: authResult.error };
  }
  if (!isPostgresEnabled()) {
    return { ok: false, error: "Database is not enabled for script storage." };
  }

  try {
    const result = await deleteScriptLinePg(tenant, lineId);
    if (!result.ok) {
      return result;
    }

    revalidatePath(`/${tenant}/production/${productionId}/blocking`);
    revalidatePath(`/${tenant}/production/active/blocking`);
    return { ok: true };
  } catch (err) {
    console.error("[Blocking] Failed to delete script line:", err);
    return { ok: false, error: "Failed to delete script line." };
  }
}

export async function reorderScriptLines(
  tenant: string,
  productionId: number,
  sceneId: number,
  orderedLineIds: number[]
): Promise<{ ok: boolean; lines?: SceneScriptLineDto[]; error?: string }> {
  if (!Number.isFinite(productionId) || productionId <= 0) {
    return { ok: false, error: "Invalid production ID." };
  }
  if (!Number.isFinite(sceneId) || sceneId <= 0) {
    return { ok: false, error: "Invalid scene ID." };
  }

  const authResult = await requirePermission(tenant, "manage_casting", productionId);
  if (!authResult.ok) {
    return { ok: false, error: authResult.error };
  }
  if (!isPostgresEnabled()) {
    return { ok: false, error: "Database is not enabled for script storage." };
  }

  try {
    const result = await reorderScriptLinesPg(
      tenant,
      productionId,
      sceneId,
      orderedLineIds
    );
    if (!result.ok) {
      return result;
    }

    revalidatePath(`/${tenant}/production/${productionId}/blocking`);
    revalidatePath(`/${tenant}/production/active/blocking`);
    return { ok: true, lines: result.lines };
  } catch (err) {
    console.error("[Blocking] Failed to reorder script lines:", err);
    return { ok: false, error: "Failed to reorder script lines." };
  }
}

export async function saveVenueStageProfileAction(
  tenant: string,
  venueId: number,
  stageProfile: VenueStageProfile,
  productionId?: number
): Promise<{ ok: boolean; stageProfile?: VenueStageProfile; error?: string }> {
  if (!Number.isFinite(venueId) || venueId <= 0) {
    return { ok: false, error: "Invalid venue ID." };
  }

  const authResult = await requireStaffAccess(tenant);
  if (!authResult.ok) {
    return { ok: false, error: authResult.error };
  }

  if (!isPostgresEnabled()) {
    return { ok: false, error: "Database is not enabled for venue storage." };
  }

  try {
    const result = await saveVenueStageProfilePg(tenant, venueId, stageProfile);
    if (!result.ok) {
      return result;
    }

    if (productionId && Number.isFinite(productionId) && productionId > 0) {
      revalidatePath(`/${tenant}/production/${productionId}/blocking`);
    }
    revalidatePath(`/${tenant}/production/active/blocking`);
    return { ok: true, stageProfile: result.stageProfile };
  } catch (err) {
    console.error("[Blocking] Failed to save venue stage profile:", err);
    return { ok: false, error: "Failed to save venue stage defaults." };
  }
}
