"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Mail,
  Search,
  Users,
  X,
  XCircle,
} from "lucide-react";
import {
  formatDailyCallCsv,
  formatDailyCallPlainText,
  resolveCalledCastWithConflicts,
  type ConflictSeverity,
} from "@/app/lib/daily-call-helpers";
import {
  sendDailyCallEmailAction,
  type DailyCallBundleDto,
} from "@/app/actions/daily-call";

interface DailyCallClientProps {
  tenant: string;
  bundle: DailyCallBundleDto;
}

export default function DailyCallClient({ tenant, bundle }: DailyCallClientProps) {
  const initialEvent = bundle.events[0] ?? null;

  const [selectedEventId, setSelectedEventId] = useState<string>(
    initialEvent ? String(initialEvent.id) : "custom"
  );
  const [eventTitle, setEventTitle] = useState(
    initialEvent?.eventType || "Rehearsal"
  );
  const [eventDate, setEventDate] = useState(
    initialEvent?.eventDate || new Date().toISOString().slice(0, 10)
  );
  const [startTime, setStartTime] = useState(initialEvent?.startTime || "18:00");
  const [endTime, setEndTime] = useState(initialEvent?.endTime || "21:00");
  const [selectedSceneIds, setSelectedSceneIds] = useState<number[]>(() => {
    if (initialEvent && initialEvent.linkedSceneIds.length > 0) {
      return initialEvent.linkedSceneIds;
    }
    return bundle.scenes.slice(0, 3).map((s) => s.id);
  });

  const [sceneSearch, setSceneSearch] = useState("");
  const [severityFilter, setSeverityFilter] = useState<"all" | ConflictSeverity>("all");
  const [copiedNotice, setCopiedNotice] = useState(false);

  // Send Email Modal state
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState(initialEvent?.notes || "");
  const [confirmWithConflicts, setConfirmWithConflicts] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailFeedback, setEmailFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const handleSelectEvent = (rawValue: string) => {
    setSelectedEventId(rawValue);
    if (rawValue === "custom") return;
    const found = bundle.events.find((e) => String(e.id) === rawValue);
    if (!found) return;
    setEventTitle(found.eventType || "Rehearsal");
    if (found.eventDate) setEventDate(found.eventDate);
    if (found.startTime) setStartTime(found.startTime);
    if (found.endTime) setEndTime(found.endTime);
    if (found.notes) setNotes(found.notes);
    if (found.linkedSceneIds.length > 0) {
      setSelectedSceneIds(found.linkedSceneIds);
    }
  };

  const toggleScene = (sceneId: number) => {
    setSelectedSceneIds((prev) =>
      prev.includes(sceneId) ? prev.filter((id) => id !== sceneId) : [...prev, sceneId]
    );
  };

  const filteredScenes = useMemo(() => {
    const q = sceneSearch.trim().toLowerCase();
    if (!q) return bundle.scenes;
    return bundle.scenes.filter(
      (s) =>
        s.sceneName.toLowerCase().includes(q) || s.act.toLowerCase().includes(q)
    );
  }, [bundle.scenes, sceneSearch]);

  const numericEventId =
    selectedEventId !== "custom" && Number.isFinite(Number(selectedEventId))
      ? Number(selectedEventId)
      : null;

  const crossCheck = useMemo(
    () =>
      resolveCalledCastWithConflicts({
        selectedSceneIds,
        scenes: bundle.scenes,
        cast: bundle.cast,
        conflicts: bundle.conflicts,
        eventId: numericEventId,
        eventDate,
        callStartTime: startTime,
        callEndTime: endTime,
      }),
    [
      selectedSceneIds,
      bundle.scenes,
      bundle.cast,
      bundle.conflicts,
      numericEventId,
      eventDate,
      startTime,
      endTime,
    ]
  );

  const selectedSceneNames = useMemo(() => {
    const set = new Set(selectedSceneIds);
    return bundle.scenes
      .filter((s) => set.has(s.id))
      .map((s) => (s.act ? `${s.act}: ${s.sceneName}` : s.sceneName));
  }, [bundle.scenes, selectedSceneIds]);

  const visibleEntries = useMemo(() => {
    if (severityFilter === "all") return crossCheck.entries;
    return crossCheck.entries.filter((e) => e.severity === severityFilter);
  }, [crossCheck.entries, severityFilter]);

  const handleCopyPlainText = async () => {
    const text = formatDailyCallPlainText({
      productionTitle: bundle.productionTitle,
      eventTitle,
      eventDate,
      startTime,
      endTime,
      location,
      notes,
      selectedSceneNames,
      result: crossCheck,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 2500);
    } catch {
      // Fallback ignored
    }
  };

  const handleExportCsv = () => {
    const csv = formatDailyCallCsv({
      productionTitle: bundle.productionTitle,
      eventTitle,
      eventDate,
      startTime,
      endTime,
      location,
      notes,
      selectedSceneNames,
      result: crossCheck,
    });
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `daily-call-${eventDate || "rehearsal"}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleSendEmail = async (event: React.FormEvent) => {
    event.preventDefault();
    setEmailFeedback(null);
    setSendingEmail(true);
    try {
      const res = await sendDailyCallEmailAction({
        tenant,
        productionId: bundle.productionId,
        eventId: numericEventId,
        eventTitle: eventTitle.trim() || "Rehearsal",
        eventDate,
        startTime,
        endTime,
        location,
        notes,
        selectedSceneIds,
        confirmWithConflicts,
      });
      if (!res.success) {
        setEmailFeedback({
          type: "error",
          text: res.error || "Failed to send Daily Call email.",
        });
        return;
      }
      setEmailFeedback({
        type: "success",
        text: `Daily Call sent to ${res.recipientCount} verified recipient(s).`,
      });
    } catch {
      setEmailFeedback({
        type: "error",
        text: "Unexpected error sending Daily Call email.",
      });
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-white p-4 sm:p-6 pb-20">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <header className="bg-zinc-900/90 border border-white/10 rounded-3xl p-5 sm:p-6 shadow-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-bold text-zinc-400">
              <Link
                href={`/${tenant}/production/${bundle.productionId}/cast`}
                className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
              >
                <ArrowLeft size={14} />
                Production Hub
              </Link>
              <span className="text-zinc-700">•</span>
              <span className="text-zinc-300">{bundle.productionTitle}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyPlainText}
                disabled={crossCheck.summary.totalCalled === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-white/10 text-xs font-bold text-zinc-200 transition-colors disabled:opacity-40"
              >
                {copiedNotice ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                {copiedNotice ? "Copied!" : "Copy Daily Call"}
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={crossCheck.summary.totalCalled === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-white/10 text-xs font-bold text-zinc-200 transition-colors disabled:opacity-40"
              >
                <Download size={13} />
                Export CSV
              </button>

              <button
                type="button"
                onClick={() => {
                  setEmailFeedback(null);
                  setConfirmWithConflicts(false);
                  setEmailModalOpen(true);
                }}
                disabled={crossCheck.summary.totalCalled === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-black uppercase tracking-wider text-white shadow-lg transition-colors disabled:opacity-40"
              >
                <Mail size={13} />
                Send Daily Call
              </button>
            </div>
          </div>

          <div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              Daily Call &amp; Conflict Cross-Checker
            </h1>
            <p className="text-xs sm:text-sm text-zinc-400 mt-1">
              Select a rehearsal date and scenes to resolve called cast members and flag overlapping family conflicts before publishing.
            </p>
          </div>

          {/* Rehearsal Event & Time Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
            <div className="space-y-1">
              <label htmlFor="daily-call-event" className="block text-[10px] font-black uppercase tracking-widest text-zinc-400">
                Rehearsal Event
              </label>
              <select
                id="daily-call-event"
                value={selectedEventId}
                onChange={(e) => handleSelectEvent(e.target.value)}
                className="w-full rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              >
                {bundle.events.map((ev) => (
                  <option key={ev.id} value={String(ev.id)}>
                    {ev.eventDate} • {ev.eventType} ({ev.startTime || "TBD"})
                  </option>
                ))}
                <option value="custom">Custom / Ad-Hoc Call</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="daily-call-date" className="block text-[10px] font-black uppercase tracking-widest text-zinc-400">
                Date
              </label>
              <div className="relative">
                <Calendar size={13} className="absolute left-3 top-2.5 text-zinc-500" />
                <input
                  id="daily-call-date"
                  type="date"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="w-full rounded-xl bg-zinc-950 border border-white/15 pl-8 pr-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="daily-call-start" className="block text-[10px] font-black uppercase tracking-widest text-zinc-400">
                Call Start
              </label>
              <div className="relative">
                <Clock size={13} className="absolute left-3 top-2.5 text-zinc-500" />
                <input
                  id="daily-call-start"
                  type="text"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  placeholder="18:00 or 6:00 PM"
                  className="w-full rounded-xl bg-zinc-950 border border-white/15 pl-8 pr-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400">
                Call End
              </label>
              <div className="relative">
                <Clock size={13} className="absolute left-3 top-2.5 text-zinc-500" />
                <input
                  type="text"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  placeholder="21:00 or 9:00 PM"
                  className="w-full rounded-xl bg-zinc-950 border border-white/15 pl-8 pr-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                />
              </div>
            </div>
          </div>
        </header>

        {/* Conflict Alert Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setSeverityFilter("all")}
            className={`rounded-2xl p-4 border text-left transition-all ${
              severityFilter === "all"
                ? "bg-zinc-900 border-white/30 ring-1 ring-white/20"
                : "bg-zinc-900/60 border-white/10 hover:border-white/20"
            }`}
          >
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span className="font-bold uppercase tracking-wider">Total Called</span>
              <Users size={15} />
            </div>
            <p className="text-2xl font-black text-white mt-1">
              {crossCheck.summary.totalCalled}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setSeverityFilter("clear")}
            className={`rounded-2xl p-4 border text-left transition-all ${
              severityFilter === "clear"
                ? "bg-emerald-950/50 border-emerald-400/60"
                : "bg-zinc-900/60 border-white/10 hover:border-emerald-500/30"
            }`}
          >
            <div className="flex items-center justify-between text-xs text-emerald-300">
              <span className="font-bold uppercase tracking-wider">Clear</span>
              <CheckCircle2 size={15} />
            </div>
            <p className="text-2xl font-black text-emerald-200 mt-1">
              {crossCheck.summary.clearCount}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setSeverityFilter("partial")}
            className={`rounded-2xl p-4 border text-left transition-all ${
              severityFilter === "partial"
                ? "bg-amber-950/50 border-amber-400/60"
                : "bg-zinc-900/60 border-white/10 hover:border-amber-500/30"
            }`}
          >
            <div className="flex items-center justify-between text-xs text-amber-300">
              <span className="font-bold uppercase tracking-wider">Partial Conflict</span>
              <AlertTriangle size={15} />
            </div>
            <p className="text-2xl font-black text-amber-200 mt-1">
              {crossCheck.summary.partialCount}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setSeverityFilter("full")}
            className={`rounded-2xl p-4 border text-left transition-all ${
              severityFilter === "full"
                ? "bg-rose-950/50 border-rose-400/60"
                : "bg-zinc-900/60 border-white/10 hover:border-rose-500/30"
            }`}
          >
            <div className="flex items-center justify-between text-xs text-rose-300">
              <span className="font-bold uppercase tracking-wider">Full Conflict</span>
              <XCircle size={15} />
            </div>
            <p className="text-2xl font-black text-rose-200 mt-1">
              {crossCheck.summary.fullCount}
            </p>
          </button>
        </div>

        {/* Main 2-column workspace: Scene Selector + Cross-Checked Cast */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Scene Selector */}
          <aside className="lg:col-span-4 bg-zinc-900/80 border border-white/10 rounded-3xl p-4 space-y-3 h-fit">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-black uppercase tracking-widest text-zinc-300">
                Scenes ({selectedSceneIds.length}/{bundle.scenes.length})
              </h2>
              <div className="flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setSelectedSceneIds(bundle.scenes.map((s) => s.id))}
                  className="text-blue-400 hover:text-blue-300 font-bold"
                >
                  All
                </button>
                <span className="text-zinc-600">/</span>
                <button
                  type="button"
                  onClick={() => setSelectedSceneIds([])}
                  className="text-zinc-400 hover:text-white font-bold"
                >
                  None
                </button>
              </div>
            </div>

            <div className="relative">
              <Search size={13} className="absolute left-3 top-2.5 text-zinc-500" />
              <input
                type="text"
                value={sceneSearch}
                onChange={(e) => setSceneSearch(e.target.value)}
                placeholder="Filter scenes..."
                className="w-full rounded-xl bg-zinc-950 border border-white/10 pl-8 pr-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              />
            </div>

            <div className="space-y-1.5 max-h-[28rem] overflow-y-auto pr-1">
              {filteredScenes.length === 0 ? (
                <p className="text-xs text-zinc-500 py-6 text-center">
                  No matching scenes found.
                </p>
              ) : (
                filteredScenes.map((scene) => {
                  const checked = selectedSceneIds.includes(scene.id);
                  return (
                    <label
                      key={scene.id}
                      className={`flex items-start gap-2.5 px-3 py-2.5 rounded-xl border cursor-pointer transition-colors ${
                        checked
                          ? "bg-blue-500/10 border-blue-400/40 text-white"
                          : "bg-zinc-950/50 border-white/5 text-zinc-300 hover:border-white/15"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleScene(scene.id)}
                        className="mt-0.5 h-3.5 w-3.5 accent-blue-500 rounded"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold leading-snug">
                          {scene.sceneName}
                        </p>
                        {scene.act && (
                          <p className="text-[10px] text-zinc-400 uppercase tracking-wider">
                            {scene.act}
                          </p>
                        )}
                      </div>
                    </label>
                  );
                })
              )}
            </div>
          </aside>

          {/* Called Cast & Conflict Table */}
          <section className="lg:col-span-8 bg-zinc-900/80 border border-white/10 rounded-3xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-black uppercase tracking-widest text-zinc-300">
                Called Cast ({visibleEntries.length})
              </h2>
              {crossCheck.summary.fullCount > 0 && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/15 border border-rose-400/40 text-[11px] font-bold text-rose-200">
                  <AlertTriangle size={12} />
                  {crossCheck.summary.fullCount} full conflict(s) detected
                </span>
              )}
            </div>

            {visibleEntries.length === 0 ? (
              <div className="p-10 text-center text-sm text-zinc-500">
                {selectedSceneIds.length === 0
                  ? "Select one or more scenes on the left to build the Daily Call."
                  : "No called actors match the selected conflict filter."}
              </div>
            ) : (
              <div className="divide-y divide-white/5">
                {visibleEntries.map((entry) => {
                  const badgeClass =
                    entry.severity === "full"
                      ? "bg-rose-500/15 border-rose-400/45 text-rose-200"
                      : entry.severity === "partial"
                      ? "bg-amber-500/15 border-amber-400/45 text-amber-200"
                      : "bg-emerald-500/15 border-emerald-400/40 text-emerald-200";

                  return (
                    <div
                      key={entry.personId}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white/[0.02]"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-white">
                            {entry.name}
                          </span>
                          {entry.roles.length > 0 && (
                            <span className="text-[11px] text-zinc-400">
                              ({entry.roles.join(", ")})
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-400 truncate">
                          Scenes: {entry.calledScenes.join(" • ")}
                        </p>
                      </div>

                      <div className="flex flex-col sm:items-end gap-1 shrink-0">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-[11px] font-black uppercase tracking-wider w-fit ${badgeClass}`}
                        >
                          {entry.severity === "full"
                            ? "Full Conflict"
                            : entry.severity === "partial"
                            ? "Partial Conflict"
                            : "Clear"}
                        </span>
                        {entry.conflictSummary && (
                          <p className="text-[11px] text-zinc-300 max-w-xs sm:text-right">
                            {entry.conflictSummary}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Send Daily Call Email Modal */}
      {emailModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Send Daily Call Email"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !sendingEmail) setEmailModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-3xl bg-zinc-900 border border-white/15 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-zinc-950/60">
              <div className="flex items-center gap-2">
                <Mail size={16} className="text-blue-400" />
                <h3 className="text-sm font-black text-white">Send Daily Call Email</h3>
              </div>
              <button
                type="button"
                disabled={sendingEmail}
                onClick={() => setEmailModalOpen(false)}
                className="p-1.5 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSendEmail} className="p-5 space-y-4">
              <div className="rounded-xl bg-zinc-950/80 border border-white/10 px-3.5 py-2.5 text-xs text-zinc-300 space-y-0.5">
                <p className="font-bold text-white">
                  {eventTitle} • {eventDate} ({startTime}–{endTime})
                </p>
                <p className="text-zinc-400">
                  {crossCheck.summary.totalCalled} called cast members across{" "}
                  {selectedSceneIds.length} scene(s). Student &amp; guardian emails are resolved directly from Postgres.
                </p>
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400">
                  Location / Room
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. Main Sanctuary / Studio B"
                  className="w-full rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400">
                  Rehearsal Notes
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Bring character shoes, pencils, and water..."
                  className="w-full rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                />
              </div>

              {crossCheck.summary.fullCount > 0 && (
                <label className="flex items-start gap-2.5 rounded-xl bg-rose-500/10 border border-rose-400/40 p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmWithConflicts}
                    onChange={(e) => setConfirmWithConflicts(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-rose-500 rounded"
                  />
                  <span className="text-xs text-rose-200 leading-snug">
                    I acknowledge that{" "}
                    <strong>{crossCheck.summary.fullCount} called actor(s)</strong> have a full conflict for this rehearsal and still want to send the Daily Call.
                  </span>
                </label>
              )}

              {emailFeedback && (
                <p
                  className={`rounded-xl px-3 py-2 text-xs border ${
                    emailFeedback.type === "success"
                      ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-200"
                      : "bg-red-500/15 border-red-400/40 text-red-200"
                  }`}
                >
                  {emailFeedback.text}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  disabled={sendingEmail}
                  onClick={() => setEmailModalOpen(false)}
                  className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={
                    sendingEmail ||
                    (crossCheck.summary.fullCount > 0 && !confirmWithConflicts)
                  }
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-black uppercase tracking-wider text-white disabled:opacity-40"
                >
                  {sendingEmail ? "Sending..." : "Send Email"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
