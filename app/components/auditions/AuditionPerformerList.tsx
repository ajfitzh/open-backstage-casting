"use client";

import React, { useRef, useState } from "react";
import {
  User,
  Clock,
  CheckCircle2,
  Film,
  Music,
  Video,
  Sparkles,
  Users,
  PlayCircle,
  AlertCircle,
} from "lucide-react";
import type { AuditionDeckPerformer } from "@/app/lib/db/audition-panel-repo";
import type { VideoKind } from "@/app/lib/audition-workflow-helpers";

export interface AuditionPerformerListProps {
  grouped: Record<string, AuditionDeckPerformer[]>;
  totalVisibleCount: number;
  selectedPersonId: number | null;
  getMyBallot: (person: AuditionDeckPerformer) => unknown;
  onOpenPersonForScoring: (person: AuditionDeckPerformer) => void;
  onToggleCallback: (person: AuditionDeckPerformer) => void;
  onInspectActor: (id: number) => void;
  onRecordVideo: (info: { auditionId: number; name: string; kind: VideoKind }) => void;
}

export function AuditionPerformerList({
  grouped,
  totalVisibleCount,
  selectedPersonId,
  getMyBallot,
  onOpenPersonForScoring,
  onToggleCallback,
  onInspectActor,
  onRecordVideo,
}: AuditionPerformerListProps) {
  if (totalVisibleCount === 0) {
    return (
      <div className="text-center py-20 text-zinc-500 space-y-2">
        <Users size={36} className="mx-auto opacity-30" />
        <p className="text-sm font-bold text-zinc-300">No matching auditionees</p>
        <p className="text-xs text-zinc-500">
          Try clearing your search or slot/status filters.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {Object.entries(grouped).map(([slotLabel, groupPeople]) => (
        <div key={slotLabel} className="space-y-2">
          <div className="sticky top-0 z-10 bg-black/90 backdrop-blur py-1.5 flex items-center justify-between border-b border-white/5">
            <h3 className="text-[11px] font-black uppercase tracking-widest text-blue-400 flex items-center gap-1.5">
              <Clock size={12} /> {slotLabel}
            </h3>
            <span className="text-[10px] font-bold text-zinc-500">
              {groupPeople.length} {groupPeople.length === 1 ? "Actor" : "Actors"}
            </span>
          </div>

          {groupPeople.map((person) => {
            const myBallot = getMyBallot(person);
            const consensus = person.auditionConsensus;
            const isSelected = selectedPersonId === person.id;
            const hasAnyVideo = Boolean(
              person.auditionVideoUrl || person.danceVideoUrl || person.callbackVideoUrl
            );

            return (
              <div key={person.id} className="flex items-stretch gap-1.5 md:gap-2">
                <button
                  type="button"
                  onClick={() => onOpenPersonForScoring(person)}
                  className={`flex-1 flex items-center gap-3 p-2.5 md:p-3 rounded-xl transition-all border min-w-0 text-left ${
                    isSelected
                      ? "bg-zinc-800/90 border-blue-500 ring-1 ring-blue-500"
                      : "bg-zinc-900/80 border-white/5 hover:bg-zinc-800/70"
                  }`}
                >
                  {/* Avatar */}
                  <div className="relative shrink-0">
                    {person.avatar ? (
                      <img
                        src={person.avatar}
                        alt={person.name}
                        className="w-11 h-11 md:w-12 md:h-12 rounded-xl object-cover object-top border border-white/10"
                      />
                    ) : (
                      <div className="w-11 h-11 md:w-12 md:h-12 rounded-xl bg-zinc-800 flex items-center justify-center">
                        <User size={18} className="text-zinc-500" />
                      </div>
                    )}
                    <span
                      title={person.isCheckedIn ? "Checked In" : "Not Checked In"}
                      className={`absolute -bottom-1 -left-1 w-3 h-3 rounded-full border-2 border-zinc-900 ${
                        person.isCheckedIn ? "bg-emerald-500" : "bg-amber-500"
                      }`}
                    />
                    {Boolean(myBallot) && (
                      <div
                        title="Scored by you"
                        className="absolute -top-1 -right-1 bg-black rounded-full"
                      >
                        <CheckCircle2 size={14} className="text-emerald-400" />
                      </div>
                    )}
                  </div>

                  {/* Core Info */}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {person.auditionNumber && (
                        <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-[10px] font-black text-zinc-300">
                          #{person.auditionNumber}
                        </span>
                      )}
                      <span className="font-bold text-sm text-white truncate">
                        {person.name}
                      </span>
                      {person.isCalledBack && (
                        <span className="px-1.5 py-0.5 rounded-full bg-purple-500/20 border border-purple-500/40 text-purple-300 text-[9px] font-black uppercase">
                          Callback
                        </span>
                      )}
                      {hasAnyVideo && (
                        <Film size={12} className="text-blue-400 shrink-0" />
                      )}
                      {person.backingTrack && (
                        <Music size={12} className="text-purple-400 shrink-0" />
                      )}
                      {person.conflictsList.length > 0 && (
                        <span
                          title={`${person.conflictsList.length} schedule conflict(s)`}
                          className="text-amber-400"
                        >
                          <AlertCircle size={12} />
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-[10px] text-zinc-400 flex-wrap">
                      <span>Age {person.age}</span>
                      {person.height && person.height !== "N/A" && (
                        <span>• {person.height}</span>
                      )}
                      {person.vocalRange && <span>• {person.vocalRange}</span>}
                      {person.song && (
                        <span className="truncate max-w-[180px] text-zinc-500">
                          • 🎵 {person.song}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Live 3-6 Judge Consensus Pill */}
                  <div className="hidden sm:flex flex-col items-end gap-1 shrink-0">
                    {consensus.judgeCount > 0 ? (
                      <>
                        <span className="text-xs font-black text-white tabular-nums">
                          {consensus.overallAverage.toFixed(1)}{" "}
                          <span className="text-[10px] font-bold text-zinc-500">
                            ({consensus.judgeCount}j)
                          </span>
                        </span>
                        <div className="flex gap-1 text-[9px] font-black">
                          {consensus.votes.strongYes > 0 && (
                            <span className="px-1 rounded bg-emerald-500/20 text-emerald-300">
                              {consensus.votes.strongYes}★
                            </span>
                          )}
                          {consensus.votes.yes > 0 && (
                            <span className="px-1 rounded bg-blue-500/20 text-blue-300">
                              {consensus.votes.yes}Y
                            </span>
                          )}
                          {consensus.votes.maybe > 0 && (
                            <span className="px-1 rounded bg-amber-500/20 text-amber-300">
                              {consensus.votes.maybe}M
                            </span>
                          )}
                        </div>
                      </>
                    ) : (
                      <span className="text-[10px] font-bold text-zinc-600 uppercase">
                        Unscored
                      </span>
                    )}
                  </div>
                </button>

                {/* Quick Record / Watch Video */}
                <button
                  type="button"
                  onClick={() =>
                    hasAnyVideo
                      ? onInspectActor(person.id)
                      : onRecordVideo({
                          auditionId: person.id,
                          name: person.name,
                          kind: "audition",
                        })
                  }
                  title={hasAnyVideo ? "Watch / Manage Video" : "Record Audition Tape"}
                  className={`hidden sm:flex w-11 rounded-xl border items-center justify-center shrink-0 transition-colors ${
                    hasAnyVideo
                      ? "bg-blue-500/15 border-blue-500/30 text-blue-400 hover:bg-blue-500/25"
                      : "bg-zinc-900 border-white/10 text-zinc-400 hover:text-red-400 hover:border-red-500/30"
                  }`}
                >
                  {hasAnyVideo ? <PlayCircle size={18} /> : <Video size={17} />}
                </button>

                {/* Backing Track Quick Play */}
                {person.backingTrack && (
                  <InlineTrackButton trackUrl={person.backingTrack} />
                )}

                {/* Quick Callback Toggle */}
                <button
                  type="button"
                  onClick={() => onToggleCallback(person)}
                  title={person.isCalledBack ? "Remove from Callbacks" : "Add to Callbacks"}
                  className={`hidden sm:flex w-11 rounded-xl border items-center justify-center shrink-0 transition-colors ${
                    person.isCalledBack
                      ? "bg-purple-600 border-purple-400 text-white"
                      : "bg-zinc-900 border-white/10 text-zinc-400 hover:text-purple-300 hover:border-purple-500/30"
                  }`}
                >
                  <Sparkles size={16} />
                </button>

                {/* Actor Dossier */}
                <button
                  type="button"
                  onClick={() => onInspectActor(person.id)}
                  title="View Full Bio, History &amp; Panel Notes"
                  className="w-11 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-zinc-300 hover:text-white flex items-center justify-center shrink-0 transition-colors"
                >
                  <User size={17} />
                </button>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function InlineTrackButton({ trackUrl }: { trackUrl: string }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);

  const togglePlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      document.querySelectorAll("audio").forEach((a) => a.pause());
      audioRef.current.play().catch(() => {});
    }
  };

  return (
    <div className="shrink-0 flex items-stretch" onClick={(e) => e.stopPropagation()}>
      <audio
        ref={audioRef}
        src={trackUrl}
        crossOrigin="anonymous"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
      />
      <button
        type="button"
        onClick={togglePlay}
        className={`w-10 sm:w-auto sm:px-3 rounded-xl transition-all border flex items-center justify-center gap-1.5 active:scale-95 ${
          isPlaying
            ? "bg-purple-600 border-purple-400 text-white"
            : "bg-purple-500/10 hover:bg-purple-500/20 border-purple-500/30 text-purple-300"
        }`}
        title="Play Backing Track"
      >
        {isPlaying ? (
          <div className="w-3.5 h-3.5 bg-white rounded-sm animate-pulse" />
        ) : (
          <PlayCircle size={17} />
        )}
        <span className="font-black text-[10px] uppercase tracking-wider hidden md:inline">
          {isPlaying ? "Stop" : "Track"}
        </span>
      </button>
    </div>
  );
}
