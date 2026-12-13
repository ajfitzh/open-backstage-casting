"use client";

import { useCallback, useMemo, useState } from "react";
import type { ShowScriptDocument } from "@/src/types/script";
import { getTimelineEntryKey } from "@/app/lib/script-rehearsal";
import {
  diffScriptDocuments,
  type ScriptRevisionColor,
  type ScriptRevisionLineDiff,
  type ScriptRevisionSnapshot,
} from "@/app/lib/script-revision-helpers";
import {
  notifyAffectedCastRevisionAction,
  publishScriptRevisionAction,
} from "@/app/actions/script-revisions";

interface UseScriptRevisionsParams {
  tenant?: string;
  productionId: number | null;
  script: ShowScriptDocument | null;
  activeScript: ShowScriptDocument | null;
  initialRevisions: ScriptRevisionSnapshot[];
}

export function useScriptRevisions({
  tenant,
  productionId,
  script,
  activeScript,
  initialRevisions,
}: UseScriptRevisionsParams) {
  const [revisions, setRevisions] =
    useState<ScriptRevisionSnapshot[]>(initialRevisions);
  const [revisionDiffEnabled, setRevisionDiffEnabled] = useState(false);
  const [selectedRevisionId, setSelectedRevisionId] = useState<string>(
    initialRevisions[0]?.id || "live_draft"
  );
  const [revisionDrawerOpen, setRevisionDrawerOpen] = useState(false);

  const characterNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of activeScript?.characters ?? []) {
      map[c.id] = c.scriptName || c.id;
    }
    return map;
  }, [activeScript]);

  const pendingDraftDiff = useMemo(() => {
    if (!script || !activeScript) {
      return {
        lineDiffs: [] as ScriptRevisionLineDiff[],
        affectedCharacterIds: [] as string[],
        summary: {
          addedCount: 0,
          modifiedCount: 0,
          cutCount: 0,
          affectedSceneCount: 0,
        },
      };
    }
    return diffScriptDocuments(script, activeScript);
  }, [script, activeScript]);

  const activeRevisionSnapshot = useMemo(
    () => revisions.find((r) => r.id === selectedRevisionId) ?? null,
    [revisions, selectedRevisionId]
  );

  const activeRevisionColor: ScriptRevisionColor =
    selectedRevisionId === "live_draft"
      ? "Blue"
      : activeRevisionSnapshot?.colorCode ?? "Blue";

  const { diffsByElementKey, cutLinesBySceneId } = useMemo(() => {
    const sourceDiffs =
      selectedRevisionId === "live_draft"
        ? pendingDraftDiff.lineDiffs
        : activeRevisionSnapshot?.lineDiffs ?? [];
    const byKey = new Map<string, ScriptRevisionLineDiff>();
    const cutsByScene = new Map<string, ScriptRevisionLineDiff[]>();
    for (const d of sourceDiffs) {
      if (d.changeType === "cut") {
        const list = cutsByScene.get(d.sceneId) ?? [];
        list.push(d);
        cutsByScene.set(d.sceneId, list);
      } else {
        byKey.set(getTimelineEntryKey(d.sceneId, d.elementId), d);
      }
    }
    return { diffsByElementKey: byKey, cutLinesBySceneId: cutsByScene };
  }, [selectedRevisionId, pendingDraftDiff.lineDiffs, activeRevisionSnapshot]);

  const handlePublishRevision = useCallback(
    async (payload: {
      versionLabel: string;
      colorCode: ScriptRevisionColor;
      notes: string;
    }) => {
      if (pendingDraftDiff.lineDiffs.length === 0) {
        return { ok: false, error: "No draft changes to publish." };
      }

      if (!tenant || !productionId) {
        const localRev: ScriptRevisionSnapshot = {
          id: `rev_local_${Date.now()}`,
          versionNumber: revisions.length + 1,
          versionLabel: payload.versionLabel,
          colorCode: payload.colorCode,
          notes: payload.notes,
          createdAt: new Date().toISOString(),
          createdBy: "Stage Management",
          lineDiffs: pendingDraftDiff.lineDiffs,
          affectedCharacterIds: pendingDraftDiff.affectedCharacterIds,
        };
        setRevisions((prev) => [localRev, ...prev]);
        setSelectedRevisionId(localRev.id);
        setRevisionDiffEnabled(true);
        return { ok: true };
      }

      const res = await publishScriptRevisionAction({
        tenant,
        productionId,
        versionLabel: payload.versionLabel,
        colorCode: payload.colorCode,
        notes: payload.notes,
        lineDiffs: pendingDraftDiff.lineDiffs,
        affectedCharacterIds: pendingDraftDiff.affectedCharacterIds,
      });
      if (!res.success || !res.revisions || !res.revision) {
        return { ok: false, error: res.error || "Failed to publish revision." };
      }
      setRevisions(res.revisions);
      setSelectedRevisionId(res.revision.id);
      setRevisionDiffEnabled(true);
      return { ok: true };
    },
    [pendingDraftDiff, tenant, productionId, revisions.length]
  );

  const handleNotifyAffectedCast = useCallback(
    async (revisionId: string) => {
      if (!tenant || !productionId) {
        return { ok: false, error: "Save production in Postgres to email cast." };
      }
      const res = await notifyAffectedCastRevisionAction({
        tenant,
        productionId,
        revisionId,
        characterNameMap,
      });
      if (!res.success) {
        return { ok: false, error: res.error || "Failed to send notifications." };
      }
      return { ok: true, recipientCount: res.recipientCount };
    },
    [tenant, productionId, characterNameMap]
  );

  return {
    revisions,
    revisionDiffEnabled,
    setRevisionDiffEnabled,
    selectedRevisionId,
    setSelectedRevisionId,
    revisionDrawerOpen,
    setRevisionDrawerOpen,
    characterNameMap,
    pendingDraftDiff,
    activeRevisionSnapshot,
    activeRevisionColor,
    diffsByElementKey,
    cutLinesBySceneId,
    handlePublishRevision,
    handleNotifyAffectedCast,
  };
}
