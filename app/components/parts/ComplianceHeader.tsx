"use client";

import React from "react";
import { AlertCircle, ShieldAlert, ShieldCheck, Sparkles, UserPlus } from "lucide-react";
import type { AdultVolunteerClearance, Student } from "../complianceTypes";

interface ComplianceHeaderProps {
  tenant?: string;
  productionId?: number;
  productionTitle: string;
  students: Student[];
  adultVolunteers: AdultVolunteerClearance[];
  missingNumbersCount: number;
  isMajorityCast: boolean;
  isFixing: boolean;
  bgRenewalCount: number;
  onOpenAddModal: () => void;
  onSelectTab: (tab: string) => void;
  onAutoAssignNumbers: () => void;
}

export default function ComplianceHeader({
  tenant,
  productionId,
  productionTitle,
  students,
  adultVolunteers,
  missingNumbersCount,
  isMajorityCast,
  isFixing,
  bgRenewalCount,
  onOpenAddModal,
  onSelectTab,
  onAutoAssignNumbers,
}: ComplianceHeaderProps) {
  return (
    <header className="mb-8 border-b border-zinc-900 pb-8">
      <div className="flex flex-col md:flex-row md:justify-between md:items-end gap-6">
        <div>
          <h1 className="text-3xl md:text-5xl font-black tracking-tighter uppercase italic text-white">
            Master Roster
          </h1>
          <p className="text-zinc-400 mt-2 font-bold text-lg">{productionTitle}</p>
        </div>
        <div className="flex flex-wrap gap-3 items-stretch">
          {tenant && productionId && productionId > 0 && (
            <button
              type="button"
              onClick={onOpenAddModal}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black uppercase tracking-widest transition-colors shadow-lg shadow-blue-600/20"
            >
              <UserPlus size={16} /> Add Student / Walk-In
            </button>
          )}

          {missingNumbersCount > 0 && !isMajorityCast && (
            <div className="bg-amber-900/20 border border-amber-500/30 px-5 py-2.5 rounded-2xl flex flex-col justify-center items-center shrink-0">
              <div className="text-[10px] text-amber-500 uppercase font-black tracking-widest mb-1.5 flex items-center gap-1">
                <AlertCircle size={12} /> {missingNumbersCount} Missing #s
              </div>
              <button
                disabled={isFixing}
                onClick={() => {
                  if (
                    window.confirm(
                      `Generate and assign random unique numbers to the ${missingNumbersCount} students missing them?`
                    )
                  ) {
                    onAutoAssignNumbers();
                  }
                }}
                className="bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-[10px] font-black uppercase tracking-widest px-3.5 py-1.5 rounded-lg transition-colors flex items-center gap-1"
              >
                <Sparkles size={12} /> {isFixing ? "Fixing..." : "Auto-Assign"}
              </button>
            </div>
          )}

          {adultVolunteers.length > 0 && (
            <button
              type="button"
              onClick={() => onSelectTab("BG Renewal")}
              className={`px-5 py-2.5 rounded-2xl text-center border transition-colors ${
                bgRenewalCount > 0
                  ? "bg-amber-900/20 border-amber-500/35 hover:bg-amber-900/30"
                  : "bg-emerald-900/20 border-emerald-500/25 hover:bg-emerald-900/30"
              }`}
            >
              <div
                className={`text-[10px] uppercase font-black tracking-widest mb-1 flex items-center justify-center gap-1 ${
                  bgRenewalCount > 0 ? "text-amber-400" : "text-emerald-400"
                }`}
              >
                {bgRenewalCount > 0 ? (
                  <ShieldAlert size={12} />
                ) : (
                  <ShieldCheck size={12} />
                )}
                BG Renewals
              </div>
              <div
                className={`text-2xl font-black leading-none ${
                  bgRenewalCount > 0 ? "text-amber-300" : "text-emerald-400"
                }`}
              >
                {bgRenewalCount}
              </div>
            </button>
          )}

          <div className="bg-zinc-900 border border-zinc-800 px-5 py-2.5 rounded-2xl text-center">
            <div className="text-[10px] text-zinc-500 uppercase font-black tracking-widest mb-1">
              Total Roster
            </div>
            <div className="text-2xl font-black text-white leading-none">{students.length}</div>
          </div>
          <div className="bg-emerald-900/20 border border-emerald-500/20 px-5 py-2.5 rounded-2xl text-center">
            <div className="text-[10px] text-emerald-500/70 uppercase font-black tracking-widest mb-1">
              Total Cast
            </div>
            <div className="text-2xl font-black text-emerald-400 leading-none">
              {students.filter((s) => s.status === "Cast").length}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
