"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Plus,
  Printer,
  ShieldAlert,
  Users,
} from "lucide-react";
import {
  CRITICAL_TECH_DUTY_ROLES,
  buildTechRosterMatrix,
  exportTechRosterCsv,
  formatTechRosterPlainText,
  type ProductionTechRosterConfig,
  type TechRosterCrewOption,
  type TechRosterEventInput,
} from "@/app/lib/tech-roster-helpers";
import {
  addCustomTechRoleAction,
  cloneTechEventRosterAction,
  saveTechDutySlotAction,
} from "@/app/actions/show-week";

interface TechRosterClientProps {
  tenant: string;
  productionId: number;
  productionTitle: string;
  events: TechRosterEventInput[];
  crewOptions: TechRosterCrewOption[];
  initialConfig: ProductionTechRosterConfig;
}

const CRITICAL_SET = new Set<string>(
  CRITICAL_TECH_DUTY_ROLES.map((r) => r.toLowerCase())
);

export default function TechRosterClient({
  tenant,
  productionId,
  productionTitle,
  events,
  crewOptions,
  initialConfig,
}: TechRosterClientProps) {
  const [config, setConfig] = useState<ProductionTechRosterConfig>(initialConfig);
  const [busyCell, setBusyCell] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState(false);

  const [newRoleName, setNewRoleName] = useState("");

  const matrix = useMemo(
    () => buildTechRosterMatrix({ events, config }),
    [events, config]
  );

  const handleAssignCrew = async (
    eventId: number,
    roleName: string,
    rawSelection: string,
    currentConfirmed: boolean
  ) => {
    const cellKey = `${eventId}:${roleName}`;
    setBusyCell(cellKey);
    setErrorMsg(null);

    const trimmed = rawSelection.trim();
    const matchedCrew = crewOptions.find(
      (c) =>
        String(c.personId) === trimmed ||
        c.name.toLowerCase() === trimmed.toLowerCase()
    );

    try {
      const res = await saveTechDutySlotAction({
        tenant,
        productionId,
        eventId,
        roleName,
        personId: matchedCrew ? matchedCrew.personId : null,
        personName: matchedCrew ? matchedCrew.name : trimmed,
        confirmed: trimmed ? currentConfirmed : false,
      });
      if (!res.success || !res.config) {
        setErrorMsg(res.error || "Failed to update booth slot.");
        return;
      }
      setConfig(res.config);
    } finally {
      setBusyCell(null);
    }
  };

  const handleToggleConfirmed = async (
    eventId: number,
    roleName: string,
    personId: number | null,
    personName: string,
    nextConfirmed: boolean
  ) => {
    const cellKey = `${eventId}:${roleName}`;
    setBusyCell(cellKey);
    setErrorMsg(null);
    try {
      const res = await saveTechDutySlotAction({
        tenant,
        productionId,
        eventId,
        roleName,
        personId,
        personName,
        confirmed: nextConfirmed,
      });
      if (!res.success || !res.config) {
        setErrorMsg(res.error || "Failed to toggle confirmation.");
        return;
      }
      setConfig(res.config);
    } finally {
      setBusyCell(null);
    }
  };

  const handleClonePrevious = async (
    sourceEventId: number,
    targetEventId: number
  ) => {
    setBusyCell(`clone:${targetEventId}`);
    setErrorMsg(null);
    try {
      const res = await cloneTechEventRosterAction({
        tenant,
        productionId,
        sourceEventId,
        targetEventId,
      });
      if (!res.success || !res.config) {
        setErrorMsg(res.error || "Failed to clone roster from previous show.");
        return;
      }
      setConfig(res.config);
    } finally {
      setBusyCell(null);
    }
  };

  const handleAddCustomRole = async (event: React.FormEvent) => {
    event.preventDefault();
    const clean = newRoleName.trim();
    if (!clean) return;
    setBusyCell("add_role");
    setErrorMsg(null);
    try {
      const res = await addCustomTechRoleAction({
        tenant,
        productionId,
        roleName: clean,
      });
      if (!res.success || !res.config) {
        setErrorMsg(res.error || "Failed to add custom role.");
        return;
      }
      setConfig(res.config);
      setNewRoleName("");
    } finally {
      setBusyCell(null);
    }
  };

  const handleCopyPlainText = async () => {
    const text = formatTechRosterPlainText(matrix, productionTitle);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 2400);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleExportCsv = () => {
    const csv = exportTechRosterCsv(matrix);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `tech-booth-roster-${productionId}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-white p-4 sm:p-6 pb-20 print:bg-white print:text-black">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Header */}
        <header className="bg-zinc-900/90 border border-white/10 rounded-3xl p-5 sm:p-6 shadow-xl space-y-4 print:border-zinc-300 print:bg-white print:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div className="flex items-center gap-2 text-xs font-bold text-zinc-400">
              <Link
                href={`/${tenant}/production/${productionId}/daily-call`}
                className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
              >
                <ArrowLeft size={14} />
                Daily Call
              </Link>
              <span className="text-zinc-700">•</span>
              <span className="text-zinc-300">{productionTitle}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyPlainText}
                disabled={matrix.rows.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-white/10 text-xs font-bold text-zinc-200 disabled:opacity-40"
              >
                {copiedText ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                {copiedText ? "Copied!" : "Copy Roster"}
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={matrix.rows.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-white/10 text-xs font-bold text-zinc-200 disabled:opacity-40"
              >
                <Download size={13} />
                Export CSV
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-white/10 text-xs font-bold text-zinc-200"
              >
                <Printer size={13} />
                Print Roster
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
                Tech Week Shift &amp; Booth Duty Roster
              </h1>
              <p className="text-xs sm:text-sm text-zinc-400 print:text-zinc-600 mt-1">
                Assign sound, lighting, spotlight, deck, and fly/curtain crew per tech rehearsal or performance, with automatic double-booking and critical-role alerts.
              </p>
            </div>

            {/* Add Custom Duty Role */}
            <form
              onSubmit={handleAddCustomRole}
              className="flex items-center gap-2 print:hidden"
            >
              <input
                type="text"
                value={newRoleName}
                onChange={(e) => setNewRoleName(e.target.value)}
                placeholder="Add custom role (e.g. Fog Op)..."
                className="rounded-xl bg-zinc-950 border border-white/15 px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 w-52"
              />
              <button
                type="submit"
                disabled={busyCell === "add_role" || !newRoleName.trim()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-black uppercase tracking-wider disabled:opacity-40"
              >
                <Plus size={12} />
                Add Role
              </button>
            </form>
          </div>
        </header>

        {/* Coverage & Alerts Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-2xl bg-zinc-900/80 border border-white/10 p-4">
            <div className="flex items-center justify-between text-xs text-emerald-300">
              <span className="font-bold uppercase tracking-wider">Slots Filled</span>
              <CheckCircle2 size={15} />
            </div>
            <p className="text-2xl font-black text-white mt-1">
              {matrix.summary.filledSlots} / {matrix.summary.totalSlots}{" "}
              <span className="text-sm font-mono text-emerald-400">
                ({matrix.summary.coveragePct}%)
              </span>
            </p>
          </div>

          <div className="rounded-2xl bg-amber-950/35 border border-amber-500/35 p-4">
            <div className="flex items-center justify-between text-xs text-amber-300">
              <span className="font-bold uppercase tracking-wider">
                Unfilled Critical Booth Roles
              </span>
              <ShieldAlert size={15} />
            </div>
            <p className="text-2xl font-black text-amber-200 mt-1">
              {matrix.summary.unfilledCriticalCount}
            </p>
          </div>

          <div className="rounded-2xl bg-rose-950/35 border border-rose-500/35 p-4">
            <div className="flex items-center justify-between text-xs text-rose-300">
              <span className="font-bold uppercase tracking-wider">
                Crew Double-Bookings
              </span>
              <AlertTriangle size={15} />
            </div>
            <p className="text-2xl font-black text-rose-200 mt-1">
              {matrix.summary.doubleBookingCount}
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-2xl bg-red-500/15 border border-red-500/35 px-4 py-3 text-xs text-red-200 print:hidden">
            {errorMsg}
          </div>
        )}

        {/* Main Workspace: Event × Role Grid + Crew Workload Sidebar */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Event × Duty Role Grid */}
          <div className="xl:col-span-9 space-y-4">
            {matrix.rows.length === 0 ? (
              <div className="bg-zinc-900/70 border border-white/10 rounded-3xl p-10 text-center text-sm text-zinc-400">
                No tech-week or performance events scheduled for this production yet. Add events in the Production Schedule to assign booth crew.
              </div>
            ) : (
              matrix.rows.map((row, idx) => {
                const prevRow = idx > 0 ? matrix.rows[idx - 1] : null;
                return (
                  <section
                    key={row.event.id}
                    className="bg-zinc-900/80 border border-white/10 rounded-3xl overflow-hidden print:border-zinc-300 print:bg-white print:break-inside-avoid"
                  >
                    <div className="px-5 py-3.5 bg-zinc-900 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 print:bg-zinc-100 print:border-zinc-300">
                      <div>
                        <h2 className="text-sm sm:text-base font-black tracking-tight">
                          {row.eventLabel}
                        </h2>
                        <p className="text-[11px] text-zinc-400 print:text-zinc-700">
                          {row.filledCount}/{row.totalRoles} roles filled
                          {row.unfilledCriticalRoles.length > 0 && (
                            <span className="text-amber-300 print:text-black ml-2">
                              • Missing: {row.unfilledCriticalRoles.join(", ")}
                            </span>
                          )}
                        </p>
                      </div>

                      {prevRow && (
                        <button
                          type="button"
                          disabled={busyCell === `clone:${row.event.id}`}
                          onClick={() =>
                            handleClonePrevious(prevRow.event.id, row.event.id)
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-white/10 text-[11px] font-bold text-zinc-200 transition-colors print:hidden disabled:opacity-40"
                        >
                          <Copy size={12} />
                          Clone From Previous Show
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:gap-px bg-white/5 print:bg-zinc-200">
                      {matrix.roles.map((role) => {
                        const slot = row.slotsByRole[role];
                        const isCritical = CRITICAL_SET.has(role.toLowerCase());
                        const isDoubleBooked = row.doubleBookedRoles.includes(role);
                        const cellKey = `${row.event.id}:${role}`;
                        const isSaving = busyCell === cellKey;

                        return (
                          <div
                            key={role}
                            className={`p-3.5 bg-zinc-950/85 print:bg-white flex flex-col gap-2 ${
                              isDoubleBooked ? "ring-1 ring-inset ring-rose-500/60" : ""
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-black uppercase tracking-wider text-zinc-200 print:text-black flex items-center gap-1.5">
                                {role}
                                {isCritical && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[9px] font-black">
                                    KEY
                                  </span>
                                )}
                              </span>

                              {isDoubleBooked && (
                                <span className="text-[10px] font-black text-rose-300 uppercase">
                                  Double-Booked
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 print:hidden">
                              <select
                                value={
                                  slot?.personId != null
                                    ? String(slot.personId)
                                    : slot?.personName || ""
                                }
                                disabled={isSaving}
                                onChange={(e) =>
                                  handleAssignCrew(
                                    row.event.id,
                                    role,
                                    e.target.value,
                                    slot?.confirmed ?? false
                                  )
                                }
                                aria-label={`${role} for ${row.eventLabel}`}
                                className="flex-1 min-w-0 rounded-xl bg-zinc-900 border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-2 focus:ring-amber-400/50"
                              >
                                <option value="">— Open Slot —</option>
                                {slot &&
                                  slot.personId == null &&
                                  slot.personName && (
                                    <option value={slot.personName}>
                                      {slot.personName}
                                    </option>
                                  )}
                                {crewOptions.map((c) => (
                                  <option key={c.personId} value={String(c.personId)}>
                                    {c.name}
                                  </option>
                                ))}
                              </select>

                              {slot && (
                                <button
                                  type="button"
                                  disabled={isSaving}
                                  onClick={() =>
                                    handleToggleConfirmed(
                                      row.event.id,
                                      role,
                                      slot.personId,
                                      slot.personName,
                                      !slot.confirmed
                                    )
                                  }
                                  className={`px-2.5 py-1.5 rounded-xl border text-[10px] font-black uppercase tracking-wider shrink-0 transition-colors ${
                                    slot.confirmed
                                      ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                                      : "bg-zinc-900 border-white/10 text-zinc-400 hover:text-white"
                                  }`}
                                >
                                  {slot.confirmed ? "Confirmed" : "Pending"}
                                </button>
                              )}
                            </div>

                            <p className="hidden print:block text-xs">
                              {slot
                                ? `${slot.personName} (${
                                    slot.confirmed ? "Confirmed" : "Pending"
                                  })`
                                : "OPEN"}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })
            )}
          </div>

          {/* Crew Workload Sidebar */}
          <aside className="xl:col-span-3 bg-zinc-900/80 border border-white/10 rounded-3xl p-4 space-y-3 h-fit print:hidden">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-black uppercase tracking-widest text-zinc-300 flex items-center gap-1.5">
                <Users size={13} />
                Crew Workload ({matrix.workload.length})
              </h2>
            </div>

            {matrix.workload.length === 0 ? (
              <p className="text-xs text-zinc-500 py-6 text-center">
                Assign crew members to see shift counts per person.
              </p>
            ) : (
              <div className="space-y-2">
                {matrix.workload.map((w) => (
                  <div
                    key={w.key}
                    className="rounded-2xl bg-zinc-950/70 border border-white/10 p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white truncate">
                        {w.name}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
                          w.totalShifts >= 5
                            ? "bg-amber-500/20 text-amber-200 border border-amber-400/40"
                            : "bg-zinc-800 text-zinc-300"
                        }`}
                      >
                        {w.totalShifts} shift{w.totalShifts === 1 ? "" : "s"}
                      </span>
                    </div>
                    <p className="text-[10px] text-zinc-400 truncate">
                      {w.roles.join(", ")} • {w.confirmedShifts}/{w.totalShifts} confirmed
                    </p>
                  </div>
                ))}
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
