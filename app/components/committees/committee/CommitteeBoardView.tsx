"use client";

import React from "react";
import { Crown, Link2, Star } from "lucide-react";
import {
  hasChairInterestIn,
  type CommitteePhase,
  type CommitteeVolunteer,
} from "@/app/lib/committee-matcher";
import { ChoiceBadge, ClearanceBadge } from "./CommitteeBadges";
import { getVolunteerPrefs } from "./constants";

interface CommitteeBoardViewProps {
  groupBy: CommitteePhase;
  groupedData: Record<string, CommitteeVolunteer[]>;
  chairs: Record<number, boolean>;
  otherPhaseAssignments: Record<number, string>;
  getCommitteeTarget: (committeeName: string) => number;
  onSelectCommittee: (committee: string) => void;
  onOpenEdit: (volunteer: CommitteeVolunteer) => void;
}

export function CommitteeBoardView({
  groupBy,
  groupedData,
  chairs,
  otherPhaseAssignments,
  getCommitteeTarget,
  onSelectCommittee,
  onOpenEdit,
}: CommitteeBoardViewProps) {
  return (
    <div className="columns-1 md:columns-2 xl:columns-3 gap-6 space-y-6 print:block print:columns-2 pb-24">
      {Object.keys(groupedData).map((committee) => {
        const team = groupedData[committee];
        const target = getCommitteeTarget(committee);
        const isUnderstaffed = committee !== "Unassigned" && team.length < target;
        const isOverstaffed = committee !== "Unassigned" && team.length > target;

        let statusColor = "text-emerald-500";
        if (isUnderstaffed) statusColor = "text-amber-500";
        if (isOverstaffed) statusColor = "text-blue-400";
        if (committee === "Unassigned") statusColor = "text-emerald-500";

        const chairName = team.find((p) => chairs[p.id])?.name;

        return (
          <div
            key={committee}
            className="break-inside-avoid mb-6 rounded-2xl overflow-hidden border shadow-2xl border-white/10 bg-zinc-900/40 print:border-black print:bg-white print:mb-8"
          >
            <div
              onClick={() => onSelectCommittee(committee)}
              className="p-4 border-b border-white/5 flex justify-between items-center cursor-pointer hover:bg-white/5 transition-colors"
            >
              <div>
                <h3
                  className={`font-black uppercase text-sm tracking-widest ${statusColor} print:text-black`}
                >
                  {committee}
                </h3>
                {chairName && (
                  <p className="text-[9px] text-amber-400 font-bold mt-0.5 flex items-center gap-1 drop-shadow-[0_0_5px_rgba(251,191,36,0.3)]">
                    <Crown size={10} /> {chairName}
                  </p>
                )}
              </div>
              {committee !== "Unassigned" ? (
                <span
                  className={`text-[10px] font-bold px-2 py-1 rounded-md border border-white/10 bg-zinc-950 ${
                    isUnderstaffed
                      ? "text-amber-500"
                      : isOverstaffed
                        ? "text-blue-400"
                        : "text-zinc-400"
                  }`}
                >
                  {team.length} / {target}
                </span>
              ) : (
                <span
                  className={`text-[10px] font-bold px-2 py-1 rounded-md border border-white/10 bg-zinc-950 ${
                    team.length > 0 ? "text-amber-500 border-amber-500/30" : "text-zinc-500"
                  }`}
                >
                  {team.length} Remaining
                </span>
              )}
            </div>

            <div className="p-3 space-y-1">
              {team.length === 0 && (
                <div className="text-xs text-zinc-600 italic py-2 text-center">Empty</div>
              )}
              {team.slice(0, 7).map((p) => {
                const otherAssigned = otherPhaseAssignments[p.id];
                const hasContinuity = Boolean(
                  committee !== "Unassigned" && otherAssigned && otherAssigned === committee
                );
                const wantsChair =
                  committee !== "Unassigned" && hasChairInterestIn(p, committee);
                return (
                  <div
                    key={p.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenEdit(p);
                    }}
                    className="text-xs flex justify-between items-center py-0.5 cursor-pointer transition-colors text-zinc-300 hover:text-white gap-2"
                  >
                    <span className="truncate flex items-center gap-1.5">
                      {p.name}
                      {wantsChair && (
                        <span title="Expressed Chair Interest">
                          <Star size={10} className="text-amber-400 fill-amber-400 shrink-0" />
                        </span>
                      )}
                      {hasContinuity && (
                        <span title="Same committee in both phases">
                          <Link2 size={10} className="text-cyan-400 shrink-0" />
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <ClearanceBadge backgroundCheckDate={p.backgroundCheckDate} compact />
                      <ChoiceBadge assigned={committee} prefs={getVolunteerPrefs(p, groupBy)} />
                    </div>
                  </div>
                );
              })}
              {team.length > 7 && (
                <div className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest pt-2 border-t border-white/5 mt-2">
                  +{team.length - 7} more...
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
