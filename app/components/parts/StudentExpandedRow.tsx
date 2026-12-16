"use client";

import React from "react";
import {
  CalendarClock,
  DollarSign,
  FileText,
  Hash,
  Loader2,
  RefreshCw,
  Save,
  Trash2,
} from "lucide-react";
import { VALID_AUDITION_STATUSES, VALID_FEE_STATUSES } from "@/app/lib/admin-crud-helpers";
import type { EditDraftState, Student } from "../complianceTypes";

interface StudentExpandedRowProps {
  student: Student;
  tenant: string;
  productionId: number;
  auditionSlots: { id: number; label: string }[];
  editDraft: EditDraftState;
  isRowBusy: boolean;
  onChangeDraft: (draft: EditDraftState) => void;
  onSaveOverrides: (student: Student) => void;
  onOpenSwapModal: (student: Student) => void;
  onDeleteAudition?: (id: string | number) => void;
  onChangeTimeSlot?: (id: string | number, newSlotId: string) => void;
}

export default function StudentExpandedRow({
  student,
  tenant,
  productionId,
  auditionSlots,
  editDraft,
  isRowBusy,
  onChangeDraft,
  onSaveOverrides,
  onOpenSwapModal,
  onDeleteAudition,
  onChangeTimeSlot,
}: StudentExpandedRowProps) {
  return (
    <tr className="bg-black/50 border-b border-zinc-800 shadow-inner whitespace-normal">
      <td colSpan={6} className="px-6 md:px-8 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* COLUMN 1: STATUS, SLOT & NUMBER */}
          <div className="space-y-4">
            <h4 className="text-blue-400 font-black uppercase tracking-widest text-xs border-b border-zinc-800 pb-2 flex items-center gap-2">
              <CalendarClock size={14} /> Audition &amp; Status Overrides
            </h4>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[10px] uppercase font-black text-zinc-500 block mb-1">
                  Status
                </label>
                <select
                  value={editDraft.status}
                  onChange={(e) => onChangeDraft({ ...editDraft, status: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-bold text-white"
                >
                  {VALID_AUDITION_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] uppercase font-black text-zinc-500 block mb-1">
                  Audition #
                </label>
                <div className="relative">
                  <Hash
                    size={12}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
                  />
                  <input
                    value={editDraft.auditionNumber}
                    onChange={(e) =>
                      onChangeDraft({ ...editDraft, auditionNumber: e.target.value })
                    }
                    placeholder="e.g. 42"
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-bold text-white"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="text-[10px] uppercase font-black text-zinc-500 block mb-1">
                Audition Time Slot
              </label>
              {auditionSlots.length > 0 ? (
                <select
                  value={editDraft.slotId}
                  onChange={(e) => onChangeDraft({ ...editDraft, slotId: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-bold text-white"
                >
                  <option value="">Unassigned / Walk-In</option>
                  {auditionSlots.map((slot) => (
                    <option key={slot.id} value={slot.id}>
                      {slot.label}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="flex items-center justify-between bg-zinc-900 px-3 py-2 rounded-xl border border-zinc-800">
                  <span className="text-xs text-zinc-300">{student.timeSlot || "No Slot"}</span>
                  <button
                    type="button"
                    onClick={() => {
                      const newSlot = prompt("Enter time slot label:", student.timeSlot || "");
                      if (newSlot && onChangeTimeSlot) onChangeTimeSlot(student.id, newSlot);
                    }}
                    className="text-[10px] bg-zinc-800 px-2.5 py-1 rounded text-zinc-300 font-bold"
                  >
                    Move
                  </button>
                </div>
              )}
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => onOpenSwapModal(student)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-colors"
              >
                <RefreshCw size={12} /> Swap / Drop Cast
              </button>
              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      `Delete the audition record for ${student.name}? This cannot be undone.`
                    )
                  ) {
                    if (onDeleteAudition) onDeleteAudition(student.id);
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 px-3.5 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-colors"
              >
                <Trash2 size={12} /> Delete
              </button>
            </div>
          </div>

          {/* COLUMN 2: COMPLIANCE & FEES */}
          <div className="space-y-4">
            <h4 className="text-emerald-400 font-black uppercase tracking-widest text-xs border-b border-zinc-800 pb-2">
              Compliance &amp; Payment Override
            </h4>
            <div className="space-y-3 bg-zinc-900/80 p-4 rounded-xl border border-zinc-800">
              <div>
                <label className="text-[10px] uppercase font-black text-zinc-500 block mb-1">
                  Fee Payment Status
                </label>
                <select
                  value={editDraft.productionFeeStatus}
                  onChange={(e) => {
                    const val = e.target.value;
                    onChangeDraft({
                      ...editDraft,
                      productionFeeStatus: val,
                      paidFees: val !== "Unpaid",
                    });
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-700 text-xs font-bold text-white"
                >
                  {VALID_FEE_STATUSES.map((fs) => (
                    <option key={fs} value={fs}>
                      {fs}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-2.5 text-xs font-bold text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editDraft.signedAgreement}
                  onChange={(e) =>
                    onChangeDraft({ ...editDraft, signedAgreement: e.target.checked })
                  }
                  className="rounded bg-zinc-950 border-zinc-700 accent-emerald-500"
                />
                Agreement / Waiver Signed
              </label>

              <label className="flex items-center gap-2.5 text-xs font-bold text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editDraft.measurementsTaken}
                  onChange={(e) =>
                    onChangeDraft({ ...editDraft, measurementsTaken: e.target.checked })
                  }
                  className="rounded bg-zinc-950 border-zinc-700 accent-emerald-500"
                />
                Costume Measurements Taken
              </label>
            </div>
          </div>

          {/* COLUMN 3: AUDITION DETAILS & NOTES */}
          <div className="space-y-3">
            <h4 className="text-amber-400 font-black uppercase tracking-widest text-xs border-b border-zinc-800 pb-2">
              Editable Audition Details
            </h4>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[9px] uppercase font-black text-zinc-500 block mb-1">
                  Vocal Range
                </label>
                <input
                  value={editDraft.vocalRange}
                  onChange={(e) => onChangeDraft({ ...editDraft, vocalRange: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-white"
                />
              </div>
              <div>
                <label className="text-[9px] uppercase font-black text-zinc-500 block mb-1">
                  Pref. Roles
                </label>
                <input
                  value={editDraft.preferredRoles}
                  onChange={(e) =>
                    onChangeDraft({ ...editDraft, preferredRoles: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-white"
                />
              </div>
            </div>
            <div>
              <label className="text-[9px] uppercase font-black text-zinc-500 block mb-1">
                Admin Notes
              </label>
              <textarea
                rows={2}
                value={editDraft.adminNotes}
                onChange={(e) => onChangeDraft({ ...editDraft, adminNotes: e.target.value })}
                placeholder="Cash receipt #, scholarship note, parent request..."
                className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-white"
              />
            </div>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                disabled={isRowBusy}
                onClick={() => onSaveOverrides(student)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider disabled:opacity-50"
              >
                {isRowBusy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                Save Overrides
              </button>
            </div>
          </div>
        </div>
      </td>
    </tr>
  );
}
