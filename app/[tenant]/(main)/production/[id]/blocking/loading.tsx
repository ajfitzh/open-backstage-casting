import React from "react";

export default function BlockingBoardLoading() {
  return (
    <div
      className="min-h-[calc(100vh-4rem)] max-w-[100vw] overflow-x-hidden bg-zinc-950 p-3 sm:p-4 space-y-3 animate-pulse"
      aria-busy="true"
      aria-label="Loading blocking board"
    >
      {/* Top toolbar skeleton */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-zinc-900/80 border border-zinc-800 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <div className="h-8 w-44 rounded-lg bg-zinc-800" />
          <div className="h-8 w-24 rounded-lg bg-zinc-800/70" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-8 w-20 rounded-lg bg-zinc-800/70" />
          <div className="h-8 w-24 rounded-lg bg-zinc-800" />
        </div>
      </div>

      {/* Mobile Stage | Script segmented control skeleton */}
      <div className="lg:hidden grid grid-cols-2 gap-1.5 rounded-xl bg-zinc-900 border border-zinc-800 p-1">
        <div className="h-9 rounded-lg bg-zinc-800" />
        <div className="h-9 rounded-lg bg-zinc-900/60" />
      </div>

      {/* Split view skeleton (Script | Stage | Cast) */}
      <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr_280px] gap-3">
        {/* Script sidebar skeleton (desktop) */}
        <div className="hidden lg:flex flex-col gap-2 rounded-2xl bg-zinc-900/60 border border-zinc-800 p-3 h-[68vh]">
          <div className="h-5 w-28 rounded bg-zinc-800 mb-1" />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="h-14 rounded-xl bg-zinc-900 border border-zinc-800/70"
            />
          ))}
        </div>

        {/* Proscenium stage canvas + cue scrubber skeleton */}
        <div className="space-y-3">
          <div className="aspect-[16/10] w-full rounded-2xl bg-zinc-900/80 border border-zinc-800" />
          <div className="rounded-xl bg-zinc-900/80 border border-zinc-800 p-3 space-y-2">
            <div className="h-4 w-2/3 rounded bg-zinc-800" />
            <div className="flex items-center gap-2 overflow-hidden">
              <div className="h-7 w-28 rounded-full bg-zinc-800 shrink-0" />
              <div className="h-7 w-32 rounded-full bg-zinc-800/70 shrink-0" />
              <div className="h-7 w-28 rounded-full bg-zinc-800/70 shrink-0" />
            </div>
          </div>
        </div>

        {/* Cast / notes sidebar skeleton (desktop) */}
        <div className="hidden lg:flex flex-col gap-2 rounded-2xl bg-zinc-900/60 border border-zinc-800 p-3 h-[68vh]">
          <div className="h-5 w-32 rounded bg-zinc-800 mb-1" />
          {[0, 1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-10 rounded-xl bg-zinc-900 border border-zinc-800/70"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
