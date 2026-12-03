// app/components/audition-wizard/Step5Conflicts.tsx
"use client";

import React from "react";
import { MessageSquare, MapPin, Video, UserX, AlertCircle } from "lucide-react";
import { AuditionFormData, REHEARSAL_DATES, ConflictLevel, ConflictEntry } from "./types";
import { toast } from "@/app/components/ToastProvider";

interface Props {
  formData: AuditionFormData;
  updateForm: (fields: Partial<AuditionFormData>) => void;
  errors: Record<string, string>;
}

export function Step5Conflicts({ formData, updateForm, errors }: Props) {
  const markAllAvailable = () => {
    const allAvailable: Record<string, ConflictEntry> = {};
    REHEARSAL_DATES.forEach(date => allAvailable[date.id] = { level: "available", notes: "" });
    updateForm({ conflicts: allAvailable });
  };

  return (
    <div className="space-y-8 sm:space-y-10 animate-in slide-in-from-right-8 duration-500">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4">
          <div>
            <h2 className="text-2xl sm:text-4xl font-black text-slate-900 dark:text-white uppercase italic tracking-tighter">Rehearsal Availability</h2>
            <p className="text-slate-600 dark:text-zinc-400 mt-2 text-sm sm:text-base font-medium leading-relaxed">
              If available for all rehearsals, click next. If not, click on your conflicts below.
            </p>
          </div>
          <button type="button" onClick={markAllAvailable} className="bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 dark:bg-zinc-900 dark:hover:bg-zinc-800 dark:text-zinc-100 dark:border-zinc-700 px-5 py-2 sm:px-6 sm:py-3 rounded-xl sm:rounded-2xl text-[9px] sm:text-[10px] font-black uppercase tracking-widest shrink-0 transition-colors shadow-xs">Mark All Free</button>
        </div>
        
        <div className="space-y-3 sm:space-y-4">
          {REHEARSAL_DATES.map(d => {
            const curr = formData.conflicts[d.id] || { level: "available", notes: "" };
            const showNotes = curr.level === "late" || curr.level === "tentative";
            return (
            <div key={d.id} className={`p-4 sm:p-6 rounded-[1.5rem] sm:rounded-[2.5rem] border transition-all ${curr.level === "available" ? "bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/40" : "bg-amber-50/60 dark:bg-amber-950/15 border-amber-300 dark:border-amber-800/40"}`}>
                <div className="flex flex-col lg:flex-row lg:items-center gap-4 sm:gap-6">
                  <div className="flex-1">
                      <p className={`font-black text-base sm:text-xl tracking-tighter ${curr.level === "available" ? "text-emerald-950 dark:text-emerald-200" : "text-slate-900 dark:text-white"}`}>{d.label}</p>
                      <p className="text-[10px] font-black uppercase text-slate-600 dark:text-zinc-400 tracking-widest italic">{d.time}</p>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 shrink-0">
                      {[{ id: "available", label: "Free", color: "bg-emerald-600 border-emerald-600 text-white" }, { id: "late", label: "Late", color: "bg-amber-500 border-amber-500 text-amber-950" }, { id: "tentative", label: "Partial", color: "bg-amber-600 border-amber-600 text-white" }, { id: "absent", label: "Absent", color: "bg-amber-800 border-amber-800 text-white" }].map(l => (
                        <button key={l.id} type="button" onClick={() => {
                          if ((d.type === "mandatory" || d.type === "critical") && l.id !== "available") { toast.warning("This date is a mandatory rehearsal. Conflicts are not permitted."); return; }
                          updateForm({ conflicts: {...formData.conflicts, [d.id]: {level: l.id as ConflictLevel, notes: curr.notes} } });
                        }} className={`px-2 sm:px-4 py-2 sm:py-3 text-[9px] font-black uppercase rounded-lg sm:rounded-xl border transition-all ${curr.level === l.id ? `${l.color} shadow-sm` : "bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800"}`}>{l.label}</button>
                      ))}
                  </div>
                </div>
                {showNotes && (
                  <div className="mt-3 animate-in slide-in-from-top-2">
                      <div className="relative">
                        <MessageSquare size={12} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 dark:text-zinc-400" />
                        <input type="text" placeholder="Explain..." value={curr.notes} onChange={e => updateForm({ conflicts: {...formData.conflicts, [d.id]: {level: curr.level, notes: e.target.value} } })} className="w-full bg-white dark:bg-zinc-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 border border-slate-300 dark:border-zinc-700 rounded-lg p-3 pl-10 text-xs font-bold outline-none focus:border-blue-600" />
                      </div>
                  </div>
                )}
            </div>
            );
          })}
        </div>

        <div id="field-callbackStatus" className={`pt-8 sm:pt-10 border-t mt-10 p-4 rounded-3xl transition-colors ${errors.callbackStatus ? "bg-red-50 dark:bg-red-950/20 border-red-300 dark:border-red-800 border-2" : "border-slate-200 dark:border-zinc-800"}`}>
          <h3 className="text-xl sm:text-3xl font-black text-slate-900 dark:text-white uppercase italic tracking-tighter mb-2 flex justify-between items-center">
             Callback Availability
             {errors.callbackStatus && <span className="text-red-700 dark:text-red-400 text-sm uppercase flex items-center gap-1 animate-pulse"><AlertCircle size={16}/> Required</span>}
          </h3>
          <p className="text-slate-600 dark:text-zinc-400 text-sm sm:text-base font-medium mb-6">Callbacks are by invitation only. If invited, how will you attend?</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <button type="button" onClick={() => updateForm({ callbackStatus: 'in-person' })} className={`p-4 sm:p-6 rounded-2xl border-2 flex flex-col items-center gap-3 transition-all ${formData.callbackStatus === 'in-person' ? 'bg-blue-600 border-blue-600 text-white shadow-md scale-[1.02]' : 'bg-white dark:bg-zinc-950 border-slate-300 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:border-blue-500'}`}>
                  <MapPin size={24} />
                  <span className="font-black uppercase text-[10px] tracking-widest text-center leading-relaxed">In-Person<br/>(Preferred)</span>
              </button>
              <button type="button" onClick={() => updateForm({ callbackStatus: 'virtual' })} className={`p-4 sm:p-6 rounded-2xl border-2 flex flex-col items-center gap-3 transition-all ${formData.callbackStatus === 'virtual' ? 'bg-blue-600 border-blue-600 text-white shadow-md scale-[1.02]' : 'bg-white dark:bg-zinc-950 border-slate-300 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:border-blue-500'}`}>
                  <Video size={24} />
                  <span className="font-black uppercase text-[10px] tracking-widest text-center leading-relaxed">Virtual /<br/>Video Sync</span>
              </button>
              <button type="button" onClick={() => updateForm({ callbackStatus: 'unavailable' })} className={`p-4 sm:p-6 rounded-2xl border-2 flex flex-col items-center gap-3 transition-all ${formData.callbackStatus === 'unavailable' ? 'bg-amber-600 border-amber-600 text-white shadow-md scale-[1.02]' : 'bg-white dark:bg-zinc-950 border-slate-300 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:border-amber-500'}`}>
                  <UserX size={24} />
                  <span className="font-black uppercase text-[10px] tracking-widest text-center leading-relaxed">Unavailable<br/>For Callbacks</span>
              </button>
          </div>
        </div>
    </div>
  );
}