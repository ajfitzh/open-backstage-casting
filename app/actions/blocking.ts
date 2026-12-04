"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { isPostgresEnabled } from "@/db";
import type {
  SceneBlockingData,
  ScriptLineBlockingState,
  ScriptLineType,
} from "@/db/schema/operations";
import type { VenueStageProfile } from "@/db/schema/productions";
import { requirePermission, requireStaffAccess } from "@/app/lib/auth-guard";
import { venueProfileCacheTag } from "@/app/lib/cache-tags";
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
import {
  bulkImportSceneScriptSchema,
  deleteScriptLineSchema,
  formatZodError,
  reorderScriptLinesSchema,
  saveLineBlockingSchema,
  saveSceneBlockingSchema,
  saveVenueStageProfileSchema,
  upsertScriptLineSchema,
} from "@/app/lib/action-schemas";

export async function saveSceneBlockingAction(
  tenant: string,
  productionId: number,
  sceneId: number,
  blockingData: SceneBlockingData
): Promise<{ ok: boolean; blockingData?: SceneBlockingData; error?: string }> {
  const parsed = saveSceneBlockingSchema.safeParse({
    tenant,
    productionId,
    sceneId,
    blockingData,
  });
  if (!parsed.success) {
    return { ok: false, error: formatZodError(parsed.error) };
  }

  const authResult = await requirePermission(parsed.data.tenant, "manage_casting", parsed.data.productionId);
  if (!authResult.ok) {
    return { ok: false, error: authResult.error };
  }

  if (!isPostgresEnabled()) {
    return { ok: false, error: "Database is not enabled for blocking storage." };
  }

  try {
    const result = await saveSceneBlockingDataPg(
      parsed.data.tenant,
      parsed.data.productionId,
      parsed.data.sceneId,
      blockingData
    );
    if (!result.ok) {
      return result;
    }

    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/blocking`);
    revalidatePath(`/${parsed.data.tenant}/production/active/blocking`);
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
  const parsed = bulkImportSceneScriptSchema.safeParse({
    tenant,
    productionId,
    sceneId,
    rawText,
    mode,
  });
  if (!parsed.success) {
    return { ok: false, error: formatZodError(parsed.error) };
  }

  const authResult = await requirePermission(parsed.data.tenant, "manage_casting", parsed.data.productionId);
  if (!authResult.ok) {
    return { ok: false, error: authResult.error };
  }
  if (!isPostgresEnabled()) {
    return { ok: false, error: "Database is not enabled for script storage." };
  }

  const parsedLines = parseScriptText(parsed.data.rawText);
  if (parsedLines.length === 0) {
    return { ok: false, error: "No script lines could be parsed from the input." };
  }

  try {
    const result = await bulkImportSceneScriptPg(
      parsed.data.tenant,
      parsed.data.productionId,
      parsed.data.sceneId,
      parsedLines,
      parsed.data.mode
    );
    if (!result.ok) {
      return result;
    }

    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/blocking`);
    revalidatePath(`/${parsed.data.tenant}/production/active/blocking`);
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
  const parsed = saveLineBlockingSchema.safeParse({
    tenant,
    productionId,
    lineId,
    blockingState,
  });
  if (!parsed.success) {
    return { ok: false, error: formatZodError(parsed.error) };
  }

  const authResult = await requirePermission(parsed.data.tenant, "manage_casting", parsed.data.productionId);
  if (!authResult.ok) {
    return { ok: false, error: authResult.error };
  }
  if (!isPostgresEnabled()) {
    return { ok: false, error: "Database is not enabled for script storage." };
  }

  try {
    const result = await saveLineBlockingPg(parsed.data.tenant, parsed.data.lineId, blockingState);
    if (!result.ok) {
      return result;
    }

    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/blocking`);
    revalidatePath(`/${parsed.data.tenant}/production/active/blocking`);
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
  const parsed = upsertScriptLineSchema.safeParse({
    tenant,
    productionId,
    input,
  });
  if (!parsed.success) {
    return { ok: false, error: formatZodError(parsed.error) };
  }

  const authResult = await requirePermission(parsed.data.tenant, "manage_casting", parsed.data.productionId);
  if (!authResult.ok) {
    return { ok: false, error: authResult.error };
  }
  if (!isPostgresEnabled()) {
    return { ok: false, error: "Database is not enabled for script storage." };
  }

  try {
    const result = await upsertScriptLinePg(parsed.data.tenant, parsed.data.productionId, input);
    if (!result.ok) {
      return result;
    }

    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/blocking`);
    revalidatePath(`/${parsed.data.tenant}/production/active/blocking`);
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
  const parsed = deleteScriptLineSchema.safeParse({
    tenant,
    productionId,
    lineId,
  });
  if (!parsed.success) {
    return { ok: false, error: formatZodError(parsed.error) };
  }

  const authResult = await requirePermission(parsed.data.tenant, "manage_casting", parsed.data.productionId);
  if (!authResult.ok) {
    return { ok: false, error: authResult.error };
  }
  if (!isPostgresEnabled()) {
    return { ok: false, error: "Database is not enabled for script storage." };
  }

  try {
    const result = await deleteScriptLinePg(parsed.data.tenant, parsed.data.lineId);
    if (!result.ok) {
      return result;
    }

    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/blocking`);
    revalidatePath(`/${parsed.data.tenant}/production/active/blocking`);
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
  const parsed = reorderScriptLinesSchema.safeParse({
    tenant,
    productionId,
    sceneId,
    orderedLineIds,
  });
  if (!parsed.success) {
    return { ok: false, error: formatZodError(parsed.error) };
  }

  const authResult = await requirePermission(parsed.data.tenant, "manage_casting", parsed.data.productionId);
  if (!authResult.ok) {
    return { ok: false, error: authResult.error };
  }
  if (!isPostgresEnabled()) {
    return { ok: false, error: "Database is not enabled for script storage." };
  }

  try {
    const result = await reorderScriptLinesPg(
      parsed.data.tenant,
      parsed.data.productionId,
      parsed.data.sceneId,
      parsed.data.orderedLineIds
    );
    if (!result.ok) {
      return result;
    }

    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/blocking`);
    revalidatePath(`/${parsed.data.tenant}/production/active/blocking`);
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
  const parsed = saveVenueStageProfileSchema.safeParse({
    tenant,
    venueId,
    stageProfile,
    productionId,
  });
  if (!parsed.success) {
    return { ok: false, error: formatZodError(parsed.error) };
  }

  const authResult = await requireStaffAccess(parsed.data.tenant);
  if (!authResult.ok) {
    return { ok: false, error: authResult.error };
  }

  if (!isPostgresEnabled()) {
    return { ok: false, error: "Database is not enabled for venue storage." };
  }

  try {
    const result = await saveVenueStageProfilePg(parsed.data.tenant, parsed.data.venueId, stageProfile);
    if (!result.ok) {
      return result;
    }

    revalidateTag(venueProfileCacheTag(parsed.data.venueId));
    if (parsed.data.productionId) {
      revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/blocking`);
    }
    revalidatePath(`/${parsed.data.tenant}/production/active/blocking`);
    return { ok: true, stageProfile: result.stageProfile };
  } catch (err) {
    console.error("[Blocking] Failed to save venue stage profile:", err);
    return { ok: false, error: "Failed to save venue stage defaults." };
  }
}
