"use client";

import React from "react";
import { ArrowRightLeft, Crown, X } from "lucide-react";
import {
  hasChairInterestIn,
  type CommitteePhase,
  type CommitteeVolunteer,
  type findSwapSuggestions,
} from "@/app/lib/committee-matcher";
import { ChoiceBadge, ClearanceBadge, PreferenceBadge } from "./CommitteeBadges";
import { COMMITTEES, getVolunteerPrefs } from "./constants";

type SwapSuggestion = ReturnType<typeof findSwapSuggestions>[number];

interface CommitteeAssignmentDrawerProps {
  selectedCommittee: string;
  groupBy: CommitteePhase;
  target: number;
  currentTeam: CommitteeVolunteer[];
  assignments: Record<number, string>;
  otherPhaseAssignments: Record<number, string>;
  chairs: Record<number, boolean>;
  swapSuggestions: SwapSuggestion[];
  onClose: () => void;
  onOpenEdit: (volunteer: CommitteeVolunteer) => void;
  onAssignChange: (volunteerId: number, committee: string, clearChair: boolean) => void;
  onToggleChair: (volunteerId: number) => void;
  onMoveCandidate: (volunteerId: number, committee: string) => void;
}

export function CommitteeAssignmentDrawer({
  selectedCommittee,
  groupBy,
  target,
  currentTeam,
  assignments,
  otherPhaseAssignments,
  chairs,
  swapSuggestions,
  onClose,
  onOpenEdit,
  onAssignChange,
  onToggleChair,
  onMoveCandidate,
}: CommitteeAssignmentDrawerProps) {
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="absolute inset-0 bg-black/80 backdrop-blur-sm"
        onClick={onClose}
      />
      <aside className="relative w-full max-w-3xl bg-zinc-900 border-l border-white/10 shadow-2xl flex flex-col animate-in slide-in-from-right duration-300">
        <div className="p-6 border-b border-white/10 flex justify-between items-start bg-zinc-950">
          <div>
            <h2 className="text-3xl font-black uppercase italic tracking-tighter text-white">
              {selectedCommittee}
            </h2>
            <p className="text-zinc-500 text-xs font-bold uppercase tracking-widest mt-1">
              {groupBy} • {currentTeam.length}
              {selectedCommittee !== "Unassigned"
                ? ` / ${target} Target`
                : " Unassigned"}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-white/10 rounded-full"
          >
            <X />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-6">
          {/* Current Team */}
          <div className="bg-zinc-950 border border-white/5 rounded-xl divide-y divide-white/5">
            {currentTeam.map((p) => {
              const prefs = getVolunteerPrefs(p, groupBy);
              const isChair = chairs[p.id];
              const otherAssigned = otherPhaseAssignments[p.id];

              return (
                <div
                  key={p.id}
                  className={`p-3 hover:bg-white/5 transition-colors group flex justify-between items-center gap-3 ${
                    isChair ? "bg-amber-500/10" : ""
                  }`}
                >
                  <div
                    className="cursor-pointer hover:underline min-w-0"
                    onClick={() => onOpenEdit(p)}
                  >
                    <div className="text-sm font-bold flex items-center gap-2 text-zinc-200">
                      <ChoiceBadge assigned={selectedCommittee} prefs={prefs} />
                      <span className="truncate">{p.name}</span>
                      {isChair && (
                        <Crown
                          size={14}
                          className="text-amber-400 shrink-0 drop-shadow-[0_0_5px_rgba(251,191,36,0.5)]"
                        />
                      )}
                      {hasChairInterestIn(p, selectedCommittee) && !isChair && (
                        <span
                          title="Expressed Chair Interest"
                          className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[9px] font-black uppercase"
                        >
                          Chair Interest
                        </span>
                      )}
                      <ClearanceBadge backgroundCheckDate={p.backgroundCheckDate} />
                    </div>
                    <div className="text-[10px] text-zinc-500 flex items-center gap-2 mt-0.5">
                      {p.studentName && <span>Parent of {p.studentName}</span>}
                      {otherAssigned && (
                        <span className="text-cyan-400/80">
                          • {groupBy === "Pre-Show" ? "Show Week" : "Pre-Show"}: {otherAssigned}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="hidden sm:flex gap-1.5">
                      <PreferenceBadge rank="1" value={prefs.first} current={selectedCommittee} />
                      <PreferenceBadge
                        rank="2"
                        value={prefs.second}
                        current={selectedCommittee}
                      />
                    </div>
                    <select
                      className={`bg-zinc-900 border rounded px-2 py-1 text-[10px] outline-none cursor-pointer ${
                        isChair
                          ? "border-amber-500 text-amber-400"
                          : "border-zinc-800 text-zinc-400 focus:text-white"
                      }`}
                      value={assignments[p.id] || "Unassigned"}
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

                    {selectedCommittee !== "Show Chair" &&
                      selectedCommittee !== "Unassigned" && (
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
                </div>
              );
            })}
            {currentTeam.length === 0 && (
              <div className="p-8 text-center text-zinc-600 text-sm italic">
                No volunteers assigned to {selectedCommittee} yet.
              </div>
            )}
          </div>

          {/* Smart Swap Candidates */}
          {selectedCommittee !== "Unassigned" && swapSuggestions.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-[11px] font-black uppercase tracking-widest text-blue-400 flex items-center gap-2">
                <ArrowRightLeft size={13} /> Best-Fit Candidates to Pull In
              </h3>
              <div className="bg-zinc-950 border border-blue-500/20 rounded-xl divide-y divide-white/5">
                {swapSuggestions.map((cand) => (
                  <div
                    key={cand.volunteer.id}
                    className="p-3 flex items-center justify-between gap-3 hover:bg-white/5"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white flex items-center gap-2">
                        <span className="truncate">{cand.volunteer.name}</span>
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[9px] font-black uppercase">
                          {cand.choiceRank === "flexible"
                            ? "Flexible"
                            : `#${cand.choiceRank} Choice`}
                        </span>
                        {cand.chairInterestMatch && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[9px] font-black uppercase">
                            Chair Fit
                          </span>
                        )}
                        {cand.continuityMatch && (
                          <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 text-[9px] font-black uppercase">
                            Continuity
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-zinc-500 mt-0.5">
                        Currently:{" "}
                        <span
                          className={
                            cand.fromOverstaffed ? "text-amber-400 font-bold" : "text-zinc-300"
                          }
                        >
                          {cand.currentCommittee}
                        </span>
                        {cand.fromOverstaffed && cand.currentCommittee !== "Unassigned"
                          ? " (over target)"
                          : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onMoveCandidate(cand.volunteer.id, selectedCommittee)}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-black uppercase shrink-0"
                    >
                      Move Here
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
