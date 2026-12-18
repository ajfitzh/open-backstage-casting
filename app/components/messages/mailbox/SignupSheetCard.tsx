"use client";

import React from "react";
import { Calendar, CheckCircle2, ClipboardList, Clock, User } from "lucide-react";
import type {
  MailboxContextDTO,
  MailboxThreadDetailDTO,
} from "@/app/lib/db/messaging-repo";
import { formatFullTimestamp } from "./types";

type SignupSheetDTO = MailboxThreadDetailDTO["signupSheets"][number];

interface SignupSheetCardProps {
  sheet: SignupSheetDTO;
  childrenList: MailboxContextDTO["children"];
  isStudent: boolean;
  busySlotId: number | null;
  slotNotes: Record<number, string>;
  slotStudentIds: Record<number, string>;
  onSlotNoteChange: (slotId: number, value: string) => void;
  onSlotStudentChange: (slotId: number, value: string) => void;
  onToggleSlot: (slotId: number, currentlyClaimed: boolean) => void;
}

export function SignupSheetCard({
  sheet,
  childrenList,
  isStudent,
  busySlotId,
  slotNotes,
  slotStudentIds,
  onSlotNoteChange,
  onSlotStudentChange,
  onToggleSlot,
}: SignupSheetCardProps) {
  const totalSpots = sheet.slots.reduce(
    (acc, sl) => acc + Math.max(1, sl.capacity),
    0
  );
  const filledSpots = sheet.slots.reduce(
    (acc, sl) => acc + sl.claims.length,
    0
  );
  const pct =
    totalSpots > 0 ? Math.min(100, Math.round((filledSpots / totalSpots) * 100)) : 0;
  const isClosed = sheet.isClosed;

  return (
    <div className="rounded-2xl border border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-950/15 p-4 lg:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 text-[11px] font-black uppercase tracking-wider">
            <ClipboardList size={14} />
            Interactive Signup Sheet
            {isClosed && (
              <span className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-700 dark:text-red-300 text-[10px]">
                Closed
              </span>
            )}
          </div>
          <h3 className="text-base font-black text-slate-900 dark:text-white mt-0.5">
            {sheet.title}
          </h3>
          {sheet.description && (
            <p className="text-xs text-slate-600 dark:text-zinc-300 mt-1">{sheet.description}</p>
          )}
        </div>
        <div className="text-right">
          <div className="text-xs font-black text-emerald-700 dark:text-emerald-300">
            {filledSpots} / {totalSpots} filled
          </div>
          {sheet.closesAt && (
            <div className="text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5">
              Closes {formatFullTimestamp(sheet.closesAt)}
            </div>
          )}
        </div>
      </div>

      {/* Progress Bar */}
      <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden">
        <div
          className="h-full bg-emerald-500 transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* Slots */}
      <div className="space-y-2.5">
        {sheet.slots.map((slot) => {
          const spotsLeft = Math.max(0, slot.capacity - slot.claims.length);
          const isFull = spotsLeft === 0;
          const isBusy = busySlotId === slot.id;

          return (
            <div
              key={slot.id}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-zinc-900/80 p-3.5 flex flex-col gap-2.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    {slot.label}
                    {slot.claimedByViewer && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                        <CheckCircle2 size={11} />
                        You&apos;re signed up
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 mt-1 text-[11px] text-slate-500 dark:text-zinc-400">
                    {slot.slotDate && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar size={11} />
                        {slot.slotDate}
                      </span>
                    )}
                    {slot.slotTime && (
                      <span className="inline-flex items-center gap-1">
                        <Clock size={11} />
                        {slot.slotTime}
                      </span>
                    )}
                    <span
                      className={
                        isFull ? "text-slate-400 dark:text-zinc-500 font-bold" : "text-emerald-600 dark:text-emerald-400 font-bold"
                      }
                    >
                      {isFull
                        ? `Full (${slot.claims.length}/${slot.capacity})`
                        : `${spotsLeft} of ${slot.capacity} spots open`}
                    </span>
                  </div>
                  {slot.notes && (
                    <p className="text-xs text-slate-600 dark:text-zinc-400 mt-1">{slot.notes}</p>
                  )}
                </div>

                {!isStudent && (
                  <button
                    disabled={
                      isBusy ||
                      Boolean(isClosed) ||
                      (!slot.claimedByViewer && isFull)
                    }
                    onClick={() => onToggleSlot(slot.id, slot.claimedByViewer)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors disabled:opacity-40 ${
                      slot.claimedByViewer
                        ? "bg-slate-100 hover:bg-red-50 hover:text-red-600 text-slate-700 border border-slate-200 dark:bg-zinc-800 dark:hover:bg-red-500/20 dark:hover:text-red-300 dark:text-zinc-300 dark:border-white/10"
                        : "bg-emerald-600 hover:bg-emerald-500 text-white"
                    }`}
                  >
                    {isBusy
                      ? "Saving..."
                      : slot.claimedByViewer
                        ? "Release Spot"
                        : "Sign Up"}
                  </button>
                )}
              </div>

              {/* Optional note & child selector before claiming */}
              {!isStudent && !slot.claimedByViewer && !isFull && !isClosed && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <input
                    type="text"
                    value={slotNotes[slot.id] || ""}
                    onChange={(e) => onSlotNoteChange(slot.id, e.target.value)}
                    placeholder="Optional note (e.g. bringing gluten-free snacks)..."
                    className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-zinc-400"
                  />
                  {childrenList.length > 0 && (
                    <select
                      value={slotStudentIds[slot.id] || ""}
                      onChange={(e) => onSlotStudentChange(slot.id, e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-zinc-200"
                    >
                      <option value="">Student (optional)</option>
                      {childrenList.map((ch) => (
                        <option key={ch.id} value={ch.id}>
                          {ch.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {/* Existing claims */}
              {slot.claims.length > 0 && (
                <div className="pt-2 border-t border-slate-100 dark:border-white/5 flex flex-wrap gap-1.5">
                  {slot.claims.map((c) => (
                    <span
                      key={c.id}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-white/10 text-[11px] text-slate-700 dark:text-zinc-300"
                    >
                      <User size={11} className="text-emerald-600 dark:text-emerald-400" />
                      <span className="font-semibold">{c.personName}</span>
                      {c.studentName && (
                        <span className="text-slate-500 dark:text-zinc-500">({c.studentName})</span>
                      )}
                      {c.note && (
                        <span className="text-slate-600 dark:text-zinc-400 italic">
                          &ldquo;{c.note}&rdquo;
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
