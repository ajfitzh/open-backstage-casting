"use client";

import React, { useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  Circle,
  Copy,
  ListChecks,
  Search,
  Sparkles,
  BookOpen,
  ShieldCheck,
  Scale,
} from "lucide-react";
import type { ScriptLibrarySummary } from "@/app/lib/db/script-library-repo";
import type { SpacesScriptCatalogItem } from "@/app/lib/spaces-script-catalog";
import {
  buildBatchMissingAiPrompt,
  buildSingleScriptAiPrompt,
  matchTop100Checklist,
  type Top100MatchedEntry,
} from "@/app/lib/script-top100-catalog";

type ChecklistFilter = "all" | "missing" | "found" | "musical" | "play" | "public_domain";

interface Top100ChecklistTabProps {
  tenant: string;
  libraryItems: ScriptLibrarySummary[];
  spacesScripts: SpacesScriptCatalogItem[];
}

export default function Top100ChecklistTab({
  tenant,
  libraryItems,
  spacesScripts,
}: Top100ChecklistTabProps) {
  const [filter, setFilter] = useState<ChecklistFilter>("all");
  const [search, setSearch] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const checklist = useMemo(() => {
    const existingSources = [
      ...libraryItems.map((i) => i.title),
      ...spacesScripts.map((s) => s.title),
      ...spacesScripts.map((s) => s.slug),
    ];
    return matchTop100Checklist(existingSources);
  }, [libraryItems, spacesScripts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return checklist.items.filter((entry) => {
      if (filter === "missing" && entry.inLibrary) return false;
      if (filter === "found" && !entry.inLibrary) return false;
      if (filter === "musical" && entry.category !== "musical") return false;
      if (filter === "play" && entry.category !== "play") return false;
      if (filter === "public_domain" && entry.licensing !== "public_domain") return false;
      if (!q) return true;
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.author.toLowerCase().includes(q) ||
        entry.era.toLowerCase().includes(q) ||
        String(entry.rank).includes(q)
      );
    });
  }, [checklist.items, filter, search]);

  const pct =
    checklist.totalCount > 0
      ? Math.round((checklist.foundCount / checklist.totalCount) * 100)
      : 0;

  async function copyText(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((current) => (current === id ? null : current));
      }, 2000);
    } catch {
      // Fallback ignored in restricted clipboard environments
    }
  }

  function handleCopySingle(entry: Top100MatchedEntry) {
    void copyText(`item-${entry.rank}`, buildSingleScriptAiPrompt(entry, tenant));
  }

  const filterOptions: Array<[ChecklistFilter, string, number]> = [
    ["all", "All", checklist.totalCount],
    ["missing", "Missing", checklist.missing.length],
    ["found", "In Library", checklist.foundCount],
    ["musical", "Musicals", checklist.items.filter((i) => i.category === "musical").length],
    ["play", "Plays", checklist.items.filter((i) => i.category === "play").length],
    ["public_domain", "Public Domain", checklist.publicDomainCount],
  ];

  return (
    <div className="space-y-5">
      {/* Summary & Local AI Actions */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/5 dark:bg-zinc-900/50">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
              <ListChecks size={14} /> Top 100 Script Checklist
            </div>
            <h2 className="mt-1 text-xl font-bold tracking-tight">
              {checklist.foundCount} / {checklist.totalCount} scripts in catalog ({pct}%)
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
              Auto-checked against your theater&apos;s private library and Spaces{" "}
              <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px] dark:bg-white/10">
                scripts/*.json
              </code>
              . Public Domain titles ({checklist.publicDomainFoundCount}/{checklist.publicDomainCount}) can be fetched freely from Project Gutenberg, Wikisource, or Internet Archive.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                void copyText(
                  "batch-pd",
                  buildBatchMissingAiPrompt(checklist.missing, tenant, {
                    publicDomainOnly: true,
                  })
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200 dark:hover:bg-emerald-500/20"
            >
              {copiedId === "batch-pd" ? <Check size={14} /> : <Sparkles size={14} />}
              {copiedId === "batch-pd" ? "Copied PD Prompt" : "Copy AI Prompt (Public Domain)"}
            </button>
            <button
              type="button"
              onClick={() =>
                void copyText("batch-all", buildBatchMissingAiPrompt(checklist.missing, tenant))
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500"
            >
              {copiedId === "batch-all" ? <Check size={14} /> : <Copy size={14} />}
              {copiedId === "batch-all" ? "Copied Missing List" : "Copy All Missing"}
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
          <div
            className="h-full rounded-full bg-indigo-600 transition-all duration-300 dark:bg-indigo-400"
            style={{ width: `${pct}%` }}
          />
        </div>

        {/* Local AI linking hint */}
        <div className="mt-4 flex flex-wrap items-start gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300">
          <BookOpen size={14} className="mt-0.5 shrink-0 text-indigo-500" />
          <p>
            <span className="font-semibold text-slate-800 dark:text-white">How to link a local AI:</span>{" "}
            Click <span className="font-semibold">Copy AI Prompt</span> on any row (or at top), paste it into your local assistant (Claude Code, Cursor, LM Studio, etc.), let it locate the <span className="font-semibold">Public Domain</span> PDF or your theater&apos;s own <span className="font-semibold">Licensed</span> PDF, then upload it via <span className="font-semibold">Scan / Upload</span> (or <code className="font-mono">POST /api/scripts/scan-queue</code> with an admin API token). It checks off here automatically once ingested.
          </p>
        </div>
      </div>

      {/* Filters + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {filterOptions.map(([id, label, count]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                filter === id
                  ? "border-indigo-600 bg-indigo-600 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:bg-zinc-900/50 dark:text-zinc-300 dark:hover:bg-white/5"
              }`}
            >
              {label} <span className="opacity-75">({count})</span>
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, author, era..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-zinc-900/50 dark:text-white dark:placeholder:text-zinc-500"
          />
        </div>
      </div>

      {/* Checklist Rows */}
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-white/5 dark:bg-zinc-900/50">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-zinc-400">
            No scripts match your current filter.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-white/5">
            {filtered.map((entry) => {
              const rowCopied = copiedId === `item-${entry.rank}`;
              return (
                <li
                  key={entry.rank}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition hover:bg-slate-50/70 dark:hover:bg-white/[0.03]"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <div className="mt-0.5 shrink-0">
                      {entry.inLibrary ? (
                        <CheckCircle2 size={18} className="text-emerald-500" />
                      ) : (
                        <Circle size={18} className="text-slate-300 dark:text-zinc-600" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-slate-400 dark:text-zinc-500">
                          #{String(entry.rank).padStart(2, "0")}
                        </span>
                        <span
                          className={`truncate text-sm font-semibold ${
                            entry.inLibrary
                              ? "text-emerald-800 dark:text-emerald-300"
                              : "text-slate-900 dark:text-white"
                          }`}
                        >
                          {entry.title}
                        </span>
                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300">
                          {entry.category}
                        </span>
                        {entry.licensing === "public_domain" ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                            <ShieldCheck size={10} /> Public Domain
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                            <Scale size={10} /> Licensed
                          </span>
                        )}
                      </div>

                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-zinc-400">
                        <span>{entry.author}</span>
                        <span>·</span>
                        <span>{entry.era}</span>
                        <span>·</span>
                        <span>{entry.castHint}</span>
                        {entry.inLibrary && entry.matchedSource ? (
                          <>
                            <span>·</span>
                            <span className="font-medium text-emerald-600 dark:text-emerald-400">
                              Matched: {entry.matchedSource}
                            </span>
                          </>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                        entry.inLibrary
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
                          : "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-zinc-300"
                      }`}
                    >
                      {entry.inLibrary ? "In Library" : "Missing"}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopySingle(entry)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:border-indigo-300 hover:text-indigo-600 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-indigo-500/40 dark:hover:text-indigo-300"
                    >
                      {rowCopied ? <Check size={12} /> : <Copy size={12} />}
                      {rowCopied ? "Copied" : "Copy AI Prompt"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
