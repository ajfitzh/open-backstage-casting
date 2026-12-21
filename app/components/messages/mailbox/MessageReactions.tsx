"use client";

import React, { useRef, useState } from "react";
import { SmilePlus } from "lucide-react";
import {
  ALLOWED_REACTION_EMOJIS,
  type ReactionEmoji,
  type ReactionSummary,
} from "@/app/lib/message-reactions";

interface MessageReactionsProps {
  tenant: string;
  messageId: number;
  initialReactions?: ReactionSummary[];
  children: React.ReactNode;
}

const HOLD_DURATION_MS = 400;

export function MessageReactions({
  tenant,
  messageId,
  initialReactions = [],
  children,
}: MessageReactionsProps) {
  const [reactions, setReactions] = useState<ReactionSummary[]>(initialReactions);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearHoldTimer = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== "touch") return;
    clearHoldTimer();
    holdTimerRef.current = setTimeout(() => {
      setPickerOpen(true);
    }, HOLD_DURATION_MS);
  };

  const handleToggle = async (emoji: ReactionEmoji) => {
    if (busy) return;
    setBusy(true);
    setPickerOpen(false);
    try {
      const res = await fetch(`/api/v1/mailbox/messages/${messageId}/react`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenant, emoji }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          ok?: boolean;
          reactions?: ReactionSummary[];
        };
        if (Array.isArray(data.reactions)) {
          setReactions(data.reactions);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="relative group/msg min-w-0"
      onPointerDown={handlePointerDown}
      onPointerUp={clearHoldTimer}
      onPointerLeave={clearHoldTimer}
      onPointerCancel={clearHoldTimer}
    >
      {children}

      {/* Compact reaction picker */}
      {pickerOpen && (
        <div
          role="toolbar"
          aria-label="Add reaction"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.preventDefault()}
          className="mt-2 inline-flex items-center gap-1 rounded-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/15 shadow-lg px-2 py-1"
        >
          {ALLOWED_REACTION_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleToggle(emoji)}
              disabled={busy}
              className="w-10 h-10 rounded-full hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center justify-center text-base transition-transform active:scale-90 touch-manipulation cursor-pointer"
              aria-label={`React with ${emoji}`}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      {/* Grouped reaction pills + subtle desktop trigger */}
      <div className="mt-2 flex flex-wrap items-center gap-1.5 min-w-0">
        {reactions.map((r) => (
          <button
            key={r.emoji}
            type="button"
            onClick={() => handleToggle(r.emoji)}
            disabled={busy}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border transition-colors ${
              r.reactedByMe
                ? "bg-blue-500/15 border-blue-500/40 text-blue-700 dark:text-blue-300"
                : "bg-white dark:bg-zinc-900 border-slate-200 dark:border-white/10 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
            }`}
          >
            <span>{r.emoji}</span>
            <span>{r.count}</span>
          </button>
        ))}

        <button
          type="button"
          onClick={() => setPickerOpen((prev) => !prev)}
          aria-label="Add reaction"
          className="inline-flex items-center justify-center w-6 h-6 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:text-zinc-500 dark:hover:text-zinc-200 dark:hover:bg-zinc-800 opacity-100 sm:opacity-0 sm:group-hover/msg:opacity-100 transition-opacity"
        >
          <SmilePlus size={14} />
        </button>
      </div>
    </div>
  );
}
