"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  FileText,
  Sparkles,
} from "lucide-react";
import type {
  ScriptViewMode,
  ShowScriptDocument,
} from "@/src/types/script";

interface ScriptReaderHeaderProps {
  productionId: number | null;
  productionTitle: string;
  script: ShowScriptDocument;
  viewMode: ScriptViewMode;
  activeSceneId: string;
  draftToolbar?: React.ReactNode;
  memorizeToolbar?: React.ReactNode;
  coldReadToolbar?: React.ReactNode;
  vocalPracticeToolbar?: React.ReactNode;
  rehearsalStepper?: React.ReactNode;
  onViewModeChange: (
    mode: ScriptViewMode
  ) => void;
  onSceneChange: (sceneId: string) => void;
}

export default function ScriptReaderHeader({
  productionId,
  productionTitle,
  script,
  viewMode,
  activeSceneId,
  draftToolbar,
  memorizeToolbar,
  coldReadToolbar,
  vocalPracticeToolbar,
  rehearsalStepper,
  onViewModeChange,
  onSceneChange,
}: ScriptReaderHeaderProps) {
  return (
    <header className="bg-zinc-900/90 border border-white/10 rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-bold text-zinc-400">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
          >
            <ArrowLeft size={14} />
            Show Hub
          </Link>

          {productionId && (
            <>
              <span className="text-zinc-700">
                •
              </span>

              <Link
                href={`/production/${productionId}/cast`}
                className="hover:text-white transition-colors"
              >
                Cast
              </Link>

              <span className="text-zinc-700">
                •
              </span>

              <Link
                href={`/production/${productionId}/team`}
                className="hover:text-white transition-colors"
              >
                Team
              </Link>
            </>
          )}
        </div>

        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-[10px] font-black uppercase tracking-widest">
          <BookOpen size={11} />

          {script.licenseStatus ===
          "public_domain"
            ? "Public Domain"
            : "Licensed Script"}
        </span>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
            {script.showTitle ||
              productionTitle}
          </h1>

          <p className="text-xs text-zinc-400">
            Hover or tap any character name or
            dialogue line to inspect assigned cast
            members.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Script view mode"
          className="inline-flex p-1 rounded-2xl bg-zinc-950 border border-white/10 shrink-0 self-start sm:self-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={
              viewMode === "full"
            }
            onClick={() =>
              onViewModeChange("full")
            }
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
              viewMode === "full"
                ? "bg-blue-600 text-white shadow-lg"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            <FileText size={13} />
            Full Script
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={
              viewMode === "my_lines"
            }
            onClick={() =>
              onViewModeChange("my_lines")
            }
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
              viewMode === "my_lines"
                ? "bg-amber-500 text-zinc-950 shadow-lg"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            <Sparkles size={13} />
            My Lines
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-1 custom-scrollbar">
        <button
          type="button"
          onClick={() => onSceneChange("all")}
          className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition-colors border ${
            activeSceneId === "all"
              ? "bg-white text-zinc-950 border-white"
              : "bg-zinc-950/70 text-zinc-400 border-white/10 hover:text-white"
          }`}
        >
          All Scenes ({script.scenes.length})
        </button>

        {script.scenes.map((scene) => (
          <button
            key={scene.id}
            type="button"
            onClick={() =>
              onSceneChange(scene.id)
            }
            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition-colors border ${
              activeSceneId === scene.id
                ? "bg-blue-600 text-white border-blue-500"
                : "bg-zinc-950/70 text-zinc-400 border-white/10 hover:text-white"
            }`}
          >
            Act {scene.act}, Sc{" "}
            {scene.sceneNumber}: {scene.title}
          </button>
        ))}
      </div>

      {draftToolbar}
      {memorizeToolbar}
      {coldReadToolbar}
      {vocalPracticeToolbar}
      {rehearsalStepper}
    </header>
  );
}
