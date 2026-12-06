// app/actions/foh-lobby.ts
"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/app/lib/auth-guard";
import { isPostgresEnabled } from "@/db";
import {
  checkInPatronTicketPg,
  saveFohLobbyConfigPg,
  undoPatronTicketCheckInPg,
  type FohCheckInResult,
} from "@/app/lib/db/foh-lobby-repo";
import {
  normalizeFohLobbyConfig,
  type FohLobbyConfig,
} from "@/app/lib/foh-lobby-helpers";

const checkInSchema = z
  .object({
    tenant: z.string().trim().min(1).max(80),
    productionId: z.number().int().positive(),
    performanceId: z.number().int().positive().nullable().optional(),
    ticketId: z.number().int().positive().optional(),
    codeOrQr: z.string().trim().max(240).optional(),
  })
  .refine(
    (data) => Boolean(data.ticketId) || Boolean(data.codeOrQr && data.codeOrQr.length > 0),
    { message: "Either a ticket ID or ticket code is required." }
  );

const undoCheckInSchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  productionId: z.number().int().positive(),
  ticketId: z.number().int().positive(),
});

const saveLobbyConfigSchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  productionId: z.number().int().positive(),
  config: z.object({
    activePerformanceId: z.number().int().positive().nullable(),
    statusOverride: z.enum([
      "auto",
      "doors-open",
      "curtain-countdown",
      "act-in-progress",
      "intermission",
      "post-show",
    ]),
    intermissionMinutes: z.number().int().min(5).max(45),
    intermissionEndsAt: z.string().nullable(),
    slideDurationSeconds: z.number().int().min(5).max(60),
    welcomeHeadline: z.string().max(160),
    concessionsNote: z.string().max(260),
    announcements: z.array(z.string().max(240)).max(12),
    showPlaybillQrSlide: z.boolean(),
    showCastSpotlightSlide: z.boolean(),
    showSponsorsSlide: z.boolean(),
  }),
});

export async function checkInPatronTicketAction(input: {
  tenant: string;
  productionId: number;
  performanceId?: number | null;
  ticketId?: number;
  codeOrQr?: string;
}): Promise<FohCheckInResult> {
  const parsed = checkInSchema.safeParse(input);
  if (!parsed.success) {
    return {
      outcome: "not_found",
      message: parsed.error.issues[0]?.message || "Invalid check-in request.",
    };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "view_checkin",
    parsed.data.productionId
  );
  if (!guard.ok) {
    return {
      outcome: "not_found",
      message: guard.error || "Check-in permission required.",
    };
  }

  if (!isPostgresEnabled()) {
    return { outcome: "not_found", message: "PostgreSQL is required for patron check-in." };
  }

  const result = await checkInPatronTicketPg(parsed.data.tenant, {
    productionId: parsed.data.productionId,
    performanceId: parsed.data.performanceId ?? null,
    ticketId: parsed.data.ticketId,
    codeOrQr: parsed.data.codeOrQr,
    staffEmail: guard.user.email || guard.user.name || "foh-staff",
  });

  if (result.outcome === "admitted") {
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/foh`);
    revalidatePath(`/${parsed.data.tenant}/production/active/foh`);
    revalidatePath(`/${parsed.data.tenant}/box-office`);
  }

  return result;
}

export async function undoPatronTicketCheckInAction(input: {
  tenant: string;
  productionId: number;
  ticketId: number;
}): Promise<{ success: boolean; ticketId?: number; error?: string }> {
  const parsed = undoCheckInSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid undo check-in request.",
    };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "view_checkin",
    parsed.data.productionId
  );
  if (!guard.ok) {
    return { success: false, error: guard.error };
  }

  if (!isPostgresEnabled()) {
    return { success: false, error: "PostgreSQL is required for patron check-in." };
  }

  const result = await undoPatronTicketCheckInPg(parsed.data.tenant, {
    productionId: parsed.data.productionId,
    ticketId: parsed.data.ticketId,
  });

  if (result.success) {
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/foh`);
    revalidatePath(`/${parsed.data.tenant}/production/active/foh`);
    revalidatePath(`/${parsed.data.tenant}/box-office`);
  }

  return result;
}

export async function saveFohLobbyConfigAction(input: {
  tenant: string;
  productionId: number;
  config: FohLobbyConfig;
}): Promise<{ success: boolean; config?: FohLobbyConfig; error?: string }> {
  const parsed = saveLobbyConfigSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Invalid lobby display settings.",
    };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "view_checkin",
    parsed.data.productionId
  );
  if (!guard.ok) {
    return { success: false, error: guard.error };
  }

  if (!isPostgresEnabled()) {
    return { success: false, error: "PostgreSQL is required to save lobby settings." };
  }

  try {
    const normalized = normalizeFohLobbyConfig(parsed.data.config);
    const saved = await saveFohLobbyConfigPg(
      parsed.data.tenant,
      parsed.data.productionId,
      normalized
    );

    revalidatePath(`/${parsed.data.tenant}/lobby/${parsed.data.productionId}`);
    revalidatePath(`/${parsed.data.tenant}/lobby`);
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/foh`);
    revalidatePath(`/${parsed.data.tenant}/production/active/foh`);

    return { success: true, config: saved };
  } catch (err) {
    console.error("saveFohLobbyConfigAction error:", err);
    return { success: false, error: "Failed to save lobby display settings." };
  }
}
