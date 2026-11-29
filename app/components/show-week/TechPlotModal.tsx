"use client";

import React, { useState } from "react";
import { Loader2, Mic, Package, Save, Shirt, X } from "lucide-react";
import { saveStudentShowPlotAction } from "@/app/actions/show-week";
import type { StudentShowPlotDto } from "@/app/lib/show-week-types";
import { toast } from "@/app/components/ToastProvider";

export interface TechPlotTarget {
  personId: number;
  name: string;
  roles?: string[];
  micNumber?: string | null;
  personalProps?: string | null;
  quickChanges?: string | null;
}

interface TechPlotModalProps {
  isOpen: boolean;
  onClose: () => void;
  tenant: string;
  productionId: number;
  target: TechPlotTarget | null;
  onSaved?: (plot: StudentShowPlotDto) => void;
}

function TechPlotModalInner({
  onClose,
  tenant,
  productionId,
  target,
  onSaved,
}: {
  onClose: () => void;
  tenant: string;
  productionId: number;
  target: TechPlotTarget;
  onSaved?: (plot: StudentShowPlotDto) => void;
}) {
  const [micNumber, setMicNumber] = useState(target.micNumber || "");
  const [personalProps, setPersonalProps] = useState(target.personalProps || "");
  const [quickChanges, setQuickChanges] = useState(target.quickChanges || "");
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await saveStudentShowPlotAction(
      tenant,
      productionId,
      target.personId,
      {
        micNumber,
        personalProps,
        quickChanges,
      }
    );
    setSaving(false);

    if (res.success && res.plot) {
      toast.success(`Saved Tech Plot for ${target.name}.`);
      onSaved?.(res.plot);
      onClose();
    } else {
      toast.error(res.error || "Could not save Tech Plot.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-3xl bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-zinc-800 bg-zinc-950/60 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-black text-white uppercase tracking-wider">
              Tech Plot (Mic / Props / Quick-Change)
            </h2>
            <p className="text-xs text-zinc-400 truncate mt-0.5">
              {target.name}
              {target.roles && target.roles.length > 0
                ? ` • ${target.roles.join(", ")}`
                : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
            aria-label="Close Tech Plot Editor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSave(e)} className="p-6 space-y-4">
          <div>
            <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
              <Mic className="w-3.5 h-3.5 text-blue-400" /> Mic Number
            </label>
            <input
              type="text"
              value={micNumber}
              onChange={(e) => setMicNumber(e.target.value)}
              placeholder='e.g., "Mic 4" or "Pack 12 (Shared)"'
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
              <Package className="w-3.5 h-3.5 text-amber-400" /> Personal Props
            </label>
            <textarea
              rows={2}
              value={personalProps}
              onChange={(e) => setPersonalProps(e.target.value)}
              placeholder='e.g., "Blanket, Candy Cane (SL Props Table)"'
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
            />
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
              <Shirt className="w-3.5 h-3.5 text-purple-400" /> Quick-Change Notes
            </label>
            <textarea
              rows={3}
              value={quickChanges}
              onChange={(e) => setQuickChanges(e.target.value)}
              placeholder='e.g., "After Sc. 2 → Coat & Hat in SL Wing"'
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-purple-500"
            />
          </div>

          <p className="text-[11px] text-zinc-400">
            Anything filled in here appears automatically on the student&apos;s{" "}
            <strong className="text-zinc-200">Show Card</strong> in their Family Hub.
          </p>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black uppercase tracking-wider disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              Save Tech Plot
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function TechPlotModal({
  isOpen,
  onClose,
  tenant,
  productionId,
  target,
  onSaved,
}: TechPlotModalProps) {
  if (!isOpen || !target) return null;
  return (
    <TechPlotModalInner
      key={`${target.personId}-${target.micNumber || ""}-${target.personalProps || ""}-${target.quickChanges || ""}`}
      onClose={onClose}
      tenant={tenant}
      productionId={productionId}
      target={target}
      onSaved={onSaved}
    />
  );
}
