"use client";

import React from "react";
import { ClipboardList, Plus, Trash2 } from "lucide-react";
import type { DraftSlot } from "./types";

interface SignupSheetBuilderProps {
  composeMode: "direct" | "announcement" | "signup";
  includeSignupSheet: boolean;
  onIncludeSignupSheetChange: (checked: boolean) => void;
  sheetTitle: string;
  onSheetTitleChange: (value: string) => void;
  sheetDescription: string;
  onSheetDescriptionChange: (value: string) => void;
  sheetAllowMultiple: boolean;
  onSheetAllowMultipleChange: (checked: boolean) => void;
  sheetClosesAt: string;
  onSheetClosesAtChange: (value: string) => void;
  draftSlots: DraftSlot[];
  onDraftSlotsChange: React.Dispatch<React.SetStateAction<DraftSlot[]>>;
}

export function SignupSheetBuilder({
  composeMode,
  includeSignupSheet,
  onIncludeSignupSheetChange,
  sheetTitle,
  onSheetTitleChange,
  sheetDescription,
  onSheetDescriptionChange,
  sheetAllowMultiple,
  onSheetAllowMultipleChange,
  sheetClosesAt,
  onSheetClosesAtChange,
  draftSlots,
  onDraftSlotsChange,
}: SignupSheetBuilderProps) {
  return (
    <div className="rounded-xl border border-emerald-500/25 bg-emerald-50/40 dark:bg-emerald-950/10 p-3.5 space-y-3">
      <label className="flex items-center justify-between cursor-pointer">
        <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <ClipboardList size={14} />
          Include Interactive Signup Sheet
        </span>
        <input
          type="checkbox"
          checked={composeMode === "signup" || includeSignupSheet}
          disabled={composeMode === "signup"}
          onChange={(e) => onIncludeSignupSheetChange(e.target.checked)}
          className="rounded border-emerald-700 bg-white dark:bg-zinc-900 text-emerald-500"
        />
      </label>

      {(composeMode === "signup" || includeSignupSheet) && (
        <div className="space-y-3 pt-2 border-t border-emerald-500/20">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={sheetTitle}
              onChange={(e) => onSheetTitleChange(e.target.value)}
              placeholder="Signup Sheet Title (e.g. Dress Rehearsal Snacks) *"
              className="px-3 py-2 rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-zinc-400"
            />
            <input
              type="datetime-local"
              value={sheetClosesAt}
              onChange={(e) => onSheetClosesAtChange(e.target.value)}
              title="Optional signup deadline"
              className="px-3 py-2 rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/10 text-xs text-slate-700 dark:text-zinc-300"
            />
          </div>

          <input
            type="text"
            value={sheetDescription}
            onChange={(e) => onSheetDescriptionChange(e.target.value)}
            placeholder="Instructions for parents (optional)"
            className="w-full px-3 py-2 rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-zinc-400"
          />

          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={sheetAllowMultiple}
              onChange={(e) => onSheetAllowMultipleChange(e.target.checked)}
              className="rounded border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-emerald-500"
            />
            Allow families to sign up for multiple spots
          </label>

          <div className="space-y-2">
            <div className="text-[11px] font-bold text-slate-600 dark:text-zinc-400 uppercase">
              Signup Slots
            </div>
            {draftSlots.map((slot, idx) => (
              <div
                key={idx}
                className="grid grid-cols-12 gap-2 items-center bg-zinc-950/80 p-2 rounded-lg border border-white/5"
              >
                <input
                  type="text"
                  value={slot.label}
                  onChange={(e) =>
                    onDraftSlotsChange((prev) =>
                      prev.map((s, i) =>
                        i === idx ? { ...s, label: e.target.value } : s
                      )
                    )
                  }
                  placeholder="Slot label (e.g. Water & Fruit) *"
                  className="col-span-12 sm:col-span-5 px-2.5 py-1.5 rounded bg-zinc-900 border border-white/10 text-xs text-white"
                />
                <input
                  type="text"
                  value={slot.slotDate}
                  onChange={(e) =>
                    onDraftSlotsChange((prev) =>
                      prev.map((s, i) =>
                        i === idx ? { ...s, slotDate: e.target.value } : s
                      )
                    )
                  }
                  placeholder="Date (e.g. Fri Apr 10)"
                  className="col-span-5 sm:col-span-3 px-2.5 py-1.5 rounded bg-zinc-900 border border-white/10 text-xs text-white"
                />
                <input
                  type="text"
                  value={slot.slotTime}
                  onChange={(e) =>
                    onDraftSlotsChange((prev) =>
                      prev.map((s, i) =>
                        i === idx ? { ...s, slotTime: e.target.value } : s
                      )
                    )
                  }
                  placeholder="Time"
                  className="col-span-4 sm:col-span-2 px-2.5 py-1.5 rounded bg-zinc-900 border border-white/10 text-xs text-white"
                />
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={slot.capacity}
                  onChange={(e) =>
                    onDraftSlotsChange((prev) =>
                      prev.map((s, i) =>
                        i === idx
                          ? { ...s, capacity: Number(e.target.value) || 1 }
                          : s
                      )
                    )
                  }
                  title="Spots"
                  className="col-span-2 sm:col-span-1 px-2 py-1.5 rounded bg-zinc-900 border border-white/10 text-xs text-white text-center"
                />
                <button
                  type="button"
                  disabled={draftSlots.length <= 1}
                  onClick={() =>
                    onDraftSlotsChange((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="col-span-1 text-zinc-500 hover:text-red-400 disabled:opacity-30 flex justify-center"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                onDraftSlotsChange((prev) => [
                  ...prev,
                  { label: "", slotDate: "", slotTime: "", capacity: 2, notes: "" },
                ])
              }
              className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400 hover:text-emerald-300"
            >
              <Plus size={14} /> Add another slot
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
