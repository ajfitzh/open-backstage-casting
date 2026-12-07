"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  FileText,
  Plus,
  Trash2,
  Pencil,
  Check,
  X,
  Music,
  Sparkles,
} from "lucide-react";
import type {
  SceneScriptLineDto,
  ScriptLineType,
} from "@/app/lib/blocking-script";

interface ScriptPanelProps {
  sceneName: string;
  lines: SceneScriptLineDto[];
  activeLineIndex: number;
  canEdit: boolean;
  onSelectLine: (index: number, switchToStage?: boolean) => void;
  onOpenPasteModal: () => void;
  onAddLine: (input: {
    lineType: ScriptLineType;
    characterName: string | null;
    lineText: string;
  }) => Promise<void>;
  onUpdateLine: (
    lineId: number,
    input: {
      lineType: ScriptLineType;
      characterName: string | null;
      lineText: string;
    }
  ) => Promise<void>;
  onDeleteLine: (lineId: number) => Promise<void>;
}

export default function ScriptPanel({
  sceneName,
  lines,
  activeLineIndex,
  canEdit,
  onSelectLine,
  onOpenPasteModal,
  onAddLine,
  onUpdateLine,
  onDeleteLine,
}: ScriptPanelProps) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const activeRowRef = useRef<HTMLDivElement | null>(null);
  const [addingOpen, setAddingOpen] = useState(false);
  const [newLineType, setNewLineType] = useState<ScriptLineType>("dialogue");
  const [newCharacter, setNewCharacter] = useState("");
  const [newLineText, setNewLineText] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [editingLineId, setEditingLineId] = useState<number | null>(null);
  const [editLineType, setEditLineType] = useState<ScriptLineType>("dialogue");
  const [editCharacter, setEditCharacter] = useState("");
  const [editLineText, setEditLineText] = useState("");

  useEffect(() => {
    const container = listRef.current;
    const row = activeRowRef.current;
    if (!container || !row || container.clientHeight === 0) return;
    // Scroll ONLY the internal script list so iOS Safari never steals viewport focus from the 3D stage.
    const rowTop = row.offsetTop;
    const rowBottom = rowTop + row.clientHeight;
    const viewTop = container.scrollTop;
    const viewBottom = viewTop + container.clientHeight;
    if (rowTop < viewTop) {
      container.scrollTo({ top: Math.max(0, rowTop - 12), behavior: "smooth" });
    } else if (rowBottom > viewBottom) {
      container.scrollTo({
        top: Math.max(0, rowBottom - container.clientHeight + 12),
        behavior: "smooth",
      });
    }
  }, [activeLineIndex]);

  const keyframeCount = lines.filter((l) => l.blockingState !== null).length;

  const handleCreateLine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLineText.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onAddLine({
        lineType: newLineType,
        characterName:
          newLineType === "stage_direction"
            ? null
            : newCharacter.trim().toUpperCase() || null,
        lineText: newLineText.trim(),
      });
      setNewLineText("");
      setAddingOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const startEditing = (line: SceneScriptLineDto) => {
    setEditingLineId(line.id);
    setEditLineType(line.lineType);
    setEditCharacter(line.characterName || "");
    setEditLineText(line.lineText);
  };

  const handleSaveEdit = async (lineId: number) => {
    if (!editLineText.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onUpdateLine(lineId, {
        lineType: editLineType,
        characterName:
          editLineType === "stage_direction"
            ? null
            : editCharacter.trim().toUpperCase() || null,
        lineText: editLineText.trim(),
      });
      setEditingLineId(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-zinc-950">
      {/* Script Header */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-zinc-800 bg-zinc-900/70 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-200 truncate">
              Script · {sceneName}
            </h2>
          </div>
          <p className="text-[11px] text-zinc-400 mt-0.5">
            {lines.length} {lines.length === 1 ? "line" : "lines"} ·{" "}
            <span className="text-amber-300 font-medium">
              {keyframeCount} {keyframeCount === 1 ? "stage move" : "stage moves"}
            </span>
          </p>
        </div>

        {canEdit && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setAddingOpen((v) => !v)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition"
              title="Add a single script line"
            >
              <Plus className="w-3 h-3" />
              <span>Line</span>
            </button>
            <button
              type="button"
              onClick={onOpenPasteModal}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 transition"
            >
              <Sparkles className="w-3 h-3" />
              <span>Paste Script</span>
            </button>
          </div>
        )}
      </div>

      {/* Inline Add Line Form */}
      {canEdit && addingOpen && (
        <form
          onSubmit={handleCreateLine}
          className="p-3 border-b border-zinc-800 bg-zinc-900/90 space-y-2 shrink-0"
        >
          <div className="flex items-center gap-2">
            <select
              value={newLineType}
              onChange={(e) => setNewLineType(e.target.value as ScriptLineType)}
              className="bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-xs text-zinc-200 focus:outline-none focus:ring-1 focus:ring-amber-500"
            >
              <option value="dialogue">Dialogue</option>
              <option value="stage_direction">Stage Direction</option>
              <option value="lyric">Lyric</option>
            </select>
            {newLineType !== "stage_direction" && (
              <input
                type="text"
                value={newCharacter}
                onChange={(e) => setNewCharacter(e.target.value)}
                placeholder="CHARACTER (e.g. LIZ)"
                className="flex-1 min-w-0 bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-xs text-white uppercase placeholder:normal-case placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
            )}
          </div>
          <textarea
            value={newLineText}
            onChange={(e) => setNewLineText(e.target.value)}
            rows={2}
            placeholder={
              newLineType === "stage_direction"
                ? "(CHARLIE crosses downstage center)"
                : "Enter line text…"
            }
            className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
          />
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setAddingOpen(false)}
              className="px-2.5 py-1 rounded-lg text-xs text-zinc-400 hover:text-zinc-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !newLineText.trim()}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-bold bg-amber-500 text-zinc-950 hover:bg-amber-400 disabled:opacity-40"
            >
              <Check className="w-3.5 h-3.5" />
              Add Line
            </button>
          </div>
        </form>
      )}

      {/* Script Lines List */}
      <div ref={listRef} className="relative flex-1 overflow-y-auto divide-y divide-zinc-800/60">
        {lines.length === 0 ? (
          <div className="p-6 text-center flex flex-col items-center justify-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-amber-400">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-zinc-200">
                No Script Lines Yet
              </p>
              <p className="text-xs text-zinc-400 mt-1 max-w-[260px]">
                {canEdit
                  ? "Paste this scene's script text or JSON to attach blocking keyframes directly to dialogue cues."
                  : "The director hasn't attached script lines to this scene yet."}
              </p>
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={onOpenPasteModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-zinc-950 transition shadow-sm"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Paste Scene Script
              </button>
            )}
          </div>
        ) : (
          lines.map((line, idx) => {
            const isActive = idx === activeLineIndex;
            const hasMove = line.blockingState !== null;
            const isEditing = editingLineId === line.id;

            if (isEditing && canEdit) {
              return (
                <div
                  key={line.id}
                  className="p-3 bg-zinc-900/95 space-y-2 border-l-2 border-amber-400"
                >
                  <div className="flex items-center gap-2">
                    <select
                      value={editLineType}
                      onChange={(e) =>
                        setEditLineType(e.target.value as ScriptLineType)
                      }
                      className="bg-zinc-950 border border-zinc-700 rounded-md px-2 py-1 text-xs text-zinc-200"
                    >
                      <option value="dialogue">Dialogue</option>
                      <option value="stage_direction">Stage Direction</option>
                      <option value="lyric">Lyric</option>
                    </select>
                    {editLineType !== "stage_direction" && (
                      <input
                        type="text"
                        value={editCharacter}
                        onChange={(e) => setEditCharacter(e.target.value)}
                        placeholder="CHARACTER"
                        className="flex-1 min-w-0 bg-zinc-950 border border-zinc-700 rounded-md px-2 py-1 text-xs text-white uppercase"
                      />
                    )}
                  </div>
                  <textarea
                    value={editLineText}
                    onChange={(e) => setEditLineText(e.target.value)}
                    rows={2}
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-md px-2 py-1.5 text-xs text-white"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingLineId(null)}
                      className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveEdit(line.id)}
                      disabled={submitting || !editLineText.trim()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold bg-amber-500 text-zinc-950"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Save
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={line.id}
                ref={isActive ? activeRowRef : null}
                onClick={() => onSelectLine(idx, true)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectLine(idx, true);
                  }
                }}
                className={`group px-3 py-2.5 cursor-pointer transition border-l-2 ${
                  isActive
                    ? "bg-amber-500/12 border-amber-400"
                    : hasMove
                    ? "bg-zinc-900/40 hover:bg-zinc-900/80 border-amber-500/40"
                    : "hover:bg-zinc-900/60 border-transparent"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                    <span className="text-[10px] font-mono font-bold text-zinc-500 tabular-nums">
                      #{idx + 1}
                    </span>
                    {line.characterName && (
                      <span className="text-[11px] font-extrabold tracking-wide uppercase text-amber-300">
                        {line.characterName}
                      </span>
                    )}
                    {line.lineType === "lyric" && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                        <Music className="w-2.5 h-2.5" /> Lyric
                      </span>
                    )}
                    {hasMove && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectLine(idx, true);
                        }}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30 transition"
                      >
                        <span>Stage Move</span>
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                      </button>
                    )}
                  </div>

                  {canEdit && (
                    <div
                      className="flex items-center gap-0.5 opacity-70 lg:opacity-0 lg:group-hover:opacity-100 transition shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => startEditing(line)}
                        className="p-1 rounded text-zinc-400 hover:text-white hover:bg-zinc-800"
                        title="Edit line"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteLine(line.id)}
                        className="p-1 rounded text-zinc-400 hover:text-red-400 hover:bg-red-500/10"
                        title="Delete line"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>

                <p
                  className={`mt-1 text-xs leading-relaxed break-words ${
                    line.lineType === "stage_direction"
                      ? "italic text-zinc-400"
                      : line.lineType === "lyric"
                      ? "text-indigo-200 font-medium"
                      : isActive
                      ? "text-white font-medium"
                      : "text-zinc-200"
                  }`}
                >
                  {line.lineText}
                </p>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
