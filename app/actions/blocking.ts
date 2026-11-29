"use server";

import { revalidatePath } from "next/cache";
import { isPostgresEnabled } from "@/db";
import type { SceneBlockingData } from "@/db/schema/operations";
import { requirePermission } from "@/app/lib/auth-guard";
import { saveSceneBlockingDataPg } from "@/app/lib/db/blocking-repo";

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

  const authResult = await requirePermission(tenant, "view_cast_list", productionId);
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
