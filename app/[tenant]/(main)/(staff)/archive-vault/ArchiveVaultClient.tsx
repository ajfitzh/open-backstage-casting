"use client";

import React, { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import {
  Archive,
  CheckCircle2,
  CopyPlus,
  Download,
  FileJson,
  Filter,
  Layers,
  Music,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type { ShowArchiveVaultDashboardBundle } from "@/app/lib/db/show-archive-vault-repo";
import {
  cloneRevivalBlueprint,
  collectVaultTagSummary,
  filterShowArchives,
  serializeRevivalBundleJson,
  type ArchiveRevivalNotes,
  type OrganizationShowArchiveVaultState,
  type ShowArchiveSnapshot,
} from "@/app/lib/show-archive-helpers";
import {
  archiveProductionAction,
  cloneRevivalBlueprintAction,
  deleteArchiveSnapshotAction,
  updateArchiveNotesAction,
} from "@/app/actions/show-archive-vault";

interface Props {
  initialDashboard: ShowArchiveVaultDashboardBundle;
}

type SortKey =
  | "archivedAt_desc"
  | "year_desc"
  | "title_asc"
  | "castSize_desc"
  | "completeness_desc";

function gradeBadgeClasses(grade: ShowArchiveSnapshot["completeness"]["grade"]): string {
  switch (grade) {
    case "Complete":
      return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
    case "Strong":
      return "bg-blue-500/15 text-blue-300 border-blue-500/30";
    case "Partial":
      return "bg-amber-500/15 text-amber-300 border-amber-500/30";
    default:
      return "bg-zinc-700/40 text-zinc-300 border-zinc-600/40";
  }
}

export default function ArchiveVaultClient({ initialDashboard }: Props) {
  const { tenantSlug, organizationName, productions, seasons, venues } = initialDashboard;
  const [vault, setVault] = useState<OrganizationShowArchiveVaultState>(
    initialDashboard.vault
  );
  const [isPending, startTransition] = useTransition();
  const [banner, setBanner] = useState<{
    kind: "success" | "error";
    text: string;
    newProductionId?: number;
  } | null>(null);

  // Search & filter state
  const [query, setQuery] = useState("");
  const [seasonOrYear, setSeasonOrYear] = useState("");
  const [minCast, setMinCast] = useState("");
  const [maxCast, setMaxCast] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<SortKey>("archivedAt_desc");

  // Archive modal state
  const [showArchiveModal, setShowArchiveModal] = useState(false);
  const [archiveProdId, setArchiveProdId] = useState<number>(
    productions.find((p) => !p.alreadyArchived)?.id ?? productions[0]?.id ?? 0
  );
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [archiveNotes, setArchiveNotes] = useState<ArchiveRevivalNotes>({
    whatWorked: "",
    budgetTips: "",
    setTips: "",
    costumeTips: "",
    warningsForNextTime: "",
    generalSummary: "",
    recommendedCastRange: "",
  });
  const [archiveTagsInput, setArchiveTagsInput] = useState("");

  // Inspector drawer/modal state
  const [inspectedSnapshotId, setInspectedSnapshotId] = useState<string | null>(null);
  const [editingNotes, setEditingNotes] = useState(false);
  const [editNotesDraft, setEditNotesDraft] = useState<ArchiveRevivalNotes>({
    whatWorked: "",
    budgetTips: "",
    setTips: "",
    costumeTips: "",
    warningsForNextTime: "",
    generalSummary: "",
    recommendedCastRange: "",
  });
  const [editTagsDraft, setEditTagsDraft] = useState("");

  // Clone revival modal state
  const [cloneTarget, setCloneTarget] = useState<ShowArchiveSnapshot | null>(null);
  const [cloneTitle, setCloneTitle] = useState("");
  const [cloneSeasonId, setCloneSeasonId] = useState<string>("");
  const [cloneSessionLabel, setCloneSessionLabel] = useState("");
  const [cloneVenueId, setCloneVenueId] = useState<string>("");
  const [cloneType, setCloneType] = useState("Main Stage");

  const archivedProdIds = useMemo(
    () =>
      new Set(
        vault.snapshots
          .map((s) => s.sourceProductionId)
          .filter((id): id is number => typeof id === "number")
      ),
    [vault.snapshots]
  );

  const tagSummary = useMemo(
    () => collectVaultTagSummary(vault.snapshots),
    [vault.snapshots]
  );

  const filteredSnapshots = useMemo(
    () =>
      filterShowArchives(vault.snapshots, {
        query,
        seasonOrYear,
        minCastSize: minCast.trim() ? Number(minCast) : null,
        maxCastSize: maxCast.trim() ? Number(maxCast) : null,
        tags: selectedTags,
        sortBy,
      }),
    [vault.snapshots, query, seasonOrYear, minCast, maxCast, selectedTags, sortBy]
  );

  const inspectedSnapshot = useMemo(
    () => vault.snapshots.find((s) => s.snapshotId === inspectedSnapshotId) ?? null,
    [vault.snapshots, inspectedSnapshotId]
  );

  const avgCompleteness = useMemo(() => {
    if (vault.snapshots.length === 0) return 0;
    const total = vault.snapshots.reduce((acc, s) => acc + s.completenessScore, 0);
    return Math.round(total / vault.snapshots.length);
  }, [vault.snapshots]);

  const totalRoleBlueprints = useMemo(
    () => vault.snapshots.reduce((acc, s) => acc + s.roles.length, 0),
    [vault.snapshots]
  );

  function toggleTagFilter(tag: string) {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  }

  function handleExportBundle(snapshot: ShowArchiveSnapshot) {
    const json = serializeRevivalBundleJson(snapshot);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const safeSlug =
      snapshot.metadata.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60) || "show";
    const a = document.createElement("a");
    a.href = url;
    a.download = `${safeSlug}-revival-bundle.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function openInspector(snapshot: ShowArchiveSnapshot) {
    setInspectedSnapshotId(snapshot.snapshotId);
    setEditingNotes(false);
    setEditNotesDraft({ ...snapshot.revivalNotes });
    setEditTagsDraft(snapshot.revivalTags.join(", "));
  }

  function openCloneModal(snapshot: ShowArchiveSnapshot) {
    setCloneTarget(snapshot);
    setCloneTitle(`${snapshot.metadata.title} (Revival)`);
    setCloneSeasonId(seasons[0] ? String(seasons[0].id) : "");
    setCloneSessionLabel("");
    setCloneVenueId("");
    setCloneType(snapshot.metadata.productionType || "Main Stage");
  }

  function handleArchiveSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!archiveProdId) return;
    setBanner(null);

    const tags = archiveTagsInput
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    startTransition(async () => {
      const res = await archiveProductionAction({
        tenant: tenantSlug,
        productionId: archiveProdId,
        revivalNotes: archiveNotes,
        revivalTags: tags,
        allowDuplicate,
      });
      if (!res.success) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      setVault(res.vault);
      setShowArchiveModal(false);
      setArchiveNotes({
        whatWorked: "",
        budgetTips: "",
        setTips: "",
        costumeTips: "",
        warningsForNextTime: "",
        generalSummary: "",
        recommendedCastRange: "",
      });
      setArchiveTagsInput("");
      setAllowDuplicate(false);
      setBanner({
        kind: "success",
        text: `Archived "${res.snapshot.metadata.title}" (Completeness: ${res.snapshot.completenessScore}%, PII verified clean).`,
      });
    });
  }

  function handleSaveNotes(snapshotId: string) {
    setBanner(null);
    const tags = editTagsDraft
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    startTransition(async () => {
      const res = await updateArchiveNotesAction({
        tenant: tenantSlug,
        snapshotId,
        revivalNotes: editNotesDraft,
        revivalTags: tags,
      });
      if (!res.success) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      setVault(res.vault);
      setEditingNotes(false);
      setBanner({
        kind: "success",
        text: `Updated revival notes for "${res.snapshot.metadata.title}" (Completeness: ${res.snapshot.completenessScore}%).`,
      });
    });
  }

  function handleDeleteSnapshot(snapshot: ShowArchiveSnapshot) {
    if (!window.confirm(`Remove "${snapshot.metadata.title}" from the Show Archive Vault?`)) {
      return;
    }
    setBanner(null);
    startTransition(async () => {
      const res = await deleteArchiveSnapshotAction({
        tenant: tenantSlug,
        snapshotId: snapshot.snapshotId,
      });
      if (!res.success) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      setVault(res.vault);
      if (inspectedSnapshotId === snapshot.snapshotId) {
        setInspectedSnapshotId(null);
      }
      setBanner({
        kind: "success",
        text: `Removed "${snapshot.metadata.title}" from the archive vault.`,
      });
    });
  }

  function handleCloneSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!cloneTarget) return;
    setBanner(null);

    startTransition(async () => {
      const res = await cloneRevivalBlueprintAction({
        tenant: tenantSlug,
        snapshotId: cloneTarget.snapshotId,
        newTitle: cloneTitle.trim() || undefined,
        seasonId: cloneSeasonId ? Number(cloneSeasonId) : null,
        sessionLabel: cloneSessionLabel.trim() || undefined,
        venueId: cloneVenueId ? Number(cloneVenueId) : null,
        productionType: cloneType,
      });
      if (!res.success) {
        setBanner({ kind: "error", text: res.error });
        return;
      }
      setVault(res.vault);
      setCloneTarget(null);
      setBanner({
        kind: "success",
        text: `Seeded revival production "${res.cloneRecord.newTitle}" with ${res.cloneRecord.seededRoleCount} role blueprints and ${res.cloneRecord.seededSceneCount} scenes (dates & student assignments cleared).`,
        newProductionId: res.productionId,
      });
    });
  }

  const clonePreview = useMemo(() => {
    if (!cloneTarget) return null;
    return cloneRevivalBlueprint(cloneTarget, {
      newTitle: cloneTitle || undefined,
      targetSessionLabel: cloneSessionLabel || undefined,
      targetProductionType: cloneType || undefined,
    });
  }, [cloneTarget, cloneTitle, cloneSessionLabel, cloneType]);

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 pb-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-6">
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-zinc-800 pb-6">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400 mb-1">
              <Archive className="w-4 h-4" />
              <span>{organizationName} · Milestone G3</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Show Archive &amp; Revival Vault
            </h1>
            <p className="text-sm text-zinc-400 mt-1 max-w-2xl">
              Preserve immutable, PII-stripped production snapshots, director post-mortems, and
              portable revival blueprints to seed future seasons cleanly.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">
              <ShieldCheck className="w-3.5 h-3.5" />
              Student &amp; Family PII Stripped
            </span>
            <button
              type="button"
              onClick={() => setShowArchiveModal(true)}
              disabled={productions.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-semibold text-sm transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Archive a Production
            </button>
          </div>
        </header>

        {/* Feedback Banner */}
        {banner && (
          <div
            className={`rounded-xl border px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-3 ${
              banner.kind === "success"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
                : "bg-red-500/10 border-red-500/30 text-red-200"
            }`}
          >
            <span>{banner.text}</span>
            <div className="flex items-center gap-3">
              {banner.newProductionId && (
                <Link
                  href={`/${tenantSlug}/production/${banner.newProductionId}/casting`}
                  className="underline font-semibold text-emerald-300 hover:text-emerald-200"
                >
                  Open Seeded Production →
                </Link>
              )}
              <button
                type="button"
                onClick={() => setBanner(null)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* KPI Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800 p-4">
            <div className="text-xs text-zinc-400 uppercase tracking-wider">Archived Shows</div>
            <div className="text-2xl font-bold text-white mt-1">{vault.snapshots.length}</div>
            <div className="text-xs text-zinc-500 mt-1">
              {productions.length} total productions in org
            </div>
          </div>
          <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800 p-4">
            <div className="text-xs text-zinc-400 uppercase tracking-wider">Avg Completeness</div>
            <div className="text-2xl font-bold text-amber-300 mt-1">{avgCompleteness}%</div>
            <div className="text-xs text-zinc-500 mt-1">Metadata, roles, scenes, notes</div>
          </div>
          <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800 p-4">
            <div className="text-xs text-zinc-400 uppercase tracking-wider">Role Blueprints</div>
            <div className="text-2xl font-bold text-indigo-300 mt-1">{totalRoleBlueprints}</div>
            <div className="text-xs text-zinc-500 mt-1">Reusable across revivals</div>
          </div>
          <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800 p-4">
            <div className="text-xs text-zinc-400 uppercase tracking-wider">Revivals Seeded</div>
            <div className="text-2xl font-bold text-emerald-300 mt-1">
              {vault.revivalClones.length}
            </div>
            <div className="text-xs text-zinc-500 mt-1">Clean templates cloned</div>
          </div>
        </section>

        {/* Search & Filter Bar */}
        <section className="rounded-2xl bg-zinc-900/70 border border-zinc-800 p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="lg:col-span-2 relative">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title, venue, notes, tags..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
              />
            </div>
            <input
              type="text"
              value={seasonOrYear}
              onChange={(e) => setSeasonOrYear(e.target.value)}
              placeholder="Season or year (e.g. 2025)"
              className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
            />
            <input
              type="number"
              min={0}
              value={minCast}
              onChange={(e) => setMinCast(e.target.value)}
              placeholder="Min cast"
              className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
            />
            <input
              type="number"
              min={0}
              value={maxCast}
              onChange={(e) => setMaxCast(e.target.value)}
              placeholder="Max cast"
              className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
            />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-amber-500"
            >
              <option value="archivedAt_desc">Newest Archived</option>
              <option value="year_desc">Production Year</option>
              <option value="completeness_desc">Completeness Score</option>
              <option value="castSize_desc">Largest Cast</option>
              <option value="title_asc">Title A–Z</option>
            </select>
          </div>

          {tagSummary.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="inline-flex items-center gap-1 text-xs text-zinc-400">
                <Filter className="w-3.5 h-3.5" />
                Revival Tags:
              </span>
              {tagSummary.map(({ tag, count }) => {
                const active = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTagFilter(tag)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border transition cursor-pointer ${
                      active
                        ? "bg-amber-500/20 border-amber-400 text-amber-200"
                        : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-600"
                    }`}
                  >
                    <Tag className="w-3 h-3" />
                    <span>{tag}</span>
                    <span className="text-[10px] opacity-70">({count})</span>
                  </button>
                );
              })}
              {selectedTags.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedTags([])}
                  className="text-xs text-zinc-400 hover:text-white underline ml-1"
                >
                  Clear tags
                </button>
              )}
            </div>
          )}
        </section>

        {/* Archive Grid */}
        {filteredSnapshots.length === 0 ? (
          <section className="rounded-2xl bg-zinc-900/40 border border-dashed border-zinc-800 p-12 text-center space-y-3">
            <Archive className="w-10 h-10 text-zinc-600 mx-auto" />
            <h2 className="text-lg font-semibold text-white">
              {vault.snapshots.length === 0
                ? "No archived shows in the vault yet"
                : "No archived shows match your filters"}
            </h2>
            <p className="text-sm text-zinc-400 max-w-md mx-auto">
              {vault.snapshots.length === 0
                ? "Archive a completed production to preserve its role blueprint, scene list, blocking cue counts, and director post-mortem notes."
                : "Try clearing one of your search, season, cast-size, or tag filters."}
            </p>
          </section>
        ) : (
          <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredSnapshots.map((snap) => (
              <article
                key={snap.snapshotId}
                className="rounded-2xl bg-zinc-900/70 border border-zinc-800 hover:border-zinc-700 p-5 flex flex-col justify-between gap-4 transition"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-bold text-white leading-snug">
                        {snap.metadata.title}
                      </h3>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        {[snap.metadata.season, snap.metadata.year, snap.metadata.venue]
                          .filter(Boolean)
                          .join(" · ") || "Metadata pending"}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${gradeBadgeClasses(
                        snap.completeness.grade
                      )}`}
                    >
                      {snap.completenessScore}% · {snap.completeness.grade}
                    </span>
                  </div>

                  {/* Completeness progress bar */}
                  <div className="w-full h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-amber-500 to-emerald-400"
                      style={{ width: `${snap.completenessScore}%` }}
                    />
                  </div>

                  {/* Stats row */}
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-zinc-950/70 border border-zinc-800/80 p-2">
                      <div className="flex items-center justify-center gap-1 text-xs text-zinc-400">
                        <Users className="w-3.5 h-3.5 text-indigo-400" />
                        <span>Cast</span>
                      </div>
                      <div className="text-sm font-bold text-white mt-0.5">
                        {snap.totalCastCount}
                      </div>
                    </div>
                    <div className="rounded-xl bg-zinc-950/70 border border-zinc-800/80 p-2">
                      <div className="flex items-center justify-center gap-1 text-xs text-zinc-400">
                        <Layers className="w-3.5 h-3.5 text-amber-400" />
                        <span>Scenes</span>
                      </div>
                      <div className="text-sm font-bold text-white mt-0.5">
                        {snap.blockingSummary.totalScenes}
                      </div>
                    </div>
                    <div className="rounded-xl bg-zinc-950/70 border border-zinc-800/80 p-2">
                      <div className="flex items-center justify-center gap-1 text-xs text-zinc-400">
                        <Music className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Songs</span>
                      </div>
                      <div className="text-sm font-bold text-white mt-0.5">
                        {snap.blockingSummary.musicalNumberCount}
                      </div>
                    </div>
                  </div>

                  {snap.revivalNotes.whatWorked && (
                    <p className="text-xs text-zinc-300 line-clamp-2 bg-zinc-950/50 rounded-lg p-2.5 border border-zinc-800/60">
                      <span className="text-emerald-400 font-semibold">Worked: </span>
                      {snap.revivalNotes.whatWorked}
                    </p>
                  )}

                  {snap.revivalTags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {snap.revivalTags.slice(0, 5).map((tag) => (
                        <span
                          key={tag}
                          className="px-2 py-0.5 rounded-full text-[11px] bg-zinc-800 text-zinc-300"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Card actions */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-800/80">
                  <button
                    type="button"
                    onClick={() => openInspector(snap)}
                    className="flex-1 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-white transition cursor-pointer"
                  >
                    Inspect
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportBundle(snap)}
                    title="Export portable JSON revival bundle"
                    className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200 transition cursor-pointer inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => openCloneModal(snap)}
                    className="flex-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition cursor-pointer inline-flex items-center justify-center gap-1"
                  >
                    <CopyPlus className="w-3.5 h-3.5" />
                    Clone Revival
                  </button>
                </div>
              </article>
            ))}
          </section>
        )}

        {/* Recent Revival Clones History */}
        {vault.revivalClones.length > 0 && (
          <section className="rounded-2xl bg-zinc-900/60 border border-zinc-800 p-5 space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-400" />
              Recent Revival Blueprints Seeded
            </h2>
            <div className="divide-y divide-zinc-800/70">
              {vault.revivalClones.slice(0, 6).map((clone) => (
                <div
                  key={clone.cloneId}
                  className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm"
                >
                  <div>
                    <span className="font-semibold text-white">{clone.newTitle}</span>
                    <span className="text-zinc-400 text-xs ml-2">
                      from {clone.sourceTitle} · {clone.seededRoleCount} roles ·{" "}
                      {clone.seededSceneCount} scenes
                    </span>
                  </div>
                  <Link
                    href={`/${tenantSlug}/production/${clone.newProductionId}/casting`}
                    className="text-xs font-semibold text-indigo-400 hover:text-indigo-300"
                  >
                    Open Production #{clone.newProductionId} →
                  </Link>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Archive Production Modal */}
      {showArchiveModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-zinc-900 border border-zinc-800 p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div>
                <h2 className="text-lg font-bold text-white">Archive Production to Vault</h2>
                <p className="text-xs text-zinc-400">
                  Captures an immutable snapshot with all student &amp; family PII automatically
                  stripped.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowArchiveModal(false)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleArchiveSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1">
                  Production to Archive
                </label>
                <select
                  value={archiveProdId}
                  onChange={(e) => setArchiveProdId(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white"
                >
                  {productions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} {p.seasonName ? `(${p.seasonName})` : ""} · {p.castCount} cast ·{" "}
                      {p.sceneCount} scenes {archivedProdIds.has(p.id) ? " [Already Archived]" : ""}
                    </option>
                  ))}
                </select>
                {archivedProdIds.has(archiveProdId) && (
                  <label className="mt-2 flex items-center gap-2 text-xs text-amber-300">
                    <input
                      type="checkbox"
                      checked={allowDuplicate}
                      onChange={(e) => setAllowDuplicate(e.target.checked)}
                    />
                    Create an additional archive snapshot for this production
                  </label>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1">
                    What Worked Well
                  </label>
                  <textarea
                    rows={3}
                    value={archiveNotes.whatWorked}
                    onChange={(e) =>
                      setArchiveNotes((n) => ({ ...n, whatWorked: e.target.value }))
                    }
                    placeholder="Strong ensemble staging, pacing highlights..."
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1">
                    Warnings for Next Time
                  </label>
                  <textarea
                    rows={3}
                    value={archiveNotes.warningsForNextTime}
                    onChange={(e) =>
                      setArchiveNotes((n) => ({ ...n, warningsForNextTime: e.target.value }))
                    }
                    placeholder="Tight quick-change in Act 2, extra mic packs needed..."
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1">
                    Budget &amp; Licensing Tips
                  </label>
                  <textarea
                    rows={2}
                    value={archiveNotes.budgetTips}
                    onChange={(e) =>
                      setArchiveNotes((n) => ({ ...n, budgetTips: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1">
                    Set &amp; Costume Tips
                  </label>
                  <textarea
                    rows={2}
                    value={archiveNotes.setTips}
                    onChange={(e) => setArchiveNotes((n) => ({ ...n, setTips: e.target.value }))}
                    placeholder="Modular rolling platforms, rental sources..."
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1">
                    Costume Notes
                  </label>
                  <input
                    type="text"
                    value={archiveNotes.costumeTips}
                    onChange={(e) =>
                      setArchiveNotes((n) => ({ ...n, costumeTips: e.target.value }))
                    }
                    placeholder="Base layers, specialty pieces..."
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1">
                    Revival Tags (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={archiveTagsInput}
                    onChange={(e) => setArchiveTagsInput(e.target.value)}
                    placeholder="large-cast, crowd-pleaser, junior-friendly"
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setShowArchiveModal(false)}
                  className="px-4 py-2 rounded-xl bg-zinc-800 text-sm text-zinc-200 hover:bg-zinc-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-semibold text-sm cursor-pointer"
                >
                  {isPending ? "Archiving..." : "Capture Snapshot"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Snapshot Inspector Modal */}
      {inspectedSnapshot && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl bg-zinc-900 border border-zinc-800 p-6 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-zinc-800 pb-4">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-xl font-bold text-white">
                    {inspectedSnapshot.metadata.title}
                  </h2>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${gradeBadgeClasses(
                      inspectedSnapshot.completeness.grade
                    )}`}
                  >
                    {inspectedSnapshot.completenessScore}% · {inspectedSnapshot.completeness.grade}
                  </span>
                  {inspectedSnapshot.piiAudit.verifiedClean && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      <CheckCircle2 className="w-3 h-3" />
                      PII Verified Clean
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-400 mt-1">
                  {[
                    inspectedSnapshot.metadata.season,
                    inspectedSnapshot.metadata.sessionLabel,
                    inspectedSnapshot.metadata.venue,
                    inspectedSnapshot.metadata.openingNight &&
                      `Opened ${inspectedSnapshot.metadata.openingNight}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedSnapshotId(null)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Blocking & Cue Telemetry */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center">
              {[
                { label: "Total Cast", value: inspectedSnapshot.totalCastCount },
                { label: "Scenes", value: inspectedSnapshot.blockingSummary.totalScenes },
                {
                  label: "Musical Numbers",
                  value: inspectedSnapshot.blockingSummary.musicalNumberCount,
                },
                { label: "Blocking Beats", value: inspectedSnapshot.blockingSummary.totalBeats },
                {
                  label: "Tech/Script Cues",
                  value:
                    inspectedSnapshot.blockingSummary.lightingCueCount +
                    inspectedSnapshot.blockingSummary.soundCueCount +
                    inspectedSnapshot.blockingSummary.scriptCueCount,
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl bg-zinc-950 border border-zinc-800 p-3"
                >
                  <div className="text-[11px] text-zinc-400">{stat.label}</div>
                  <div className="text-lg font-bold text-white mt-0.5">{stat.value}</div>
                </div>
              ))}
            </div>

            {/* Roles & Scenes */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="rounded-xl bg-zinc-950/70 border border-zinc-800 p-4 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                  Role Blueprints ({inspectedSnapshot.roles.length})
                </h3>
                {inspectedSnapshot.roles.length === 0 ? (
                  <p className="text-xs text-zinc-500">No role blueprints recorded.</p>
                ) : (
                  <div className="max-h-56 overflow-y-auto divide-y divide-zinc-800/70 text-xs">
                    {inspectedSnapshot.roles.map((r, i) => (
                      <div key={`${r.roleName}-${i}`} className="py-2 flex justify-between gap-2">
                        <div>
                          <div className="font-semibold text-zinc-100">{r.roleName}</div>
                          <div className="text-zinc-400">
                            {[r.tier, r.vocalRange, r.genderNotes].filter(Boolean).join(" · ")}
                          </div>
                        </div>
                        <span className="text-zinc-400 shrink-0">×{r.assignedCount}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl bg-zinc-950/70 border border-zinc-800 p-4 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                  Scenes &amp; Musical Numbers ({inspectedSnapshot.scenes.length})
                </h3>
                {inspectedSnapshot.scenes.length === 0 ? (
                  <p className="text-xs text-zinc-500">No scenes recorded.</p>
                ) : (
                  <div className="max-h-56 overflow-y-auto divide-y divide-zinc-800/70 text-xs">
                    {inspectedSnapshot.scenes.map((sc, i) => (
                      <div key={`${sc.sceneName}-${i}`} className="py-2 flex justify-between gap-2">
                        <div>
                          <div className="font-semibold text-zinc-100">
                            {sc.sceneName}{" "}
                            {sc.isMusicalNumber && (
                              <span className="text-emerald-400 font-normal">(Musical)</span>
                            )}
                          </div>
                          <div className="text-zinc-400">
                            {[sc.act, sc.pages && `pp. ${sc.pages}`, `${sc.beatCount} beats`]
                              .filter(Boolean)
                              .join(" · ")}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Creative Team Roles */}
            {inspectedSnapshot.creativeTeamRoles.length > 0 && (
              <div className="rounded-xl bg-zinc-950/70 border border-zinc-800 p-4 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                  Production / Creative Team Roles
                </h3>
                <div className="flex flex-wrap gap-2">
                  {inspectedSnapshot.creativeTeamRoles.map((t) => (
                    <span
                      key={`${t.roleName}-${t.department}`}
                      className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-200"
                    >
                      {t.roleName} ({t.department}) ×{t.headcount}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Director Post-Mortem & Revival Notes */}
            <div className="rounded-xl bg-zinc-950/70 border border-zinc-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                  Director Post-Mortem &amp; Revival Notes
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingNotes((v) => !v)}
                  className="text-xs text-amber-400 hover:text-amber-300 font-semibold cursor-pointer"
                >
                  {editingNotes ? "Cancel Edit" : "Edit Notes & Tags"}
                </button>
              </div>

              {editingNotes ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <textarea
                      rows={2}
                      value={editNotesDraft.whatWorked}
                      onChange={(e) =>
                        setEditNotesDraft((d) => ({ ...d, whatWorked: e.target.value }))
                      }
                      placeholder="What worked..."
                      className="px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-white"
                    />
                    <textarea
                      rows={2}
                      value={editNotesDraft.warningsForNextTime}
                      onChange={(e) =>
                        setEditNotesDraft((d) => ({
                          ...d,
                          warningsForNextTime: e.target.value,
                        }))
                      }
                      placeholder="Warnings for next time..."
                      className="px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-white"
                    />
                    <textarea
                      rows={2}
                      value={editNotesDraft.budgetTips}
                      onChange={(e) =>
                        setEditNotesDraft((d) => ({ ...d, budgetTips: e.target.value }))
                      }
                      placeholder="Budget tips..."
                      className="px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-white"
                    />
                    <textarea
                      rows={2}
                      value={editNotesDraft.setTips}
                      onChange={(e) =>
                        setEditNotesDraft((d) => ({ ...d, setTips: e.target.value }))
                      }
                      placeholder="Set tips..."
                      className="px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-white"
                    />
                  </div>
                  <input
                    type="text"
                    value={editNotesDraft.costumeTips}
                    onChange={(e) =>
                      setEditNotesDraft((d) => ({ ...d, costumeTips: e.target.value }))
                    }
                    placeholder="Costume tips..."
                    className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={editTagsDraft}
                    onChange={(e) => setEditTagsDraft(e.target.value)}
                    placeholder="Revival tags (comma-separated)"
                    className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-white"
                  />
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleSaveNotes(inspectedSnapshot.snapshotId)}
                    className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer"
                  >
                    {isPending ? "Saving..." : "Save Notes"}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <div className="text-zinc-400 font-semibold">What Worked</div>
                    <p className="text-zinc-200 mt-0.5">
                      {inspectedSnapshot.revivalNotes.whatWorked || "—"}
                    </p>
                  </div>
                  <div>
                    <div className="text-zinc-400 font-semibold">Warnings for Next Time</div>
                    <p className="text-zinc-200 mt-0.5">
                      {inspectedSnapshot.revivalNotes.warningsForNextTime || "—"}
                    </p>
                  </div>
                  <div>
                    <div className="text-zinc-400 font-semibold">Budget Tips</div>
                    <p className="text-zinc-200 mt-0.5">
                      {inspectedSnapshot.revivalNotes.budgetTips || "—"}
                    </p>
                  </div>
                  <div>
                    <div className="text-zinc-400 font-semibold">Set &amp; Costume Tips</div>
                    <p className="text-zinc-200 mt-0.5">
                      {[
                        inspectedSnapshot.revivalNotes.setTips,
                        inspectedSnapshot.revivalNotes.costumeTips,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => handleDeleteSnapshot(inspectedSnapshot)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-300 border border-red-500/30 text-xs font-semibold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Snapshot
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleExportBundle(inspectedSnapshot)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-white cursor-pointer"
                >
                  <FileJson className="w-4 h-4" />
                  Export Revival Bundle (.json)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = inspectedSnapshot;
                    setInspectedSnapshotId(null);
                    openCloneModal(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white cursor-pointer"
                >
                  <CopyPlus className="w-4 h-4" />
                  Clone Revival Blueprint
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Clone Revival Blueprint Modal */}
      {cloneTarget && clonePreview && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-2xl bg-zinc-900 border border-zinc-800 p-6 space-y-4">
            <div className="flex items-start justify-between border-b border-zinc-800 pb-3">
              <div>
                <h2 className="text-lg font-bold text-white">Clone Revival Blueprint</h2>
                <p className="text-xs text-zinc-400">
                  Seeds a new Planning production from &ldquo;{cloneTarget.metadata.title}&rdquo;.
                  Student assignments, old dates, and show IDs are cleared.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCloneTarget(null)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl bg-indigo-500/10 border border-indigo-500/30 p-3 text-xs text-indigo-200 space-y-1">
              <div className="font-semibold">Template Preview (Clean Revival Seed)</div>
              <div>
                Preserves: {clonePreview.roleBlueprints.length} role blueprints ·{" "}
                {clonePreview.sceneTemplates.length} scenes/songs ·{" "}
                {clonePreview.creativeTeamRoles.length} creative team roles · revival notes
              </div>
              <div className="text-emerald-300">
                Cleared: 0 student assignments · all rehearsal/show dates null · fresh production ID
              </div>
            </div>

            <form onSubmit={handleCloneSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1">
                  New Production Title
                </label>
                <input
                  type="text"
                  required
                  value={cloneTitle}
                  onChange={(e) => setCloneTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1">
                    Target Season
                  </label>
                  <select
                    value={cloneSeasonId}
                    onChange={(e) => setCloneSeasonId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white"
                  >
                    <option value="">Unassigned</option>
                    {seasons.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1">
                    Session Label
                  </label>
                  <input
                    type="text"
                    value={cloneSessionLabel}
                    onChange={(e) => setCloneSessionLabel(e.target.value)}
                    placeholder="e.g. Spring 2027"
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1">
                    Target Venue
                  </label>
                  <select
                    value={cloneVenueId}
                    onChange={(e) => setCloneVenueId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white"
                  >
                    <option value="">TBD</option>
                    {venues.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1">
                    Production Type
                  </label>
                  <input
                    type="text"
                    value={cloneType}
                    onChange={(e) => setCloneType(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setCloneTarget(null)}
                  className="px-4 py-2 rounded-xl bg-zinc-800 text-sm text-zinc-200 hover:bg-zinc-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold text-sm cursor-pointer"
                >
                  {isPending ? "Seeding Production..." : "Seed Revival Production"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
