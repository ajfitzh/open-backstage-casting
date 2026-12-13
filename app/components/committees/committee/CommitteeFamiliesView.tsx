"use client";

import React from "react";
import { AlertCircle, CheckCircle2, Clock, Crown, Users } from "lucide-react";
import type { computeHouseholdFulfillment } from "@/app/lib/committee-matcher";
import type { FamilyFilter } from "./constants";

type HouseholdRow = ReturnType<typeof computeHouseholdFulfillment>[number];

interface HouseholdStats {
  fulfilled: number;
  partial: number;
  missing: number;
  split: number;
  total: number;
}

interface CommitteeFamiliesViewProps {
  familyFilter: FamilyFilter;
  onFamilyFilterChange: (filter: FamilyFilter) => void;
  householdStats: HouseholdStats;
  filteredHouseholds: HouseholdRow[];
}

export function CommitteeFamiliesView({
  familyFilter,
  onFamilyFilterChange,
  householdStats,
  filteredHouseholds,
}: CommitteeFamiliesViewProps) {
  return (
    <div className="space-y-4 pb-24 animate-in fade-in duration-300">
      {/* Household Summary Bar */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <button
          onClick={() => onFamilyFilterChange("all")}
          className={`p-4 rounded-2xl border text-left transition-all ${
            familyFilter === "all"
              ? "bg-zinc-900 border-blue-500/50"
              : "bg-zinc-900/40 border-white/10 hover:border-white/20"
          }`}
        >
          <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500">
            Total Cast Families
          </p>
          <p className="text-2xl font-black text-white mt-0.5">{householdStats.total}</p>
          <p className="text-[11px] text-zinc-400 mt-0.5">
            {householdStats.split} split across 2 parents
          </p>
        </button>

        <button
          onClick={() => onFamilyFilterChange("fulfilled")}
          className={`p-4 rounded-2xl border text-left transition-all ${
            familyFilter === "fulfilled"
              ? "bg-emerald-500/10 border-emerald-500/50"
              : "bg-zinc-900/40 border-white/10 hover:border-white/20"
          }`}
        >
          <p className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
            Fulfilled (Both Phases)
          </p>
          <p className="text-2xl font-black text-emerald-400 mt-0.5">
            {householdStats.fulfilled}
          </p>
          <p className="text-[11px] text-zinc-400 mt-0.5">Pre-Show + Show Week covered</p>
        </button>

        <button
          onClick={() => onFamilyFilterChange("partial")}
          className={`p-4 rounded-2xl border text-left transition-all ${
            familyFilter === "partial"
              ? "bg-blue-500/10 border-blue-500/50"
              : "bg-zinc-900/40 border-white/10 hover:border-white/20"
          }`}
        >
          <p className="text-[10px] font-black uppercase tracking-widest text-blue-400">
            Partial (1 of 2 Phases)
          </p>
          <p className="text-2xl font-black text-blue-400 mt-0.5">{householdStats.partial}</p>
          <p className="text-[11px] text-zinc-400 mt-0.5">Needs 1 more committee slot</p>
        </button>

        <button
          onClick={() => onFamilyFilterChange("missing")}
          className={`p-4 rounded-2xl border text-left transition-all ${
            familyFilter === "missing"
              ? "bg-amber-500/10 border-amber-500/50"
              : "bg-zinc-900/40 border-white/10 hover:border-white/20"
          }`}
        >
          <p className="text-[10px] font-black uppercase tracking-widest text-amber-400">
            Missing Commitment
          </p>
          <p className="text-2xl font-black text-amber-400 mt-0.5">{householdStats.missing}</p>
          <p className="text-[11px] text-zinc-400 mt-0.5">No assigned parent yet</p>
        </button>
      </div>

      <div className="bg-zinc-900/40 border border-white/10 rounded-2xl overflow-hidden shadow-2xl">
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead className="bg-zinc-950 border-b border-white/10 text-zinc-500 text-[10px] uppercase tracking-widest">
              <tr>
                <th className="px-4 py-3 font-black">Household</th>
                <th className="px-4 py-3 font-black">Cast Student(s)</th>
                <th className="px-4 py-3 font-black">Household Parents &amp; Assignments</th>
                <th className="px-4 py-3 font-black text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-sm">
              {filteredHouseholds.map((fam) => (
                <tr key={fam.familyKey} className="hover:bg-white/5 transition-colors">
                  <td className="px-4 py-3 align-top">
                    <p className="font-bold text-white text-xs">{fam.familyLabel}</p>
                    {fam.isSplitAcrossParents && (
                      <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full bg-purple-500/15 border border-purple-500/30 text-[10px] font-bold text-purple-300">
                        <Users size={10} /> Split Across Parents
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div className="flex flex-wrap gap-1">
                      {fam.students.length > 0 ? (
                        fam.students.map((st) => (
                          <span
                            key={st}
                            className="px-2 py-0.5 rounded bg-zinc-900 border border-white/10 text-[11px] text-zinc-300"
                          >
                            {st}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-zinc-500 italic">Unlinked</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top">
                    {fam.volunteers.length === 0 ? (
                      <span className="text-xs text-amber-400/80 italic">
                        No parent volunteer registered yet
                      </span>
                    ) : (
                      <div className="space-y-1.5">
                        {fam.volunteers.map((v) => (
                          <div
                            key={v.id}
                            className="flex flex-wrap items-center gap-2 text-xs"
                          >
                            <span className="font-bold text-zinc-200 flex items-center gap-1">
                              {v.name}
                              {v.isChair && <Crown size={12} className="text-amber-400" />}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                v.preShow
                                  ? "bg-blue-500/15 text-blue-300 border border-blue-500/30"
                                  : "bg-zinc-900 text-zinc-500 border border-white/5"
                              }`}
                            >
                              Pre: {v.preShow || "Unassigned"}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                v.showWeek
                                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                                  : "bg-zinc-900 text-zinc-500 border border-white/5"
                              }`}
                            >
                              Show: {v.showWeek || "Unassigned"}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 align-top text-right">
                    {fam.status === "fulfilled" ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-black uppercase">
                        <CheckCircle2 size={12} /> Fulfilled
                      </span>
                    ) : fam.status === "partial" ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-300 text-[10px] font-black uppercase">
                        <Clock size={12} /> Partial
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-black uppercase">
                        <AlertCircle size={12} /> Missing
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {filteredHouseholds.length === 0 && (
                <tr>
                  <td colSpan={4} className="p-8 text-center text-zinc-500 text-xs italic">
                    No households match this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
