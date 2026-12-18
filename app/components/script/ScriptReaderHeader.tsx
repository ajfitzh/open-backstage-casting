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
    <header className="bg-white/80 dark:bg-zinc-900/90 border border-slate-200 dark:border-white/10 rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-zinc-400">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            <ArrowLeft size={14} />
            Show Hub
          </Link>

          {productionId && (
            <>
              <span className="text-slate-300 dark:text-zinc-700">
                •
              </span>

              <Link
                href={`/production/${productionId}/cast`}
                className="hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                Cast
              </Link>

              <span className="text-slate-300 dark:text-zinc-700">
                •
              </span>

              <Link
                href={`/production/${productionId}/team`}
                className="hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                Team
              </Link>
            </>
          )}
        </div>

        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-[10px] font-black uppercase tracking-widest">
          <BookOpen size={11} />

          {script.licenseStatus ===
          "public_domain"
            ? "Public Domain"
            : "Licensed Script"}
        </span>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
            {script.showTitle ||
              productionTitle}
          </h1>

          <p className="text-xs text-slate-600 dark:text-zinc-400">
            Hover or tap any character name or
            dialogue line to inspect assigned cast
            members.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Script view mode"
          className="inline-flex p-1 rounded-2xl bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-white/10 shrink-0 self-start sm:self-auto"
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
                : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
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
                : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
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
              ? "bg-slate-900 dark:bg-white text-white dark:text-zinc-950 border-slate-900 dark:border-white"
              : "bg-slate-100 dark:bg-zinc-950/70 text-slate-700 dark:text-zinc-400 border-slate-200 dark:border-white/10 hover:text-slate-900 dark:hover:text-white"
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
                : "bg-slate-100 dark:bg-zinc-950/70 text-slate-700 dark:text-zinc-400 border-slate-200 dark:border-white/10 hover:text-slate-900 dark:hover:text-white"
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
