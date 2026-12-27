"use client";

import React, { useMemo, useState, useTransition } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react";
import {
  deleteVolunteerShiftAction,
  removeVolunteerFromShiftAction,
  signUpVolunteerForShiftAction,
  updateVolunteerClearanceAction,
  updateVolunteerShiftPolicyAction,
  upsertVolunteerShiftAction,
} from "@/app/actions/volunteer-shifts";
import type {
  VolunteerDirectoryEntry,
  VolunteerShiftsDashboardBundle,
} from "@/app/lib/db/volunteer-shifts-repo";
import {
  computeVolunteerCoverageRollup,
  DEFAULT_GATED_VOLUNTEER_ROLES,
  DEFAULT_OPEN_VOLUNTEER_ROLES,
  evaluateBackgroundCheckClearance,
  evaluateVolunteerShiftSignup,
  type BackgroundCheckEvaluation,
  type BackgroundCheckStatus,
  type ProductionVolunteerShiftsState,
  type StoredClearanceState,
  type VolunteerShift,
} from "@/app/lib/volunteer-shifts-helpers";

interface VolunteerShiftsClientProps {
  initialDashboard: VolunteerShiftsDashboardBundle;
}

const CLEARANCE_BADGE_STYLES: Readonly<Record<BackgroundCheckStatus, string>> = {
  cleared: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  "expiring-soon": "bg-amber-500/15 text-amber-300 border-amber-500/40",
  expired: "bg-rose-500/15 text-rose-300 border-rose-500/40",
  pending: "bg-sky-500/15 text-sky-300 border-sky-500/40",
  missing: "bg-zinc-800 text-zinc-400 border-zinc-700",
  revoked: "bg-red-600/20 text-red-300 border-red-500/50",
};

const CLEARANCE_LABELS: Readonly<Record<BackgroundCheckStatus, string>> = {
  cleared: "Cleared",
  "expiring-soon": "Expiring Soon",
  expired: "Expired",
  pending: "Pending",
  missing: "Missing",
  revoked: "Revoked",
};

export default function VolunteerShiftsClient({
  initialDashboard,
}: VolunteerShiftsClientProps) {
  const [state, setState] = useState<ProductionVolunteerShiftsState>(
    initialDashboard.state
  );
  const [volunteers, setVolunteers] = useState<VolunteerDirectoryEntry[]>(
    initialDashboard.volunteers
  );
  const [activeTab, setActiveTab] = useState<"shifts" | "clearances">("shifts");
  const [feedback, setFeedback] = useState<{
    tone: "ok" | "error";
    text: string;
  } | null>(null);

  // Shift form state
  const [editingShiftId, setEditingShiftId] = useState<string | null>(null);
  const [roleName, setRoleName] = useState<string>("Backstage Chaperone");
  const [shiftDate, setShiftDate] = useState<string>(initialDashboard.referenceDate);
  const [startTime, setStartTime] = useState<string>("18:00");
  const [endTime, setEndTime] = useState<string>("21:30");
  const [location, setLocation] = useState<string>("");
  const [capacity, setCapacity] = useState<number>(3);
  const [allowWaitlist, setAllowWaitlist] = useState<boolean>(true);
  const [requiresBackgroundCheck, setRequiresBackgroundCheck] = useState<boolean>(true);
  const [notes, setNotes] = useState<string>("");

  // Per-shift volunteer assignment picker
  const [selectedVolunteerByShift, setSelectedVolunteerByShift] = useState<
    Record<string, string>
  >({});

  // Clearance editor search & inline edits
  const [volunteerSearch, setVolunteerSearch] = useState<string>("");
  const [editingPersonId, setEditingPersonId] = useState<number | null>(null);
  const [clearanceState, setClearanceState] = useState<StoredClearanceState>("cleared");
  const [clearedDate, setClearedDate] = useState<string>("");
  const [expiresDate, setExpiresDate] = useState<string>("");
  const [providerRef, setProviderRef] = useState<string>("");

  // Validity window policy
  const [validityMonths, setValidityMonths] = useState<number>(state.validityMonths);
  const [expiringSoonDays, setExpiringSoonDays] = useState<number>(state.expiringSoonDays);

  const [isPending, startTransition] = useTransition();

  const volunteerById = useMemo(
    () => new Map(volunteers.map((v) => [v.personId, v])),
    [volunteers]
  );

  const baseClearanceByPersonId = useMemo(() => {
    const map = new Map<number, BackgroundCheckEvaluation>();
    for (const v of volunteers) {
      map.set(
        v.personId,
        evaluateBackgroundCheckClearance({
          record: v.clearance,
          referenceDate: initialDashboard.referenceDate,
          validityMonths: state.validityMonths,
          expiringSoonDays: state.expiringSoonDays,
        })
      );
    }
    return map;
  }, [volunteers, initialDashboard.referenceDate, state.validityMonths, state.expiringSoonDays]);

  const evaluateVolunteerForShift = (
    personId: number,
    targetShiftDate: string
  ): BackgroundCheckEvaluation => {
    const vol = volunteerById.get(personId);
    return evaluateBackgroundCheckClearance({
      record: vol?.clearance ?? null,
      referenceDate: initialDashboard.referenceDate,
      targetShiftDate,
      validityMonths: state.validityMonths,
      expiringSoonDays: state.expiringSoonDays,
    });
  };

  const rollup = useMemo(
    () =>
      computeVolunteerCoverageRollup({
        shifts: state.shifts,
        signups: state.signups,
        clearancesByPersonId: baseClearanceByPersonId,
        evaluateForShift: evaluateVolunteerForShift,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.shifts, state.signups, baseClearanceByPersonId, state.validityMonths, state.expiringSoonDays]
  );

  const resetShiftForm = () => {
    setEditingShiftId(null);
    setRoleName("Backstage Chaperone");
    setShiftDate(initialDashboard.referenceDate);
    setStartTime("18:00");
    setEndTime("21:30");
    setLocation("");
    setCapacity(3);
    setAllowWaitlist(true);
    setRequiresBackgroundCheck(true);
    setNotes("");
  };

  const handleEditShift = (shift: VolunteerShift) => {
    setEditingShiftId(shift.id);
    setRoleName(shift.roleName);
    setShiftDate(shift.shiftDate);
    setStartTime(shift.startTime);
    setEndTime(shift.endTime);
    setLocation(shift.location);
    setCapacity(shift.capacity);
    setAllowWaitlist(shift.allowWaitlist);
    setRequiresBackgroundCheck(shift.requiresBackgroundCheck);
    setNotes(shift.notes);
  };

  const handleSaveShift = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await upsertVolunteerShiftAction({
        tenant: initialDashboard.tenantSlug,
        productionId: initialDashboard.productionId,
        shift: {
          id: editingShiftId ?? undefined,
          roleName,
          shiftDate,
          startTime,
          endTime,
          location,
          capacity,
          allowWaitlist,
          requiresBackgroundCheck,
          notes,
        },
      });
      if (res.success && res.state) {
        setState(res.state);
        setFeedback({
          tone: "ok",
          text: editingShiftId ? "Volunteer shift updated." : "Volunteer shift created.",
        });
        resetShiftForm();
      } else {
        setFeedback({ tone: "error", text: res.error || "Failed to save shift." });
      }
    });
  };

  const handleDeleteShift = (shiftId: string) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteVolunteerShiftAction({
        tenant: initialDashboard.tenantSlug,
        productionId: initialDashboard.productionId,
        shiftId,
      });
      if (res.success && res.state) {
        setState(res.state);
        setFeedback({ tone: "ok", text: "Shift deleted." });
      } else {
        setFeedback({ tone: "error", text: res.error || "Failed to delete shift." });
      }
    });
  };

  const handleSavePolicy = () => {
    setFeedback(null);
    startTransition(async () => {
      const res = await updateVolunteerShiftPolicyAction({
        tenant: initialDashboard.tenantSlug,
        productionId: initialDashboard.productionId,
        validityMonths,
        expiringSoonDays,
      });
      if (res.success && res.state) {
        setState(res.state);
        setFeedback({
          tone: "ok",
          text: `Background-check validity policy updated to ${res.state.validityMonths} months.`,
        });
      } else {
        setFeedback({ tone: "error", text: res.error || "Failed to update policy." });
      }
    });
  };

  const handleAssignVolunteer = (shift: VolunteerShift) => {
    const rawId = selectedVolunteerByShift[shift.id];
    const personId = Number(rawId);
    if (!Number.isInteger(personId) || personId <= 0) return;

    setFeedback(null);
    startTransition(async () => {
      const res = await signUpVolunteerForShiftAction({
        tenant: initialDashboard.tenantSlug,
        productionId: initialDashboard.productionId,
        shiftId: shift.id,
        personId,
      });
      if (res.success && res.state) {
        setState(res.state);
        setSelectedVolunteerByShift((prev) => ({ ...prev, [shift.id]: "" }));
        const msg =
          res.eligibility?.eligible
            ? res.eligibility.warning
              ? `${res.eligibility.message} Note: ${res.eligibility.warning}`
              : res.eligibility.message
            : "Volunteer assigned.";
        setFeedback({ tone: "ok", text: msg });
      } else {
        setFeedback({
          tone: "error",
          text: res.error || "Volunteer cannot be assigned to this shift.",
        });
      }
    });
  };

  const handleRemoveSignup = (shiftId: string, personId: number) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await removeVolunteerFromShiftAction({
        tenant: initialDashboard.tenantSlug,
        productionId: initialDashboard.productionId,
        shiftId,
        personId,
      });
      if (res.success && res.state) {
        setState(res.state);
        setFeedback({ tone: "ok", text: "Volunteer removed from shift." });
      } else {
        setFeedback({ tone: "error", text: res.error || "Failed to remove volunteer." });
      }
    });
  };

  const openClearanceEditor = (vol: VolunteerDirectoryEntry) => {
    setEditingPersonId(vol.personId);
    setClearanceState(vol.clearance.state);
    setClearedDate(vol.clearance.clearedDate || "");
    setExpiresDate(vol.clearance.expiresDate || "");
    setProviderRef(vol.clearance.providerRef || "");
  };

  const handleSaveClearance = (personId: number) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await updateVolunteerClearanceAction({
        tenant: initialDashboard.tenantSlug,
        productionId: initialDashboard.productionId,
        personId,
        state: clearanceState,
        clearedDate: clearedDate.trim() || null,
        expiresDate: expiresDate.trim() || null,
        providerRef: providerRef.trim() || null,
      });
      if (res.success && res.clearance) {
        setVolunteers((prev) =>
          prev.map((v) =>
            v.personId === personId ? { ...v, clearance: res.clearance! } : v
          )
        );
        setEditingPersonId(null);
        setFeedback({ tone: "ok", text: "Background-check clearance updated." });
      } else {
        setFeedback({ tone: "error", text: res.error || "Failed to update clearance." });
      }
    });
  };

  const filteredVolunteers = useMemo(() => {
    const q = volunteerSearch.trim().toLowerCase();
    if (!q) return volunteers;
    return volunteers.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        v.email.toLowerCase().includes(q) ||
        (v.clearance.providerRef || "").toLowerCase().includes(q)
    );
  }, [volunteers, volunteerSearch]);

  return (
    <main className="min-h-screen bg-zinc-950 text-white p-4 sm:p-6 lg:p-8 space-y-6">
      {/* Header */}
      <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-zinc-800 pb-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">
            Youth Safety &amp; Volunteer Ops · Milestone G1
          </p>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight mt-1">
            {initialDashboard.productionTitle} — Volunteer Shifts &amp; Clearance
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Background-check-gated shift scheduling. Only clearance status, dates, and optional
            provider references are stored—never SSNs or external report files.
          </p>
        </div>

        <div className="flex items-center gap-2 bg-zinc-900 border border-zinc-800 rounded-xl p-1 self-start">
          <button
            type="button"
            onClick={() => setActiveTab("shifts")}
            className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider ${
              activeTab === "shifts"
                ? "bg-emerald-500 text-zinc-950"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            Shifts ({state.shifts.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("clearances")}
            className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider ${
              activeTab === "clearances"
                ? "bg-emerald-500 text-zinc-950"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            Clearances ({volunteers.length})
          </button>
        </div>
      </header>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl px-4 py-3 border text-sm font-semibold flex items-center gap-2.5 ${
            feedback.tone === "ok"
              ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
              : "bg-rose-500/15 border-rose-500/40 text-rose-200"
          }`}
        >
          {feedback.tone === "ok" ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Live Coverage & Compliance Rollup */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-zinc-400">
            <span>Shift Fill Rate</span>
            <Users className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-3xl font-black text-emerald-400 mt-2 tabular-nums">
            {rollup.fillRatePercent}%
          </p>
          <p className="text-xs text-zinc-400 mt-1">
            {rollup.totalConfirmed} / {rollup.totalCapacity} confirmed · {rollup.openSlots} open
          </p>
        </div>

        <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-zinc-400">
            <span>Gated Shifts</span>
            <ShieldCheck className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-3xl font-black text-white mt-2 tabular-nums">
            {rollup.gatedShiftsCount}
          </p>
          <p className="text-xs text-zinc-400 mt-1">
            {rollup.openShiftsCount} open-access shifts · {rollup.totalWaitlisted} waitlisted
          </p>
        </div>

        <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-zinc-400">
            <span>Compliance Status</span>
            {rollup.nonCompliantConfirmedCount > 0 ? (
              <ShieldAlert className="w-4 h-4 text-rose-400" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            )}
          </div>
          <p
            className={`text-3xl font-black mt-2 tabular-nums ${
              rollup.nonCompliantConfirmedCount > 0 ? "text-rose-400" : "text-emerald-400"
            }`}
          >
            {rollup.nonCompliantConfirmedCount === 0
              ? "100%"
              : `${rollup.nonCompliantConfirmedCount} Flagged`}
          </p>
          <p className="text-xs text-zinc-400 mt-1">
            {rollup.compliantConfirmedCount} compliant confirmed slots
          </p>
        </div>

        <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-zinc-400">
            <span>Validity Window</span>
            <Clock className="w-4 h-4 text-sky-400" />
          </div>
          <div className="flex items-center gap-2 mt-2">
            <select
              aria-label="Clearance validity window in months"
              value={validityMonths}
              onChange={(e) => setValidityMonths(Number(e.target.value))}
              className="bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-sm font-bold text-white"
            >
              <option value={12}>12 months</option>
              <option value={18}>18 months</option>
              <option value={24}>24 months</option>
            </select>
            <button
              type="button"
              disabled={isPending}
              onClick={handleSavePolicy}
              className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200"
            >
              Save
            </button>
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            Warns {expiringSoonDays}d before expiration
          </p>
        </div>
      </section>

      {activeTab === "shifts" ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Create / Edit Shift Form */}
          <section className="xl:col-span-4 bg-zinc-900/80 border border-zinc-800 rounded-2xl p-5 space-y-4 h-fit">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black text-white flex items-center gap-2">
                <Plus className="w-5 h-5 text-emerald-400" />
                {editingShiftId ? "Edit Volunteer Shift" : "Create Volunteer Shift"}
              </h2>
              {editingShiftId && (
                <button
                  type="button"
                  onClick={resetShiftForm}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  Cancel
                </button>
              )}
            </div>

            {/* Quick Role Presets */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Quick Presets
              </p>
              <div className="flex flex-wrap gap-1.5">
                {DEFAULT_GATED_VOLUNTEER_ROLES.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setRoleName(preset);
                      setRequiresBackgroundCheck(true);
                    }}
                    className="text-[11px] px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-200 hover:bg-amber-500/25 font-semibold"
                  >
                    🔒 {preset}
                  </button>
                ))}
                {DEFAULT_OPEN_VOLUNTEER_ROLES.slice(0, 3).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setRoleName(preset);
                      setRequiresBackgroundCheck(false);
                    }}
                    className="text-[11px] px-2.5 py-1 rounded-full bg-zinc-800 border border-zinc-700 text-zinc-300 hover:bg-zinc-700 font-semibold"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleSaveShift} className="space-y-3">
              <div>
                <label htmlFor="shift-role-name" className="block text-xs font-bold text-zinc-400 mb-1">Role Name</label>
                <input
                  id="shift-role-name"
                  type="text"
                  required
                  value={roleName}
                  onChange={(e) => setRoleName(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3.5 py-2 text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-3 sm:col-span-1">
                  <label htmlFor="shift-date" className="block text-xs font-bold text-zinc-400 mb-1">Date</label>
                  <input
                    id="shift-date"
                    type="date"
                    required
                    value={shiftDate}
                    onChange={(e) => setShiftDate(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-2.5 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label htmlFor="shift-start-time" className="block text-xs font-bold text-zinc-400 mb-1">Start</label>
                  <input
                    id="shift-start-time"
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-2.5 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label htmlFor="shift-end-time" className="block text-xs font-bold text-zinc-400 mb-1">End</label>
                  <input
                    id="shift-end-time"
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-2.5 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="shift-location" className="block text-xs font-bold text-zinc-400 mb-1">Location</label>
                  <input
                    id="shift-location"
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Greenroom / Lobby"
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label htmlFor="shift-capacity" className="block text-xs font-bold text-zinc-400 mb-1">Capacity</label>
                  <input
                    id="shift-capacity"
                    type="number"
                    min={0}
                    max={200}
                    value={capacity}
                    onChange={(e) => setCapacity(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2.5 text-sm text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requiresBackgroundCheck}
                    onChange={(e) => setRequiresBackgroundCheck(e.target.checked)}
                  />
                  <span>Requires Background Check (Youth-Facing / Backstage)</span>
                </label>
                <label className="flex items-center gap-2.5 text-sm text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowWaitlist}
                    onChange={(e) => setAllowWaitlist(e.target.checked)}
                  />
                  <span>Allow waitlist when shift is full</span>
                </label>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-400 mb-1">Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional check-in or safety instructions"
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-white"
                />
              </div>

              <button
                type="submit"
                disabled={isPending}
                className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-zinc-950 font-black text-sm flex items-center justify-center gap-2"
              >
                <Save className="w-4 h-4" />
                {editingShiftId ? "Update Shift" : "Create Shift"}
              </button>
            </form>
          </section>

          {/* Shift Roster & Sign-Up Cards */}
          <section className="xl:col-span-8 space-y-4">
            {state.shifts.length === 0 ? (
              <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-12 text-center text-zinc-400">
                <Calendar className="w-10 h-10 mx-auto mb-3 text-zinc-600" />
                <p className="font-bold text-white">No volunteer shifts scheduled yet</p>
                <p className="text-sm mt-1">
                  Create your first backstage or lobby shift on the left to start assigning
                  volunteers.
                </p>
              </div>
            ) : (
              state.shifts.map((shift) => {
                const shiftSignups = state.signups.filter((s) => s.shiftId === shift.id);
                const confirmed = shiftSignups.filter((s) => s.status === "confirmed");
                const waitlisted = shiftSignups.filter((s) => s.status === "waitlisted");
                const selectedPersonId = Number(selectedVolunteerByShift[shift.id] || "");
                const previewEligibility =
                  Number.isInteger(selectedPersonId) && selectedPersonId > 0
                    ? evaluateVolunteerShiftSignup({
                        shift,
                        personId: selectedPersonId,
                        clearance: evaluateVolunteerForShift(
                          selectedPersonId,
                          shift.shiftDate
                        ),
                        allShifts: state.shifts,
                        allSignups: state.signups,
                      })
                    : null;

                return (
                  <article
                    key={shift.id}
                    className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-5 space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-lg font-black text-white">{shift.roleName}</h3>
                          {shift.requiresBackgroundCheck ? (
                            <span className="text-[11px] font-black uppercase px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/40">
                              🔒 Background Check Required
                            </span>
                          ) : (
                            <span className="text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-zinc-800 text-zinc-300 border border-zinc-700">
                              Open Sign-Up
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-zinc-400 mt-1">
                          {shift.shiftDate} · {shift.startTime}–{shift.endTime}
                          {shift.location ? ` · ${shift.location}` : ""}
                        </p>
                        {shift.notes && (
                          <p className="text-xs text-zinc-400 mt-1 italic">{shift.notes}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-black px-3 py-1 rounded-xl bg-zinc-950 border border-zinc-800 tabular-nums">
                          {confirmed.length} / {shift.capacity} filled
                          {waitlisted.length > 0 ? ` (+${waitlisted.length} waitlist)` : ""}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleEditShift(shift)}
                          aria-label={`Edit ${shift.roleName}`}
                          className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteShift(shift.id)}
                          aria-label={`Delete ${shift.roleName}`}
                          className="p-2 rounded-lg bg-zinc-800 hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Assigned Volunteers */}
                    {shiftSignups.length > 0 && (
                      <div className="space-y-2">
                        {shiftSignups.map((signup) => {
                          const vol = volunteerById.get(signup.personId);
                          const evalForShift = evaluateVolunteerForShift(
                            signup.personId,
                            shift.shiftDate
                          );
                          return (
                            <div
                              key={signup.id}
                              className="flex items-center justify-between gap-3 bg-zinc-950/90 border border-zinc-800 rounded-xl px-3.5 py-2.5"
                            >
                              <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                                <span className="font-bold text-sm text-white truncate">
                                  {vol?.name || `Volunteer #${signup.personId}`}
                                </span>
                                <span
                                  className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                                    signup.status === "confirmed"
                                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                      : "bg-sky-500/15 text-sky-300 border-sky-500/30"
                                  }`}
                                >
                                  {signup.status}
                                </span>
                                <span
                                  className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                                    CLEARANCE_BADGE_STYLES[evalForShift.status]
                                  }`}
                                >
                                  {CLEARANCE_LABELS[evalForShift.status]}
                                </span>
                              </div>
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleRemoveSignup(shift.id, signup.personId)}
                                className="inline-flex items-center gap-1 text-xs font-bold text-zinc-400 hover:text-rose-300 shrink-0"
                              >
                                <UserMinus className="w-3.5 h-3.5" />
                                Remove
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Assign Volunteer Controls */}
                    <div className="space-y-2 pt-2 border-t border-zinc-800/80">
                      <div className="flex gap-2">
                        <select
                          aria-label={`Select volunteer for ${shift.roleName}`}
                          value={selectedVolunteerByShift[shift.id] || ""}
                          onChange={(e) =>
                            setSelectedVolunteerByShift((prev) => ({
                              ...prev,
                              [shift.id]: e.target.value,
                            }))
                          }
                          className="flex-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-white"
                        >
                          <option value="">Select a volunteer to assign...</option>
                          {volunteers.map((vol) => {
                            const ev = evaluateVolunteerForShift(
                              vol.personId,
                              shift.shiftDate
                            );
                            return (
                              <option key={vol.personId} value={vol.personId}>
                                {vol.name} — [{CLEARANCE_LABELS[ev.status]}]
                              </option>
                            );
                          })}
                        </select>
                        <button
                          type="button"
                          disabled={
                            isPending ||
                            !selectedVolunteerByShift[shift.id] ||
                            (previewEligibility !== null && !previewEligibility.eligible)
                          }
                          onClick={() => handleAssignVolunteer(shift)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-zinc-950 text-xs font-black shrink-0"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          Assign
                        </button>
                      </div>

                      {previewEligibility && !previewEligibility.eligible && (
                        <p className="text-xs font-semibold text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
                          Blocked: {previewEligibility.message}
                        </p>
                      )}
                      {previewEligibility &&
                        previewEligibility.eligible &&
                        previewEligibility.warning && (
                          <p className="text-xs font-semibold text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2">
                            Notice: {previewEligibility.warning}
                          </p>
                        )}
                    </div>
                  </article>
                );
              })
            )}
          </section>
        </div>
      ) : (
        /* Clearances Directory Tab */
        <section className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={volunteerSearch}
                onChange={(e) => setVolunteerSearch(e.target.value)}
                placeholder="Search volunteers by name, email, or provider ref..."
                className="w-full bg-zinc-950 border border-zinc-700 rounded-xl pl-10 pr-4 py-2 text-sm text-white placeholder:text-zinc-500"
              />
            </div>
            <p className="text-xs text-zinc-400">
              Validity window: {state.validityMonths} months from cleared date
            </p>
          </div>

          <div className="divide-y divide-zinc-800">
            {filteredVolunteers.map((vol) => {
              const ev = baseClearanceByPersonId.get(vol.personId);
              const isEditing = editingPersonId === vol.personId;

              return (
                <div key={vol.personId} className="py-3.5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-bold text-sm text-white">{vol.name}</p>
                        {ev && (
                          <span
                            className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                              CLEARANCE_BADGE_STYLES[ev.status]
                            }`}
                          >
                            {CLEARANCE_LABELS[ev.status]}
                          </span>
                        )}
                        {vol.clearance.providerRef && (
                          <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                            Ref: {vol.clearance.providerRef}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        {vol.email || "No email"} · {ev?.reason}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        isEditing ? setEditingPersonId(null) : openClearanceEditor(vol)
                      }
                      className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200 self-start sm:self-auto"
                    >
                      {isEditing ? "Cancel" : "Update Clearance"}
                    </button>
                  </div>

                  {isEditing && (
                    <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 bg-zinc-950 border border-zinc-800 rounded-xl p-3.5">
                      <div>
                        <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                          Status
                        </label>
                        <select
                          value={clearanceState}
                          onChange={(e) =>
                            setClearanceState(e.target.value as StoredClearanceState)
                          }
                          className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                        >
                          <option value="cleared">Cleared</option>
                          <option value="pending">Pending</option>
                          <option value="missing">Missing</option>
                          <option value="revoked">Revoked</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                          Cleared Date
                        </label>
                        <input
                          type="date"
                          value={clearedDate}
                          onChange={(e) => setClearedDate(e.target.value)}
                          className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                          Expires Override (Opt.)
                        </label>
                        <input
                          type="date"
                          value={expiresDate}
                          onChange={(e) => setExpiresDate(e.target.value)}
                          className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                          Provider Ref (No SSN)
                        </label>
                        <input
                          type="text"
                          value={providerRef}
                          onChange={(e) => setProviderRef(e.target.value)}
                          placeholder="e.g. STERLING-8421"
                          className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                        />
                      </div>
                      <div className="flex items-end">
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleSaveClearance(vol.personId)}
                          className="w-full py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-black"
                        >
                          Save Clearance
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </main>
  );
}
