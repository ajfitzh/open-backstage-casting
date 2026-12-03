"use client";

import React, { useState } from "react";
import { CalendarX2, Edit3, Loader2, Lock, Save, Trash2, X } from "lucide-react";
import { toast } from "@/app/components/ToastProvider";
import {
  updateFamilyConflictAction,
  withdrawFamilyConflictAction,
} from "@/app/actions/phase2-ops";
import { getSemanticButtonClass } from "@/app/lib/parent-theme";
import {
  evaluateConflictEditability,
  formatRehearsalDateParts,
  formatSignedTimestamp,
  type FamilyConflictRecord,
  type FamilyRehearsalItem,
} from "@/app/lib/parent-hub-helpers";
import FamilyConflictModal from "./FamilyConflictModal";

interface FamilyConflictsSectionProps {
  tenant: string;
  productionId: number;
  students: Array<{ studentId: number; name: string }>;
  initialConflicts: FamilyConflictRecord[];
  rehearsals?: FamilyRehearsalItem[];
}

export default function FamilyConflictsSection({
  tenant,
  productionId,
  students,
  initialConflicts,
  rehearsals = [],
}: FamilyConflictsSectionProps) {
  const [conflicts, setConflicts] = useState<FamilyConflictRecord[]>(initialConflicts);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draftType, setDraftType] = useState("Absent");
  const [draftNotes, setDraftNotes] = useState("");
  const [savingId, setSavingId] = useState<number | null>(null);
  const [withdrawingId, setWithdrawingId] = useState<number | null>(null);

  if (students.length === 0 && conflicts.length === 0) return null;

  const startEditing = (item: FamilyConflictRecord) => {
    setEditingId(item.id);
    setDraftType(item.conflictType || "Absent");
    setDraftNotes(item.notes || "");
  };

  const handleSaveEdit = async (item: FamilyConflictRecord) => {
    if (!draftNotes.trim()) {
      toast.error("Please include the date and reason for the conflict.");
      return;
    }
    setSavingId(item.id);
    const res = await updateFamilyConflictAction(tenant, item.productionId || productionId, item.id, {
      conflictType: draftType,
      notes: draftNotes,
    });
    setSavingId(null);

    if (!res.success) {
      toast.error(res.error || "Could not update conflict.");
      return;
    }

    setConflicts((prev) =>
      prev.map((c) =>
        c.id === item.id
          ? { ...c, conflictType: res.conflictType, notes: res.notes }
          : c
      )
    );
    setEditingId(null);
    toast.success("Rehearsal conflict updated.");
  };

  const handleWithdraw = async (item: FamilyConflictRecord) => {
    if (
      !window.confirm(
        `Withdraw this ${item.conflictType} conflict for ${item.studentName}? Stage Management will see that they can now attend.`
      )
    ) {
      return;
    }
    setWithdrawingId(item.id);
    const res = await withdrawFamilyConflictAction(
      tenant,
      item.productionId || productionId,
      item.id
    );
    setWithdrawingId(null);

    if (!res.success) {
      toast.error(res.error || "Could not withdraw conflict.");
      return;
    }

    setConflicts((prev) => prev.filter((c) => c.id !== item.id));
    if (editingId === item.id) setEditingId(null);
    toast.success("Rehearsal conflict withdrawn.");
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-zinc-800 pb-2.5">
        <div className="flex items-center gap-2">
          <CalendarX2 size={14} className="text-amber-600 dark:text-amber-400" />
          <h2 className="text-[11px] font-bold uppercase text-slate-600 dark:text-zinc-400 tracking-wider">
            Submitted Rehearsal Conflicts
          </h2>
          {conflicts.length > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/35 text-[10px] font-black text-amber-900 dark:text-amber-300">
              {conflicts.length}
            </span>
          )}
        </div>

        <FamilyConflictModal
          tenant={tenant}
          productionId={productionId}
          students={students}
          rehearsals={rehearsals}
          onCreated={(created) => {
            setConflicts((prev) => [created, ...prev]);
          }}
        />
      </div>

      {conflicts.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900/60 border border-dashed border-slate-300 dark:border-zinc-800 rounded-2xl p-6 text-center">
          <p className="text-sm font-bold text-slate-700 dark:text-zinc-300">
            No rehearsal conflicts submitted yet.
          </p>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
            Conflicts you report appear here so you can verify status, edit details, or withdraw before cutoff.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {conflicts.map((item) => {
            const editability = evaluateConflictEditability({
              eventDate: item.eventDate,
              conflictAllowed: item.conflictAllowed,
              isRequired: item.isRequired,
            });
            const isEditing = editingId === item.id;
            const dateLabel = item.eventDate
              ? formatRehearsalDateParts(item.eventDate).fullLabel
              : "Custom Date / General";

            return (
              <div
                key={item.id}
                className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/5 rounded-2xl p-4 sm:p-5 shadow-xs dark:shadow-lg space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-black text-slate-900 dark:text-white">
                        {item.studentName}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/35 text-[10px] font-black uppercase tracking-wider text-amber-900 dark:text-amber-300">
                        {item.conflictType}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                          editability.editable
                            ? "bg-blue-50 dark:bg-blue-500/15 border-blue-200 dark:border-blue-500/35 text-blue-800 dark:text-blue-300"
                            : "bg-slate-100 dark:bg-zinc-800 border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300"
                        }`}
                      >
                        {!editability.editable && <Lock size={10} />}
                        {editability.statusLabel}
                      </span>
                    </div>

                    <p className="text-xs font-bold text-slate-600 dark:text-zinc-400">
                      {dateLabel}
                      {item.eventType ? ` • ${item.eventType}` : ""}
                      {" · "}
                      {item.productionTitle}
                    </p>
                  </div>

                  {!isEditing && (
                    <div className="flex items-center gap-2 shrink-0">
                      {editability.editable ? (
                        <>
                          <button
                            type="button"
                            onClick={() => startEditing(item)}
                            className={getSemanticButtonClass(
                              "secondary",
                              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold transition-colors"
                            )}
                          >
                            <Edit3 size={12} /> Edit
                          </button>
                          <button
                            type="button"
                            disabled={withdrawingId === item.id}
                            onClick={() => handleWithdraw(item)}
                            className={getSemanticButtonClass(
                              "destructive",
                              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold transition-colors disabled:opacity-50"
                            )}
                          >
                            {withdrawingId === item.id ? (
                              <Loader2 size={12} className="animate-spin" />
                            ) : (
                              <Trash2 size={12} />
                            )}
                            Withdraw
                          </button>
                        </>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 text-[10px] font-bold text-slate-500 dark:text-zinc-400">
                          <Lock size={11} /> Locked
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {isEditing ? (
                  <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <label className="block space-y-1">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                          Conflict Type
                        </span>
                        <select
                          value={draftType}
                          onChange={(e) => setDraftType(e.target.value)}
                          className="w-full bg-white dark:bg-zinc-950 border border-slate-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-blue-600"
                        >
                          <option value="Absent">Full Absence</option>
                          <option value="Late Arrival">Late Arrival</option>
                          <option value="Early Dismissal">Early Dismissal</option>
                        </select>
                      </label>
                      <label className="block space-y-1 sm:col-span-2">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                          Date(s) &amp; Reason
                        </span>
                        <textarea
                          value={draftNotes}
                          onChange={(e) => setDraftNotes(e.target.value)}
                          className="w-full min-h-[72px] bg-white dark:bg-zinc-950 border border-slate-300 dark:border-zinc-700 rounded-xl p-3 text-xs font-medium text-slate-900 dark:text-white outline-none focus:border-blue-600"
                        />
                      </label>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        disabled={savingId === item.id}
                        className={getSemanticButtonClass(
                          "secondary",
                          "inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors"
                        )}
                      >
                        <X size={13} /> Cancel
                      </button>
                      <button
                        type="button"
                        disabled={savingId === item.id}
                        onClick={() => handleSaveEdit(item)}
                        className={getSemanticButtonClass(
                          "primary",
                          "inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-colors disabled:opacity-50"
                        )}
                      >
                        {savingId === item.id ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Save size={13} />
                        )}
                        Save Changes
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="text-sm text-slate-800 dark:text-zinc-200 font-medium leading-relaxed whitespace-pre-wrap">
                      {item.notes || "No additional details provided."}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-zinc-400 pt-1">
                      <span>Submitted {formatSignedTimestamp(item.createdAtIso)}</span>
                      {!editability.editable && editability.lockReason && (
                        <span className="text-slate-600 dark:text-zinc-400 font-medium">
                          {editability.lockReason}
                        </span>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
