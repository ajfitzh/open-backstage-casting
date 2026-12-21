"use client";

import React, { useEffect, useRef, useState } from "react";
import { CalendarPlus, Check, Copy, Download, X } from "lucide-react";
import { toast } from "@/app/components/ToastProvider";
import { getSemanticButtonClass } from "@/app/lib/parent-theme";
import {
  buildWebcalUrl,
  CALENDAR_COPY_INSTRUCTIONS,
} from "@/app/lib/parent-qa-helpers";

interface CalendarSubscribeMenuProps {
  calendarFeedPath: string;
  label?: string;
  triggerClassName?: string;
}

export default function CalendarSubscribeMenu({
  calendarFeedPath,
  label = "Add to Cal",
  triggerClassName,
}: CalendarSubscribeMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const webcalHref =
    typeof window !== "undefined"
      ? buildWebcalUrl(window.location.origin, calendarFeedPath)
      : calendarFeedPath;

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const handleCopyCalendarLink = async () => {
    const fullUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}${calendarFeedPath}`
        : calendarFeedPath;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      toast.success(CALENDAR_COPY_INSTRUCTIONS);
    } catch {
      toast.info(CALENDAR_COPY_INSTRUCTIONS);
      setCopied(true);
    }
  };

  if (!calendarFeedPath) return null;

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className={
          triggerClassName ||
          getSemanticButtonClass(
            "secondary",
            "inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-colors"
          )
        }
        title="Subscribe to or download rehearsal calendar (.ics)"
      >
        <CalendarPlus size={13} className="text-blue-600 dark:text-blue-400" />
        {label}
      </button>

      {isOpen && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setIsOpen(false)}
            className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px] sm:hidden"
          />
          <div
            role="dialog"
            aria-label="Rehearsal calendar subscription options"
            className="fixed inset-x-4 bottom-4 sm:inset-auto sm:bottom-auto sm:absolute sm:right-0 sm:mt-2 sm:w-80 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/15 shadow-2xl p-4 z-50 space-y-3 text-left animate-in fade-in zoom-in-95 duration-150"
          >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
                Rehearsal Calendar
              </p>
              <p className="text-[11px] font-medium text-slate-600 dark:text-zinc-400 mt-0.5">
                Subscribe so schedule updates sync automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close calendar menu"
              className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-800 transition-colors"
            >
              <X size={14} />
            </button>
          </div>

          <div className="space-y-2">
            <a
              href={webcalHref}
              onClick={() => setIsOpen(false)}
              className={getSemanticButtonClass(
                "primary",
                "w-full py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors"
              )}
            >
              <CalendarPlus size={14} /> Add to Calendar
            </a>

            <div className="grid grid-cols-2 gap-2">
              <a
                href={calendarFeedPath}
                download
                onClick={() => setIsOpen(false)}
                className={getSemanticButtonClass(
                  "secondary",
                  "py-2 px-2.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
                )}
              >
                <Download size={13} /> Download .ICS
              </a>
              <button
                type="button"
                onClick={handleCopyCalendarLink}
                className={getSemanticButtonClass(
                  "secondary",
                  "py-2 px-2.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
                )}
              >
                {copied ? (
                  <Check size={13} className="text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Copy size={13} />
                )}
                {copied ? "Copied!" : "Copy Link"}
              </button>
            </div>
          </div>

          {copied && (
            <div className="rounded-xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 p-3 text-[11px] font-medium text-blue-950 dark:text-blue-100 leading-relaxed">
              {CALENDAR_COPY_INSTRUCTIONS}
            </div>
          )}
        </div>
        </>
      )}
    </div>
  );
}
