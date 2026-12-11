"use server";
import {
  clearRunnerAlertSchema,
  saveStudentShowPlotSchema,
  tenantProductionSchema,
  toggleRehearsalDismissedSchema,
  triggerRunnerAlertSchema,
  updateLiveShowCuesSchema,
} from "@/app/lib/action-input-schemas";

import { randomUUID } from "crypto";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { getDb, schema } from "@/db";
import { getUserProductionRole, getUserProfile } from "@/app/lib/baserow";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { requirePermission } from "@/app/lib/auth-guard";
import {
  deleteProductionRunTimingPg,
  deleteScriptCueFlagPg,
  finishProductionRunTimingPg,
  getPresetDeckStatePg,
  getProductionLiveStatePg,
  getQuickChangeConfigPg,
  getTechRosterConfigPg,
  listProductionRunTimingsPg,
  logRunTimingSplitPg,
  saveActorMicNumberPg,
  saveMicPlotDcaConfigPg,
  savePresetDeckStatePg,
  saveQuickChangeConfigPg,
  saveTechRosterConfigPg,
  startProductionRunTimingPg,
  upsertProductionLiveStatePg,
  upsertScriptCueFlagPg,
  upsertStudentShowPlotPg,
} from "@/app/lib/db/show-week-repo";
import {
  canControlShowWeek,
  canViewRunnerAlerts,
} from "@/app/lib/permissions";
import { resolveTenantScopedRole } from "@/app/lib/p0-auth";
import type {
  ProductionLiveStateDto,
  RunnerAlert,
  StageClockState,
  StudentShowPlotDto,
} from "@/app/lib/show-week-types";
import type {
  ProductionRunTimingDto,
  RunTimingType,
} from "@/app/lib/run-of-show-helpers";
import type { ProductionMicPlotDcaConfig } from "@/app/lib/mic-plot-helpers";
import type {
  ScriptCueDepartment,
  ScriptCueFlag,
} from "@/app/lib/script-cue-helpers";
import {
  defaultLocationForDeckSide,
  type ManualPresetDeckItem,
  type PresetDeckSide,
  type ProductionPresetDeckState,
} from "@/app/lib/preset-deck-helpers";
import type {
  ManualQuickChangeEntry,
  ProductionQuickChangeConfig,
  QuickChangeWingLocation,
} from "@/app/lib/quick-change-helpers";
import {
  cloneEventAssignments,
  type ProductionTechRosterConfig,
} from "@/app/lib/tech-roster-helpers";
import {
  adjustStageClockSeconds,
  createIdleStageClock,
  pauseStageClockState,
  resumeStageClockState,
  setHoldStageClockState,
  startStageClockState,
  type StageClockCalloutUrgency,
} from "@/app/lib/stage-clock-helpers";
import {
  addCustomTechRoleSchema,
  addManualPresetDeckItemSchema,
  addManualQuickChangeSchema,
  cloneTechEventRosterSchema,
  deleteManualPresetDeckItemSchema,
  deleteManualQuickChangeSchema,
  deleteRunTimingSchema,
  deleteScriptCueFlagSchema,
  finishRunTimingSchema,
  formatZodError,
  logRunTimingSplitSchema,
  resetPresetDeckChecksSchema,
  saveActorMicAssignmentSchema,
  saveMicPlotDcaConfigSchema,
  saveQuickChangeOverrideSchema,
  saveTechDutySlotSchema,
  startRunTimingSchema,
  togglePresetDeckItemSchema,
  updateStageClockSchema,
  updateLiveCaptionSchema,
  upsertScriptCueFlagSchema,
} from "@/app/lib/action-schemas";
import type { LiveCaptionState } from "@/app/lib/captions-helpers";

interface ResolvedShowWeekActor {
  displayName: string;
  email: string;
  canControl: boolean;
  canViewAlerts: boolean;
}

async function resolveShowWeekActor(
  tenant: string,
  productionId: number
): Promise<{ ok: true; actor: ResolvedShowWeekActor } | { ok: false; error: string }> {
  const session = await auth();
  const sessionUser = session?.user as
    | { id?: string | number; email?: string | null; name?: string | null; role?: string }
    | undefined;
  const email = sessionUser?.email?.trim() || "";
  if (!email) {
    return { ok: false, error: "Unauthorized: please sign in." };
  }

  const sessionRole = sessionUser?.role || "";
  const profile = await getUserProfile(tenant, email).catch(() => null);
  const globalRole = resolveTenantScopedRole({
    sessionRole,
    profileRole: profile?.role,
  });
  const numericId = Number(profile?.id);

  let productionRole: string | null = null;
  if (Number.isFinite(numericId) && numericId > 0 && Number.isFinite(productionId) && productionId > 0) {
    productionRole = await getUserProductionRole(tenant, numericId, productionId).catch(() => null);
  }

  let isOnShowTeam = false;
  if (
    !canControlShowWeek(globalRole, productionRole) &&
    Number.isFinite(numericId) &&
    numericId > 0
  ) {
    const org = await getOrganizationBySlugPg(tenant).catch(() => null);
    if (org) {
      const db = getDb();
      const rows = await db
        .select({ id: schema.showTeam.id })
        .from(schema.showTeam)
        .where(
          and(
            eq(schema.showTeam.organizationId, org.id),
            eq(schema.showTeam.personId, numericId)
          )
        )
        .limit(1)
        .catch(() => []);
      isOnShowTeam = rows.length > 0;
    }
  }

  const displayName =
    profile?.name?.trim() || sessionUser?.name?.trim() || email.split("@")[0] || "Staff";

  return {
    ok: true,
    actor: {
      displayName,
      email,
      canControl: canControlShowWeek(globalRole, productionRole, isOnShowTeam),
      canViewAlerts: canViewRunnerAlerts(globalRole, productionRole, isOnShowTeam),
    },
  };
}

export async function updateLiveShowCuesAction(
  tenant: string,
  productionId: number,
  payload: {
    currentSceneId: number | null;
    currentSceneLabel: string | null;
    onDeckSceneId: number | null;
    onDeckSceneLabel: string | null;
    onDeckCastNames: string[];
  }
): Promise<{ success: boolean; state?: ProductionLiveStateDto; error?: string }> {
  const parsed = updateLiveShowCuesSchema.safeParse({ tenant, productionId, payload });
  if (!parsed.success) return { success: false, error: formatZodError(parsed.error) };

  const resolved = await resolveShowWeekActor(tenant, productionId);
  if (!resolved.ok) return { success: false, error: resolved.error };
  if (!resolved.actor.canControl) {
    return { success: false, error: "Forbidden: Show Caller controls require Staff, Director, or Admin access." };
  }

  try {
    const cleanNames = Array.from(
      new Set(
        (payload.onDeckCastNames || [])
          .map((n) => (typeof n === "string" ? n.trim() : ""))
          .filter(Boolean)
      )
    ).slice(0, 60);

    const state = await upsertProductionLiveStatePg(tenant, productionId, {
      currentSceneId: payload.currentSceneId ?? null,
      currentSceneLabel: payload.currentSceneLabel?.trim() || null,
      onDeckSceneId: payload.onDeckSceneId ?? null,
      onDeckSceneLabel: payload.onDeckSceneLabel?.trim() || null,
      onDeckCastNames: cleanNames,
    });
    return { success: true, state };
  } catch (err) {
    console.error("updateLiveShowCuesAction error:", err);
    return { success: false, error: "Failed to update live cues." };
  }
}

export async function toggleRehearsalDismissedAction(
  tenant: string,
  productionId: number,
  dismissed: boolean
): Promise<{ success: boolean; state?: ProductionLiveStateDto; error?: string }> {
  const parsed = toggleRehearsalDismissedSchema.safeParse({ tenant, productionId, dismissed });
  if (!parsed.success) return { success: false, error: formatZodError(parsed.error) };

  const resolved = await resolveShowWeekActor(tenant, productionId);
  if (!resolved.ok) return { success: false, error: resolved.error };
  if (!resolved.actor.canControl) {
    return { success: false, error: "Forbidden: Dismissal status requires Staff, Director, or Admin access." };
  }

  try {
    const state = await upsertProductionLiveStatePg(tenant, productionId, {
      rehearsalDismissed: Boolean(dismissed),
    });
    revalidatePath(`/${tenant}`);
    return { success: true, state };
  } catch (err) {
    console.error("toggleRehearsalDismissedAction error:", err);
    return { success: false, error: "Failed to update dismissal status." };
  }
}

export async function triggerRunnerAlertAction(
  tenant: string,
  productionId: number,
  actorName: string,
  location: string
): Promise<{ success: boolean; state?: ProductionLiveStateDto; error?: string }> {
  const parsed = triggerRunnerAlertSchema.safeParse({ tenant, productionId, actorName, location });
  if (!parsed.success) return { success: false, error: formatZodError(parsed.error) };

  const resolved = await resolveShowWeekActor(tenant, productionId);
  if (!resolved.ok) return { success: false, error: resolved.error };
  if (!resolved.actor.canControl) {
    return { success: false, error: "Forbidden: Paging a runner requires Staff, Director, or Admin access." };
  }

  const cleanActor = actorName.trim().slice(0, 80);
  const cleanLocation = location.trim().slice(0, 60);
  if (!cleanActor || !cleanLocation) {
    return { success: false, error: "Actor name and location are required." };
  }

  try {
    const existing = await getProductionLiveStatePg(tenant, productionId);
    const newAlert: RunnerAlert = {
      id: randomUUID().slice(0, 12),
      actorName: cleanActor,
      location: cleanLocation,
      createdAt: new Date().toISOString(),
      createdBy: resolved.actor.displayName,
    };

    // Keep most recent 15 active alerts
    const nextAlerts = [newAlert, ...existing.activeRunnerAlerts].slice(0, 15);
    const state = await upsertProductionLiveStatePg(tenant, productionId, {
      activeRunnerAlerts: nextAlerts,
    });
    return { success: true, state };
  } catch (err) {
    console.error("triggerRunnerAlertAction error:", err);
    return { success: false, error: "Failed to trigger runner alert." };
  }
}

export async function clearRunnerAlertAction(
  tenant: string,
  productionId: number,
  alertId: string
): Promise<{ success: boolean; state?: ProductionLiveStateDto; error?: string }> {
  const parsed = clearRunnerAlertSchema.safeParse({ tenant, productionId, alertId });
  if (!parsed.success) return { success: false, error: formatZodError(parsed.error) };

  const resolved = await resolveShowWeekActor(tenant, productionId);
  if (!resolved.ok) return { success: false, error: resolved.error };
  if (!resolved.actor.canViewAlerts) {
    return { success: false, error: "Forbidden: only backstage staff and check-in team can clear runner alerts." };
  }

  try {
    const existing = await getProductionLiveStatePg(tenant, productionId);
    const nextAlerts = existing.activeRunnerAlerts.filter((a) => a.id !== alertId);
    const state = await upsertProductionLiveStatePg(tenant, productionId, {
      activeRunnerAlerts: nextAlerts,
    });
    return { success: true, state };
  } catch (err) {
    console.error("clearRunnerAlertAction error:", err);
    return { success: false, error: "Failed to clear runner alert." };
  }
}

export async function saveStudentShowPlotAction(
  tenant: string,
  productionId: number,
  personId: number,
  data: {
    micNumber?: string | null;
    personalProps?: string | null;
    quickChanges?: string | null;
  }
): Promise<{ success: boolean; plot?: StudentShowPlotDto; error?: string }> {
  const parsed = saveStudentShowPlotSchema.safeParse({ tenant, productionId, personId, data });
  if (!parsed.success) return { success: false, error: formatZodError(parsed.error) };

  const resolved = await resolveShowWeekActor(tenant, productionId);
  if (!resolved.ok) return { success: false, error: resolved.error };
  if (!resolved.actor.canControl) {
    return { success: false, error: "Forbidden: Tech Plot editing requires Staff, Director, or Admin access." };
  }

  if (!Number.isFinite(personId) || personId <= 0) {
    return { success: false, error: "Invalid student ID." };
  }

  try {
    const plot = await upsertStudentShowPlotPg(tenant, productionId, personId, data);
    revalidatePath(`/${tenant}`);
    revalidatePath(`/${tenant}/production`);
    revalidatePath(`/${tenant}/production/${productionId}/roster`);
    return { success: true, plot };
  } catch (err) {
    console.error("saveStudentShowPlotAction error:", err);
    return { success: false, error: "Failed to save Tech Plot." };
  }
}

export type StageClockCommand =
  | { action: "start"; label: string; durationSeconds: number }
  | { action: "pause" }
  | { action: "resume" }
  | { action: "reset" }
  | { action: "adjust"; deltaSeconds: number }
  | { action: "hold"; holdReason?: string }
  | { action: "clear_hold" }
  | { action: "callout"; message: string; urgency?: StageClockCalloutUrgency }
  | { action: "clear_callout" };

export async function updateStageClockAction(
  tenant: string,
  productionId: number,
  command: StageClockCommand
): Promise<{ success: boolean; state?: ProductionLiveStateDto; error?: string }> {
  const parsed = updateStageClockSchema.safeParse({ tenant, productionId, command });
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const resolved = await resolveShowWeekActor(parsed.data.tenant, parsed.data.productionId);
  if (!resolved.ok) return { success: false, error: resolved.error };
  if (!resolved.actor.canControl) {
    return {
      success: false,
      error: "Forbidden: Stage Clock controls require Staff, Director, or Admin access.",
    };
  }

  try {
    const existing = await getProductionLiveStatePg(parsed.data.tenant, parsed.data.productionId);
    const prevClock: StageClockState | null = existing.stageClock ?? null;
    const nowMs = Date.now();
    const cmd = parsed.data.command;

    let nextClock: StageClockState;
    switch (cmd.action) {
      case "start":
        nextClock = startStageClockState(
          prevClock,
          { label: cmd.label, durationSeconds: cmd.durationSeconds },
          nowMs
        );
        break;
      case "pause":
        nextClock = pauseStageClockState(prevClock, nowMs);
        break;
      case "resume":
        nextClock = resumeStageClockState(prevClock, nowMs);
        break;
      case "reset":
        nextClock = {
          ...createIdleStageClock(nowMs),
          callout: prevClock?.callout ?? null,
        };
        break;
      case "adjust":
        nextClock = adjustStageClockSeconds(prevClock, cmd.deltaSeconds, nowMs);
        break;
      case "hold":
        nextClock = setHoldStageClockState(prevClock, cmd.holdReason || null, nowMs);
        break;
      case "clear_hold":
        nextClock =
          prevClock && prevClock.status === "hold"
            ? resumeStageClockState(prevClock, nowMs)
            : prevClock ?? createIdleStageClock(nowMs);
        break;
      case "callout":
        nextClock = {
          ...(prevClock ?? createIdleStageClock(nowMs)),
          callout: {
            id: randomUUID().slice(0, 12),
            message: cmd.message,
            urgency: cmd.urgency,
            createdAt: new Date(nowMs).toISOString(),
            createdBy: resolved.actor.displayName,
          },
          updatedAt: new Date(nowMs).toISOString(),
        };
        break;
      case "clear_callout":
        nextClock = {
          ...(prevClock ?? createIdleStageClock(nowMs)),
          callout: null,
          updatedAt: new Date(nowMs).toISOString(),
        };
        break;
    }

    const state = await upsertProductionLiveStatePg(
      parsed.data.tenant,
      parsed.data.productionId,
      { stageClock: nextClock }
    );
    revalidatePath(`/${parsed.data.tenant}/stage-clock`);
    return { success: true, state };
  } catch (err) {
    console.error("updateStageClockAction error:", err);
    return { success: false, error: "Failed to update stage clock." };
  }
}

export async function listRunTimingsAction(
  tenant: string,
  productionId: number
): Promise<{ success: boolean; runs?: ProductionRunTimingDto[]; error?: string }> {
  const parsed = tenantProductionSchema.safeParse({ tenant, productionId });
  if (!parsed.success) return { success: false, error: formatZodError(parsed.error) };

  const resolved = await resolveShowWeekActor(tenant, productionId);
  if (!resolved.ok) return { success: false, error: resolved.error };
  try {
    const runs = await listProductionRunTimingsPg(tenant, productionId);
    return { success: true, runs };
  } catch (err) {
    console.error("listRunTimingsAction error:", err);
    return { success: false, error: "Failed to load run timings." };
  }
}

export async function startRunTimingAction(input: {
  tenant: string;
  productionId: number;
  runLabel: string;
  runType: RunTimingType;
  initialSceneId?: number | null;
  initialSceneLabel?: string | null;
  initialActLabel?: string | null;
}): Promise<{ success: boolean; run?: ProductionRunTimingDto; error?: string }> {
  const parsed = startRunTimingSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const resolved = await resolveShowWeekActor(parsed.data.tenant, parsed.data.productionId);
  if (!resolved.ok) return { success: false, error: resolved.error };
  if (!resolved.actor.canControl) {
    return {
      success: false,
      error: "Forbidden: Run-of-Show stopwatch requires Staff, Director, or Admin access.",
    };
  }

  try {
    const run = await startProductionRunTimingPg(parsed.data.tenant, parsed.data.productionId, {
      runLabel: parsed.data.runLabel,
      runType: parsed.data.runType,
      initialSceneId: parsed.data.initialSceneId ?? null,
      initialSceneLabel: parsed.data.initialSceneLabel ?? null,
      initialActLabel: parsed.data.initialActLabel ?? null,
      createdBy: resolved.actor.displayName,
    });
    revalidatePath(`/${parsed.data.tenant}/stage-clock`);
    return { success: true, run };
  } catch (err) {
    console.error("startRunTimingAction error:", err);
    return { success: false, error: "Failed to start run timer." };
  }
}

export async function logRunTimingSplitAction(input: {
  tenant: string;
  productionId: number;
  runId: number;
  sceneId?: number | null;
  sceneLabel: string;
  actLabel: string;
}): Promise<{ success: boolean; run?: ProductionRunTimingDto; error?: string }> {
  const parsed = logRunTimingSplitSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const resolved = await resolveShowWeekActor(parsed.data.tenant, parsed.data.productionId);
  if (!resolved.ok) return { success: false, error: resolved.error };
  if (!resolved.actor.canControl) {
    return {
      success: false,
      error: "Forbidden: Logging scene splits requires Staff, Director, or Admin access.",
    };
  }

  try {
    const run = await logRunTimingSplitPg(
      parsed.data.tenant,
      parsed.data.productionId,
      parsed.data.runId,
      {
        sceneId: parsed.data.sceneId ?? null,
        sceneLabel: parsed.data.sceneLabel,
        actLabel: parsed.data.actLabel,
      }
    );
    if (!run) return { success: false, error: "Run timing record not found." };
    revalidatePath(`/${parsed.data.tenant}/stage-clock`);
    return { success: true, run };
  } catch (err) {
    console.error("logRunTimingSplitAction error:", err);
    return { success: false, error: "Failed to log scene split." };
  }
}

export async function finishRunTimingAction(input: {
  tenant: string;
  productionId: number;
  runId: number;
}): Promise<{ success: boolean; run?: ProductionRunTimingDto; error?: string }> {
  const parsed = finishRunTimingSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const resolved = await resolveShowWeekActor(parsed.data.tenant, parsed.data.productionId);
  if (!resolved.ok) return { success: false, error: resolved.error };
  if (!resolved.actor.canControl) {
    return {
      success: false,
      error: "Forbidden: Ending a run requires Staff, Director, or Admin access.",
    };
  }

  try {
    const run = await finishProductionRunTimingPg(
      parsed.data.tenant,
      parsed.data.productionId,
      parsed.data.runId
    );
    if (!run) return { success: false, error: "Run timing record not found." };
    revalidatePath(`/${parsed.data.tenant}/stage-clock`);
    return { success: true, run };
  } catch (err) {
    console.error("finishRunTimingAction error:", err);
    return { success: false, error: "Failed to finish run timer." };
  }
}

export async function deleteRunTimingAction(input: {
  tenant: string;
  productionId: number;
  runId: number;
}): Promise<{ success: boolean; error?: string }> {
  const parsed = deleteRunTimingSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const resolved = await resolveShowWeekActor(parsed.data.tenant, parsed.data.productionId);
  if (!resolved.ok) return { success: false, error: resolved.error };
  if (!resolved.actor.canControl) {
    return {
      success: false,
      error: "Forbidden: Deleting run timings requires Staff, Director, or Admin access.",
    };
  }

  try {
    const ok = await deleteProductionRunTimingPg(
      parsed.data.tenant,
      parsed.data.productionId,
      parsed.data.runId
    );
    if (!ok) return { success: false, error: "Run timing record not found." };
    revalidatePath(`/${parsed.data.tenant}/stage-clock`);
    return { success: true };
  } catch (err) {
    console.error("deleteRunTimingAction error:", err);
    return { success: false, error: "Failed to delete run timing." };
  }
}

export async function saveActorMicAssignmentAction(input: {
  tenant: string;
  productionId: number;
  personId: number;
  micNumber: string | null;
}): Promise<{ success: boolean; plot?: StudentShowPlotDto; error?: string }> {
  const parsed = saveActorMicAssignmentSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const resolved = await resolveShowWeekActor(parsed.data.tenant, parsed.data.productionId);
  if (!resolved.ok) return { success: false, error: resolved.error };
  if (!resolved.actor.canControl) {
    return {
      success: false,
      error: "Forbidden: Mic assignment editing requires Staff, Director, or Admin access.",
    };
  }

  try {
    const plot = await saveActorMicNumberPg(
      parsed.data.tenant,
      parsed.data.productionId,
      parsed.data.personId,
      parsed.data.micNumber ?? null
    );
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/mic-plot`);
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/roster`);
    return { success: true, plot };
  } catch (err) {
    console.error("saveActorMicAssignmentAction error:", err);
    return { success: false, error: "Failed to save mic assignment." };
  }
}

export async function saveMicPlotDcaConfigAction(input: {
  tenant: string;
  productionId: number;
  config: ProductionMicPlotDcaConfig;
}): Promise<{ success: boolean; config?: ProductionMicPlotDcaConfig; error?: string }> {
  const parsed = saveMicPlotDcaConfigSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const resolved = await resolveShowWeekActor(parsed.data.tenant, parsed.data.productionId);
  if (!resolved.ok) return { success: false, error: resolved.error };
  if (!resolved.actor.canControl) {
    return {
      success: false,
      error: "Forbidden: DCA Plot editing requires Staff, Director, or Admin access.",
    };
  }

  try {
    const saved = await saveMicPlotDcaConfigPg(
      parsed.data.tenant,
      parsed.data.productionId,
      parsed.data.config
    );
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/mic-plot`);
    return { success: true, config: saved };
  } catch (err) {
    console.error("saveMicPlotDcaConfigAction error:", err);
    return { success: false, error: "Failed to save DCA scene plot." };
  }
}

export async function upsertScriptCueFlagAction(input: {
  tenant: string;
  productionId: number;
  cue: {
    id?: string;
    sceneId: string;
    lineIndex: number;
    department: ScriptCueDepartment;
    cueNumber: string;
    label?: string;
    warnOffsetLines?: number;
    autoFollowSec?: number | null;
  };
}): Promise<{ success: boolean; cue?: ScriptCueFlag; cues?: ScriptCueFlag[]; error?: string }> {
  const parsed = upsertScriptCueFlagSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const resolved = await resolveShowWeekActor(parsed.data.tenant, parsed.data.productionId);
  if (!resolved.ok) return { success: false, error: resolved.error };
  if (!resolved.actor.canControl) {
    return {
      success: false,
      error: "Forbidden: Script cue editing requires Staff, Director, or Admin access.",
    };
  }

  try {
    const result = await upsertScriptCueFlagPg(
      parsed.data.tenant,
      parsed.data.productionId,
      parsed.data.cue
    );
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/script`);
    return { success: true, cue: result.cue, cues: result.cues };
  } catch (err) {
    console.error("upsertScriptCueFlagAction error:", err);
    return { success: false, error: "Failed to save script cue flag." };
  }
}

export async function deleteScriptCueFlagAction(input: {
  tenant: string;
  productionId: number;
  cueId: string;
}): Promise<{ success: boolean; cues?: ScriptCueFlag[]; error?: string }> {
  const parsed = deleteScriptCueFlagSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const resolved = await resolveShowWeekActor(parsed.data.tenant, parsed.data.productionId);
  if (!resolved.ok) return { success: false, error: resolved.error };
  if (!resolved.actor.canControl) {
    return {
      success: false,
      error: "Forbidden: Deleting script cues requires Staff, Director, or Admin access.",
    };
  }

  try {
    const result = await deleteScriptCueFlagPg(
      parsed.data.tenant,
      parsed.data.productionId,
      parsed.data.cueId
    );
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/script`);
    return { success: true, cues: result.cues };
  } catch (err) {
    console.error("deleteScriptCueFlagAction error:", err);
    return { success: false, error: "Failed to delete script cue flag." };
  }
}

export async function updateLiveCaptionAction(input: {
  tenant: string;
  productionId: number;
  caption: {
    sceneId?: string | null;
    lineIndex?: number | null;
    speaker?: string | null;
    text?: string;
    isBlackout?: boolean;
  };
}): Promise<{ success: boolean; state?: ProductionLiveStateDto; error?: string }> {
  const parsed = updateLiveCaptionSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const resolved = await resolveShowWeekActor(parsed.data.tenant, parsed.data.productionId);
  if (!resolved.ok) return { success: false, error: resolved.error };
  if (!resolved.actor.canControl) {
    return {
      success: false,
      error: "Forbidden: Live caption controls require Staff, Director, or Admin access.",
    };
  }

  try {
    const nextCaption: LiveCaptionState = {
      sceneId: parsed.data.caption.sceneId ?? null,
      lineIndex: parsed.data.caption.lineIndex ?? null,
      speaker: parsed.data.caption.speaker ?? null,
      text: parsed.data.caption.text,
      isBlackout: parsed.data.caption.isBlackout,
      updatedAt: new Date().toISOString(),
    };

    const state = await upsertProductionLiveStatePg(
      parsed.data.tenant,
      parsed.data.productionId,
      { liveCaption: nextCaption }
    );
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/captions`);
    return { success: true, state };
  } catch (err) {
    console.error("updateLiveCaptionAction error:", err);
    return { success: false, error: "Failed to update live captions." };
  }
}

export async function togglePresetDeckItemAction(input: {
  tenant: string;
  productionId: number;
  itemId: string;
  checked: boolean;
}): Promise<{ success: boolean; state?: ProductionPresetDeckState; error?: string }> {
  const parsed = togglePresetDeckItemSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "view_cast_list",
    parsed.data.productionId
  );
  if (!guard.ok) return { success: false, error: guard.error };

  try {
    const current = await getPresetDeckStatePg(
      parsed.data.tenant,
      parsed.data.productionId
    );
    const nextChecked = new Set(current.checkedItemIds);
    if (parsed.data.checked) {
      nextChecked.add(parsed.data.itemId);
    } else {
      nextChecked.delete(parsed.data.itemId);
    }
    const saved = await savePresetDeckStatePg(
      parsed.data.tenant,
      parsed.data.productionId,
      {
        ...current,
        checkedItemIds: Array.from(nextChecked),
      }
    );
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/presets`);
    return { success: true, state: saved };
  } catch (err) {
    console.error("togglePresetDeckItemAction error:", err);
    return { success: false, error: "Failed to update preset check-off." };
  }
}

export async function addManualPresetDeckItemAction(input: {
  tenant: string;
  productionId: number;
  sceneId: number;
  label: string;
  deckSide: PresetDeckSide;
  locationLabel?: string;
  assignedTo?: string;
  notes?: string;
}): Promise<{ success: boolean; state?: ProductionPresetDeckState; error?: string }> {
  const parsed = addManualPresetDeckItemSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "view_cast_list",
    parsed.data.productionId
  );
  if (!guard.ok) return { success: false, error: guard.error };

  try {
    const current = await getPresetDeckStatePg(
      parsed.data.tenant,
      parsed.data.productionId
    );
    const nextItem: ManualPresetDeckItem = {
      id: `manual_${randomUUID().slice(0, 12)}`,
      sceneId: parsed.data.sceneId,
      label: parsed.data.label,
      deckSide: parsed.data.deckSide,
      locationLabel:
        parsed.data.locationLabel?.trim() ||
        defaultLocationForDeckSide(parsed.data.deckSide),
      ...(parsed.data.assignedTo?.trim()
        ? { assignedTo: parsed.data.assignedTo.trim() }
        : {}),
      ...(parsed.data.notes?.trim() ? { notes: parsed.data.notes.trim() } : {}),
    };

    const saved = await savePresetDeckStatePg(
      parsed.data.tenant,
      parsed.data.productionId,
      {
        ...current,
        manualItems: [...current.manualItems, nextItem],
      }
    );
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/presets`);
    return { success: true, state: saved };
  } catch (err) {
    console.error("addManualPresetDeckItemAction error:", err);
    return { success: false, error: "Failed to add manual preset item." };
  }
}

export async function deleteManualPresetDeckItemAction(input: {
  tenant: string;
  productionId: number;
  itemId: string;
}): Promise<{ success: boolean; state?: ProductionPresetDeckState; error?: string }> {
  const parsed = deleteManualPresetDeckItemSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "view_cast_list",
    parsed.data.productionId
  );
  if (!guard.ok) return { success: false, error: guard.error };

  try {
    const current = await getPresetDeckStatePg(
      parsed.data.tenant,
      parsed.data.productionId
    );
    const saved = await savePresetDeckStatePg(
      parsed.data.tenant,
      parsed.data.productionId,
      {
        checkedItemIds: current.checkedItemIds.filter((id) => id !== parsed.data.itemId),
        manualItems: current.manualItems.filter((item) => item.id !== parsed.data.itemId),
      }
    );
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/presets`);
    return { success: true, state: saved };
  } catch (err) {
    console.error("deleteManualPresetDeckItemAction error:", err);
    return { success: false, error: "Failed to remove manual preset item." };
  }
}

export async function resetPresetDeckChecksAction(input: {
  tenant: string;
  productionId: number;
}): Promise<{ success: boolean; state?: ProductionPresetDeckState; error?: string }> {
  const parsed = resetPresetDeckChecksSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "view_cast_list",
    parsed.data.productionId
  );
  if (!guard.ok) return { success: false, error: guard.error };

  try {
    const current = await getPresetDeckStatePg(
      parsed.data.tenant,
      parsed.data.productionId
    );
    const saved = await savePresetDeckStatePg(
      parsed.data.tenant,
      parsed.data.productionId,
      {
        ...current,
        checkedItemIds: [],
      }
    );
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/presets`);
    return { success: true, state: saved };
  } catch (err) {
    console.error("resetPresetDeckChecksAction error:", err);
    return { success: false, error: "Failed to reset preset checkboxes." };
  }
}

export async function saveQuickChangeOverrideAction(input: {
  tenant: string;
  productionId: number;
  transitionKey: string;
  wingLocation?: QuickChangeWingLocation;
  assignedDresser?: string;
  turnaroundOverrideSec?: number | null;
  fromCostume?: string;
  toCostume?: string;
  notes?: string;
}): Promise<{ success: boolean; config?: ProductionQuickChangeConfig; error?: string }> {
  const parsed = saveQuickChangeOverrideSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "view_cast_list",
    parsed.data.productionId
  );
  if (!guard.ok) return { success: false, error: guard.error };

  try {
    const current = await getQuickChangeConfigPg(
      parsed.data.tenant,
      parsed.data.productionId
    );
    const existing = current.overridesByKey[parsed.data.transitionKey];
    const nextOverride = {
      ...existing,
      transitionKey: parsed.data.transitionKey,
      ...(parsed.data.wingLocation !== undefined
        ? { wingLocation: parsed.data.wingLocation }
        : {}),
      ...(parsed.data.assignedDresser !== undefined
        ? { assignedDresser: parsed.data.assignedDresser }
        : {}),
      ...(parsed.data.turnaroundOverrideSec !== undefined
        ? { turnaroundOverrideSec: parsed.data.turnaroundOverrideSec }
        : {}),
      ...(parsed.data.fromCostume !== undefined
        ? { fromCostume: parsed.data.fromCostume }
        : {}),
      ...(parsed.data.toCostume !== undefined
        ? { toCostume: parsed.data.toCostume }
        : {}),
      ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
    };

    const saved = await saveQuickChangeConfigPg(
      parsed.data.tenant,
      parsed.data.productionId,
      {
        ...current,
        overridesByKey: {
          ...current.overridesByKey,
          [parsed.data.transitionKey]: nextOverride,
        },
      }
    );
    revalidatePath(
      `/${parsed.data.tenant}/production/${parsed.data.productionId}/quick-changes`
    );
    return { success: true, config: saved };
  } catch (err) {
    console.error("saveQuickChangeOverrideAction error:", err);
    return { success: false, error: "Failed to save quick-change assignment." };
  }
}

export async function addManualQuickChangeAction(input: {
  tenant: string;
  productionId: number;
  personId: number;
  actorName: string;
  fromSceneId: number;
  toSceneId: number;
  fromCostume: string;
  toCostume: string;
  wingLocation: QuickChangeWingLocation;
  assignedDresser?: string;
  turnaroundOverrideSec?: number | null;
  notes?: string;
}): Promise<{ success: boolean; config?: ProductionQuickChangeConfig; error?: string }> {
  const parsed = addManualQuickChangeSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "view_cast_list",
    parsed.data.productionId
  );
  if (!guard.ok) return { success: false, error: guard.error };

  try {
    const current = await getQuickChangeConfigPg(
      parsed.data.tenant,
      parsed.data.productionId
    );
    const entry: ManualQuickChangeEntry = {
      id: `qc_${randomUUID().slice(0, 12)}`,
      personId: parsed.data.personId,
      actorName: parsed.data.actorName,
      fromSceneId: parsed.data.fromSceneId,
      toSceneId: parsed.data.toSceneId,
      fromCostume: parsed.data.fromCostume,
      toCostume: parsed.data.toCostume,
      wingLocation: parsed.data.wingLocation,
      assignedDresser: parsed.data.assignedDresser || "",
      turnaroundOverrideSec: parsed.data.turnaroundOverrideSec ?? null,
      notes: parsed.data.notes || "",
    };

    const saved = await saveQuickChangeConfigPg(
      parsed.data.tenant,
      parsed.data.productionId,
      {
        ...current,
        manualEntries: [...current.manualEntries, entry],
      }
    );
    revalidatePath(
      `/${parsed.data.tenant}/production/${parsed.data.productionId}/quick-changes`
    );
    return { success: true, config: saved };
  } catch (err) {
    console.error("addManualQuickChangeAction error:", err);
    return { success: false, error: "Failed to log manual quick-change." };
  }
}

export async function deleteManualQuickChangeAction(input: {
  tenant: string;
  productionId: number;
  entryId: string;
}): Promise<{ success: boolean; config?: ProductionQuickChangeConfig; error?: string }> {
  const parsed = deleteManualQuickChangeSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "view_cast_list",
    parsed.data.productionId
  );
  if (!guard.ok) return { success: false, error: guard.error };

  try {
    const current = await getQuickChangeConfigPg(
      parsed.data.tenant,
      parsed.data.productionId
    );
    const nextOverrides = { ...current.overridesByKey };
    delete nextOverrides[parsed.data.entryId];

    const saved = await saveQuickChangeConfigPg(
      parsed.data.tenant,
      parsed.data.productionId,
      {
        overridesByKey: nextOverrides,
        manualEntries: current.manualEntries.filter((e) => e.id !== parsed.data.entryId),
      }
    );
    revalidatePath(
      `/${parsed.data.tenant}/production/${parsed.data.productionId}/quick-changes`
    );
    return { success: true, config: saved };
  } catch (err) {
    console.error("deleteManualQuickChangeAction error:", err);
    return { success: false, error: "Failed to delete manual quick-change." };
  }
}

export async function saveTechDutySlotAction(input: {
  tenant: string;
  productionId: number;
  eventId: number;
  roleName: string;
  personId?: number | null;
  personName?: string;
  confirmed?: boolean;
  notes?: string;
}): Promise<{ success: boolean; config?: ProductionTechRosterConfig; error?: string }> {
  const parsed = saveTechDutySlotSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "view_cast_list",
    parsed.data.productionId
  );
  if (!guard.ok) return { success: false, error: guard.error };

  try {
    const current = await getTechRosterConfigPg(
      parsed.data.tenant,
      parsed.data.productionId
    );
    const evKey = String(parsed.data.eventId);
    const existingEventRoles = { ...(current.byEventId[evKey] ?? {}) };
    const trimmedName = parsed.data.personName.trim();

    if (!trimmedName) {
      delete existingEventRoles[parsed.data.roleName];
    } else {
      existingEventRoles[parsed.data.roleName] = {
        personId: parsed.data.personId ?? null,
        personName: trimmedName,
        confirmed: parsed.data.confirmed,
        ...(parsed.data.notes.trim() ? { notes: parsed.data.notes.trim() } : {}),
      };
    }

    const saved = await saveTechRosterConfigPg(
      parsed.data.tenant,
      parsed.data.productionId,
      {
        ...current,
        byEventId: {
          ...current.byEventId,
          [evKey]: existingEventRoles,
        },
      }
    );
    revalidatePath(
      `/${parsed.data.tenant}/production/${parsed.data.productionId}/tech-roster`
    );
    return { success: true, config: saved };
  } catch (err) {
    console.error("saveTechDutySlotAction error:", err);
    return { success: false, error: "Failed to save booth duty assignment." };
  }
}

export async function addCustomTechRoleAction(input: {
  tenant: string;
  productionId: number;
  roleName: string;
}): Promise<{ success: boolean; config?: ProductionTechRosterConfig; error?: string }> {
  const parsed = addCustomTechRoleSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "view_cast_list",
    parsed.data.productionId
  );
  if (!guard.ok) return { success: false, error: guard.error };

  try {
    const current = await getTechRosterConfigPg(
      parsed.data.tenant,
      parsed.data.productionId
    );
    const saved = await saveTechRosterConfigPg(
      parsed.data.tenant,
      parsed.data.productionId,
      {
        ...current,
        customRoles: [...current.customRoles, parsed.data.roleName],
      }
    );
    revalidatePath(
      `/${parsed.data.tenant}/production/${parsed.data.productionId}/tech-roster`
    );
    return { success: true, config: saved };
  } catch (err) {
    console.error("addCustomTechRoleAction error:", err);
    return { success: false, error: "Failed to add custom duty role." };
  }
}

export async function cloneTechEventRosterAction(input: {
  tenant: string;
  productionId: number;
  sourceEventId: number;
  targetEventId: number;
}): Promise<{ success: boolean; config?: ProductionTechRosterConfig; error?: string }> {
  const parsed = cloneTechEventRosterSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "view_cast_list",
    parsed.data.productionId
  );
  if (!guard.ok) return { success: false, error: guard.error };

  try {
    const current = await getTechRosterConfigPg(
      parsed.data.tenant,
      parsed.data.productionId
    );
    const cloned = cloneEventAssignments(
      current,
      parsed.data.sourceEventId,
      parsed.data.targetEventId
    );
    const saved = await saveTechRosterConfigPg(
      parsed.data.tenant,
      parsed.data.productionId,
      cloned
    );
    revalidatePath(
      `/${parsed.data.tenant}/production/${parsed.data.productionId}/tech-roster`
    );
    return { success: true, config: saved };
  } catch (err) {
    console.error("cloneTechEventRosterAction error:", err);
    return { success: false, error: "Failed to clone booth roster from previous show." };
  }
}








