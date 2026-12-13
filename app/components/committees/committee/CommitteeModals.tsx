"use client";

import React from "react";
import { Lightbulb, Link2, Sparkles, Star, X } from "lucide-react";
import type { CommitteePhase, MatchReport } from "@/app/lib/committee-matcher";
import { COMMITTEES } from "./constants";

interface CommitteeLimitsModalProps {
  groupBy: CommitteePhase;
  volunteerCount: number;
  targets: Record<string, number>;
  onUpdateTarget: (key: string, value: number) => void;
  onSuggestLimits: () => void;
  onClose: () => void;
}

export function CommitteeLimitsModal({
  groupBy,
  volunteerCount,
  targets,
  onUpdateTarget,
  onSuggestLimits,
  onClose,
}: CommitteeLimitsModalProps) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/80 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="relative w-full max-w-md bg-zinc-900 border border-white/10 shadow-2xl rounded-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        <div className="p-6 border-b border-white/10 flex justify-between items-start bg-zinc-950">
          <div>
            <h2 className="text-xl font-black uppercase italic tracking-tighter text-white">
              Adjust Targets
            </h2>
            <p className="text-zinc-500 text-xs font-bold uppercase tracking-widest mt-1">
              {groupBy} Phase • Auto-Saved
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-zinc-500 hover:text-white hover:bg-white/10 rounded-full transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto max-h-[60vh] custom-scrollbar bg-zinc-950/50 space-y-4">
          <div className="bg-blue-900/20 border border-blue-500/30 rounded-lg p-4 mb-4">
            <div className="flex justify-between items-center">
              <div>
                <h4 className="text-sm font-bold text-blue-400">Smart Distribution</h4>
                <p className="text-xs text-blue-300/70 mt-1 pr-4">
                  Automatically scales targets to match your {volunteerCount} volunteers.
                </p>
              </div>
              <button
                onClick={onSuggestLimits}
                className="shrink-0 bg-blue-600 hover:bg-blue-500 text-white px-3 py-2 rounded shadow-lg text-xs font-black uppercase flex items-center gap-2 transition-colors"
              >
                <Lightbulb size={14} /> Suggest
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {COMMITTEES[groupBy].map((c) => {
              const key = `${groupBy}-${c}`;
              return (
                <div
                  key={c}
                  className="flex justify-between items-center p-3 bg-zinc-900 border border-white/5 rounded-lg hover:border-white/10 transition-colors"
                >
                  <span className="text-sm font-bold text-zinc-300">{c}</span>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-zinc-600 font-medium">Target:</span>
                    <input
                      type="number"
                      min="0"
                      value={targets[key] || 0}
                      onChange={(e) => onUpdateTarget(key, parseInt(e.target.value) || 0)}
                      className="w-16 bg-zinc-950 border border-zinc-700 rounded px-2 py-1 text-center text-sm font-bold text-white outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-all"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="p-4 border-t border-white/10 bg-zinc-950 flex justify-end">
          <button
            onClick={onClose}
            className="bg-white text-black px-6 py-2 rounded-lg text-sm font-black uppercase hover:bg-zinc-200 transition-colors shadow-xl"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

interface BalanceReportModalProps {
  report: MatchReport;
  onReoptimizeWholeBoard: () => void;
  onForceFill: () => void;
  onClose: () => void;
}

export function BalanceReportModal({
  report,
  onReoptimizeWholeBoard,
  onForceFill,
  onClose,
}: BalanceReportModalProps) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/80 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="relative w-full max-w-md bg-zinc-900 border border-white/10 shadow-2xl rounded-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        <div className="p-6 border-b border-white/10 bg-zinc-950 text-center">
          <div className="w-12 h-12 bg-blue-500/20 text-blue-400 rounded-full flex items-center justify-center mx-auto mb-3 shadow-[0_0_15px_rgba(59,130,246,0.3)]">
            <Sparkles size={24} />
          </div>
          <h2 className="text-xl font-black uppercase italic tracking-tighter text-white">
            Global Match Complete
          </h2>
          <p className="text-zinc-400 text-xs font-bold uppercase tracking-widest mt-1">
            Satisfaction Score:{" "}
            <span className="text-emerald-400">
              {report.maxPossibleScore > 0
                ? Math.round((report.satisfactionScore / report.maxPossibleScore) * 100)
                : 100}
              %
            </span>
          </p>
        </div>

        <div className="p-6 space-y-2.5 bg-zinc-950/50">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="flex justify-between items-center p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-lg">
              <span className="text-xs font-bold text-emerald-400">1st Choice</span>
              <span className="text-lg font-black text-emerald-400">{report.first}</span>
            </div>
            <div className="flex justify-between items-center p-3 bg-blue-500/10 border border-blue-500/20 rounded-lg">
              <span className="text-xs font-bold text-blue-400">2nd Choice</span>
              <span className="text-lg font-black text-blue-400">{report.second}</span>
            </div>
            <div className="flex justify-between items-center p-3 bg-purple-500/10 border border-purple-500/20 rounded-lg">
              <span className="text-xs font-bold text-purple-400">3rd Choice</span>
              <span className="text-lg font-black text-purple-400">{report.third}</span>
            </div>
            <div className="flex justify-between items-center p-3 bg-cyan-500/10 border border-cyan-500/20 rounded-lg">
              <span className="text-xs font-bold text-cyan-300">Flexible</span>
              <span className="text-lg font-black text-cyan-300">{report.flexible}</span>
            </div>
          </div>

          <div className="flex justify-between items-center p-3 bg-zinc-900 border border-white/5 rounded-lg text-xs">
            <span className="text-zinc-400 flex items-center gap-1.5">
              <Link2 size={13} className="text-cyan-400" /> Phase Continuity Matches
            </span>
            <span className="font-black text-white">{report.continuityMatches}</span>
          </div>

          <div className="flex justify-between items-center p-3 bg-zinc-900 border border-white/5 rounded-lg text-xs">
            <span className="text-zinc-400 flex items-center gap-1.5">
              <Star size={13} className="text-amber-400" /> Chair Interest Matches
            </span>
            <span className="font-black text-white">{report.chairMatches}</span>
          </div>

          {report.other > 0 && (
            <div className="flex justify-between items-center p-3 bg-zinc-800 border border-zinc-700 rounded-lg text-xs">
              <span className="font-bold text-zinc-400">Assigned (Fallback)</span>
              <span className="text-sm font-black text-zinc-200">{report.other}</span>
            </div>
          )}

          <div className="flex justify-between items-center p-3 bg-zinc-900 border border-white/5 rounded-lg text-xs">
            <span className="font-bold text-zinc-400">Still Unassigned</span>
            <span
              className={`text-sm font-black ${
                report.unassigned > 0 ? "text-amber-400" : "text-emerald-400"
              }`}
            >
              {report.unassigned}
            </span>
          </div>
        </div>

        <div className="p-4 border-t border-white/10 bg-zinc-950 flex flex-col gap-2">
          <div className="flex gap-2">
            <button
              onClick={onReoptimizeWholeBoard}
              className="flex-1 bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/40 text-purple-300 px-3 py-2.5 rounded-lg text-xs font-black uppercase transition-colors"
            >
              Re-Optimize All (Keep Chairs)
            </button>
            {report.unassigned > 0 && (
              <button
                onClick={onForceFill}
                className="flex-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 px-3 py-2.5 rounded-lg text-xs font-black uppercase transition-colors"
              >
                Fill Remaining
              </button>
            )}
          </div>
          <button
            onClick={onClose}
            className="w-full bg-blue-600 hover:bg-blue-500 text-white px-6 py-2.5 rounded-lg text-xs font-black uppercase transition-colors shadow-lg"
          >
            Done (Remember to Save)
          </button>
        </div>
      </div>
    </div>
  );
}
