"use client";

import React from "react";
import { AlertCircle, Loader2, RefreshCw, X } from "lucide-react";
import type { Student } from "../complianceTypes";

interface DropSwapModalProps {
  swapTarget: Student | null;
  replacementPersonId: string;
  swapping: boolean;
  directoryPeople: { id: number; name: string; email: string }[];
  onClose: () => void;
  onChangeReplacementPersonId: (id: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export default function DropSwapModal({
  swapTarget,
  replacementPersonId,
  swapping,
  directoryPeople,
  onClose,
  onChangeReplacementPersonId,
  onSubmit,
}: DropSwapModalProps) {
  if (!swapTarget) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={onSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-zinc-900 border border-white/10 rounded-2xl p-6 space-y-4 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black uppercase tracking-widest text-amber-400">
            Swap or Drop {swapTarget.name}
          </h3>
          <button type="button" onClick={onClose} className="text-zinc-500 hover:text-white">
            <X size={16} />
          </button>
        </div>
        <p className="text-xs text-zinc-400 leading-relaxed">
          This sets <strong>{swapTarget.name}</strong>&apos;s status to <strong>Dropped</strong> and clears or
          transfers all of their assigned roles in this production.
        </p>
        <div>
          <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
            Replacement Student (Optional — leave blank to just drop)
          </label>
          <select
            value={replacementPersonId}
            onChange={(e) => onChangeReplacementPersonId(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
          >
            <option value="">No replacement (leave roles open)</option>
            {directoryPeople
              .filter(
                (p) =>
                  p.id !==
                  Number(swapTarget.performerId ?? swapTarget.studentId ?? swapTarget.id)
              )
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-zinc-800 text-xs font-bold text-zinc-300"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={swapping}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-xs font-black uppercase text-white disabled:opacity-50"
          >
            {swapping ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
            {replacementPersonId ? "Swap & Transfer Roles" : "Drop from Cast"}
          </button>
        </div>
      </form>
    </div>
  );
}
