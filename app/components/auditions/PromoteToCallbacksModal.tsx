"use client";

import React from "react";
import { X } from "lucide-react";
import type { AuditionDeckPerformer } from "@/app/lib/db/audition-panel-repo";

export interface PromoteToCallbacksModalProps {
  isOpen: boolean;
  onClose: () => void;
  promoteSearch: string;
  onPromoteSearchChange: (search: string) => void;
  promotableCandidates: AuditionDeckPerformer[];
  onCallBackPerformer: (performer: AuditionDeckPerformer) => void;
}

export function PromoteToCallbacksModal({
  isOpen,
  onClose,
  promoteSearch,
  onPromoteSearchChange,
  promotableCandidates,
  onCallBackPerformer,
}: PromoteToCallbacksModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[240] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[85dvh] bg-zinc-950 border border-white/10 rounded-2xl overflow-hidden flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-white/10 bg-zinc-900/60 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-black uppercase text-white">
              Add Performers to Callbacks
            </h3>
            <p className="text-[11px] text-zinc-400">
              Sorted by panel callback votes &amp; overall audition average
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>
        <div className="p-3 border-b border-white/5">
          <input
            value={promoteSearch}
            onChange={(e) => onPromoteSearchChange(e.target.value)}
            placeholder="Search remaining auditionees..."
            className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-purple-500"
          />
        </div>
        <div className="flex-1 overflow-y-auto p-3 space-y-2 custom-scrollbar">
          {promotableCandidates.length === 0 ? (
            <p className="text-center text-xs text-zinc-500 py-8">
              All matching auditionees are already in Callbacks.
            </p>
          ) : (
            promotableCandidates.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-zinc-900/70 border border-white/5"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={p.avatar || ""}
                    alt={p.name}
                    className="w-9 h-9 rounded-lg object-cover object-top shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">
                      {p.auditionNumber ? `#${p.auditionNumber} ` : ""}
                      {p.name}
                    </p>
                    <p className="text-[10px] text-zinc-400">
                      Avg {p.auditionConsensus.overallAverage.toFixed(1)} ·{" "}
                      {p.auditionConsensus.votes.strongYes}★ {p.auditionConsensus.votes.yes}Y{" "}
                      {p.auditionConsensus.votes.maybe}M
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onCallBackPerformer(p)}
                  className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[10px] font-black uppercase shrink-0"
                >
                  Call Back
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
