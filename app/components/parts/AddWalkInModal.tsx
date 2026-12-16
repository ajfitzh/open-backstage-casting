"use client";

import React from "react";
import { Loader2, UserPlus, X } from "lucide-react";
import { VALID_AUDITION_STATUSES } from "@/app/lib/admin-crud-helpers";

interface AddWalkInModalProps {
  show: boolean;
  productionTitle: string;
  directoryPeople: { id: number; name: string; email: string }[];
  auditionSlots: { id: number; label: string }[];
  walkInMode: "new" | "existing";
  walkInExistingId: string;
  walkInName: string;
  walkInEmail: string;
  walkInPhone: string;
  walkInSlotId: string;
  walkInStatus: string;
  walkInPaid: boolean;
  walkInSigned: boolean;
  savingWalkIn: boolean;
  onClose: () => void;
  onChangeMode: (mode: "new" | "existing") => void;
  onChangeExistingId: (id: string) => void;
  onChangeName: (name: string) => void;
  onChangeEmail: (email: string) => void;
  onChangePhone: (phone: string) => void;
  onChangeSlotId: (slotId: string) => void;
  onChangeStatus: (status: string) => void;
  onChangePaid: (paid: boolean) => void;
  onChangeSigned: (signed: boolean) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export default function AddWalkInModal({
  show,
  productionTitle,
  directoryPeople,
  auditionSlots,
  walkInMode,
  walkInExistingId,
  walkInName,
  walkInEmail,
  walkInPhone,
  walkInSlotId,
  walkInStatus,
  walkInPaid,
  walkInSigned,
  savingWalkIn,
  onClose,
  onChangeMode,
  onChangeExistingId,
  onChangeName,
  onChangeEmail,
  onChangePhone,
  onChangeSlotId,
  onChangeStatus,
  onChangePaid,
  onChangeSigned,
  onSubmit,
}: AddWalkInModalProps) {
  if (!show) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={onSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-zinc-900 border border-white/10 rounded-2xl p-6 space-y-4 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black uppercase tracking-widest text-white">
            Add Student / Walk-In to {productionTitle}
          </h3>
          <button type="button" onClick={onClose} className="text-zinc-500 hover:text-white">
            <X size={16} />
          </button>
        </div>

        <div className="flex gap-2 bg-zinc-950 p-1 rounded-xl border border-white/10">
          <button
            type="button"
            onClick={() => onChangeMode("new")}
            className={`flex-1 py-2 rounded-lg text-xs font-bold uppercase ${
              walkInMode === "new" ? "bg-blue-600 text-white" : "text-zinc-400"
            }`}
          >
            New Student
          </button>
          <button
            type="button"
            onClick={() => onChangeMode("existing")}
            className={`flex-1 py-2 rounded-lg text-xs font-bold uppercase ${
              walkInMode === "existing" ? "bg-blue-600 text-white" : "text-zinc-400"
            }`}
          >
            Existing Person ({directoryPeople.length})
          </button>
        </div>

        {walkInMode === "existing" ? (
          <div>
            <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
              Select Person *
            </label>
            <select
              required
              value={walkInExistingId}
              onChange={(e) => onChangeExistingId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
            >
              <option value="">Choose person...</option>
              {directoryPeople.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} {p.email ? `(${p.email})` : ""}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="space-y-3">
            <input
              required
              placeholder="Student Full Name *"
              value={walkInName}
              onChange={(e) => onChangeName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="email"
                placeholder="Parent/Student Email"
                value={walkInEmail}
                onChange={(e) => onChangeEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
              />
              <input
                placeholder="Phone"
                value={walkInPhone}
                onChange={(e) => onChangePhone(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
              Initial Status
            </label>
            <select
              value={walkInStatus}
              onChange={(e) => onChangeStatus(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
            >
              {VALID_AUDITION_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
              Audition Slot (Optional)
            </label>
            <select
              value={walkInSlotId}
              onChange={(e) => onChangeSlotId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
            >
              <option value="">Walk-In / No Slot</option>
              {auditionSlots.map((slot) => (
                <option key={slot.id} value={slot.id}>
                  {slot.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex gap-6 pt-1">
          <label className="flex items-center gap-2 text-xs font-bold text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={walkInPaid}
              onChange={(e) => onChangePaid(e.target.checked)}
              className="accent-emerald-500"
            />
            Fees Paid
          </label>
          <label className="flex items-center gap-2 text-xs font-bold text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={walkInSigned}
              onChange={(e) => onChangeSigned(e.target.checked)}
              className="accent-emerald-500"
            />
            Agreement Signed
          </label>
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
            disabled={savingWalkIn}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-black uppercase text-white disabled:opacity-50"
          >
            {savingWalkIn ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />}
            Add to Roster
          </button>
        </div>
      </form>
    </div>
  );
}
