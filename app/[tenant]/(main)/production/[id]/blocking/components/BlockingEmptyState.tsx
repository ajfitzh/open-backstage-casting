"use client";

import React from "react";
import { BookOpen, Layers, Lock } from "lucide-react";

export interface BlockingEmptyStateProps {
  canEdit: boolean;
  activeProductionTitle: string;
  handleLoadSheStoopsDemo: () => void;
}

export function BlockingEmptyState({
  canEdit,
  activeProductionTitle,
  handleLoadSheStoopsDemo,
}: BlockingEmptyStateProps) {
  return (
    <div className="max-w-3xl mx-auto px-4 py-16 text-center">
      <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-400">
        {canEdit ? <Layers className="w-7 h-7" /> : <Lock className="w-7 h-7" />}
      </div>
      <h1 className="text-xl font-bold text-white mb-2">
        {canEdit ? "No Scenes Found for Blocking" : "No Shared Blocking Diagrams Yet"}
      </h1>
      <p className="text-sm text-zinc-400 max-w-md mx-auto">
        {canEdit
          ? `Add scenes to ${activeProductionTitle} in the Show Hub before plotting blocking beats.`
          : `The creative team for ${activeProductionTitle} hasn't shared any blocking diagrams with the cast yet. Check back after rehearsal!`}
      </p>
      <div className="mt-6 flex justify-center">
        <button
          type="button"
          onClick={handleLoadSheStoopsDemo}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border border-indigo-400/40 transition"
        >
          <BookOpen className="w-4 h-4 text-indigo-300" />
          Load Demo: She Stoops to Conquer
        </button>
      </div>
    </div>
  );
}
