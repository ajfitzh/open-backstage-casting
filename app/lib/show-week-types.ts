import type { RunnerAlert } from "@/db/schema/operations";
import type { StageClockState } from "./stage-clock-helpers";
import type { LiveCaptionState } from "./captions-helpers";

export type { RunnerAlert, StageClockState, LiveCaptionState };

export interface ProductionLiveStateDto {
  productionId: number;
  currentSceneId: number | null;
  currentSceneLabel: string | null;
  onDeckSceneId: number | null;
  onDeckSceneLabel: string | null;
  onDeckCastNames: string[];
  activeRunnerAlerts: RunnerAlert[];
  stageClock: StageClockState | null;
  liveCaption: LiveCaptionState | null;
  rehearsalDismissed: boolean;
  updatedAt: string | null;
}

export interface StudentShowPlotDto {
  personId: number;
  externalPersonId: number;
  productionId: number;
  micNumber: string | null;
  personalProps: string | null;
  quickChanges: string | null;
  updatedAt: string | null;
}

export interface ShowCallerSceneOption {
  id: number;
  name: string;
  act: string;
  order: number;
  castNames: string[];
}

export interface ShowCallerCastOption {
  personId: number;
  name: string;
  roles: string[];
}

export interface ShowCallerBootstrapDto {
  productionId: number;
  productionTitle: string;
  scenes: ShowCallerSceneOption[];
  cast: ShowCallerCastOption[];
  liveState: ProductionLiveStateDto;
}

export const LIVE_STATE_UPDATED_EVENT = "openbackstage:live-state-updated";

export function dispatchLiveStateUpdated(state: ProductionLiveStateDto): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<ProductionLiveStateDto>(LIVE_STATE_UPDATED_EVENT, {
      detail: state,
    })
  );
}

export function createEmptyLiveState(productionId: number): ProductionLiveStateDto {
  return {
    productionId,
    currentSceneId: null,
    currentSceneLabel: null,
    onDeckSceneId: null,
    onDeckSceneLabel: null,
    onDeckCastNames: [],
    activeRunnerAlerts: [],
    stageClock: null,
    liveCaption: null,
    rehearsalDismissed: false,
    updatedAt: null,
  };
}

export function hasPopulatedShowPlot(
  plot: Pick<StudentShowPlotDto, "micNumber" | "personalProps" | "quickChanges"> | null | undefined
): boolean {
  if (!plot) return false;
  return Boolean(
    plot.micNumber?.trim() || plot.personalProps?.trim() || plot.quickChanges?.trim()
  );
}

export interface OfflineCheckInMutation {
  id: string;
  personId: number;
  action: "IN" | "OUT" | "ABSENT";
  timestamp: string;
}

/**
 * Applies a single optimistic attendance mutation onto a list of attendance records.
 */
export function applyOptimisticAttendanceMutation<
  T extends { personId: number | null; checkIn?: string | null; checkOut?: string | null; status?: string | null }
>(
  records: T[],
  personId: number,
  action: "IN" | "OUT" | "ABSENT",
  timestamp: string
): T[] {
  const existing = records.find((r) => Number(r.personId) === Number(personId));
  if (existing) {
    return records.map((r) =>
      Number(r.personId) === Number(personId)
        ? {
            ...r,
            checkIn: action === "IN" ? timestamp : r.checkIn ?? null,
            checkOut: action === "OUT" ? timestamp : r.checkOut ?? null,
            status: action === "ABSENT" ? "Unexcused Absence" : "Present",
          }
        : r
    );
  }
  return [
    ...records,
    {
      personId,
      checkIn: action === "IN" ? timestamp : null,
      checkOut: action === "OUT" ? timestamp : null,
      status: action === "ABSENT" ? "Unexcused Absence" : "Present",
    } as T,
  ];
}

/**
 * Replays queued offline mutations on top of server attendance state in FIFO order.
 */
export function mergeOfflineAttendanceQueue<
  T extends { personId: number | null; checkIn?: string | null; checkOut?: string | null; status?: string | null }
>(serverRecords: T[], queue: OfflineCheckInMutation[]): T[] {
  return queue.reduce(
    (acc, item) =>
      applyOptimisticAttendanceMutation(acc, item.personId, item.action, item.timestamp),
    serverRecords
  );
}

/** Keep the newest queued tap per person so an older offline action cannot replay over a later one. */
export function collapseOfflineAttendanceQueue(
  queue: OfflineCheckInMutation[]
): OfflineCheckInMutation[] {
  const latest = new Map<number, OfflineCheckInMutation>();
  const order: number[] = [];
  for (const item of queue) {
    const prev = latest.get(item.personId);
    if (!prev) {
      order.push(item.personId);
      latest.set(item.personId, item);
      continue;
    }
    const prevMs = Date.parse(prev.timestamp);
    const nextMs = Date.parse(item.timestamp);
    if (!Number.isFinite(prevMs) || (Number.isFinite(nextMs) && nextMs >= prevMs)) {
      latest.set(item.personId, item);
    }
  }
  return order.map((personId) => latest.get(personId)!);
}

export function dropQueuedAttendanceForPerson(
  queue: OfflineCheckInMutation[],
  personId: number
): OfflineCheckInMutation[] {
  return queue.filter((item) => item.personId !== personId);
}

export function latestAttendanceUpdateMs(
  row:
    | {
        checkInTime?: string | null;
        checkOutTime?: string | null;
        updatedAt?: Date | string | null;
        createdAt?: Date | string | null;
      }
    | null
    | undefined
): number | null {
  if (!row) return null;
  const candidates = [row.updatedAt, row.checkInTime, row.checkOutTime, row.createdAt];
  let latest: number | null = null;
  for (const value of candidates) {
    if (!value) continue;
    const ms = value instanceof Date ? value.getTime() : Date.parse(value);
    if (!Number.isFinite(ms)) continue;
    if (latest === null || ms > latest) latest = ms;
  }
  return latest;
}

/** True when a queued replay is strictly older than the row's latest recorded update. */
export function isStaleAttendanceReplay(
  clientTimestamp: string | null | undefined,
  existingLatestMs: number | null
): boolean {
  if (!clientTimestamp || existingLatestMs === null) return false;
  const incoming = Date.parse(clientTimestamp);
  if (!Number.isFinite(incoming)) return false;
  return incoming < existingLatestMs;
}

export function resolveAttendanceRecordedAt(
  clientTimestamp?: string | null,
  now: Date = new Date()
): Date {
  if (clientTimestamp) {
    const ms = Date.parse(clientTimestamp);
    if (Number.isFinite(ms)) return new Date(ms);
  }
  return now;
}
