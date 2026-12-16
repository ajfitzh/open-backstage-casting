"use client";

import React from "react";
import Link from "next/link";
import { ListMusic, Music2, Sparkles } from "lucide-react";
import type { WorkspaceTab } from "../presenterTypes";

interface WorshipPresenterHeaderProps {
  organizationName: string;
  songsCount: number;
  servicesCount: number;
  activeTab: WorkspaceTab;
  setActiveTab: (tab: WorkspaceTab) => void;
}

export default function WorshipPresenterHeader({
  organizationName,
  songsCount,
  servicesCount,
  activeTab,
  setActiveTab,
}: WorshipPresenterHeaderProps) {
  return (
    <header className="flex flex-col gap-4 border-b border-zinc-800 pb-6 md:flex-row md:items-center md:justify-between">
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-400">
          <Sparkles className="h-3.5 w-3.5" />
          Staged Worship Presenter • Milestone H1
        </div>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-white md:text-3xl">
          Worship Song Library &amp; Order of Service
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          {organizationName} • {songsCount} song
          {songsCount === 1 ? "" : "s"} • {servicesCount} service plan
          {servicesCount === 1 ? "" : "s"}
        </p>
      </div>

      <div className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/70 p-1">
        <button
          type="button"
          onClick={() => setActiveTab("library")}
          className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
            activeTab === "library"
              ? "bg-indigo-600 text-white shadow"
              : "text-zinc-400 hover:text-zinc-100"
          }`}
        >
          <Music2 className="h-4 w-4" />
          Song Library
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("service")}
          className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
            activeTab === "service"
              ? "bg-indigo-600 text-white shadow"
              : "text-zinc-400 hover:text-zinc-100"
          }`}
        >
          <ListMusic className="h-4 w-4" />
          Order of Service
        </button>
        <Link
          href="/present/operator"
          className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-sm font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
        >
          Live Operator
        </Link>
      </div>
    </header>
  );
}
