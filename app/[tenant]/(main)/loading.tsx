import React from "react";

export default function WorkspaceLoading() {
  return (
    <div
      role="status"
      className="min-h-full bg-zinc-950 p-4 sm:p-6 space-y-6 animate-pulse"
      aria-busy="true"
      aria-label="Loading workspace"
    >
      {/* Header skeleton */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-6 w-48 rounded-lg bg-zinc-900 border border-zinc-800/80" />
          <div className="h-3.5 w-72 max-w-[80vw] rounded-md bg-zinc-900/70" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-9 w-24 rounded-xl bg-zinc-900 border border-zinc-800/80" />
          <div className="h-9 w-28 rounded-xl bg-zinc-900 border border-zinc-800/80" />
        </div>
      </div>

      {/* Summary cards skeleton */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-28 rounded-2xl bg-zinc-900/70 border border-zinc-800/80 p-4 flex flex-col justify-between"
          >
            <div className="h-3 w-24 rounded bg-zinc-800" />
            <div className="h-7 w-32 rounded-lg bg-zinc-800/80" />
            <div className="h-3 w-40 rounded bg-zinc-800/50" />
          </div>
        ))}
      </div>

      {/* Main panel skeleton */}
      <div className="rounded-2xl bg-zinc-900/60 border border-zinc-800/80 p-5 space-y-3">
        <div className="h-4 w-36 rounded bg-zinc-800" />
        <div className="h-12 w-full rounded-xl bg-zinc-900 border border-zinc-800/60" />
        <div className="h-12 w-full rounded-xl bg-zinc-900 border border-zinc-800/60" />
        <div className="h-12 w-5/6 rounded-xl bg-zinc-900 border border-zinc-800/60" />
      </div>
    </div>
  );
}
