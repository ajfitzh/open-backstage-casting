"use client";

import React from "react";
import { Edit2, Loader2, Star, Trash2, X } from "lucide-react";
import type { CommitteePhase, CommitteeVolunteer } from "@/app/lib/committee-matcher";
import {
  getVolunteerPrefs,
  type DirectoryPerson,
  type VolunteerEditForm,
} from "./constants";

interface VolunteerDetailModalProps {
  volunteer: CommitteeVolunteer;
  groupBy: CommitteePhase;
  isEditing: boolean;
  editForm: VolunteerEditForm;
  directoryPeople: DirectoryPerson[];
  isPending: boolean;
  onSetIsEditing: (editing: boolean) => void;
  onEditFormChange: (next: VolunteerEditForm) => void;
  onSave: () => void;
  onDelete: () => void;
  onClose: () => void;
}

export function VolunteerDetailModal({
  volunteer,
  groupBy,
  isEditing,
  editForm,
  directoryPeople,
  isPending,
  onSetIsEditing,
  onEditFormChange,
  onSave,
  onDelete,
  onClose,
}: VolunteerDetailModalProps) {
  const prefs = getVolunteerPrefs(volunteer, groupBy);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/80 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="relative w-full max-w-sm bg-zinc-900 border border-white/10 shadow-2xl rounded-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        <div className="p-6 border-b border-white/10 bg-zinc-950 flex justify-between items-start">
          <div>
            {isEditing ? (
              <h2 className="text-xl font-black uppercase italic tracking-tighter text-white">
                {volunteer.id === -1 ? "Add Volunteer" : "Edit Volunteer"}
              </h2>
            ) : (
              <>
                <h2 className="text-xl font-black uppercase italic tracking-tighter text-white">
                  {volunteer.name}
                </h2>
                <p className="text-zinc-500 text-xs font-bold uppercase tracking-widest mt-1">
                  Parent of {volunteer.studentName || "Unknown"}
                </p>
              </>
            )}
          </div>
          <div className="flex gap-2">
            {!isEditing && (
              <button
                onClick={() => onSetIsEditing(true)}
                className="p-2 text-zinc-500 hover:text-blue-400 hover:bg-blue-500/10 rounded-full transition-colors"
              >
                <Edit2 size={16} />
              </button>
            )}
            <button
              onClick={onClose}
              className="p-2 text-zinc-500 hover:text-white hover:bg-white/10 rounded-full transition-colors"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5 bg-zinc-950/50">
          {isEditing ? (
            <div className="space-y-4">
              {volunteer.id === -1 && directoryPeople.length > 0 && (
                <div>
                  <label className="text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-1 block">
                    Pick Existing Person (Optional)
                  </label>
                  <select
                    value={editForm.existingPersonId}
                    onChange={(e) => {
                      const pid = e.target.value;
                      const match = directoryPeople.find((dp) => String(dp.id) === pid);
                      onEditFormChange({
                        existingPersonId: pid,
                        name: match ? match.name : editForm.name,
                        email: match ? match.email : editForm.email,
                        phone: match ? match.phone : editForm.phone,
                      });
                    }}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded px-3 py-2 text-sm text-white outline-none focus:border-blue-500"
                  >
                    <option value="">-- Or type a new volunteer below --</option>
                    {directoryPeople.map((dp) => (
                      <option key={dp.id} value={dp.id}>
                        {dp.name} {dp.email ? `(${dp.email})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-1 block">
                  Parent Name
                </label>
                <input
                  type="text"
                  value={editForm.name}
                  onChange={(e) => onEditFormChange({ ...editForm, name: e.target.value })}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded px-3 py-2 text-sm text-white outline-none focus:border-blue-500 focus:ring-1"
                />
              </div>
              <div>
                <label className="text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-1 block">
                  Email
                </label>
                <input
                  type="email"
                  value={editForm.email}
                  onChange={(e) => onEditFormChange({ ...editForm, email: e.target.value })}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded px-3 py-2 text-sm text-white outline-none focus:border-blue-500 focus:ring-1"
                />
              </div>
              <div>
                <label className="text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-1 block">
                  Phone
                </label>
                <input
                  type="text"
                  value={editForm.phone}
                  onChange={(e) => onEditFormChange({ ...editForm, phone: e.target.value })}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded px-3 py-2 text-sm text-white outline-none focus:border-blue-500 focus:ring-1"
                />
              </div>

              <div className="pt-4 flex gap-2 justify-between items-center">
                {volunteer.id !== -1 ? (
                  <button
                    onClick={onDelete}
                    className="text-red-500 hover:bg-red-500/10 p-2 rounded transition-colors"
                    title="Delete"
                  >
                    {isPending ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <Trash2 size={16} />
                    )}
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      if (volunteer.id === -1) onClose();
                      else onSetIsEditing(false);
                    }}
                    className="px-4 py-2 text-xs font-bold text-zinc-400 hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={onSave}
                    disabled={isPending}
                    className="bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded shadow-lg text-xs font-black uppercase flex items-center gap-2"
                  >
                    {isPending ? <Loader2 size={14} className="animate-spin" /> : "Save"}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div>
                <h4 className="text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-2">
                  Contact Info
                </h4>
                <div className="space-y-1">
                  <p className="text-sm text-zinc-300 font-medium">
                    Email:{" "}
                    <span className="text-zinc-400 font-normal">
                      {volunteer.email || "N/A"}
                    </span>
                  </p>
                  <p className="text-sm text-zinc-300 font-medium">
                    Phone:{" "}
                    <span className="text-zinc-400 font-normal">
                      {volunteer.phone || "N/A"}
                    </span>
                  </p>
                </div>
              </div>

              {volunteer.chairInterest && volunteer.chairInterest.length > 0 && (
                <div>
                  <h4 className="text-[10px] font-black uppercase tracking-widest text-amber-400 mb-1.5 flex items-center gap-1">
                    <Star size={11} /> Chair Interest
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {volunteer.chairInterest.map((c) => (
                      <span
                        key={c}
                        className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-bold"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <h4 className="text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-2">
                  {groupBy} Preferences
                </h4>
                <div className="space-y-2">
                  <div className="flex items-center gap-3">
                    <span className="w-6 h-6 rounded bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-xs font-black">
                      1
                    </span>
                    <span className="text-sm font-bold text-zinc-200">
                      {prefs.first || "None"}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-6 h-6 rounded bg-blue-500/20 text-blue-400 flex items-center justify-center text-xs font-black">
                      2
                    </span>
                    <span className="text-sm font-bold text-zinc-200">
                      {prefs.second || "None"}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-6 h-6 rounded bg-purple-500/20 text-purple-400 flex items-center justify-center text-xs font-black">
                      3
                    </span>
                    <span className="text-sm font-bold text-zinc-200">
                      {prefs.third || "None"}
                    </span>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
