"use client";

import React from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { isFlexibleChoice } from "@/app/lib/committee-matcher";
import { classifyBackgroundCheckStatus } from "@/app/lib/compliance-helpers";

export function ClearanceBadge({
  backgroundCheckDate,
  compact = false,
}: {
  backgroundCheckDate?: string | null;
  compact?: boolean;
}) {
  const evalResult = classifyBackgroundCheckStatus(backgroundCheckDate);
  const styles =
    evalResult.status === "Valid"
      ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
      : evalResult.status === "Expiring < 30d"
        ? "bg-amber-500/15 border-amber-500/35 text-amber-300"
        : evalResult.status === "Expired"
          ? "bg-red-500/15 border-red-500/35 text-red-300"
          : "bg-zinc-800/80 border-white/10 text-zinc-400";

  const title =
    evalResult.status === "Missing"
      ? "Background check date missing"
      : evalResult.status === "Expired"
        ? `Background check expired ${evalResult.expiresAtIso} (${Math.abs(evalResult.daysRemaining ?? 0)}d ago)`
        : `Background check ${evalResult.status} — expires ${evalResult.expiresAtIso} (${evalResult.daysRemaining}d left)`;

  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 rounded-full border font-black uppercase tracking-wider shrink-0 ${styles} ${
        compact ? "px-1.5 py-0.5 text-[8px]" : "px-2 py-0.5 text-[9px]"
      }`}
    >
      {evalResult.status === "Valid" ? <ShieldCheck size={9} /> : <ShieldAlert size={9} />}
      {evalResult.status === "Valid"
        ? "Cleared"
        : evalResult.status === "Expiring < 30d"
          ? "<30d"
          : evalResult.status}
    </span>
  );
}

export function ChoiceBadge({
  assigned,
  prefs,
}: {
  assigned: string | null;
  prefs: { first: string | null; second: string | null; third: string | null };
}) {
  if (!assigned || assigned === "Unassigned" || assigned === "Show Chair") return null;

  if (assigned === prefs.first)
    return (
      <span
        title="1st Choice"
        className="w-4 h-4 shrink-0 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-[9px] font-black"
      >
        1
      </span>
    );
  if (assigned === prefs.second)
    return (
      <span
        title="2nd Choice"
        className="w-4 h-4 shrink-0 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center text-[9px] font-black"
      >
        2
      </span>
    );
  if (assigned === prefs.third)
    return (
      <span
        title="3rd Choice"
        className="w-4 h-4 shrink-0 rounded-full bg-purple-500/20 text-purple-400 flex items-center justify-center text-[9px] font-black"
      >
        3
      </span>
    );
  if (
    isFlexibleChoice(prefs.first) ||
    isFlexibleChoice(prefs.second) ||
    isFlexibleChoice(prefs.third)
  )
    return (
      <span
        title="Flexible / Anywhere Needed"
        className="w-4 h-4 shrink-0 rounded-full bg-cyan-500/20 text-cyan-300 flex items-center justify-center text-[9px] font-black"
      >
        ★
      </span>
    );

  return (
    <span
      title="Not Requested"
      className="w-4 h-4 shrink-0 rounded-full bg-zinc-800 text-zinc-500 flex items-center justify-center text-[9px] font-black"
    >
      -
    </span>
  );
}

export function PreferenceBadge({
  rank,
  value,
  current,
}: {
  rank: string;
  value: string | null;
  current: string;
}) {
  const isMatch = value === current;
  return (
    <div
      className={`flex items-center gap-1.5 px-2 py-1 rounded border text-[9px] font-bold uppercase ${
        isMatch
          ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/30"
          : "bg-zinc-900 border-zinc-800 text-zinc-600"
      }`}
    >
      <span className="opacity-50">{rank}:</span>
      <span>{value || "-"}</span>
    </div>
  );
}
