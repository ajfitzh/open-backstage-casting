// app/components/casting/AcceptRoleModal.tsx
"use client";

import React, { useState } from "react";
import { X, CheckCircle2, FileText, ShieldCheck, Star } from "lucide-react";
import { acceptRoleAndSign } from "@/app/actions/auditions";
import { type AgreementId } from "@/app/lib/parent-hub-helpers";
import AgreementViewerModal from "./AgreementViewerModal";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  tenant: string;
  auditionId: number;
  studentName: string;
  roleName: string;
  showTitle: string;
  parentEmail: string;
  organizationWaiverText?: string | null;
}

const ROLE_ACCEPTANCE_AGREEMENTS: AgreementId[] = [
  "student-agreement",
  "medical-release",
  "photo-release",
  "parent-agreement",
  "refund-policy",
  "illness-attendance",
  "character-contract",
];

export default function AcceptRoleModal({
  isOpen,
  onClose,
  onSuccess,
  tenant,
  auditionId,
  studentName,
  roleName,
  showTitle,
  parentEmail,
  organizationWaiverText = null,
}: Props) {
  const [studentAgreed, setStudentAgreed] = useState(false);
  const [parentAgreed, setParentAgreed] = useState(false);
  const [refundPolicy, setRefundPolicy] = useState(false);
  const [illnessPolicy, setIllnessPolicy] = useState(false);
  const [characterPolicy, setCharacterPolicy] = useState(false);
  const [viewerAgreementId, setViewerAgreementId] = useState<AgreementId | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!isOpen) return null;

  const handleSubmit = async () => {
    if (!studentAgreed || !parentAgreed || !refundPolicy || !illnessPolicy || !characterPolicy) return;
    
    setIsSubmitting(true);
    setError("");

    const finalSignatures = ["S", "P", "Refund", "Illness", "Character"].join(",");
    const res = await acceptRoleAndSign(tenant, auditionId, studentName, roleName, showTitle, parentEmail, finalSignatures);
    
    if (res.success) {
      onSuccess();
    } else {
      setError(res.error || "Failed to accept role. Please try again.");
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-slate-950/80 dark:bg-zinc-950/80 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative w-full max-w-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/10 rounded-[2rem] shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="px-6 py-6 border-b border-slate-200 dark:border-zinc-800 flex justify-between items-center bg-slate-50 dark:bg-zinc-950 shrink-0">
          <div className="flex items-center gap-3">
             <div className="w-10 h-10 rounded-full bg-emerald-100 dark:bg-emerald-500/20 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
                <Star size={20} className="fill-current" />
             </div>
             <div>
                <h2 className="text-xl font-black uppercase italic tracking-widest text-slate-900 dark:text-white leading-none">Role Offer</h2>
                <p className="text-xs text-slate-600 dark:text-zinc-400 font-bold mt-1">{showTitle}</p>
             </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close role offer modal" className="p-2 text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white transition-colors rounded-full hover:bg-slate-200 dark:hover:bg-zinc-800">
            <X size={24} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-6 sm:p-8 overflow-y-auto custom-scrollbar space-y-6 flex-1">
          
          <div className="text-center space-y-2">
            <p className="text-sm font-bold text-slate-600 dark:text-zinc-400 uppercase tracking-widest">Congratulations!</p>
            <h3 className="text-3xl sm:text-4xl font-black text-slate-900 dark:text-white tracking-tighter">
              {studentName} has been cast as <br/>
              <span className="text-emerald-700 dark:text-emerald-400 italic">&quot;{roleName}&quot;</span>
            </h3>
          </div>

          <div className="bg-blue-50 dark:bg-blue-900/15 border border-blue-200 dark:border-blue-800/40 rounded-2xl p-5 space-y-3">
             <h4 className="font-black text-sm uppercase tracking-widest text-blue-900 dark:text-blue-300 flex items-center gap-2">
               <ShieldCheck size={16} /> Digital Agreements
             </h4>
             <p className="text-sm text-blue-950/85 dark:text-blue-200/85 font-medium leading-relaxed">
               Please review each agreement below before signing. You can read the complete text of every release now and review signed copies anytime in your Family Hub or Settings.
             </p>
             <button
               type="button"
               onClick={() => setViewerAgreementId("medical-release")}
               className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-widest text-blue-700 dark:text-blue-400 hover:underline underline-offset-4"
             >
               <FileText size={13} /> Read All Full Terms
             </button>
          </div>

          <div className="space-y-4">
            <div className="p-5 bg-slate-50 dark:bg-zinc-950 border-2 border-slate-200 dark:border-zinc-800 rounded-2xl hover:border-blue-400 dark:hover:border-blue-500/50 transition-colors">
              <label className="flex items-start cursor-pointer group">
                  <input 
                    type="checkbox" 
                    checked={studentAgreed} 
                    onChange={e => setStudentAgreed(e.target.checked)} 
                    className="h-6 w-6 text-blue-600 accent-blue-600 rounded-lg mt-0.5 shrink-0 cursor-pointer" 
                  />
                  <div className="ml-4 space-y-1 flex-1">
                      <h4 className="font-black text-slate-900 dark:text-white uppercase tracking-widest text-sm">Student Agreement</h4>
                      <p className="text-slate-600 dark:text-zinc-400 text-xs font-medium leading-relaxed">I agree to memorize my lines and music, treat the cast and crew with respect, and honor the rehearsal schedule.</p>
                  </div>
              </label>
              <div className="mt-2.5 ml-10">
                <button
                  type="button"
                  onClick={() => setViewerAgreementId("student-agreement")}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 dark:text-blue-400 hover:underline underline-offset-2"
                >
                  <FileText size={12} /> Read Full Student Agreement
                </button>
              </div>
            </div>

            <div className="p-5 bg-slate-50 dark:bg-zinc-950 border-2 border-slate-200 dark:border-zinc-800 rounded-2xl hover:border-blue-400 dark:hover:border-blue-500/50 transition-colors">
              <label className="flex items-start cursor-pointer group">
                  <input 
                    type="checkbox" 
                    checked={parentAgreed} 
                    onChange={e => setParentAgreed(e.target.checked)} 
                    className="h-6 w-6 text-blue-600 accent-blue-600 rounded-lg mt-0.5 shrink-0 cursor-pointer" 
                  />
                  <div className="ml-4 space-y-1 flex-1">
                      <h4 className="font-black text-slate-900 dark:text-white uppercase tracking-widest text-sm">Parent Agreement, Medical &amp; Photo Release</h4>
                      <p className="text-slate-600 dark:text-zinc-400 text-xs font-medium leading-relaxed">I agree to the Emergency Medical &amp; Liability Release, Photo/Media Release, and commit to fulfilling my parent committee duties.</p>
                  </div>
              </label>
              <div className="mt-2.5 ml-10 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => setViewerAgreementId("medical-release")}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 dark:text-blue-400 hover:underline underline-offset-2"
                >
                  <FileText size={12} /> Read Medical Release
                </button>
                <button
                  type="button"
                  onClick={() => setViewerAgreementId("photo-release")}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 dark:text-blue-400 hover:underline underline-offset-2"
                >
                  <FileText size={12} /> Read Photo Release
                </button>
                <button
                  type="button"
                  onClick={() => setViewerAgreementId("parent-agreement")}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 dark:text-blue-400 hover:underline underline-offset-2"
                >
                  <FileText size={12} /> Read Parent Agreement
                </button>
              </div>
            </div>

            <div className="p-5 bg-slate-50 dark:bg-zinc-950 border-2 border-slate-200 dark:border-zinc-800 rounded-2xl hover:border-blue-400 dark:hover:border-blue-500/50 transition-colors">
              <label className="flex items-start cursor-pointer group">
                  <input 
                    type="checkbox" 
                    checked={refundPolicy} 
                    onChange={e => setRefundPolicy(e.target.checked)} 
                    className="h-6 w-6 text-blue-600 accent-blue-600 rounded-lg mt-0.5 shrink-0 cursor-pointer" 
                  />
                  <div className="ml-4 space-y-1 flex-1">
                      <h4 className="font-black text-slate-900 dark:text-white uppercase tracking-widest text-sm">Refund Policy</h4>
                      <p className="text-slate-600 dark:text-zinc-400 text-xs font-medium leading-relaxed">I acknowledge the non-refundable nature of the production fee once casting is finalized.</p>
                  </div>
              </label>
              <div className="mt-2.5 ml-10">
                <button
                  type="button"
                  onClick={() => setViewerAgreementId("refund-policy")}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 dark:text-blue-400 hover:underline underline-offset-2"
                >
                  <FileText size={12} /> Read Full Refund Policy
                </button>
              </div>
            </div>

            <div className="p-5 bg-slate-50 dark:bg-zinc-950 border-2 border-slate-200 dark:border-zinc-800 rounded-2xl hover:border-blue-400 dark:hover:border-blue-500/50 transition-colors">
              <label className="flex items-start cursor-pointer group">
                  <input 
                    type="checkbox" 
                    checked={illnessPolicy} 
                    onChange={e => setIllnessPolicy(e.target.checked)} 
                    className="h-6 w-6 text-blue-600 accent-blue-600 rounded-lg mt-0.5 shrink-0 cursor-pointer" 
                  />
                  <div className="ml-4 space-y-1 flex-1">
                      <h4 className="font-black text-slate-900 dark:text-white uppercase tracking-widest text-sm">Attendance &amp; Illness Policy</h4>
                      <p className="text-slate-600 dark:text-zinc-400 text-xs font-medium leading-relaxed">I acknowledge the illness and absence policy, understanding that 3 unexcused absences may result in dismissal.</p>
                  </div>
              </label>
              <div className="mt-2.5 ml-10">
                <button
                  type="button"
                  onClick={() => setViewerAgreementId("illness-attendance")}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 dark:text-blue-400 hover:underline underline-offset-2"
                >
                  <FileText size={12} /> Read Full Attendance &amp; Illness Policy
                </button>
              </div>
            </div>

            <div className="p-5 bg-slate-50 dark:bg-zinc-950 border-2 border-slate-200 dark:border-zinc-800 rounded-2xl hover:border-blue-400 dark:hover:border-blue-500/50 transition-colors">
              <label className="flex items-start cursor-pointer group">
                  <input 
                    type="checkbox" 
                    checked={characterPolicy} 
                    onChange={e => setCharacterPolicy(e.target.checked)} 
                    className="h-6 w-6 text-blue-600 accent-blue-600 rounded-lg mt-0.5 shrink-0 cursor-pointer" 
                  />
                  <div className="ml-4 space-y-1 flex-1">
                      <h4 className="font-black text-slate-900 dark:text-white uppercase tracking-widest text-sm">Commitment to Character</h4>
                      <p className="text-slate-600 dark:text-zinc-400 text-xs font-medium leading-relaxed">I agree to demonstrate strong character, encourage my castmates, and maintain a positive attitude throughout the production.</p>
                  </div>
              </label>
              <div className="mt-2.5 ml-10">
                <button
                  type="button"
                  onClick={() => setViewerAgreementId("character-contract")}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 dark:text-blue-400 hover:underline underline-offset-2"
                >
                  <FileText size={12} /> Read Full Character Contract
                </button>
              </div>
            </div>

          </div>

          {error && <p className="text-red-700 dark:text-red-400 text-sm font-bold text-center">{error}</p>}
        </div>

        {/* Footer */}
        <div className="p-6 bg-white dark:bg-zinc-900 border-t border-slate-200 dark:border-zinc-800 flex justify-end gap-3 shrink-0">
           <button 
             type="button"
             onClick={onClose}
             disabled={isSubmitting}
             className="px-6 py-3 rounded-xl font-black text-xs uppercase tracking-widest bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 dark:bg-zinc-900 dark:hover:bg-zinc-800 dark:text-zinc-100 dark:border-zinc-700 transition-colors disabled:opacity-50"
           >
             Cancel
           </button>
           <button 
             type="button"
             onClick={handleSubmit}
             disabled={!studentAgreed || !parentAgreed || !refundPolicy || !illnessPolicy || !characterPolicy || isSubmitting}
             className="px-8 py-3 bg-blue-600 hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500 text-white rounded-xl font-black text-xs uppercase tracking-widest shadow-sm transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
           >
             {isSubmitting ? "Processing..." : "Accept Role"} <CheckCircle2 size={16} />
           </button>
        </div>

      </div>

      <AgreementViewerModal
        isOpen={Boolean(viewerAgreementId)}
        onClose={() => setViewerAgreementId(null)}
        agreementIds={ROLE_ACCEPTANCE_AGREEMENTS}
        initialAgreementId={viewerAgreementId}
        organizationWaiverText={organizationWaiverText}
      />
    </div>
  );
}