"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  Download,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
} from "lucide-react";
import {
  buildPresetDeckSheet,
  defaultLocationForDeckSide,
  exportPresetDeckSheetCsv,
  type PresetDeckSceneInput,
  type PresetDeckSide,
  type PresetDeckStudentPlotInput,
  type ProductionPresetDeckState,
} from "@/app/lib/preset-deck-helpers";
import {
  addManualPresetDeckItemAction,
  deleteManualPresetDeckItemAction,
  resetPresetDeckChecksAction,
  togglePresetDeckItemAction,
} from "@/app/actions/show-week";

interface PresetDeckClientProps {
  tenant: string;
  productionId: number;
  productionTitle: string;
  scenes: PresetDeckSceneInput[];
  studentPlots: PresetDeckStudentPlotInput[];
  initialDeckState: ProductionPresetDeckState;
}

const DECK_SIDE_FILTERS: Array<{ key: "ALL" | PresetDeckSide; label: string }> = [
  { key: "ALL", label: "All Sides" },
  { key: "SL", label: "SL" },
  { key: "SR", label: "SR" },
  { key: "ONSTAGE", label: "Onstage" },
  { key: "HAND_PROP", label: "Hand Props" },
];

const DECK_SIDE_BADGE: Record<PresetDeckSide, string> = {
  SL: "bg-sky-500/15 border-sky-400/40 text-sky-200",
  SR: "bg-purple-500/15 border-purple-400/40 text-purple-200",
  ONSTAGE: "bg-amber-500/15 border-amber-400/40 text-amber-200",
  HAND_PROP: "bg-emerald-500/15 border-emerald-400/40 text-emerald-200",
};

export default function PresetDeckClient({
  tenant,
  productionId,
  productionTitle,
  scenes,
  studentPlots,
  initialDeckState,
}: PresetDeckClientProps) {
  const [deckState, setDeckState] =
    useState<ProductionPresetDeckState>(initialDeckState);
  const [selectedSceneId, setSelectedSceneId] = useState<string>("all");
  const [sideFilter, setSideFilter] = useState<"ALL" | PresetDeckSide>("ALL");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Add manual deck item state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newSceneId, setNewSceneId] = useState<string>(
    scenes[0] ? String(scenes[0].id) : ""
  );
  const [newLabel, setNewLabel] = useState("");
  const [newSide, setNewSide] = useState<PresetDeckSide>("SL");
  const [newLocation, setNewLocation] = useState("");
  const [newAssignedTo, setNewAssignedTo] = useState("");
  const [newNotes, setNewNotes] = useState("");

  const sheet = useMemo(
    () =>
      buildPresetDeckSheet({
        scenes,
        studentPlots,
        manualItems: deckState.manualItems,
        checkedItemIds: deckState.checkedItemIds,
      }),
    [scenes, studentPlots, deckState]
  );

  const visibleScenes = useMemo(() => {
    return sheet.scenes
      .filter(
        (group) =>
          selectedSceneId === "all" || String(group.sceneId) === selectedSceneId
      )
      .map((group) => ({
        ...group,
        items:
          sideFilter === "ALL"
            ? group.items
            : group.items.filter((item) => item.deckSide === sideFilter),
      }))
      .filter((group) => group.items.length > 0 || selectedSceneId !== "all");
  }, [sheet.scenes, selectedSceneId, sideFilter]);

  const progressPct =
    sheet.summary.totalItems > 0
      ? Math.round((sheet.summary.checkedCount / sheet.summary.totalItems) * 100)
      : 0;

  const handleToggleItem = async (itemId: string, nextChecked: boolean) => {
    setErrorMsg(null);
    // Optimistic update for snappy iPad touch response
    setDeckState((prev) => {
      const set = new Set(prev.checkedItemIds);
      if (nextChecked) set.add(itemId);
      else set.delete(itemId);
      return { ...prev, checkedItemIds: Array.from(set) };
    });

    const res = await togglePresetDeckItemAction({
      tenant,
      productionId,
      itemId,
      checked: nextChecked,
    });
    if (!res.success || !res.state) {
      setErrorMsg(res.error || "Failed to save preset check-off.");
      return;
    }
    setDeckState(res.state);
  };

  const handleResetAll = async () => {
    if (sheet.summary.checkedCount === 0) return;
    if (!window.confirm("Reset all preset checkboxes for the next performance?")) {
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await resetPresetDeckChecksAction({ tenant, productionId });
      if (!res.success || !res.state) {
        setErrorMsg(res.error || "Failed to reset checkboxes.");
        return;
      }
      setDeckState(res.state);
    } finally {
      setBusy(false);
    }
  };

  const handleAddManualItem = async (event: React.FormEvent) => {
    event.preventDefault();
    const sid = Number(newSceneId);
    if (!Number.isInteger(sid) || sid <= 0 || !newLabel.trim()) return;

    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await addManualPresetDeckItemAction({
        tenant,
        productionId,
        sceneId: sid,
        label: newLabel.trim(),
        deckSide: newSide,
        locationLabel: newLocation.trim() || defaultLocationForDeckSide(newSide),
        assignedTo: newAssignedTo.trim(),
        notes: newNotes.trim(),
      });
      if (!res.success || !res.state) {
        setErrorMsg(res.error || "Failed to add preset item.");
        return;
      }
      setDeckState(res.state);
      setNewLabel("");
      setNewLocation("");
      setNewAssignedTo("");
      setNewNotes("");
      setShowAddForm(false);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteManualItem = async (itemId: string) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await deleteManualPresetDeckItemAction({
        tenant,
        productionId,
        itemId,
      });
      if (!res.success || !res.state) {
        setErrorMsg(res.error || "Failed to delete manual item.");
        return;
      }
      setDeckState(res.state);
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    const csv = exportPresetDeckSheetCsv(sheet);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `preset-deck-sheet-${productionId}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-white p-4 sm:p-6 pb-20 print:bg-white print:text-black">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Header */}
        <header className="bg-zinc-900/90 border border-white/10 rounded-3xl p-5 sm:p-6 shadow-xl space-y-4 print:border-zinc-300 print:bg-white print:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div className="flex items-center gap-2 text-xs font-bold text-zinc-400">
              <Link
                href={`/${tenant}/production/${productionId}/blocking`}
                className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
              >
                <ArrowLeft size={14} />
                Blocking Board
              </Link>
              <span className="text-zinc-700">•</span>
              <span className="text-zinc-300">{productionTitle}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm((prev) => !prev)}
                disabled={scenes.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-black uppercase tracking-wider text-zinc-950 transition-colors disabled:opacity-40"
              >
                <Plus size={13} />
                Add Deck Item
              </button>

              <button
                type="button"
                onClick={handleResetAll}
                disabled={busy || sheet.summary.checkedCount === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-white/10 text-xs font-bold text-zinc-200 transition-colors disabled:opacity-40"
              >
                <RotateCcw size={13} />
                Reset All
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={sheet.summary.totalItems === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-white/10 text-xs font-bold text-zinc-200 transition-colors disabled:opacity-40"
              >
                <Download size={13} />
                Export CSV
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-white/10 text-xs font-bold text-zinc-200 transition-colors"
              >
                <Printer size={13} />
                Print Deck Sheet
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
                Prop &amp; Furniture Preset Deck Sheet
              </h1>
              <p className="text-xs sm:text-sm text-zinc-400 print:text-zinc-600 mt-1">
                Auto-generated from 2D/3D Blocking Board placements, actor personal props, and deck crew notes.
              </p>
            </div>

            {sheet.summary.crossStageMoveCount > 0 && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-200 text-xs font-black">
                <ArrowLeftRight size={13} />
                {sheet.summary.crossStageMoveCount} Cross-Stage Move
                {sheet.summary.crossStageMoveCount === 1 ? "" : "s"}
              </span>
            )}
          </div>

          {/* Progress Bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-zinc-300 print:text-black">
                {sheet.summary.checkedCount} / {sheet.summary.totalItems} Preset Complete
              </span>
              <span className="font-mono text-emerald-400 print:text-black">
                {progressPct}%
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-zinc-950 border border-white/10 overflow-hidden print:hidden">
              <div
                className="h-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Scene & Deck Side Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 print:hidden">
            <select
              value={selectedSceneId}
              onChange={(e) => setSelectedSceneId(e.target.value)}
              aria-label="Filter by scene"
              className="rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-amber-400/50"
            >
              <option value="all">All Scenes ({sheet.scenes.length})</option>
              {sheet.scenes.map((g) => (
                <option key={g.sceneId} value={String(g.sceneId)}>
                  {g.sceneLabel} ({g.checkedCount}/{g.totalCount})
                </option>
              ))}
            </select>

            <div className="inline-flex flex-wrap p-1 rounded-2xl bg-zinc-950 border border-white/10 gap-1">
              {DECK_SIDE_FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setSideFilter(f.key)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider transition-colors ${
                    sideFilter === f.key
                      ? "bg-white text-zinc-950"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </header>

        {errorMsg && (
          <div className="rounded-2xl bg-red-500/15 border border-red-500/35 px-4 py-3 text-xs text-red-200 print:hidden">
            {errorMsg}
          </div>
        )}

        {/* Add Manual Deck Item Form */}
        {showAddForm && (
          <form
            onSubmit={handleAddManualItem}
            className="bg-zinc-900 border border-amber-500/30 rounded-3xl p-5 space-y-4 print:hidden"
          >
            <h2 className="text-xs font-black uppercase tracking-widest text-amber-300">
              Add Manual Deck-Crew Preset Item
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400">
                  Scene
                </label>
                <select
                  value={newSceneId}
                  onChange={(e) => setNewSceneId(e.target.value)}
                  className="w-full rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white"
                >
                  {scenes.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.act ? `${s.act} — ${s.sceneName}` : s.sceneName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400">
                  Prop / Furniture Item
                </label>
                <input
                  type="text"
                  required
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="e.g. Rolling Tea Cart"
                  className="w-full rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400">
                  Deck Side
                </label>
                <select
                  value={newSide}
                  onChange={(e) => setNewSide(e.target.value as PresetDeckSide)}
                  className="w-full rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white"
                >
                  <option value="SL">Stage Left (SL)</option>
                  <option value="SR">Stage Right (SR)</option>
                  <option value="ONSTAGE">Onstage Preset</option>
                  <option value="HAND_PROP">Hand Prop</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={newLocation}
                onChange={(e) => setNewLocation(e.target.value)}
                placeholder="Specific location (optional)"
                className="rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={newAssignedTo}
                onChange={(e) => setNewAssignedTo(e.target.value)}
                placeholder="Assigned crew / actor (optional)"
                className="rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="Notes (e.g. spike mark blue)"
                className="rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || !newLabel.trim()}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-black uppercase tracking-wider text-zinc-950 disabled:opacity-40"
              >
                Save Item
              </button>
            </div>
          </form>
        )}

        {/* Scene-by-Scene Checklists */}
        {visibleScenes.length === 0 ? (
          <div className="bg-zinc-900/70 border border-white/10 rounded-3xl p-10 text-center text-sm text-zinc-400">
            No preset items found for this filter. Add set pieces in the 2D/3D Blocking Board, log actor personal props, or click <strong>Add Deck Item</strong>.
          </div>
        ) : (
          <div className="space-y-4">
            {visibleScenes.map((group) => (
              <section
                key={group.sceneId}
                className="bg-zinc-900/80 border border-white/10 rounded-3xl overflow-hidden print:border-zinc-300 print:bg-white print:break-inside-avoid"
              >
                <div className="px-5 py-3.5 bg-zinc-900 border-b border-white/10 flex items-center justify-between gap-2 print:bg-zinc-100 print:border-zinc-300">
                  <h2 className="text-sm sm:text-base font-black tracking-tight">
                    Before {group.sceneLabel}
                  </h2>
                  <span className="text-xs font-mono text-zinc-400 print:text-zinc-700">
                    {group.checkedCount}/{group.totalCount} preset
                  </span>
                </div>

                <div className="divide-y divide-white/5 print:divide-zinc-200">
                  {group.items.map((item) => (
                    <div
                      key={item.id}
                      className={`px-4 sm:px-5 py-3.5 flex items-center gap-3.5 transition-colors ${
                        item.checked ? "bg-emerald-500/[0.04]" : "hover:bg-white/[0.02]"
                      }`}
                    >
                      {/* Large touch-friendly iPad checkbox */}
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={item.checked}
                        onClick={() => handleToggleItem(item.id, !item.checked)}
                        className={`w-8 h-8 rounded-xl border-2 flex items-center justify-center shrink-0 transition-all print:border-black ${
                          item.checked
                            ? "bg-emerald-500 border-emerald-400 text-zinc-950"
                            : "bg-zinc-950 border-white/25 hover:border-emerald-400/60"
                        }`}
                      >
                        {item.checked && <Check size={18} strokeWidth={3} />}
                      </button>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-sm sm:text-base font-bold ${
                              item.checked ? "line-through text-zinc-500" : "text-white print:text-black"
                            }`}
                          >
                            {item.label}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-lg border text-[10px] font-black uppercase tracking-wider ${DECK_SIDE_BADGE[item.deckSide]} print:border-zinc-400 print:text-black`}
                          >
                            {item.deckSide === "HAND_PROP" ? "Hand Prop" : item.deckSide}
                          </span>
                          {item.crossStageMove && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/20 border border-amber-400/50 text-[10px] font-black text-amber-200 print:text-black">
                              <ArrowLeftRight size={10} />
                              {item.crossStageMove}
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-zinc-400 print:text-zinc-700">
                          {item.locationLabel}
                          {item.assignedTo ? ` • ${item.assignedTo}` : ""}
                          {item.notes ? ` — ${item.notes}` : ""}
                        </p>
                      </div>

                      {item.source === "manual" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeleteManualItem(item.id)}
                          aria-label={`Delete ${item.label}`}
                          className="p-2 rounded-xl text-zinc-500 hover:text-red-300 hover:bg-red-500/10 transition-colors print:hidden"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
