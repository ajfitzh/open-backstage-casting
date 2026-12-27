"use client";

import React, { useMemo, useRef, useState } from "react";
import { CalendarX2, Loader2, X } from "lucide-react";
import { toast } from "@/app/components/ToastProvider";
import { submitFamilyConflictAction } from "@/app/actions/phase2-ops";
import { getSemanticButtonClass } from "@/app/lib/parent-theme";
import {
  evaluateConflictEditability,
  formatRehearsalDateParts,
  type FamilyConflictRecord,
  type FamilyRehearsalItem,
} from "@/app/lib/parent-hub-helpers";
import { useDialogA11y } from "@/app/hooks/useDialogA11y";

export default function FamilyConflictModal({
  tenant,
  productionId,
  students,
  rehearsals = [],
  onCreated,
}: {
  tenant: string;
  productionId: number;
  students: Array<{ studentId: number; name: string }>;
  rehearsals?: FamilyRehearsalItem[];
  onCreated?: (conflict: FamilyConflictRecord) => void;
}) {
  const [open, setOpen] = useState(false);
  const [studentId, setStudentId] = useState<number>(students[0]?.studentId || 0);
  const [selectedEventId, setSelectedEventId] = useState<string>("");
  const [conflictType, setConflictType] = useState("Absent");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogA11y({
    isOpen: open,
    dialogRef,
    onClose: () => setOpen(false),
    canClose: !saving,
  });

  const selectableRehearsals = useMemo(
    () =>
      rehearsals.filter((ev) => {
        const check = evaluateConflictEditability({
          eventDate: ev.eventDate,
          conflictAllowed: ev.conflictAllowed,
          isRequired: ev.isRequired,
        });
        return check.editable;
      }),
    [rehearsals]
  );

  if (students.length === 0) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notes.trim()) {
      toast.error("Please include the date and reason for the conflict.");
      return;
    }
    setSaving(true);
    const chosenEvent = selectedEventId
      ? selectableRehearsals.find((ev) => String(ev.eventId) === selectedEventId)
      : null;
    const res = await submitFamilyConflictAction(
      tenant,
      chosenEvent?.productionId || productionId,
      {
        studentExternalId: studentId || students[0].studentId,
        eventExternalId: chosenEvent ? chosenEvent.eventId : null,
        conflictType,
        notes,
      }
    );
    setSaving(false);
    if (!res.success) {
      toast.error(res.error || "Could not submit conflict.");
      return;
    }
    if (res.conflict && onCreated) {
      onCreated(res.conflict);
    }
    toast.success("Schedule conflict submitted to Stage Management!");
    setNotes("");
    setSelectedEventId("");
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={getSemanticButtonClass(
          "warning",
          "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition-colors"
        )}
      >
        <CalendarX2 size={14} /> Report Rehearsal Conflict
      </button>

      {open && (
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="family-conflict-modal-title"
          tabIndex={-1}
          className="fixed inset-0 z-[260] bg-slate-950/75 dark:bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !saving && setOpen(false)}
        >
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/10 rounded-2xl p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2
                id="family-conflict-modal-title"
                className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-white"
              >
                Report Schedule Conflict
              </h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close conflict modal"
                className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-800 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-600 dark:text-zinc-400">Student</span>
                <select
                  value={studentId}
                  onChange={(e) => setStudentId(Number(e.target.value))}
                  className="w-full bg-white dark:bg-zinc-900 border border-slate-300 dark:border-white/10 rounded-xl px-3 py-2.5 text-slate-900 dark:text-white focus:border-blue-600"
                >
                  {students.map((s) => (
                    <option key={s.studentId} value={s.studentId}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>

              {selectableRehearsals.length > 0 && (
                <label className="block space-y-1">
                  <span className="text-[10px] font-bold uppercase text-slate-600 dark:text-zinc-400">
                    Rehearsal Date (Optional)
                  </span>
                  <select
                    value={selectedEventId}
                    onChange={(e) => setSelectedEventId(e.target.value)}
                    className="w-full bg-white dark:bg-zinc-900 border border-slate-300 dark:border-white/10 rounded-xl px-3 py-2.5 text-slate-900 dark:text-white focus:border-blue-600"
                  >
                    <option value="">General / Custom Date (specify below)</option>
                    {selectableRehearsals.map((ev) => (
                      <option key={`${ev.productionId}-${ev.eventId}`} value={String(ev.eventId)}>
                        {formatRehearsalDateParts(ev.eventDate).fullLabel} — {ev.eventType}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="block space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-600 dark:text-zinc-400">Conflict Type</span>
                <select
                  value={conflictType}
                  onChange={(e) => setConflictType(e.target.value)}
                  className="w-full bg-white dark:bg-zinc-900 border border-slate-300 dark:border-white/10 rounded-xl px-3 py-2.5 text-slate-900 dark:text-white focus:border-blue-600"
                >
                  <option value="Absent">Full Absence</option>
                  <option value="Late Arrival">Late Arrival</option>
                  <option value="Early Dismissal">Early Dismissal</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-600 dark:text-zinc-400">
                  Date(s) &amp; Reason
                </span>
                <textarea
                  required
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g., May 14 — arriving 30 mins late due to band concert"
                  className="w-full min-h-[84px] bg-white dark:bg-zinc-900 border border-slate-300 dark:border-white/10 rounded-xl p-3 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:border-blue-600"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                disabled={saving}
                className={getSemanticButtonClass(
                  "secondary",
                  "px-4 py-2 rounded-xl text-xs font-semibold transition-colors disabled:opacity-50"
                )}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className={getSemanticButtonClass(
                  "primary",
                  "px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors disabled:opacity-50"
                )}
              >
                {saving && <Loader2 size={13} className="animate-spin" />}
                Submit Conflict
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
