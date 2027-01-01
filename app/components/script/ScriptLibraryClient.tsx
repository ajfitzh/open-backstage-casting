"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  FileUp,
  Plus,
  Search,
  Trash2,
  ArrowRightCircle,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Archive,
  Sparkles,
  FileText,
} from "lucide-react";
import type { ScriptLibrarySummary } from "@/app/lib/db/script-library-repo";
import type { ScriptLibraryStatus } from "@/app/lib/script-library-validation";
import type { SpacesScriptCatalogItem } from "@/app/lib/spaces-script-catalog";
import OcrReportsTab from "./OcrReportsTab";
import ScanUploadTab from "./ScanUploadTab";
import Top100ChecklistTab from "./Top100ChecklistTab";

interface ProductionOption {
  id: number;
  title: string;
}

interface ScriptLibraryClientProps {
  tenant: string;
  initialItems: ScriptLibrarySummary[];
  productions: ProductionOption[];
  spacesScripts?: SpacesScriptCatalogItem[];
  canManage?: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const STATUS_BADGES: Record<ScriptLibraryStatus, { label: string; className: string }> = {
  idea: {
    label: "Idea",
    className:
      "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
  },
  active: {
    label: "Active",
    className:
      "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
  },
  archived: {
    label: "Archived",
    className:
      "bg-slate-100 text-slate-700 border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700",
  },
};

export default function ScriptLibraryClient({
  tenant,
  initialItems,
  productions,
  spacesScripts: initialSpacesScripts = [],
  canManage = true,
}: ScriptLibraryClientProps) {
  const [activeTab, setActiveTab] = useState<"library" | "checklist" | "scan" | "reports">("library");
  const [items, setItems] = useState<ScriptLibrarySummary[]>(initialItems);
  const [spacesScripts, setSpacesScripts] = useState<SpacesScriptCatalogItem[]>(initialSpacesScripts);
  const [statusFilter, setStatusFilter] = useState<"all" | ScriptLibraryStatus>("all");
  const [search, setSearch] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  // Add form state
  const [mode, setMode] = useState<"pdf" | "metadata" | "snapshot">("pdf");
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [status, setStatus] = useState<ScriptLibraryStatus>("idea");
  const [tags, setTags] = useState("");
  const [notes, setNotes] = useState("");
  const [sourceProductionId, setSourceProductionId] = useState<number>(productions[0]?.id ?? 0);
  const [pdfFile, setPdfFile] = useState<File | null>(null);

  // Attach dialog state
  const [attachTarget, setAttachTarget] = useState<ScriptLibrarySummary | null>(null);
  const [attachProdId, setAttachProdId] = useState<number>(productions[0]?.id ?? 0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.editionLabel || "").toLowerCase().includes(q) ||
        (item.author || "").toLowerCase().includes(q) ||
        (item.notes || "").toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [items, statusFilter, search]);

  const filteredSpaces = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return spacesScripts;
    return spacesScripts.filter(
      (entry) =>
        entry.title.toLowerCase().includes(q) ||
        entry.slug.toLowerCase().includes(q)
    );
  }, [spacesScripts, search]);

  async function refresh() {
    const res = await fetch(`/api/scripts/library?tenant=${encodeURIComponent(tenant)}`, {
      cache: "no-store",
    });
    const data = await res.json().catch(() => null);
    if (res.ok && Array.isArray(data?.items)) {
      setItems(data.items);
      if (Array.isArray(data?.spacesScripts)) {
        setSpacesScripts(data.spacesScripts);
      }
    }
  }

  function resetForm() {
    setTitle("");
    setAuthor("");
    setStatus("idea");
    setTags("");
    setNotes("");
    setPdfFile(null);
    setIsAdding(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      if (mode === "pdf") {
        if (!pdfFile) throw new Error("Choose a PDF script file to upload.");
        const form = new FormData();
        form.append("tenant", tenant);
        form.append("file", pdfFile);
        if (title.trim()) form.append("title", title.trim());
        if (author.trim()) form.append("author", author.trim());
        form.append("status", status);
        if (tags.trim()) form.append("tags", tags.trim());
        if (notes.trim()) form.append("notes", notes.trim());

        const res = await fetch("/api/scripts/library/upload", { method: "POST", body: form });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "PDF upload failed.");
        setFeedback({ kind: "ok", text: `Uploaded "${data.item?.title || "script"}" to your library.` });
      } else {
        const body: Record<string, unknown> = {
          tenant,
          title:
            title.trim() ||
            (mode === "snapshot"
              ? productions.find((p) => p.id === sourceProductionId)?.title || "Untitled Script"
              : ""),
          author: author.trim() || null,
          status,
          tags,
          notes: notes.trim() || null,
          sourceProductionId: mode === "snapshot" ? sourceProductionId || null : null,
        };
        const res = await fetch("/api/scripts/library", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Could not save library script.");
        setFeedback({ kind: "ok", text: `Saved "${data.item?.title || "script"}" to your library.` });
      }
      resetForm();
      await refresh();
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Something went wrong.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleStatusChange(item: ScriptLibrarySummary, next: ScriptLibraryStatus) {
    setFeedback(null);
    const res = await fetch(`/api/scripts/library/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tenant, status: next }),
    });
    if (res.ok) {
      await refresh();
    } else {
      const data = await res.json().catch(() => ({}));
      setFeedback({ kind: "err", text: data.error || "Unable to update status." });
    }
  }

  async function handleDelete(item: ScriptLibrarySummary) {
    if (!window.confirm(`Delete "${item.title}" from your theater's script library?`)) return;
    setFeedback(null);
    const res = await fetch(
      `/api/scripts/library/${item.id}?tenant=${encodeURIComponent(tenant)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      setItems((prev) => prev.filter((row) => row.id !== item.id));
      setFeedback({ kind: "ok", text: `Removed "${item.title}".` });
    } else {
      const data = await res.json().catch(() => ({}));
      setFeedback({ kind: "err", text: data.error || "Unable to delete script." });
    }
  }

  async function handleAttach() {
    if (!attachTarget || !attachProdId) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/scripts/library/${attachTarget.id}/attach`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenant, productionId: attachProdId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not attach script.");
      setFeedback({
        kind: "ok",
        text: `Attached "${attachTarget.title}" (${data.scenesSyncedCount ?? 0} scenes synced).`,
      });
      setAttachTarget(null);
      await refresh();
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Could not attach script.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-white/5 dark:bg-zinc-900/50">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
            <BookOpen size={14} /> Private Theater Library
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Script Library</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
            Keep uploaded scripts, past shows, and future ideas strictly inside your theater workspace.
          </p>
        </div>

        {canManage && activeTab === "library" ? (
          <button
            type="button"
            onClick={() => setIsAdding((open) => !open)}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500"
          >
            <Plus size={16} /> Add Script
          </button>
        ) : !canManage ? (
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300">
            Browse Only · {items.length + spacesScripts.length} scripts
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1 w-fit dark:border-white/10 dark:bg-zinc-900/50">
        {(
          [
            ["library", "Library"],
            ["checklist", "Top 100"],
            ["scan", "Scan / Upload"],
            ["reports", "OCR Reports"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`rounded-lg px-4 py-1.5 text-xs font-bold transition ${
              activeTab === id
                ? "bg-indigo-600 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-white/5"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {activeTab === "checklist" ? (
        <Top100ChecklistTab
          tenant={tenant}
          libraryItems={items}
          spacesScripts={spacesScripts}
        />
      ) : activeTab === "reports" ? (
        <OcrReportsTab tenant={tenant} />
      ) : activeTab === "scan" ? (
        <ScanUploadTab tenant={tenant} />
      ) : (
        <>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm ${
            feedback.kind === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"
              : "border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200"
          }`}
        >
          {feedback.kind === "ok" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span>{feedback.text}</span>
        </div>
      )}

      {canManage && isAdding && (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-zinc-900/60"
        >
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["pdf", "Upload PDF", FileUp],
                ["snapshot", "Copy from Production", FileText],
                ["metadata", "Idea / Note Only", Sparkles],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setMode(id)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  mode === id
                    ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200"
                    : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5"
                }`}
              >
                <Icon size={14} /> {label}
              </button>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="font-medium">Title</span>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required={mode === "metadata"}
                placeholder={mode === "pdf" ? "Optional — defaults to filename" : "e.g., She Stoops to Conquer"}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-zinc-950"
              />
            </label>

            <label className="block text-sm">
              <span className="font-medium">Playwright / Author</span>
              <input
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Optional"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-zinc-950"
              />
            </label>

            <label className="block text-sm">
              <span className="font-medium">Status</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ScriptLibraryStatus)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-zinc-950"
              >
                <option value="idea">Idea / Future Season</option>
                <option value="active">Active</option>
                <option value="archived">Archived / Past Show</option>
              </select>
            </label>

            <label className="block text-sm">
              <span className="font-medium">Tags (comma-separated)</span>
              <input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="1-Act, Comedy, Fall"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-zinc-950"
              />
            </label>
          </div>

          {mode === "pdf" && (
            <label className="block text-sm">
              <span className="font-medium">Script PDF</span>
              <input
                type="file"
                accept=".pdf,application/pdf"
                onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)}
                className="mt-1 block w-full rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-sm dark:border-white/15 dark:bg-zinc-950"
              />
            </label>
          )}

          {mode === "snapshot" && (
            <label className="block text-sm">
              <span className="font-medium">Source Production</span>
              <select
                value={sourceProductionId}
                onChange={(e) => setSourceProductionId(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-zinc-950"
              >
                {productions.map((prod) => (
                  <option key={prod.id} value={prod.id}>
                    {prod.title}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="block text-sm">
            <span className="font-medium">Director Notes</span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Cast size notes, rights/licensing contact, why you want to revive it..."
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-zinc-950"
            />
          </label>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={resetForm}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-zinc-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {busy && <Loader2 size={14} className="animate-spin" />}
              {mode === "pdf" ? "Upload & Save" : "Save to Library"}
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1 dark:border-white/10 dark:bg-zinc-900/50">
          {(["all", "idea", "active", "archived"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                statusFilter === tab
                  ? "bg-slate-900 text-white dark:bg-white dark:text-zinc-900"
                  : "text-slate-600 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-white/5"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <label className="relative flex-1 sm:max-w-xs">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, edition, author, tag..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm dark:border-white/10 dark:bg-zinc-900/50"
          />
        </label>
      </div>

      {filtered.length === 0 ? (
        spacesScripts.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white/70 p-12 text-center dark:border-white/10 dark:bg-zinc-900/30">
            <BookOpen className="mx-auto text-slate-400" size={28} />
            <p className="mt-3 text-sm font-semibold">No scripts in your library yet</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
              Upload a PDF, copy a script from an existing production, or save an idea for next season.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white/60 px-5 py-4 text-xs text-slate-500 dark:border-white/10 dark:bg-zinc-900/30 dark:text-zinc-400">
            No theater-specific library entries match this filter — browse the uploaded beta collection below.
          </div>
        )
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((item) => {
            const badge = STATUS_BADGES[item.status];
            return (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-zinc-900/50"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-bold">{item.title}</h2>
                        {item.editionLabel && (
                          <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-white/10 dark:bg-white/10 dark:text-zinc-300">
                            {item.editionLabel}
                          </span>
                        )}
                      </div>
                      {item.author && (
                        <p className="text-xs text-slate-500 dark:text-zinc-400">{item.author}</p>
                      )}
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-600 dark:text-zinc-400">
                    {item.hasScript ? (
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium dark:bg-white/5">
                        {item.sceneCount} scenes · {item.characterCount} roles
                      </span>
                    ) : (
                      <span className="rounded-md bg-amber-50 px-2 py-0.5 font-medium text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                        Metadata only
                      </span>
                    )}
                    {item.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-md border border-slate-200 px-2 py-0.5 dark:border-white/10"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>

                  {item.notes && (
                    <p className="line-clamp-2 text-xs text-slate-600 dark:text-zinc-400">
                      {item.notes}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-white/5">
                  <div className="flex flex-wrap items-center gap-2">
                    {canManage && item.hasScript && productions.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setAttachTarget(item);
                          setAttachProdId(item.sourceProductionId ?? productions[0].id);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-zinc-900"
                      >
                        <ArrowRightCircle size={13} /> Attach
                      </button>
                    )}
                    {canManage && item.sourceProductionId && (
                      <Link
                        href={`/${tenant}/production/${item.sourceProductionId}/script`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-zinc-200"
                      >
                        Open
                      </Link>
                    )}
                    {canManage && item.status !== "archived" && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(item, "archived")}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-zinc-300"
                      >
                        <Archive size={13} /> Archive
                      </button>
                    )}
                  </div>

                  {canManage && (
                    <button
                      type="button"
                      onClick={() => handleDelete(item)}
                      aria-label={`Delete ${item.title}`}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {spacesScripts.length > 0 && (
        <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-white/5 dark:bg-zinc-900/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold tracking-tight">
                Beta Collection (Uploaded to Spaces)
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Read-only catalog of structured script JSONs pushed via the ingestion pipeline (`scripts/*.json`).
              </p>
            </div>
            <span className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200">
              {filteredSpaces.length} of {spacesScripts.length} scripts
            </span>
          </div>

          {filteredSpaces.length === 0 ? (
            <p className="py-4 text-xs text-slate-500 dark:text-zinc-400">
              No uploaded scripts match &ldquo;{search}&rdquo;.
            </p>
          ) : (
            <div className="grid max-h-[28rem] gap-3 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
              {filteredSpaces.map((entry) => (
                <div
                  key={entry.key}
                  className="flex flex-col justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-zinc-950/60"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold">{entry.title}</h3>
                      {entry.inLibrary && (
                        <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                          Linked
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                      {entry.slug}
                    </p>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400">
                    <span>{formatBytes(entry.sizeBytes)}</span>
                    <span>
                      {entry.updatedAt
                        ? new Date(entry.updatedAt).toLocaleDateString()
                        : "—"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
        </>
      )}

      {attachTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-white/10 dark:bg-zinc-900">
            <h3 className="text-lg font-bold">Attach &ldquo;{attachTarget.title}&rdquo;</h3>
            <p className="text-xs text-slate-600 dark:text-zinc-400">
              Copies this script into the selected production and syncs scenes &amp; roles for casting and blocking.
            </p>
            <select
              value={attachProdId}
              onChange={(e) => setAttachProdId(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-zinc-950"
            >
              {productions.map((prod) => (
                <option key={prod.id} value={prod.id}>
                  {prod.title}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAttachTarget(null)}
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleAttach}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
              >
                {busy && <Loader2 size={14} className="animate-spin" />}
                Attach Script
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
