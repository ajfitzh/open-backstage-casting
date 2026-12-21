"use client";

import React, { useState } from "react";
import { CheckCircle2, Loader2, RefreshCw, AlertCircle } from "lucide-react";

interface QaReseedButtonProps {
  tenant: string;
}

export default function QaReseedButton({ tenant }: QaReseedButtonProps) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const handleReseed = async () => {
    if (busy) return;
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch("/api/qa/reseed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenant }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        summary?: string;
        seededAt?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setStatus({
          type: "error",
          text: data.error || "Failed to re-seed QA data.",
        });
      } else {
        setStatus({
          type: "success",
          text: data.summary || "QA data re-seeded successfully.",
        });
      }
    } catch {
      setStatus({
        type: "error",
        text: "Network error while re-seeding QA data.",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="space-y-0.5 min-w-0">
        <h3 className="text-xs font-black uppercase tracking-wider text-amber-700 dark:text-amber-300">
          QA Sandbox Maintenance
        </h3>
        <p className="text-xs text-slate-600 dark:text-zinc-400">
          Idempotently refresh QA productions, 3 church campuses × 5 classes, reserved seats, and demo accounts.
        </p>
        {status && (
          <p
            role="status"
            className={`mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold ${
              status.type === "success"
                ? "text-emerald-700 dark:text-emerald-300"
                : "text-red-700 dark:text-red-300"
            }`}
          >
            {status.type === "success" ? (
              <CheckCircle2 size={14} />
            ) : (
              <AlertCircle size={14} />
            )}
            <span>{status.text}</span>
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={handleReseed}
        disabled={busy}
        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider transition-colors shrink-0 cursor-pointer"
      >
        {busy ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
        <span>{busy ? "Re-seeding…" : "Re-seed QA Data"}</span>
      </button>
    </div>
  );
}
