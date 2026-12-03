"use client";

import React, { useMemo, useState } from "react";
import { Calendar, Clock, Lock, MapPin, Users } from "lucide-react";
import {
  filterFamilyRehearsalSchedule,
  formatRehearsalDateParts,
  formatRehearsalTimeRange,
  type FamilyRehearsalItem,
} from "@/app/lib/parent-hub-helpers";

interface FamilyRehearsalScheduleSectionProps {
  rehearsals: FamilyRehearsalItem[];
  hasCastStudents: boolean;
}

export default function FamilyRehearsalScheduleSection({
  rehearsals,
  hasCastStudents,
}: FamilyRehearsalScheduleSectionProps) {
  const [selectedStudentId, setSelectedStudentId] = useState<number | "all">("all");
  const [includePast, setIncludePast] = useState(false);

  const uniqueStudents = useMemo(() => {
    const map = new Map<number, { studentId: number; studentName: string }>();
    for (const item of rehearsals) {
      for (const s of item.calledStudents) {
        if (!map.has(s.studentId)) {
          map.set(s.studentId, { studentId: s.studentId, studentName: s.studentName });
        }
      }
    }
    return Array.from(map.values());
  }, [rehearsals]);

  const filtered = useMemo(
    () =>
      filterFamilyRehearsalSchedule(rehearsals, {
        studentId: selectedStudentId,
        includePast,
      }),
    [rehearsals, selectedStudentId, includePast]
  );

  const upcomingCount = useMemo(
    () =>
      filterFamilyRehearsalSchedule(rehearsals, {
        studentId: selectedStudentId,
        includePast: false,
      }).length,
    [rehearsals, selectedStudentId]
  );

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-zinc-800 pb-2.5">
        <div className="flex items-center gap-2">
          <Calendar size={14} className="text-blue-600 dark:text-blue-400" />
          <h2 className="text-[11px] font-bold uppercase text-slate-600 dark:text-zinc-400 tracking-wider">
            Rehearsal Schedule
          </h2>
          {rehearsals.length > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 text-[10px] font-black text-blue-700 dark:text-blue-300">
              {upcomingCount} Upcoming
            </span>
          )}
        </div>

        {rehearsals.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {uniqueStudents.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => setSelectedStudentId("all")}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider border transition-colors ${
                    selectedStudentId === "all"
                      ? "bg-blue-600 text-white border-blue-600"
                      : "bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-800"
                  }`}
                >
                  All Kids
                </button>
                {uniqueStudents.map((s) => (
                  <button
                    key={s.studentId}
                    type="button"
                    onClick={() => setSelectedStudentId(s.studentId)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider border transition-colors ${
                      selectedStudentId === s.studentId
                        ? "bg-blue-600 text-white border-blue-600"
                        : "bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-800"
                    }`}
                  >
                    {s.studentName.split(/\s+/)[0]}
                  </button>
                ))}
              </>
            )}
            <button
              type="button"
              onClick={() => setIncludePast((prev) => !prev)}
              className="px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-400 border border-slate-200 dark:border-zinc-800 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              {includePast ? "Hide Past" : "Show All Dates"}
            </button>
          </div>
        )}
      </div>

      {!hasCastStudents ? (
        <div className="bg-white dark:bg-zinc-900/60 border border-dashed border-slate-300 dark:border-zinc-800 rounded-2xl p-6 text-center">
          <p className="text-sm font-bold text-slate-700 dark:text-zinc-300">
            Rehearsal calls will appear here once your student is cast in a show.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900/60 border border-dashed border-slate-300 dark:border-zinc-800 rounded-2xl p-6 text-center space-y-2">
          <p className="text-sm font-bold text-slate-700 dark:text-zinc-300">
            {rehearsals.length > 0 && !includePast
              ? "No upcoming rehearsal calls scheduled."
              : "No rehearsal dates have been posted for your cast student(s) yet."}
          </p>
          {rehearsals.length > 0 && !includePast && (
            <button
              type="button"
              onClick={() => setIncludePast(true)}
              className="text-xs font-bold text-blue-700 dark:text-blue-400 underline underline-offset-2"
            >
              View past rehearsal dates ({rehearsals.length})
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/5 rounded-3xl divide-y divide-slate-200 dark:divide-white/5 shadow-sm dark:shadow-xl overflow-hidden">
          {filtered.map((item) => {
            const dateParts = formatRehearsalDateParts(item.eventDate);
            const timeRange = formatRehearsalTimeRange(item.startTime, item.endTime);
            return (
              <div
                key={`${item.productionId}-${item.eventId}`}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4 hover:bg-slate-50/80 dark:hover:bg-zinc-800/30 transition-colors"
              >
                {/* Date Badge */}
                <div className="flex sm:flex-col items-center justify-center gap-2 sm:gap-0 px-3.5 py-2 sm:w-16 sm:h-16 rounded-2xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 shrink-0 text-center">
                  <span className="text-[10px] font-black uppercase tracking-widest text-blue-700 dark:text-blue-300">
                    {dateParts.weekday}
                  </span>
                  <span className="text-lg sm:text-xl font-black text-slate-900 dark:text-white leading-none">
                    {dateParts.dayNum}
                  </span>
                  <span className="text-[10px] font-bold uppercase text-slate-600 dark:text-zinc-400">
                    {dateParts.monthShort}
                  </span>
                </div>

                {/* Main Details */}
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-black text-slate-900 dark:text-white">
                      {item.eventType}
                    </span>
                    <span className="text-[11px] font-bold text-slate-500 dark:text-zinc-400">
                      • {item.productionTitle}
                    </span>
                    {item.isRequired && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/35 text-[10px] font-black uppercase tracking-wider text-amber-900 dark:text-amber-300">
                        Required
                      </span>
                    )}
                    {!item.conflictAllowed && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 text-[10px] font-bold text-slate-600 dark:text-zinc-300">
                        <Lock size={10} /> Conflicts Locked
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-slate-600 dark:text-zinc-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock size={13} className="text-blue-600 dark:text-blue-400 shrink-0" />
                      {timeRange}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin size={13} className="text-slate-500 dark:text-zinc-400 shrink-0" />
                      {item.location}
                    </span>
                  </div>

                  {/* Called Students & Call Groups */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {item.calledStudents.map((s) => (
                      <span
                        key={s.studentId}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-[11px] font-bold text-emerald-900 dark:text-emerald-300"
                      >
                        <Users size={11} />
                        {s.studentName.split(/\s+/)[0]}
                        {s.roleName && s.roleName !== "Cast" ? ` (${s.roleName})` : ""}
                      </span>
                    ))}
                    {item.callGroups.map((group) => (
                      <span
                        key={group}
                        className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-[11px] font-semibold text-slate-700 dark:text-zinc-300"
                      >
                        {group}
                      </span>
                    ))}
                  </div>

                  {item.notes && (
                    <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed pt-0.5">
                      {item.notes}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
