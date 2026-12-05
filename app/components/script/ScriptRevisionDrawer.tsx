"use client";

import React, { useState } from "react";
import {
  Check,
  Copy,
  FileDiff,
  Mail,
  Printer,
  Send,
  X,
} from "lucide-react";
import {
  REVISION_COLOR_STYLES,
  SCRIPT_REVISION_COLORS,
  formatCutPagesSummaryText,
  getRevisionColorForVersion,
  type ScriptDiffComputationResult,
  type ScriptRevisionColor,
  type ScriptRevisionSnapshot,
} from "@/app/lib/script-revision-helpers";

interface ScriptRevisionDrawerProps {
  revisions: ScriptRevisionSnapshot[];
  pendingDiff: ScriptDiffComputationResult;
  characterNameMap: Record<string, string>;
  canPersist: boolean;
  onPublishRevision: (payload: {
    versionLabel: string;
    colorCode: ScriptRevisionColor;
    notes: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onNotifyAffectedCast: (
    revisionId: string
  ) => Promise<{ ok: boolean; recipientCount?: number; error?: string }>;
  onSelectRevision: (revisionId: string) => void;
  onClose: () => void;
}

export default function ScriptRevisionDrawer({
  revisions,
  pendingDiff,
  characterNameMap,
  canPersist,
  onPublishRevision,
  onNotifyAffectedCast,
  onSelectRevision,
  onClose,
}: ScriptRevisionDrawerProps) {
  const nextVersionNum =
    revisions.reduce((max, r) => Math.max(max, r.versionNumber), 0) + 1;
  const defaultColor = getRevisionColorForVersion(nextVersionNum + 1);

  const [versionLabel, setVersionLabel] = useState(
    `Rev ${nextVersionNum} — ${defaultColor} Pages`
  );
  const [colorCode, setColorCode] = useState<ScriptRevisionColor>(defaultColor);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pendingDiff.lineDiffs.length === 0) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await onPublishRevision({
        versionLabel: versionLabel.trim() || `Rev ${nextVersionNum} — ${colorCode} Pages`,
        colorCode,
        notes: notes.trim(),
      });
      if (!res.ok) {
        setFeedback({ type: "error", text: res.error || "Failed to publish revision." });
        return;
      }
      setNotes("");
      setFeedback({ type: "success", text: "Script revision snapshot published." });
    } finally {
      setBusy(false);
    }
  };

  const handleCopySummary = async (rev: ScriptRevisionSnapshot) => {
    const text = formatCutPagesSummaryText(rev, characterNameMap);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(rev.id);
      setTimeout(() => setCopiedId(null), 2200);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleNotify = async (rev: ScriptRevisionSnapshot) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await onNotifyAffectedCast(rev.id);
      if (!res.ok) {
        setFeedback({ type: "error", text: res.error || "Failed to notify affected cast." });
        return;
      }
      setFeedback({
        type: "success",
        text: `Cut Pages sent to ${res.recipientCount} verified cast/guardian email(s).`,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Script Revisions and Cut Pages"
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="w-full max-w-xl h-full bg-zinc-900 border-l border-white/15 shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10 bg-zinc-950/70 shrink-0">
          <div className="flex items-center gap-2.5">
            <FileDiff size={17} className="text-sky-400" />
            <div>
              <h2 className="text-sm font-black tracking-tight text-white">
                Script Revisions &amp; Cut Pages
              </h2>
              <p className="text-[11px] text-zinc-400">
                Publish color-coded revision snapshots and notify affected cast members
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close revisions drawer"
            className="p-1.5 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {feedback && (
            <div
              className={`rounded-2xl px-4 py-3 text-xs border ${
                feedback.type === "success"
                  ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-200"
                  : "bg-red-500/15 border-red-400/40 text-red-200"
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* Publish New Revision from Draft Diffs */}
          <form
            onSubmit={handlePublish}
            className="rounded-2xl bg-zinc-950/80 border border-white/10 p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-black uppercase tracking-widest text-sky-300">
                Publish New Revision
              </h3>
              <span className="text-[11px] font-mono text-zinc-400">
                +{pendingDiff.summary.addedCount} / ~{pendingDiff.summary.modifiedCount} / -
                {pendingDiff.summary.cutCount}
              </span>
            </div>

            {pendingDiff.lineDiffs.length === 0 ? (
              <p className="text-xs text-zinc-400">
                Enable <strong>Edit Draft</strong> in the script toolbar and modify lines to create a new revision diff snapshot.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={versionLabel}
                    onChange={(e) => setVersionLabel(e.target.value)}
                    placeholder="Rev 2 — Blue Pages"
                    className="rounded-xl bg-zinc-900 border border-white/15 px-3 py-2 text-xs text-white"
                  />

                  <div className="flex items-center gap-1">
                    {SCRIPT_REVISION_COLORS.map((color) => {
                      const style = REVISION_COLOR_STYLES[color];
                      const active = colorCode === color;
                      return (
                        <button
                          key={color}
                          type="button"
                          onClick={() => {
                            setColorCode(color);
                            setVersionLabel(`Rev ${nextVersionNum} — ${color} Pages`);
                          }}
                          className={`flex-1 py-1.5 rounded-lg border text-[10px] font-black transition-all ${
                            active
                              ? `${style.badgeClass} ring-1 ring-white/50`
                              : "bg-zinc-900 border-white/10 text-zinc-400 hover:text-white"
                          }`}
                        >
                          {color}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Revision notes (e.g. Trimmed Act II transition for pacing)..."
                  className="w-full rounded-xl bg-zinc-900 border border-white/15 px-3 py-2 text-xs text-white"
                />

                {pendingDiff.affectedCharacterIds.length > 0 && (
                  <p className="text-[11px] text-zinc-400">
                    Affected characters (incl. cue speakers):{" "}
                    <strong className="text-zinc-200">
                      {pendingDiff.affectedCharacterIds
                        .map((id) => characterNameMap[id] || id)
                        .join(", ")}
                    </strong>
                  </p>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-zinc-950 text-xs font-black uppercase tracking-wider disabled:opacity-40"
                >
                  <Send size={13} />
                  {busy ? "Publishing..." : `Publish ${colorCode} Revision`}
                </button>
              </>
            )}
          </form>

          {/* Published Revision History */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black uppercase tracking-widest text-zinc-300">
                Published Revisions ({revisions.length})
              </h3>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] font-bold text-zinc-200"
              >
                <Printer size={12} />
                Print Revision Pages
              </button>
            </div>

            {revisions.length === 0 ? (
              <p className="text-xs text-zinc-500 py-6 text-center rounded-2xl border border-dashed border-white/10">
                No published revisions yet.
              </p>
            ) : (
              revisions.map((rev) => {
                const style = REVISION_COLOR_STYLES[rev.colorCode];
                const cutCount = rev.lineDiffs.filter((d) => d.changeType === "cut").length;
                const modCount = rev.lineDiffs.filter((d) => d.changeType === "modified").length;
                const addCount = rev.lineDiffs.filter((d) => d.changeType === "added").length;

                return (
                  <div
                    key={rev.id}
                    className="rounded-2xl bg-zinc-950/75 border border-white/10 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-lg border text-[10px] font-black uppercase tracking-wider ${style.badgeClass}`}
                          >
                            {rev.colorCode} Pages
                          </span>
                          <span className="text-sm font-black text-white">
                            {rev.versionLabel}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-1">
                          {new Date(rev.createdAt).toLocaleDateString()} • +{addCount} added, ~
                          {modCount} edited, -{cutCount} cut
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          onSelectRevision(rev.id);
                          onClose();
                        }}
                        className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] font-bold text-zinc-200"
                      >
                        Highlight in Script
                      </button>
                    </div>

                    {rev.notes && (
                      <p className="text-xs text-zinc-300 italic">{rev.notes}</p>
                    )}

                    {rev.affectedCharacterIds.length > 0 && (
                      <p className="text-[11px] text-zinc-400">
                        Affected:{" "}
                        <span className="text-zinc-200 font-semibold">
                          {rev.affectedCharacterIds
                            .map((id) => characterNameMap[id] || id)
                            .join(", ")}
                        </span>
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleCopySummary(rev)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[11px] font-bold text-zinc-200"
                      >
                        {copiedId === rev.id ? (
                          <Check size={12} className="text-emerald-400" />
                        ) : (
                          <Copy size={12} />
                        )}
                        {copiedId === rev.id ? "Copied!" : "Copy Cut Summary"}
                      </button>

                      {canPersist && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleNotify(rev)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-[11px] font-black uppercase tracking-wider text-white disabled:opacity-40"
                        >
                          <Mail size={12} />
                          Notify Affected Cast
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
