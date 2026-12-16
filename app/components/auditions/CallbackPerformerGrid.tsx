"use client";

import React from "react";
import {
  Sparkles,
  User,
  Video,
  PlayCircle,
  CheckCircle2,
  AlertCircle,
  Tag,
  UserPlus,
} from "lucide-react";
import type { AuditionDeckPerformer } from "@/app/lib/db/audition-panel-repo";
import type { VideoKind } from "@/app/lib/audition-workflow-helpers";

export interface CallbackPerformerGridProps {
  visibleCallbacks: AuditionDeckPerformer[];
  calledBackCount: number;
  selectedPersonId: number | null;
  compareIds: number[];
  judgeEmail: string;
  onOpenPersonForScoring: (person: AuditionDeckPerformer) => void;
  onToggleCompare: (id: number) => void;
  onEditGroupFor: (info: { id: number; name: string; value: string }) => void;
  onRecordVideo: (info: { auditionId: number; name: string; kind: VideoKind }) => void;
  onInspectActor: (id: number) => void;
  onOpenPromoteModal: () => void;
}

export function CallbackPerformerGrid({
  visibleCallbacks,
  calledBackCount,
  selectedPersonId,
  compareIds,
  judgeEmail,
  onOpenPersonForScoring,
  onToggleCompare,
  onEditGroupFor,
  onRecordVideo,
  onInspectActor,
  onOpenPromoteModal,
}: CallbackPerformerGridProps) {
  if (visibleCallbacks.length === 0) {
    return (
      <div className="text-center py-20 max-w-md mx-auto space-y-3">
        <Sparkles size={40} className="mx-auto text-purple-500/40" />
        <h2 className="text-base font-black uppercase text-white">
          {calledBackCount === 0
            ? "No Performers Called Back Yet"
            : "No Matching Callback Performers"}
        </h2>
        <p className="text-xs text-zinc-400">
          {calledBackCount === 0
            ? "Tap 'Add to Callbacks' to pull top-voted performers from the Audition Deck, or toggle the sparkle button on any auditionee."
            : "Try clearing your search or role group filter."}
        </p>
        {calledBackCount === 0 && (
          <button
            type="button"
            onClick={onOpenPromoteModal}
            className="mt-2 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-2"
          >
            <UserPlus size={14} /> Pull Top Performers into Callbacks
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
      {visibleCallbacks.map((person) => {
        const myCb = person.ballots.find(
          (b) => b.round === "callback" && b.judgeEmail.toLowerCase() === judgeEmail
        );
        const isComparing = compareIds.includes(person.id);
        const isSelected = selectedPersonId === person.id;

        return (
          <div
            key={person.id}
            className={`p-3.5 rounded-2xl border transition-all flex flex-col gap-3 ${
              isSelected
                ? "bg-zinc-800/90 border-purple-500 ring-1 ring-purple-500"
                : "bg-zinc-900/75 border-white/10 hover:border-white/20"
            }`}
          >
            <div className="flex items-start gap-3">
              {/* Headshot */}
              <button
                type="button"
                onClick={() => onOpenPersonForScoring(person)}
                className="relative w-14 h-14 rounded-xl overflow-hidden border border-white/10 shrink-0"
              >
                <img
                  src={person.avatar || ""}
                  alt={person.name}
                  className="w-full h-full object-cover object-top"
                />
                {myCb && (
                  <span className="absolute -top-1 -right-1 bg-black rounded-full">
                    <CheckCircle2 size={14} className="text-emerald-400" />
                  </span>
                )}
              </button>

              {/* Name + Scores */}
              <button
                type="button"
                onClick={() => onOpenPersonForScoring(person)}
                className="flex-1 min-w-0 text-left space-y-1"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  {person.auditionNumber && (
                    <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-[10px] font-black text-zinc-300">
                      #{person.auditionNumber}
                    </span>
                  )}
                  <span className="font-black text-sm text-white truncate">
                    {person.name}
                  </span>
                  {person.callbackNotifiedAt && (
                    <span
                      title={`Callback invite sent ${new Date(person.callbackNotifiedAt).toLocaleString()}`}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[9px] font-black uppercase tracking-wider shrink-0"
                    >
                      <CheckCircle2 size={10} /> Notified
                    </span>
                  )}
                  {person.conflictsList.length > 0 && (
                    <AlertCircle size={12} className="text-amber-400 shrink-0" />
                  )}
                </div>
                <div className="flex flex-wrap gap-2 text-[10px] text-zinc-400">
                  <span>Age {person.age}</span>
                  {person.height !== "N/A" && <span>• {person.height}</span>}
                  {person.vocalRange && <span>• {person.vocalRange}</span>}
                </div>
                <div className="flex flex-wrap gap-2 pt-0.5 text-[10px] font-bold items-center">
                  <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                    Initial:{" "}
                    {person.auditionConsensus.overallAverage > 0
                      ? `${person.auditionConsensus.overallAverage.toFixed(1)} (${person.auditionConsensus.judgeCount}j)`
                      : "—"}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300">
                    Callback:{" "}
                    {person.callbackConsensus.overallAverage > 0
                      ? `${person.callbackConsensus.overallAverage.toFixed(1)} (${person.callbackConsensus.judgeCount}j)`
                      : "Not scored"}
                  </span>
                  {((person.callbackConsensus.judgeCount > 0 && person.callbackConsensus.judgeCount < 2) ||
                    (person.callbackConsensus.judgeCount === 0 && person.auditionConsensus.judgeCount === 1)) && (
                    <span
                      title="Preliminary consensus: fewer than 2 panel ballots submitted."
                      className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[9px] font-black uppercase tracking-wider"
                    >
                      Prelim (&lt;2 ballots)
                    </span>
                  )}
                </div>
              </button>

              {/* Compare Checkbox */}
              <button
                type="button"
                onClick={() => onToggleCompare(person.id)}
                className={`px-2 py-1 rounded-lg text-[9px] font-black uppercase border shrink-0 transition-colors ${
                  isComparing
                    ? "bg-blue-600 border-blue-400 text-white"
                    : "bg-zinc-950 border-white/10 text-zinc-400 hover:text-white"
                }`}
              >
                {isComparing ? "Comparing" : "Compare"}
              </button>
            </div>

            {/* Role / Callback Group Row */}
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/5 flex-wrap">
              <button
                type="button"
                onClick={() =>
                  onEditGroupFor({
                    id: person.id,
                    name: person.name,
                    value: person.callbackStatus || "",
                  })
                }
                className="flex items-center gap-1.5 text-[10px] font-bold text-zinc-300 hover:text-purple-300 truncate"
              >
                <Tag size={11} className="text-purple-400 shrink-0" />
                <span className="truncate">
                  {person.callbackStatus || "Assign callback role/group..."}
                </span>
              </button>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onRecordVideo({
                      auditionId: person.id,
                      name: person.name,
                      kind: "callback",
                    })
                  }
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase flex items-center gap-1 border ${
                    person.callbackVideoUrl
                      ? "bg-blue-500/15 border-blue-500/30 text-blue-300"
                      : "bg-zinc-950 border-white/10 text-zinc-400 hover:text-white"
                  }`}
                >
                  {person.callbackVideoUrl ? (
                    <>
                      <PlayCircle size={12} /> Retake
                    </>
                  ) : (
                    <>
                      <Video size={12} /> Record
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onInspectActor(person.id)}
                  className="p-1.5 rounded-lg bg-zinc-950 border border-white/10 text-zinc-400 hover:text-white"
                  title="Open Actor Dossier"
                >
                  <User size={13} />
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
