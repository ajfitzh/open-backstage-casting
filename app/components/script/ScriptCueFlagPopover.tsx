"use client";

import React, { useState } from "react";
import { Flag, Trash2, X } from "lucide-react";
import {
  DEFAULT_WARN_OFFSET_LINES,
  SCRIPT_CUE_DEPARTMENTS,
  SCRIPT_CUE_DEPARTMENT_META,
  type ScriptCueDepartment,
  type ScriptCueFlag,
} from "@/app/lib/script-cue-helpers";

export interface ScriptCuePopoverTarget {
  sceneId: string;
  sceneLabel: string;
  lineIndex: number;
  linePreview: string;
  existingCue?: ScriptCueFlag | null;
}

interface ScriptCueFlagPopoverProps {
  target: ScriptCuePopoverTarget;
  saving: boolean;
  error: string | null;
  onSave: (payload: {
    id?: string;
    sceneId: string;
    lineIndex: number;
    department: ScriptCueDepartment;
    cueNumber: string;
    label: string;
    warnOffsetLines: number;
    autoFollowSec: number | null;
  }) => void;
  onDelete?: (cueId: string) => void;
  onClose: () => void;
}

export default function ScriptCueFlagPopover({
  target,
  saving,
  error,
  onSave,
  onDelete,
  onClose,
}: ScriptCueFlagPopoverProps) {
  const existing = target.existingCue ?? null;
  const [department, setDepartment] = useState<ScriptCueDepartment>(
    existing?.department ?? "LX"
  );
  const [cueNumber, setCueNumber] = useState(existing?.cueNumber ?? "");
  const [label, setLabel] = useState(existing?.label ?? "");
  const [warnOffsetLines, setWarnOffsetLines] = useState(
    String(existing?.warnOffsetLines ?? DEFAULT_WARN_OFFSET_LINES)
  );
  const [autoFollowSec, setAutoFollowSec] = useState(
    existing?.autoFollowSec != null ? String(existing.autoFollowSec) : ""
  );

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedNumber = cueNumber.trim();
    if (!trimmedNumber) return;

    const parsedWarn = Number(warnOffsetLines);
    const parsedFollow = autoFollowSec.trim() ? Number(autoFollowSec.trim()) : null;

    onSave({
      id: existing?.id,
      sceneId: target.sceneId,
      lineIndex: target.lineIndex,
      department,
      cueNumber: trimmedNumber,
      label: label.trim(),
      warnOffsetLines: Number.isFinite(parsedWarn)
        ? Math.max(0, Math.min(50, Math.floor(parsedWarn)))
        : DEFAULT_WARN_OFFSET_LINES,
      autoFollowSec:
        parsedFollow !== null && Number.isFinite(parsedFollow) && parsedFollow > 0
          ? parsedFollow
          : null,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={existing ? "Edit Script Cue Flag" : "Add Script Cue Flag"}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-3xl bg-zinc-900 border border-white/15 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10 bg-zinc-950/60">
          <div className="flex items-center gap-2 min-w-0">
            <Flag size={16} className="text-amber-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-black tracking-tight text-white">
                {existing ? "Edit Cue Flag" : "Add Cue Flag"}
              </h3>
              <p className="text-[11px] text-zinc-400 truncate">
                {target.sceneLabel} • Line {target.lineIndex + 1}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-1.5 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close cue editor"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {target.linePreview && (
            <div className="rounded-xl bg-zinc-950/80 border border-white/10 px-3 py-2 text-xs text-zinc-300 line-clamp-2 italic">
              &ldquo;{target.linePreview}&rdquo;
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400">
              Department
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {SCRIPT_CUE_DEPARTMENTS.map((dept) => {
                const meta = SCRIPT_CUE_DEPARTMENT_META[dept];
                const selected = department === dept;
                return (
                  <button
                    key={dept}
                    type="button"
                    onClick={() => setDepartment(dept)}
                    className={`px-2.5 py-2 rounded-xl border text-xs font-black tracking-wider transition-all ${
                      selected
                        ? `${meta.pillClass} ring-2 ring-white/40`
                        : "bg-zinc-950/70 border-white/10 text-zinc-400 hover:text-white"
                    }`}
                  >
                    {dept}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="script-cue-number"
                className="block text-[10px] font-black uppercase tracking-widest text-zinc-400"
              >
                Cue Number
              </label>
              <input
                id="script-cue-number"
                type="text"
                required
                maxLength={32}
                placeholder="e.g. 14 or 14.5"
                value={cueNumber}
                onChange={(e) => setCueNumber(e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="script-cue-warn-offset"
                className="block text-[10px] font-black uppercase tracking-widest text-zinc-400"
              >
                Auto-WARN Lines Above
              </label>
              <input
                id="script-cue-warn-offset"
                type="number"
                min={0}
                max={50}
                value={warnOffsetLines}
                onChange={(e) => setWarnOffsetLines(e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-amber-400/60"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="script-cue-label"
              className="block text-[10px] font-black uppercase tracking-widest text-zinc-400"
            >
              Cue Description / Action
            </label>
            <input
              id="script-cue-label"
              type="text"
              maxLength={160}
              placeholder="e.g. Blackout / Thunderclap / Fly Main Rag"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="w-full rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="script-cue-autofollow"
              className="block text-[10px] font-black uppercase tracking-widest text-zinc-400"
            >
              Auto-Follow (seconds, optional)
            </label>
            <input
              id="script-cue-autofollow"
              type="number"
              min={0.5}
              step={0.5}
              max={3600}
              placeholder="Leave blank for manual GO"
              value={autoFollowSec}
              onChange={(e) => setAutoFollowSec(e.target.value)}
              className="w-full rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
            />
          </div>

          {error && (
            <p className="rounded-xl bg-red-500/15 border border-red-500/35 px-3 py-2 text-xs text-red-200">
              {error}
            </p>
          )}

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
            {existing && onDelete ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => onDelete(existing.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-xs font-bold text-red-300 transition-colors disabled:opacity-50"
              >
                <Trash2 size={13} />
                Delete Cue
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !cueNumber.trim()}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-black uppercase tracking-wider text-zinc-950 transition-colors disabled:opacity-50"
              >
                {saving ? "Saving..." : existing ? "Save Cue" : "Add Cue"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
