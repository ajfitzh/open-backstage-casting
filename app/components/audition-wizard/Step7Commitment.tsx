// app/components/audition-wizard/Step7Commitment.tsx
"use client";

import React, { useState } from "react";
import { CheckCircle2, AlertCircle, FileText, ShieldCheck } from "lucide-react";
import { AuditionFormData } from "./types";
import { AGREEMENT_DOCUMENTS, type AgreementId } from "@/app/lib/parent-hub-helpers";
import AgreementViewerModal from "@/app/components/casting/AgreementViewerModal";

interface Props {
  formData: AuditionFormData;
  updateForm: (fields: Partial<AuditionFormData>) => void;
  errors: Record<string, string>;
}

const AUDITION_AGREEMENT_IDS: AgreementId[] = [
  "medical-release",
  "photo-release",
  "character-contract",
  "off-book",
];

export function Step7Commitment({ formData, updateForm, errors }: Props) {
  const [viewerAgreementId, setViewerAgreementId] = useState<AgreementId | null>(null);

  return (
    <div className="space-y-8 sm:space-y-12 animate-in slide-in-from-right-8 duration-500">
      <h2 className="text-2xl sm:text-4xl font-black text-slate-900 dark:text-white uppercase italic tracking-tighter">Commitment</h2>
      
      <div className="space-y-4 sm:space-y-6">
        <label className="flex items-start p-6 sm:p-10 bg-blue-50 dark:bg-blue-900/20 border-2 border-blue-200 dark:border-blue-800/60 rounded-[1.5rem] sm:rounded-[3rem] cursor-pointer hover:border-blue-400 transition-colors">
            <input type="checkbox" required checked={formData.offBookAgreement} onChange={e => updateForm({ offBookAgreement: e.target.checked })} className="h-6 w-6 sm:h-10 sm:w-10 text-blue-600 accent-blue-600 rounded-lg mt-1 shrink-0 cursor-pointer" />
            <div className="ml-4 sm:ml-8 space-y-2 sm:space-y-4">
                <h4 className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white italic uppercase tracking-tighter">OFF-BOOK</h4>
                <p className="text-blue-950/85 dark:text-blue-300/90 text-xs sm:text-lg font-medium leading-relaxed">I commit to being <strong>OFF BOOK</strong> (lines and music memorized) by July 6.</p>
            </div>
        </label>

        <label className="flex items-start p-6 sm:p-10 bg-slate-50 dark:bg-zinc-950 border-2 border-slate-200 dark:border-zinc-800 rounded-[1.5rem] sm:rounded-[3rem] cursor-pointer hover:border-slate-300 dark:hover:border-zinc-700 transition-colors">
            <input type="checkbox" required checked={formData.parentCommitteeAgreement} onChange={e => updateForm({ parentCommitteeAgreement: e.target.checked })} className="h-6 w-6 sm:h-10 sm:w-10 text-blue-600 accent-blue-600 rounded-lg mt-1 shrink-0 cursor-pointer" />
            <div className="ml-4 sm:ml-8 space-y-2 sm:space-y-4">
                <h4 className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white italic uppercase tracking-tighter">Ticket Sales</h4>
                <p className="text-slate-700 dark:text-zinc-400 text-xs sm:text-lg font-medium leading-relaxed">I understand parents are expected to help sell <strong>10 tickets</strong> for the show.</p>
            </div>
        </label>

        {/* NEW LITE SHOW CHECKBOX */}
        <label className="flex items-start p-6 sm:p-10 bg-emerald-50 dark:bg-emerald-900/20 border-2 border-emerald-200 dark:border-emerald-800/60 rounded-[1.5rem] sm:rounded-[3rem] cursor-pointer hover:border-emerald-400 transition-colors">
            <input type="checkbox" required checked={(formData as any).liteShowCommitment} onChange={e => updateForm({ liteShowCommitment: e.target.checked } as any)} className="h-6 w-6 sm:h-10 sm:w-10 text-emerald-600 accent-emerald-600 rounded-lg mt-1 shrink-0 cursor-pointer" />
            <div className="ml-4 sm:ml-8 space-y-2 sm:space-y-4">
                <h4 className="text-lg sm:text-2xl font-black italic uppercase tracking-tighter text-emerald-900 dark:text-emerald-400">Lite Show Commitment</h4>
                <p className="text-emerald-950/85 dark:text-emerald-300/90 text-xs sm:text-lg font-medium leading-relaxed">
                  I acknowledge that while parents don&apos;t have to serve on a traditional committee and work is being done to make the burden less than a mainstage show, the parent will have some commitment to help put the show up during the two weeks of rehearsals and/or two weeks for the show.
                </p>
            </div>
        </label>
      </div>

      {/* READABLE FULL AGREEMENTS PANEL BEFORE SIGNING */}
      <div className="rounded-3xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck size={16} className="text-blue-600 dark:text-blue-400" />
            <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-slate-900 dark:text-white">
              Review Agreements Before Signing
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setViewerAgreementId("medical-release")}
            className="inline-flex items-center gap-1.5 text-xs font-black text-blue-700 dark:text-blue-400 hover:underline underline-offset-2"
          >
            <FileText size={13} /> Open Full-Screen Reader
          </button>
        </div>

        <div className="max-h-56 overflow-y-auto custom-scrollbar rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/10 p-4 space-y-4">
          {AUDITION_AGREEMENT_IDS.map((id) => {
            const doc = AGREEMENT_DOCUMENTS[id];
            return (
              <div key={id} className="space-y-1.5 pb-3 border-b last:border-b-0 last:pb-0 border-slate-200 dark:border-white/10">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
                    {doc.title}
                  </h4>
                  <button
                    type="button"
                    onClick={() => setViewerAgreementId(id)}
                    className="text-[11px] font-bold text-blue-700 dark:text-blue-400 hover:underline shrink-0"
                  >
                    Expand
                  </button>
                </div>
                {doc.body.map((paragraph, idx) => (
                  <p key={idx} className="text-xs text-slate-700 dark:text-zinc-300 leading-relaxed">
                    {paragraph}
                  </p>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      <div id="field-signatures" className={`grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-10 pt-6 sm:pt-10 border-t ${errors.studentSignature || errors.parentSignature ? "border-amber-300 bg-amber-50/50 dark:border-amber-700/50 dark:bg-amber-950/20 -m-4 p-4 rounded-3xl" : "border-slate-200 dark:border-zinc-800"}`}>
        <div className="space-y-3">
            <label className="block text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-zinc-400 flex justify-between">
              Student Signature {errors.studentSignature && <span className="text-amber-800 dark:text-amber-400 flex items-center gap-1"><AlertCircle size={12}/> Missing</span>}
            </label>
            <button type="button" onClick={() => updateForm({ studentSignature: !formData.studentSignature })} className={`w-full p-6 sm:p-8 rounded-xl sm:rounded-[2rem] border-2 flex items-center justify-center gap-3 transition-all active:scale-95 ${formData.studentSignature ? "bg-emerald-50 border-emerald-600 text-emerald-900 dark:bg-emerald-900/20 dark:border-emerald-500 dark:text-emerald-300" : errors.studentSignature ? "bg-amber-50 border-amber-500 text-amber-950 dark:bg-amber-950/30 dark:text-amber-300" : "bg-white dark:bg-zinc-950 border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-zinc-200 hover:border-blue-600"}`}>
              <div className={`w-6 h-6 sm:w-8 sm:h-8 rounded-full border-2 flex items-center justify-center ${formData.studentSignature ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-400 dark:border-zinc-600"}`}>
                {formData.studentSignature && <CheckCircle2 size={16} />}
              </div>
              <span className="font-black text-lg sm:text-2xl italic tracking-tighter">{formData.studentSignature ? "Student Agreed" : "Click to Sign"}</span>
            </button>
        </div>
        
        <div className="space-y-3">
            <label className="block text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-zinc-400 flex justify-between">
              Parent / Guardian {errors.parentSignature && <span className="text-amber-800 dark:text-amber-400 flex items-center gap-1"><AlertCircle size={12}/> Missing</span>}
            </label>
            <button type="button" onClick={() => updateForm({ parentSignature: !formData.parentSignature })} className={`w-full p-6 sm:p-8 rounded-xl sm:rounded-[2rem] border-2 flex items-center justify-center gap-3 transition-all active:scale-95 ${formData.parentSignature ? "bg-emerald-50 border-emerald-600 text-emerald-900 dark:bg-emerald-900/20 dark:border-emerald-500 dark:text-emerald-300" : errors.parentSignature ? "bg-amber-50 border-amber-500 text-amber-950 dark:bg-amber-950/30 dark:text-amber-300" : "bg-white dark:bg-zinc-950 border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-zinc-200 hover:border-blue-600"}`}>
              <div className={`w-6 h-6 sm:w-8 sm:h-8 rounded-full border-2 flex items-center justify-center ${formData.parentSignature ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-400 dark:border-zinc-600"}`}>
                {formData.parentSignature && <CheckCircle2 size={16} />}
              </div>
              <span className="font-black text-lg sm:text-2xl italic tracking-tighter">{formData.parentSignature ? "Parent Agreed" : "Click to Sign"}</span>
            </button>
        </div>
      </div>

      <AgreementViewerModal
        isOpen={Boolean(viewerAgreementId)}
        onClose={() => setViewerAgreementId(null)}
        agreementIds={AUDITION_AGREEMENT_IDS}
        initialAgreementId={viewerAgreementId}
      />
    </div>
  );
}