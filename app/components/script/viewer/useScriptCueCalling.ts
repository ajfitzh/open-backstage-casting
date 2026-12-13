"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  ScriptScene,
  ScriptViewMode,
  ShowScriptDocument,
} from "@/src/types/script";
import { hapticLight } from "@/app/lib/haptics";
import {
  computeCueExecutionStates,
  exportCallingScriptCueListCsv,
  getCueAnchorKey,
  getNextCueAfter,
  groupCuesAndWarnsByAnchor,
  sortScriptCuesInOrder,
  type ScriptCueDepartment,
  type ScriptCueFlag,
} from "@/app/lib/script-cue-helpers";
import {
  deleteScriptCueFlagAction,
  updateLiveCaptionAction,
  upsertScriptCueFlagAction,
} from "@/app/actions/show-week";
import type { ScriptCuePopoverTarget } from "../ScriptCueFlagPopover";

interface UseScriptCueCallingParams {
  tenant?: string;
  productionId: number | null;
  resolvedShowSlug: string;
  isStaff: boolean;
  callerModeEnabled: boolean;
  viewMode: ScriptViewMode;
  coldReadEnabled: boolean;
  oscPopoverOpen: boolean;
  activeScript: ShowScriptDocument | null;
  visibleScenes: ScriptScene[];
  characterById: ReadonlyMap<string, { scriptName?: string }>;
  activeTimelineEntry: { sceneId: string; elementIndex: number } | null;
  rehearsalTimeline: Array<{ sceneId: string; elementIndex: number }>;
  initialCueFlags: ScriptCueFlag[];
  dispatchOscCue: (cue: ScriptCueFlag) => void;
  selectTimelineIndex: (index: number) => void;
}

export function useScriptCueCalling({
  tenant,
  productionId,
  resolvedShowSlug,
  isStaff,
  callerModeEnabled,
  viewMode,
  coldReadEnabled,
  oscPopoverOpen,
  activeScript,
  visibleScenes,
  characterById,
  activeTimelineEntry,
  rehearsalTimeline,
  initialCueFlags,
  dispatchOscCue,
  selectTimelineIndex,
}: UseScriptCueCallingParams) {
  const [captionSyncEnabled, setCaptionSyncEnabled] = useState(false);
  const [captionBlackout, setCaptionBlackout] = useState(false);
  const [cueFlags, setCueFlags] = useState<ScriptCueFlag[]>(initialCueFlags);
  const [firedCueIds, setFiredCueIds] = useState<Set<string>>(() => new Set());
  const [standbyCueId, setStandbyCueId] = useState<string | null>(null);
  const [cuePopoverTarget, setCuePopoverTarget] =
    useState<ScriptCuePopoverTarget | null>(null);
  const [cueSaving, setCueSaving] = useState(false);
  const [cueError, setCueError] = useState<string | null>(null);

  const visibleSceneIds = useMemo(
    () => new Set(visibleScenes.map((s) => s.id)),
    [visibleScenes]
  );

  const visibleSceneOrder = useMemo(
    () => visibleScenes.map((s) => s.id),
    [visibleScenes]
  );

  const sortedAllCues = useMemo(
    () =>
      sortScriptCuesInOrder(
        cueFlags,
        (activeScript?.scenes ?? []).map((s) => s.id)
      ),
    [cueFlags, activeScript]
  );

  const sortedVisibleCues = useMemo(
    () =>
      sortScriptCuesInOrder(
        cueFlags.filter((c) => visibleSceneIds.has(c.sceneId)),
        visibleSceneOrder
      ),
    [cueFlags, visibleSceneIds, visibleSceneOrder]
  );

  const { goByAnchor, warnByAnchor } = useMemo(
    () => groupCuesAndWarnsByAnchor(sortedVisibleCues),
    [sortedVisibleCues]
  );

  const cueStatesById = useMemo(
    () => computeCueExecutionStates(sortedVisibleCues, firedCueIds, standbyCueId),
    [sortedVisibleCues, firedCueIds, standbyCueId]
  );

  const standbyCue = useMemo(
    () =>
      sortedVisibleCues.find((c) => cueStatesById[c.id] === "standby") ?? null,
    [sortedVisibleCues, cueStatesById]
  );

  const nextCue = useMemo(
    () => (standbyCue ? getNextCueAfter(sortedVisibleCues, standbyCue.id) : null),
    [sortedVisibleCues, standbyCue]
  );

  const firedVisibleCount = useMemo(
    () => sortedVisibleCues.filter((c) => firedCueIds.has(c.id)).length,
    [sortedVisibleCues, firedCueIds]
  );

  const scrollToCue = useCallback((cue: ScriptCueFlag) => {
    if (typeof document === "undefined") return;
    const anchor = getCueAnchorKey(cue.sceneId, cue.lineIndex);
    const el = document.querySelector<HTMLElement>(
      `[data-cue-anchor="${anchor}"]`
    );
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, []);

  const pushCaptionForSceneLine = useCallback(
    (sceneId: string, lineIndex: number) => {
      if (!isStaff || !tenant || !productionId || !activeScript) return;
      const scene = activeScript.scenes.find((s) => s.id === sceneId);
      const element = scene?.elements[lineIndex];
      if (!element) return;

      const speakerNames = (element.characterIds ?? [])
        .map((id) => characterById.get(id)?.scriptName || id)
        .filter(Boolean);
      const speaker = speakerNames.length > 0 ? speakerNames.join(" & ") : null;

      setCaptionBlackout(false);
      void updateLiveCaptionAction({
        tenant,
        productionId,
        caption: {
          sceneId,
          lineIndex,
          speaker,
          text: element.text || "",
          isBlackout: false,
        },
      });
    },
    [isStaff, tenant, productionId, activeScript, characterById]
  );

  const handleToggleCaptionBlackout = useCallback(() => {
    if (!isStaff || !tenant || !productionId) return;
    hapticLight();
    const nextBlackout = !captionBlackout;
    setCaptionBlackout(nextBlackout);
    if (nextBlackout) {
      void updateLiveCaptionAction({
        tenant,
        productionId,
        caption: {
          sceneId: activeTimelineEntry?.sceneId ?? null,
          lineIndex: activeTimelineEntry?.elementIndex ?? null,
          speaker: null,
          text: "",
          isBlackout: true,
        },
      });
    } else if (activeTimelineEntry) {
      pushCaptionForSceneLine(
        activeTimelineEntry.sceneId,
        activeTimelineEntry.elementIndex
      );
    }
  }, [
    isStaff,
    tenant,
    productionId,
    captionBlackout,
    activeTimelineEntry,
    pushCaptionForSceneLine,
  ]);

  const handleToggleCaptionSync = useCallback(() => {
    hapticLight();
    setCaptionSyncEnabled((prev) => {
      const next = !prev;
      if (next && activeTimelineEntry) {
        pushCaptionForSceneLine(
          activeTimelineEntry.sceneId,
          activeTimelineEntry.elementIndex
        );
      }
      return next;
    });
  }, [activeTimelineEntry, pushCaptionForSceneLine]);

  const handleSelectTimelineIndexWithCaption = useCallback(
    (index: number) => {
      selectTimelineIndex(index);
      if (isStaff && callerModeEnabled && captionSyncEnabled) {
        const entry = rehearsalTimeline[index];
        if (entry) {
          pushCaptionForSceneLine(entry.sceneId, entry.elementIndex);
        }
      }
    },
    [
      selectTimelineIndex,
      isStaff,
      callerModeEnabled,
      captionSyncEnabled,
      rehearsalTimeline,
      pushCaptionForSceneLine,
    ]
  );

  const handleFireGo = useCallback(() => {
    if (!standbyCue) return;
    hapticLight();
    if (captionSyncEnabled) {
      pushCaptionForSceneLine(standbyCue.sceneId, standbyCue.lineIndex);
    }
    dispatchOscCue(standbyCue);
    const after = getNextCueAfter(sortedVisibleCues, standbyCue.id);
    setFiredCueIds((prev) => {
      const next = new Set(prev);
      next.add(standbyCue.id);
      return next;
    });
    setStandbyCueId(after?.id ?? null);
    if (after) {
      scrollToCue(after);
    }
  }, [
    standbyCue,
    captionSyncEnabled,
    pushCaptionForSceneLine,
    dispatchOscCue,
    sortedVisibleCues,
    scrollToCue,
  ]);

  const handleResetFiredCues = useCallback(() => {
    setFiredCueIds(new Set());
    const first = sortedVisibleCues[0] ?? null;
    setStandbyCueId(first?.id ?? null);
    if (first) {
      scrollToCue(first);
    }
  }, [sortedVisibleCues, scrollToCue]);

  const handleExportCueCsv = useCallback(() => {
    if (!activeScript || sortedAllCues.length === 0) return;
    const csv = exportCallingScriptCueListCsv(sortedAllCues, activeScript.scenes);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${resolvedShowSlug || "script"}-calling-cues.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [activeScript, sortedAllCues, resolvedShowSlug]);

  const handleSaveCueFlag = useCallback(
    async (payload: {
      id?: string;
      sceneId: string;
      lineIndex: number;
      department: ScriptCueDepartment;
      cueNumber: string;
      label: string;
      warnOffsetLines: number;
      autoFollowSec: number | null;
    }) => {
      setCueError(null);
      if (!tenant || !productionId) {
        const localCue: ScriptCueFlag = {
          id: payload.id || `cue_local_${Date.now()}`,
          sceneId: payload.sceneId,
          lineIndex: payload.lineIndex,
          department: payload.department,
          cueNumber: payload.cueNumber,
          label: payload.label,
          warnOffsetLines: payload.warnOffsetLines,
          ...(payload.autoFollowSec != null
            ? { autoFollowSec: payload.autoFollowSec }
            : {}),
        };
        setCueFlags((prev) => {
          const exists = prev.some((c) => c.id === localCue.id);
          return exists
            ? prev.map((c) => (c.id === localCue.id ? localCue : c))
            : [...prev, localCue];
        });
        setCuePopoverTarget(null);
        return;
      }

      setCueSaving(true);
      try {
        const res = await upsertScriptCueFlagAction({
          tenant,
          productionId,
          cue: payload,
        });
        if (!res.success || !res.cues) {
          setCueError(res.error || "Failed to save cue flag.");
          return;
        }
        setCueFlags(res.cues);
        setCuePopoverTarget(null);
      } catch {
        setCueError("Failed to save cue flag.");
      } finally {
        setCueSaving(false);
      }
    },
    [tenant, productionId]
  );

  const handleDeleteCueFlag = useCallback(
    async (cueId: string) => {
      setCueError(null);
      if (!tenant || !productionId) {
        setCueFlags((prev) => prev.filter((c) => c.id !== cueId));
        setCuePopoverTarget(null);
        return;
      }

      setCueSaving(true);
      try {
        const res = await deleteScriptCueFlagAction({
          tenant,
          productionId,
          cueId,
        });
        if (!res.success || !res.cues) {
          setCueError(res.error || "Failed to delete cue flag.");
          return;
        }
        setCueFlags(res.cues);
        setCuePopoverTarget(null);
      } catch {
        setCueError("Failed to delete cue flag.");
      } finally {
        setCueSaving(false);
      }
    },
    [tenant, productionId]
  );

  useEffect(() => {
    if (
      !isStaff ||
      !callerModeEnabled ||
      coldReadEnabled ||
      viewMode !== "full" ||
      cuePopoverTarget ||
      oscPopoverOpen
    ) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          tag === "BUTTON" ||
          tag === "A" ||
          target.isContentEditable
        ) {
          return;
        }
      }

      event.preventDefault();
      handleFireGo();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isStaff,
    callerModeEnabled,
    coldReadEnabled,
    viewMode,
    cuePopoverTarget,
    oscPopoverOpen,
    handleFireGo,
  ]);

  return {
    captionSyncEnabled,
    captionBlackout,
    sortedAllCues,
    sortedVisibleCues,
    goByAnchor,
    warnByAnchor,
    cueStatesById,
    standbyCue,
    nextCue,
    firedVisibleCount,
    cuePopoverTarget,
    setCuePopoverTarget,
    cueSaving,
    cueError,
    setCueError,
    scrollToCue,
    handleToggleCaptionBlackout,
    handleToggleCaptionSync,
    handleSelectTimelineIndexWithCaption,
    handleFireGo,
    handleResetFiredCues,
    handleExportCueCsv,
    handleSaveCueFlag,
    handleDeleteCueFlag,
  };
}
