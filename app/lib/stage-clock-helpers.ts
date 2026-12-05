// app/lib/stage-clock-helpers.ts

export type StageClockStatus = "idle" | "running" | "paused" | "hold";
export type StageClockCalloutUrgency = "info" | "warning" | "urgent";

export interface StageClockCallout {
  id: string;
  message: string;
  urgency: StageClockCalloutUrgency;
  createdAt: string;
  createdBy: string;
}

export interface StageClockState {
  status: StageClockStatus;
  label: string;
  durationSeconds: number;
  targetEndsAtIso: string | null;
  pausedRemainingSeconds: number | null;
  holdReason: string | null;
  callout: StageClockCallout | null;
  updatedAt: string;
}

export interface StageClockPreset {
  id: string;
  label: string;
  durationSeconds: number;
}

export const STAGE_CLOCK_PRESETS: readonly StageClockPreset[] = [
  { id: "30-min", label: "30 Min to Places", durationSeconds: 30 * 60 },
  { id: "15-min", label: "15 Min to Places", durationSeconds: 15 * 60 },
  { id: "5-min", label: "5 Min to Places", durationSeconds: 5 * 60 },
  { id: "places", label: "Places Please", durationSeconds: 2 * 60 },
  { id: "intermission-15", label: "15 Min Intermission", durationSeconds: 15 * 60 },
  { id: "intermission-5", label: "5 Min Intermission", durationSeconds: 5 * 60 },
];

export function createIdleStageClock(nowMs: number = Date.now()): StageClockState {
  return {
    status: "idle",
    label: "Standby",
    durationSeconds: 0,
    targetEndsAtIso: null,
    pausedRemainingSeconds: null,
    holdReason: null,
    callout: null,
    updatedAt: new Date(nowMs).toISOString(),
  };
}

export function normalizeStageClockState(raw: unknown): StageClockState | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const status =
    obj.status === "running" ||
    obj.status === "paused" ||
    obj.status === "hold" ||
    obj.status === "idle"
      ? obj.status
      : "idle";
  const label = typeof obj.label === "string" && obj.label.trim() ? obj.label.trim() : "Standby";
  const durationSeconds =
    typeof obj.durationSeconds === "number" && Number.isFinite(obj.durationSeconds)
      ? Math.max(0, Math.round(obj.durationSeconds))
      : 0;
  const targetEndsAtIso =
    typeof obj.targetEndsAtIso === "string" && obj.targetEndsAtIso.trim()
      ? obj.targetEndsAtIso.trim()
      : null;
  const pausedRemainingSeconds =
    typeof obj.pausedRemainingSeconds === "number" && Number.isFinite(obj.pausedRemainingSeconds)
      ? Math.round(obj.pausedRemainingSeconds)
      : null;
  const holdReason =
    typeof obj.holdReason === "string" && obj.holdReason.trim() ? obj.holdReason.trim() : null;

  let callout: StageClockCallout | null = null;
  if (obj.callout && typeof obj.callout === "object") {
    const c = obj.callout as Record<string, unknown>;
    if (typeof c.message === "string" && c.message.trim()) {
      const urgency: StageClockCalloutUrgency =
        c.urgency === "urgent" || c.urgency === "warning" ? c.urgency : "info";
      callout = {
        id: typeof c.id === "string" && c.id ? c.id : "callout",
        message: c.message.trim(),
        urgency,
        createdAt:
          typeof c.createdAt === "string" && c.createdAt ? c.createdAt : new Date().toISOString(),
        createdBy: typeof c.createdBy === "string" && c.createdBy ? c.createdBy : "Booth",
      };
    }
  }

  return {
    status,
    label,
    durationSeconds,
    targetEndsAtIso,
    pausedRemainingSeconds,
    holdReason,
    callout,
    updatedAt:
      typeof obj.updatedAt === "string" && obj.updatedAt ? obj.updatedAt : new Date().toISOString(),
  };
}

export function formatCountdownClock(seconds: number): string {
  const isNeg = seconds < 0;
  const abs = Math.abs(Math.trunc(seconds));
  const hrs = Math.floor(abs / 3600);
  const mins = Math.floor((abs % 3600) / 60);
  const secs = abs % 60;
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  const prefix = isNeg ? "+" : "";
  if (hrs > 0) {
    return `${prefix}${hrs}:${mm}:${ss}`;
  }
  return `${prefix}${mm}:${ss}`;
}

export interface StageClockDisplay {
  status: StageClockStatus;
  remainingSeconds: number;
  isOvertime: boolean;
  formattedClock: string;
  severity: "idle" | "normal" | "warning" | "critical" | "hold";
  progressPct: number;
}

export function computeStageClockDisplay(
  state: StageClockState | null | undefined,
  nowMs: number = Date.now()
): StageClockDisplay {
  if (!state || state.status === "idle") {
    return {
      status: "idle",
      remainingSeconds: 0,
      isOvertime: false,
      formattedClock: "00:00",
      severity: "idle",
      progressPct: 0,
    };
  }

  let remainingSeconds = 0;
  if (state.status === "running" && state.targetEndsAtIso) {
    const targetMs = Date.parse(state.targetEndsAtIso);
    if (!Number.isNaN(targetMs)) {
      remainingSeconds = Math.ceil((targetMs - nowMs) / 1000);
    }
  } else if (state.pausedRemainingSeconds !== null) {
    remainingSeconds = state.pausedRemainingSeconds;
  } else {
    remainingSeconds = state.durationSeconds;
  }

  const isOvertime = remainingSeconds < 0;
  let severity: StageClockDisplay["severity"] = "normal";
  if (state.status === "hold") {
    severity = "hold";
  } else if (isOvertime || remainingSeconds <= 60) {
    severity = "critical";
  } else if (remainingSeconds <= 5 * 60) {
    severity = "warning";
  }

  const progressPct =
    state.durationSeconds > 0
      ? Math.max(0, Math.min(100, Math.round(((state.durationSeconds - remainingSeconds) / state.durationSeconds) * 100)))
      : 0;

  return {
    status: state.status,
    remainingSeconds,
    isOvertime,
    formattedClock: formatCountdownClock(remainingSeconds),
    severity,
    progressPct,
  };
}

export function startStageClockState(
  prev: StageClockState | null,
  input: { label: string; durationSeconds: number },
  nowMs: number = Date.now()
): StageClockState {
  const cleanSeconds = Math.max(0, Math.round(input.durationSeconds));
  return {
    status: "running",
    label: input.label.trim() || "Countdown",
    durationSeconds: cleanSeconds,
    targetEndsAtIso: new Date(nowMs + cleanSeconds * 1000).toISOString(),
    pausedRemainingSeconds: null,
    holdReason: null,
    callout: prev?.callout ?? null,
    updatedAt: new Date(nowMs).toISOString(),
  };
}

export function pauseStageClockState(
  prev: StageClockState | null,
  nowMs: number = Date.now()
): StageClockState {
  if (!prev || prev.status === "idle") return createIdleStageClock(nowMs);
  const display = computeStageClockDisplay(prev, nowMs);
  return {
    ...prev,
    status: "paused",
    targetEndsAtIso: null,
    pausedRemainingSeconds: display.remainingSeconds,
    updatedAt: new Date(nowMs).toISOString(),
  };
}

export function resumeStageClockState(
  prev: StageClockState | null,
  nowMs: number = Date.now()
): StageClockState {
  if (!prev || prev.status === "idle") return createIdleStageClock(nowMs);
  if (prev.status === "running") return prev;
  const remaining = prev.pausedRemainingSeconds ?? prev.durationSeconds;
  return {
    ...prev,
    status: "running",
    targetEndsAtIso: new Date(nowMs + remaining * 1000).toISOString(),
    pausedRemainingSeconds: null,
    holdReason: null,
    updatedAt: new Date(nowMs).toISOString(),
  };
}

export function setHoldStageClockState(
  prev: StageClockState | null,
  holdReason: string | null,
  nowMs: number = Date.now()
): StageClockState {
  const base = prev ?? createIdleStageClock(nowMs);
  const display = computeStageClockDisplay(base, nowMs);
  return {
    ...base,
    status: "hold",
    targetEndsAtIso: null,
    pausedRemainingSeconds: base.status === "idle" ? 0 : display.remainingSeconds,
    holdReason: holdReason?.trim() || "HOLD — Please stand by",
    updatedAt: new Date(nowMs).toISOString(),
  };
}

export function adjustStageClockSeconds(
  prev: StageClockState | null,
  deltaSeconds: number,
  nowMs: number = Date.now()
): StageClockState {
  if (!prev || prev.status === "idle") {
    const startSec = Math.max(0, Math.round(deltaSeconds));
    return startStageClockState(prev, { label: "Countdown", durationSeconds: startSec }, nowMs);
  }
  const delta = Math.round(deltaSeconds);
  if (prev.status === "running" && prev.targetEndsAtIso) {
    const targetMs = Date.parse(prev.targetEndsAtIso);
    const nextTargetMs = (Number.isNaN(targetMs) ? nowMs : targetMs) + delta * 1000;
    return {
      ...prev,
      durationSeconds: Math.max(0, prev.durationSeconds + delta),
      targetEndsAtIso: new Date(nextTargetMs).toISOString(),
      updatedAt: new Date(nowMs).toISOString(),
    };
  }
  const currentRem = prev.pausedRemainingSeconds ?? prev.durationSeconds;
  return {
    ...prev,
    durationSeconds: Math.max(0, prev.durationSeconds + delta),
    pausedRemainingSeconds: currentRem + delta,
    updatedAt: new Date(nowMs).toISOString(),
  };
}
