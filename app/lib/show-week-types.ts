import type { RunnerAlert } from "@/db/schema/operations";

export type { RunnerAlert };

export interface ProductionLiveStateDto {
  productionId: number;
  currentSceneId: number | null;
  currentSceneLabel: string | null;
  onDeckSceneId: number | null;
  onDeckSceneLabel: string | null;
  onDeckCastNames: string[];
  activeRunnerAlerts: RunnerAlert[];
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
  T extends { personId: number; checkIn?: string | null; checkOut?: string | null; status?: string | null }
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
  T extends { personId: number; checkIn?: string | null; checkOut?: string | null; status?: string | null }
>(serverRecords: T[], queue: OfflineCheckInMutation[]): T[] {
  return queue.reduce(
    (acc, item) =>
      applyOptimisticAttendanceMutation(acc, item.personId, item.action, item.timestamp),
    serverRecords
  );
}
