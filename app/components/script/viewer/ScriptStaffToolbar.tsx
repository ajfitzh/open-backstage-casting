"use client";

import React from "react";
import { FileDiff, FileUp, Radio } from "lucide-react";
import { hapticLight } from "@/app/lib/haptics";
import {
  REVISION_COLOR_STYLES,
  type ScriptRevisionColor,
  type ScriptRevisionSnapshot,
} from "@/app/lib/script-revision-helpers";
import ScriptDraftToolbar from "../ScriptDraftToolbar";

interface ScriptStaffToolbarProps {
  tenant?: string;
  productionId: number | null;
  callerModeEnabled: boolean;
  totalPlottedCues: number;
  revisionDiffEnabled: boolean;
  activeRevisionColor: ScriptRevisionColor;
  activeRevisionSnapshot: ScriptRevisionSnapshot | null;
  revisions: ScriptRevisionSnapshot[];
  selectedRevisionId: string;
  pendingDraftDiffCount: number;
  pdfImportOpen: boolean;
  editingEnabled: boolean;
  isDirty: boolean;
  canUndo: boolean;
  exportNotice: { type: "success" | "error"; text: string } | null;
  onToggleRevisionDiff: () => void;
  onSelectRevisionId: (revId: string) => void;
  onTogglePdfImport: () => void;
  onOpenRevisionDrawer: () => void;
  onToggleCallerMode: () => void;
  onToggleEditing: () => void;
  onUndo: () => void;
  onReset: () => void;
  onExport: () => void;
}

export function ScriptStaffToolbar({
  tenant,
  productionId,
  callerModeEnabled,
  totalPlottedCues,
  revisionDiffEnabled,
  activeRevisionColor,
  activeRevisionSnapshot,
  revisions,
  selectedRevisionId,
  pendingDraftDiffCount,
  pdfImportOpen,
  editingEnabled,
  isDirty,
  canUndo,
  exportNotice,
  onToggleRevisionDiff,
  onSelectRevisionId,
  onTogglePdfImport,
  onOpenRevisionDrawer,
  onToggleCallerMode,
  onToggleEditing,
  onUndo,
  onReset,
  onExport,
}: ScriptStaffToolbarProps) {
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-zinc-950/70 border border-white/10 px-3.5 py-2.5">
        <div className="flex items-center gap-2 text-xs">
          <Radio
            size={14}
            className={
              callerModeEnabled ? "text-emerald-400 animate-pulse" : "text-zinc-500"
            }
          />
          <span className="font-black uppercase tracking-wider text-zinc-200">
            Show Caller Mode
          </span>
          <span className="text-[11px] text-zinc-400">
            {totalPlottedCues} cue{totalPlottedCues === 1 ? "" : "s"} plotted
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="script-revision-diff-toggle"
            aria-pressed={revisionDiffEnabled}
            onClick={() => {
              hapticLight();
              onToggleRevisionDiff();
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider border transition-all ${
              revisionDiffEnabled
                ? REVISION_COLOR_STYLES[activeRevisionColor].badgeClass
                : "bg-zinc-900 border-white/10 text-zinc-300 hover:text-white"
            }`}
          >
            <FileDiff size={12} />
            {revisionDiffEnabled
              ? activeRevisionSnapshot?.versionLabel || "Live Draft Diff"
              : "Revision Diff"}
          </button>

          {revisionDiffEnabled && revisions.length > 0 && (
            <select
              value={selectedRevisionId}
              onChange={(e) => onSelectRevisionId(e.target.value)}
              aria-label="Select script revision"
              className="rounded-xl bg-zinc-900 border border-white/15 px-2.5 py-1.5 text-[11px] font-bold text-white"
            >
              <option value="live_draft">
                Live Draft ({pendingDraftDiffCount} edits)
              </option>
              {revisions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.versionLabel}
                </option>
              ))}
            </select>
          )}

          {tenant && productionId ? (
            <button
              type="button"
              data-testid="script-import-pdf-btn"
              aria-pressed={pdfImportOpen}
              onClick={onTogglePdfImport}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider border bg-zinc-900 border-white/10 text-emerald-200 hover:border-emerald-400/40 transition-all"
            >
              <FileUp size={12} />
              Import PDF
            </button>
          ) : null}

          <button
            type="button"
            data-testid="script-cut-pages-btn"
            onClick={onOpenRevisionDrawer}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider border bg-zinc-900 border-white/10 text-sky-200 hover:border-sky-400/40 transition-all"
          >
            Cut Pages ({revisions.length})
          </button>

          <button
            type="button"
            data-testid="script-caller-mode-toggle"
            aria-pressed={callerModeEnabled}
            onClick={() => {
              hapticLight();
              onToggleCallerMode();
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider border transition-all ${
              callerModeEnabled
                ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200 shadow-sm"
                : "bg-zinc-900 border-white/10 text-zinc-300 hover:text-white hover:border-white/25"
            }`}
          >
            {callerModeEnabled ? "Calling Live" : "Enable Caller Mode"}
          </button>
        </div>
      </div>

      <ScriptDraftToolbar
        editingEnabled={editingEnabled}
        isDirty={isDirty}
        canUndo={canUndo}
        exportNotice={exportNotice}
        onToggleEditing={onToggleEditing}
        onUndo={onUndo}
        onReset={onReset}
        onExport={onExport}
      />
    </div>
  );
}
