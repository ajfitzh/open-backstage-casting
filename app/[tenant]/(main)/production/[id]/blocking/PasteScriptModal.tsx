"use client";

import React, { useMemo, useRef, useState } from "react";
import { FileText, Sparkles, X, AlertCircle, Check } from "lucide-react";
import { parseScriptText } from "@/app/lib/blocking-script";
import { useDialogA11y } from "@/app/hooks/useDialogA11y";

interface PasteScriptModalProps {
  open: boolean;
  sceneName: string;
  existingLineCount: number;
  importing: boolean;
  onClose: () => void;
  onImport: (rawText: string, mode: "replace" | "append") => Promise<void>;
}

const EXAMPLE_SCRIPT = `(Lights up on Stage Left. LIZ enters carrying a notebook.)
LIZ: Oh hi! I didn't see you standing there.
CHARLIE BROWN: Good grief, I've been waiting since Act One.
(CHARLIE BROWN crosses to Center Stage.)
♪ We're putting on a show tonight!`;

export default function PasteScriptModal({
  open,
  sceneName,
  existingLineCount,
  importing,
  onClose,
  onImport,
}: PasteScriptModalProps) {
  const [rawText, setRawText] = useState("");
  const [mode, setMode] = useState<"replace" | "append">(
    existingLineCount > 0 ? "replace" : "replace"
  );
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useDialogA11y({
    isOpen: open,
    dialogRef,
    onClose,
    initialFocusRef: textareaRef,
    canClose: !importing,
  });

  const preview = useMemo(() => {
    if (!rawText.trim()) {
      return { total: 0, dialogue: 0, directions: 0, lyrics: 0, sample: [] as ReturnType<typeof parseScriptText> };
    }
    const lines = parseScriptText(rawText);
    let dialogue = 0;
    let directions = 0;
    let lyrics = 0;
    for (const l of lines) {
      if (l.lineType === "stage_direction") directions += 1;
      else if (l.lineType === "lyric") lyrics += 1;
      else dialogue += 1;
    }
    return {
      total: lines.length,
      dialogue,
      directions,
      lyrics,
      sample: lines.slice(0, 4),
    };
  }, [rawText]);

  if (!open) return null;

  const handleSubmit = async () => {
    setError(null);
    if (!rawText.trim() || preview.total === 0) {
      setError("Paste at least one dialogue line, stage direction, or JSON script array.");
      return;
    }
    try {
      await onImport(rawText, mode);
      setRawText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to import script.");
    }
  };

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Paste Scene Script"
    >
      <div className="w-full max-w-2xl bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 bg-zinc-950/70">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4 text-amber-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white truncate">
                Paste Script · {sceneName}
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                Supports <code className="text-zinc-300">CHARACTER: Line</code>,{" "}
                <code className="text-zinc-300">CHARACTER\nLine</code>,{" "}
                <code className="text-zinc-300">(stage directions)</code>, or LLM JSON
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={importing}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-3 overflow-y-auto flex-1">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="paste-script-textarea"
              className="text-xs font-semibold text-zinc-300"
            >
              Raw Script Text or JSON
            </label>
            <button
              type="button"
              onClick={() => setRawText(EXAMPLE_SCRIPT)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-300 hover:text-amber-200 transition"
            >
              <Sparkles className="w-3 h-3" />
              Load Example
            </button>
          </div>

          <textarea
            ref={textareaRef}
            id="paste-script-textarea"
            value={rawText}
            onChange={(e) => {
              setRawText(e.target.value);
              if (error) setError(null);
            }}
            rows={9}
            placeholder={EXAMPLE_SCRIPT}
            className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2.5 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-amber-500/60 resize-y"
          />

          {/* Replace vs Append toggle */}
          {existingLineCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-950/80 border border-zinc-800">
              <span className="text-xs text-zinc-400">
                This scene already has{" "}
                <strong className="text-zinc-200">{existingLineCount}</strong> lines:
              </span>
              <div className="inline-flex rounded-lg bg-zinc-900 border border-zinc-800 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setMode("replace")}
                  className={`px-2.5 py-1 rounded-md font-semibold transition ${
                    mode === "replace"
                      ? "bg-amber-500/20 text-amber-300"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Replace All
                </button>
                <button
                  type="button"
                  onClick={() => setMode("append")}
                  className={`px-2.5 py-1 rounded-md font-semibold transition ${
                    mode === "append"
                      ? "bg-blue-500/20 text-blue-300"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Append to End
                </button>
              </div>
            </div>
          )}

          {/* Live parse preview */}
          {preview.total > 0 && (
            <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 p-3 space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1 font-bold text-emerald-400">
                  <Check className="w-3.5 h-3.5" />
                  Detected {preview.total} {preview.total === 1 ? "line" : "lines"}
                </span>
                {preview.dialogue > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300">
                    {preview.dialogue} dialogue
                  </span>
                )}
                {preview.directions > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400 italic">
                    {preview.directions} stage dir
                  </span>
                )}
                {preview.lyrics > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300">
                    {preview.lyrics} lyric
                  </span>
                )}
              </div>
              <div className="space-y-1 border-t border-zinc-800/80 pt-2">
                {preview.sample.map((line, idx) => (
                  <div
                    key={idx}
                    className="flex items-baseline gap-2 text-[11px] text-zinc-300 truncate"
                  >
                    <span className="font-mono text-zinc-500 shrink-0">#{idx + 1}</span>
                    {line.characterName && (
                      <span className="font-bold text-amber-300 shrink-0">
                        {line.characterName}:
                      </span>
                    )}
                    <span
                      className={`truncate ${
                        line.lineType === "stage_direction"
                          ? "italic text-zinc-400"
                          : line.lineType === "lyric"
                          ? "text-indigo-200"
                          : "text-zinc-200"
                      }`}
                    >
                      {line.lineText}
                    </span>
                  </div>
                ))}
                {preview.total > 4 && (
                  <div className="text-[10px] text-zinc-500 pl-6">
                    …and {preview.total - 4} more lines
                  </div>
                )}
              </div>
            </div>
          )}

          {error && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-zinc-800 bg-zinc-950/70">
          <button
            type="button"
            onClick={onClose}
            disabled={importing}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-zinc-300 hover:bg-zinc-800 transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={importing || preview.total === 0}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-400 text-zinc-950 disabled:opacity-40 transition"
          >
            <FileText className="w-3.5 h-3.5" />
            {importing
              ? "Importing…"
              : `Import ${preview.total > 0 ? preview.total : ""} Lines`}
          </button>
        </div>
      </div>
    </div>
  );
}
