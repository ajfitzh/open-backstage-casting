"use client";

import {
  Download,
  FilePenLine,
  RotateCcw,
  Undo2,
  X,
} from "lucide-react";

interface ScriptDraftToolbarProps {
  editingEnabled: boolean;
  isDirty: boolean;
  canUndo: boolean;
  exportNotice?: {
    type: "success" | "error";
    text: string;
  } | null;
  onToggleEditing: () => void;
  onUndo: () => void;
  onReset: () => void;
  onExport: () => void;
}

export default function ScriptDraftToolbar({
  editingEnabled,
  isDirty,
  canUndo,
  exportNotice = null,
  onToggleEditing,
  onUndo,
  onReset,
  onExport,
}: ScriptDraftToolbarProps) {
  return (
    <section
      data-testid="script-draft-toolbar"
      aria-label="Script editing controls"
      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-blue-500/25 bg-blue-950/15 p-2.5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="script-toggle-editing"
          aria-pressed={editingEnabled}
          onClick={onToggleEditing}
          className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
            editingEnabled
              ? "border-blue-400/50 bg-blue-500/20 text-blue-100"
              : "border-white/10 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
          }`}
        >
          {editingEnabled ? (
            <X size={14} />
          ) : (
            <FilePenLine size={14} />
          )}

          {editingEnabled
            ? "Finish Editing"
            : "Edit Script"}
        </button>

        <button
          type="button"
          data-testid="script-undo-edit"
          onClick={onUndo}
          disabled={!canUndo}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs font-bold text-zinc-200 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-35"
        >
          <Undo2 size={14} />
          Undo
        </button>

        <button
          type="button"
          data-testid="script-reset-draft"
          onClick={onReset}
          disabled={!isDirty}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs font-bold text-zinc-200 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-35"
        >
          <RotateCcw size={14} />
          Reset
        </button>
      </div>

      <div className="flex items-center gap-2">
        <span
          data-testid="script-draft-status"
          aria-live="polite"
          className={`rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-wider ${
            isDirty
              ? "border-amber-500/35 bg-amber-500/10 text-amber-300"
              : "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
          }`}
        >
          {isDirty
            ? "Local Draft — Export to Save"
            : "No Local Changes"}
        </span>

        <button
          type="button"
          data-testid="script-export-json"
          onClick={onExport}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
        >
          <Download size={14} />
          Export JSON
        </button>
      </div>

      <p
        data-testid="script-draft-local-note"
        className="basis-full text-[11px] leading-relaxed text-zinc-400"
      >
        Script edits stay in this browser until you export the updated JSON.
      </p>

      {exportNotice && (
        <p
          data-testid="script-export-notice"
          role={
            exportNotice.type === "error"
              ? "alert"
              : "status"
          }
          className={`basis-full rounded-xl border px-3 py-2 text-xs font-bold ${
            exportNotice.type === "error"
              ? "border-red-500/30 bg-red-950/30 text-red-200"
              : "border-emerald-500/25 bg-emerald-500/10 text-emerald-200"
          }`}
        >
          {exportNotice.text}
        </p>
      )}
    </section>
  );
}
