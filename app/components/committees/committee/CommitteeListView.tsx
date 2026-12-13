"use client";

import React from "react";
import { Crown, Star } from "lucide-react";
import type { CommitteePhase, CommitteeVolunteer } from "@/app/lib/committee-matcher";
import { ChoiceBadge, ClearanceBadge } from "./CommitteeBadges";
import { COMMITTEES, getVolunteerPrefs } from "./constants";

interface CommitteeListViewProps {
  groupBy: CommitteePhase;
  sortedListData: CommitteeVolunteer[];
  assignments: Record<number, string>;
  otherPhaseAssignments: Record<number, string>;
  chairs: Record<number, boolean>;
  onOpenEdit: (volunteer: CommitteeVolunteer) => void;
  onAssignChange: (volunteerId: number, committee: string, clearChair: boolean) => void;
  onToggleChair: (volunteerId: number) => void;
}

export function CommitteeListView({
  groupBy,
  sortedListData,
  assignments,
  otherPhaseAssignments,
  chairs,
  onOpenEdit,
  onAssignChange,
  onToggleChair,
}: CommitteeListViewProps) {
  return (
    <div className="pb-24 animate-in fade-in duration-300">
      <div className="bg-zinc-900/40 border border-white/10 rounded-2xl overflow-hidden shadow-2xl">
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left border-collapse table-fixed">
            <thead className="bg-zinc-950 border-b border-white/10 text-zinc-500 text-[10px] uppercase tracking-widest">
              <tr>
                <th className="px-3 py-2 font-black w-1/5">Volunteer</th>
                <th className="px-3 py-2 font-black w-1/6">Student</th>
                <th className="px-3 py-2 font-black w-28">1st Choice</th>
                <th className="px-3 py-2 font-black w-28">2nd Choice</th>
                <th className="px-3 py-2 font-black w-28">3rd Choice</th>
                <th className="px-3 py-2 font-black w-28">
                  {groupBy === "Pre-Show" ? "Show Week" : "Pre-Show"}
                </th>
                <th className="px-3 py-2 font-black w-48">Assignment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-sm">
              {sortedListData.map((p) => {
                const prefs = getVolunteerPrefs(p, groupBy);
                const currentAssigned = assignments[p.id] || "Unassigned";
                const otherAssigned = otherPhaseAssignments[p.id] || null;
                const isUnassigned = currentAssigned === "Unassigned";
                const isChair = chairs[p.id];

                return (
                  <tr
                    key={p.id}
                    className={`hover:bg-white/5 transition-colors ${
                      isUnassigned ? "bg-amber-900/5" : isChair ? "bg-amber-500/10" : ""
                    }`}
                  >
                    <td
                      className="px-3 py-2 font-bold text-xs leading-tight cursor-pointer hover:underline"
                      onClick={() => onOpenEdit(p)}
                    >
                      <div className="flex items-center gap-2 text-zinc-200">
                        <ChoiceBadge assigned={currentAssigned} prefs={prefs} />
                        <span className="truncate">{p.name}</span>
                        {isChair && (
                          <Crown
                            size={14}
                            className="text-amber-400 shrink-0 drop-shadow-[0_0_5px_rgba(251,191,36,0.5)]"
                          />
                        )}
                        {p.chairInterest && p.chairInterest.length > 0 && !isChair && (
                          <span title={`Chair interest: ${p.chairInterest.join(", ")}`}>
                            <Star size={11} className="text-amber-400 shrink-0" />
                          </span>
                        )}
                        <ClearanceBadge backgroundCheckDate={p.backgroundCheckDate} compact />
                      </div>
                    </td>
                    <td className="px-3 py-2 text-zinc-400 text-[10px] leading-tight pr-4 truncate">
                      {p.studentName || "-"}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-xs text-zinc-500 truncate">
                      {prefs.first || "-"}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-xs text-zinc-500 truncate">
                      {prefs.second || "-"}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-xs text-zinc-500 truncate">
                      {prefs.third || "-"}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-[11px]">
                      {otherAssigned ? (
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            otherAssigned === currentAssigned
                              ? "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30"
                              : "bg-zinc-900 text-zinc-400 border border-white/5"
                          }`}
                        >
                          {otherAssigned}
                        </span>
                      ) : (
                        <span className="text-zinc-600">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <select
                          className={`w-full bg-zinc-950 border rounded px-2 py-1.5 text-xs font-bold outline-none transition-colors shadow-sm cursor-pointer ${
                            isUnassigned
                              ? "border-amber-500/50 text-amber-500 focus:border-amber-400 focus:ring-1 focus:ring-amber-400"
                              : isChair
                                ? "border-amber-500 text-amber-400"
                                : "border-zinc-700 text-zinc-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                          }`}
                          value={currentAssigned}
                          onChange={(e) =>
                            onAssignChange(p.id, e.target.value, Boolean(isChair))
                          }
                        >
                          {COMMITTEES[groupBy].map((c: string) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                          <option value="Unassigned">Unassigned</option>
                        </select>

                        {!isUnassigned && currentAssigned !== "Show Chair" && (
                          <button
                            onClick={() => onToggleChair(p.id)}
                            className={`p-1.5 rounded transition-all flex-shrink-0 ${
                              isChair
                                ? "bg-amber-500 text-white shadow-[0_0_10px_rgba(251,191,36,0.3)]"
                                : "bg-zinc-800 text-zinc-500 hover:text-amber-400 hover:bg-zinc-700"
                            }`}
                            title={isChair ? "Remove as Chair" : "Make Chair"}
                          >
                            <Crown size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
