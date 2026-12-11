// app/actions/checkin.ts
"use server";
import {
  saveCheckInSchema,
} from "@/app/lib/action-input-schemas";
import { formatZodError } from "@/app/lib/action-schemas";

import { requirePermission } from "@/app/lib/auth-guard";
import { saveCheckInPg } from "@/app/lib/db/casting-repo";

export async function saveCheckIn(
  tenant: string,
  auditionId: number,
  status: string,
  lobbyNote: string,
  performerId?: number | null,
  updatedName?: string,
  updatedPhone?: string,
  updatedEmail?: string
) {
  const parsed = saveCheckInSchema.safeParse({ tenant, auditionId, status, lobbyNote, performerId, updatedName, updatedPhone, updatedEmail });
  if (!parsed.success) return { success: false, error: formatZodError(parsed.error) };

  const guard = await requirePermission(tenant, "view_checkin");
  if (!guard.ok) return { success: false, error: guard.error };

  try {
    return await saveCheckInPg(
      tenant,
      auditionId,
      status,
      lobbyNote,
      performerId,
      updatedName,
      updatedPhone,
      updatedEmail
    );
  } catch (e) {
    console.error("Check-In Save Error:", e);
    return { success: false };
  }
}
