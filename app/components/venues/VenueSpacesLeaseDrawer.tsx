"use client";

import React, { useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  DollarSign,
  DoorOpen,
  Edit3,
  FileCheck2,
  Loader2,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import type {
  VenueExplorerItem,
  VenueExplorerRentalRate,
  VenueExplorerSpace,
} from "@/app/lib/db/phase3-repo";
import {
  formatCentsUsd,
  type RentalRateUnitType,
  type VenueLeaseMetadata,
} from "@/app/lib/venue-lease-helpers";
import {
  createVenueRentalRateAction,
  createVenueSpaceAction,
  deleteVenueRentalRateAction,
  deleteVenueSpaceAction,
  saveVenueLeaseMetadataAction,
  updateVenueRentalRateAction,
  updateVenueSpaceAction,
} from "@/app/actions/phase3-ops";

interface VenueSpacesLeaseDrawerProps {
  tenant: string;
  venue: VenueExplorerItem;
  initialTab?: "spaces" | "rates" | "lease";
  lease: VenueLeaseMetadata;
  onClose: () => void;
  onSpacesChange: (venueId: number, spaces: VenueExplorerSpace[]) => void;
  onRatesChange: (venueId: number, rates: VenueExplorerRentalRate[]) => void;
  onLeaseChange: (venueId: number, lease: VenueLeaseMetadata) => void;
}

const UNIT_LABELS: Record<RentalRateUnitType, string> = {
  hourly: "Hourly",
  daily: "Daily",
  weekend: "Weekend",
  flat: "Flat / Run",
};

export default function VenueSpacesLeaseDrawer({
  tenant,
  venue,
  initialTab = "spaces",
  lease,
  onClose,
  onSpacesChange,
  onRatesChange,
  onLeaseChange,
}: VenueSpacesLeaseDrawerProps) {
  const [tab, setTab] = useState<"spaces" | "rates" | "lease">(initialTab);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Space form state
  const [editingSpaceId, setEditingSpaceId] = useState<number | null>(null);
  const [spaceName, setSpaceName] = useState("");
  const [spaceCapacity, setSpaceCapacity] = useState("");
  const [spaceSqFt, setSpaceSqFt] = useState("");
  const [spaceNotes, setSpaceNotes] = useState("");

  // Rental rate form state
  const [editingRateId, setEditingRateId] = useState<number | null>(null);
  const [rateName, setRateName] = useState("");
  const [rateUnitType, setRateUnitType] = useState<RentalRateUnitType>("hourly");
  const [rateDollars, setRateDollars] = useState("");
  const [rateSpaceId, setRateSpaceId] = useState("");

  // Lease metadata form state
  const [leaseStart, setLeaseStart] = useState(lease.leaseStart || "");
  const [leaseEnd, setLeaseEnd] = useState(lease.leaseEnd || "");
  const [noticeDeadline, setNoticeDeadline] = useState(lease.noticeDeadline || "");
  const [depositDollars, setDepositDollars] = useState(
    typeof lease.depositAmountCents === "number"
      ? String(lease.depositAmountCents / 100)
      : ""
  );
  const [depositPaid, setDepositPaid] = useState(Boolean(lease.depositPaid));
  const [insuranceCertOnFile, setInsuranceCertOnFile] = useState(
    Boolean(lease.insuranceCertOnFile)
  );
  const [contactNotes, setContactNotes] = useState(lease.contactNotes || "");

  const resetSpaceForm = () => {
    setEditingSpaceId(null);
    setSpaceName("");
    setSpaceCapacity("");
    setSpaceSqFt("");
    setSpaceNotes("");
  };

  const startEditSpace = (sp: VenueExplorerSpace) => {
    setEditingSpaceId(sp.id);
    setSpaceName(sp.name);
    setSpaceCapacity(sp.capacity !== null ? String(sp.capacity) : "");
    setSpaceSqFt(sp.squareFootage !== null ? String(sp.squareFootage) : "");
    setSpaceNotes(sp.notes || "");
    setNotice(null);
  };

  const handleSaveSpace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!spaceName.trim()) return;
    setBusy(true);
    setNotice(null);

    const parsedCap = spaceCapacity.trim() ? parseInt(spaceCapacity, 10) : null;
    const parsedSqFt = spaceSqFt.trim() ? parseInt(spaceSqFt, 10) : null;

    if (editingSpaceId) {
      const res = await updateVenueSpaceAction({
        tenant,
        spaceId: editingSpaceId,
        name: spaceName.trim(),
        capacity: Number.isFinite(parsedCap) ? parsedCap : null,
        squareFootage: Number.isFinite(parsedSqFt) ? parsedSqFt : null,
        notes: spaceNotes.trim() || null,
      });
      setBusy(false);
      if (res.success) {
        onSpacesChange(
          venue.id,
          venue.spaces.map((s) => (s.id === res.space.id ? res.space : s))
        );
        resetSpaceForm();
        setNotice({ type: "success", text: `Updated space "${res.space.name}".` });
      } else {
        setNotice({ type: "error", text: res.error || "Could not update space." });
      }
    } else {
      const res = await createVenueSpaceAction({
        tenant,
        venueId: venue.id,
        name: spaceName.trim(),
        capacity: Number.isFinite(parsedCap) ? parsedCap : null,
        squareFootage: Number.isFinite(parsedSqFt) ? parsedSqFt : null,
        notes: spaceNotes.trim() || null,
      });
      setBusy(false);
      if (res.success) {
        onSpacesChange(
          venue.id,
          [...venue.spaces, res.space].sort((a, b) => a.name.localeCompare(b.name))
        );
        resetSpaceForm();
        setNotice({ type: "success", text: `Added space "${res.space.name}".` });
      } else {
        setNotice({ type: "error", text: res.error || "Could not create space." });
      }
    }
  };

  const handleDeleteSpace = async (sp: VenueExplorerSpace) => {
    if (!confirm(`Delete space "${sp.name}" from ${venue.name}?`)) return;
    setBusy(true);
    setNotice(null);
    const res = await deleteVenueSpaceAction({ tenant, spaceId: sp.id });
    setBusy(false);
    if (res.success) {
      onSpacesChange(
        venue.id,
        venue.spaces.filter((s) => s.id !== sp.id)
      );
      if (editingSpaceId === sp.id) resetSpaceForm();
      setNotice({ type: "success", text: `Removed space "${sp.name}".` });
    } else {
      setNotice({ type: "error", text: res.error || "Could not delete space." });
    }
  };

  const resetRateForm = () => {
    setEditingRateId(null);
    setRateName("");
    setRateUnitType("hourly");
    setRateDollars("");
    setRateSpaceId("");
  };

  const startEditRate = (rr: VenueExplorerRentalRate) => {
    setEditingRateId(rr.id);
    setRateName(rr.name);
    setRateUnitType(rr.unitType);
    setRateDollars(String(rr.rateCents / 100));
    setRateSpaceId("");
    setNotice(null);
  };

  const handleSaveRate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rateName.trim()) return;
    const dollarsNum = Number(rateDollars);
    if (!Number.isFinite(dollarsNum) || dollarsNum < 0) {
      setNotice({ type: "error", text: "Enter a valid non-negative dollar amount." });
      return;
    }
    const rateCents = Math.round(dollarsNum * 100);
    const spaceId = rateSpaceId ? Number(rateSpaceId) : null;

    setBusy(true);
    setNotice(null);

    if (editingRateId) {
      const res = await updateVenueRentalRateAction({
        tenant,
        rateId: editingRateId,
        name: rateName.trim(),
        unitType: rateUnitType,
        rateCents,
        spaceId,
      });
      setBusy(false);
      if (res.success) {
        onRatesChange(
          venue.id,
          venue.rentalRates.map((r) => (r.id === res.rate.id ? res.rate : r))
        );
        resetRateForm();
        setNotice({ type: "success", text: `Updated rate "${res.rate.name}".` });
      } else {
        setNotice({ type: "error", text: res.error || "Could not update rental rate." });
      }
    } else {
      const res = await createVenueRentalRateAction({
        tenant,
        venueId: venue.id,
        name: rateName.trim(),
        unitType: rateUnitType,
        rateCents,
        spaceId,
      });
      setBusy(false);
      if (res.success) {
        onRatesChange(
          venue.id,
          [...venue.rentalRates, res.rate].sort((a, b) => a.name.localeCompare(b.name))
        );
        resetRateForm();
        setNotice({ type: "success", text: `Added rental rate "${res.rate.name}".` });
      } else {
        setNotice({ type: "error", text: res.error || "Could not create rental rate." });
      }
    }
  };

  const handleDeleteRate = async (rr: VenueExplorerRentalRate) => {
    if (!confirm(`Delete rental rate "${rr.name}"?`)) return;
    setBusy(true);
    setNotice(null);
    const res = await deleteVenueRentalRateAction({ tenant, rateId: rr.id });
    setBusy(false);
    if (res.success) {
      onRatesChange(
        venue.id,
        venue.rentalRates.filter((r) => r.id !== rr.id)
      );
      if (editingRateId === rr.id) resetRateForm();
      setNotice({ type: "success", text: `Removed rate "${rr.name}".` });
    } else {
      setNotice({ type: "error", text: res.error || "Could not delete rental rate." });
    }
  };

  const handleSaveLease = async (e: React.FormEvent) => {
    e.preventDefault();
    const depositNum = depositDollars.trim() ? Number(depositDollars) : null;
    if (depositNum !== null && (!Number.isFinite(depositNum) || depositNum < 0)) {
      setNotice({ type: "error", text: "Deposit amount must be a valid non-negative number." });
      return;
    }

    setBusy(true);
    setNotice(null);
    const res = await saveVenueLeaseMetadataAction({
      tenant,
      venueId: venue.id,
      lease: {
        leaseStart: leaseStart.trim() || null,
        leaseEnd: leaseEnd.trim() || null,
        noticeDeadline: noticeDeadline.trim() || null,
        depositAmountCents: depositNum !== null ? Math.round(depositNum * 100) : null,
        depositPaid,
        insuranceCertOnFile,
        contactNotes: contactNotes.trim() || null,
      },
    });
    setBusy(false);
    if (res.success) {
      onLeaseChange(venue.id, res.lease);
      setNotice({ type: "success", text: "Lease & notice tracker saved." });
    } else {
      setNotice({ type: "error", text: res.error || "Could not save lease metadata." });
    }
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[250] bg-black/75 backdrop-blur-sm flex justify-end animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${venue.name} spaces, rates, and lease manager`}
    >
      <div
        className="w-full max-w-2xl h-full bg-zinc-950 border-l border-white/10 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* HEADER */}
        <div className="px-6 py-4 bg-zinc-900/90 border-b border-white/10 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-amber-300 mb-1">
              <Building2 size={12} /> Spaces, Rates &amp; Lease Tracker
            </div>
            <h2 className="text-lg sm:text-xl font-black text-white truncate">{venue.name}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition-colors"
            aria-label="Close drawer"
          >
            <X size={18} />
          </button>
        </div>

        {/* TABS */}
        <div className="flex border-b border-white/10 bg-zinc-900/40 shrink-0">
          <button
            type="button"
            onClick={() => {
              setTab("spaces");
              setNotice(null);
            }}
            className={`flex-1 py-3 px-4 text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 border-b-2 transition-colors ${
              tab === "spaces"
                ? "border-blue-500 text-blue-300 bg-blue-500/5"
                : "border-transparent text-zinc-500 hover:text-zinc-300"
            }`}
          >
            <DoorOpen size={14} /> Spaces ({venue.spaces.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("rates");
              setNotice(null);
            }}
            className={`flex-1 py-3 px-4 text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 border-b-2 transition-colors ${
              tab === "rates"
                ? "border-emerald-500 text-emerald-300 bg-emerald-500/5"
                : "border-transparent text-zinc-500 hover:text-zinc-300"
            }`}
          >
            <DollarSign size={14} /> Rates ({venue.rentalRates.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("lease");
              setNotice(null);
            }}
            className={`flex-1 py-3 px-4 text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 border-b-2 transition-colors ${
              tab === "lease"
                ? "border-amber-500 text-amber-300 bg-amber-500/5"
                : "border-transparent text-zinc-500 hover:text-zinc-300"
            }`}
          >
            <FileCheck2 size={14} /> Lease &amp; Notice
          </button>
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {notice && (
            <div
              className={`px-4 py-3 rounded-xl text-xs font-bold flex items-center gap-2 border ${
                notice.type === "success"
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                  : "bg-red-500/10 border-red-500/30 text-red-300"
              }`}
            >
              {notice.type === "success" ? (
                <CheckCircle2 size={15} className="shrink-0" />
              ) : (
                <AlertTriangle size={15} className="shrink-0" />
              )}
              <span>{notice.text}</span>
            </div>
          )}

          {/* SPACES TAB */}
          {tab === "spaces" && (
            <div className="space-y-5">
              <form
                onSubmit={handleSaveSpace}
                className="p-4 rounded-2xl bg-zinc-900/70 border border-white/10 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase tracking-wider text-white">
                    {editingSpaceId ? "Edit Classroom / Room" : "Add Classroom / Room"}
                  </h3>
                  {editingSpaceId && (
                    <button
                      type="button"
                      onClick={resetSpaceForm}
                      className="text-[11px] font-bold text-zinc-400 hover:text-white"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                      Space Name *
                    </label>
                    <input
                      required
                      value={spaceName}
                      onChange={(e) => setSpaceName(e.target.value)}
                      placeholder="e.g., Fellowship Hall, Room 204, Sanctuary"
                      className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                      Capacity
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={spaceCapacity}
                      onChange={(e) => setSpaceCapacity(e.target.value)}
                      placeholder="e.g., 35"
                      className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                      Square Footage
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={spaceSqFt}
                      onChange={(e) => setSpaceSqFt(e.target.value)}
                      placeholder="e.g., 1200"
                      className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white outline-none focus:border-blue-500"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                      Flooring / Equipment Notes
                    </label>
                    <input
                      value={spaceNotes}
                      onChange={(e) => setSpaceNotes(e.target.value)}
                      placeholder="e.g., Marley dance floor, upright piano, mirrors, PA speaker"
                      className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white outline-none focus:border-blue-500"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black uppercase tracking-wider disabled:opacity-50"
                  >
                    {busy ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : editingSpaceId ? (
                      <Save size={14} />
                    ) : (
                      <Plus size={14} />
                    )}
                    {editingSpaceId ? "Update Space" : "Add Space"}
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                {venue.spaces.length === 0 ? (
                  <p className="text-xs text-zinc-500 italic text-center py-8 border border-dashed border-white/10 rounded-2xl">
                    No spaces configured for this venue yet. Add classrooms, rehearsal halls, or
                    sanctuaries above.
                  </p>
                ) : (
                  venue.spaces.map((sp) => (
                    <div
                      key={sp.id}
                      className="p-3.5 rounded-xl bg-zinc-900/60 border border-white/10 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-white truncate">{sp.name}</div>
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-zinc-400">
                          {sp.capacity !== null && (
                            <span className="px-2 py-0.5 rounded-md bg-white/5 text-zinc-300 font-semibold">
                              Cap {sp.capacity}
                            </span>
                          )}
                          {sp.squareFootage !== null && (
                            <span className="px-2 py-0.5 rounded-md bg-white/5 text-zinc-300 font-semibold">
                              {sp.squareFootage.toLocaleString()} sq ft
                            </span>
                          )}
                          {sp.notes && <span className="text-zinc-400">{sp.notes}</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => startEditSpace(sp)}
                          className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 transition-colors"
                          title="Edit space"
                        >
                          <Edit3 size={13} />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeleteSpace(sp)}
                          className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-colors"
                          title="Delete space"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* RENTAL RATES TAB */}
          {tab === "rates" && (
            <div className="space-y-5">
              <form
                onSubmit={handleSaveRate}
                className="p-4 rounded-2xl bg-zinc-900/70 border border-white/10 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase tracking-wider text-white">
                    {editingRateId ? "Edit Rental Rate" : "Add Rental Rate"}
                  </h3>
                  {editingRateId && (
                    <button
                      type="button"
                      onClick={resetRateForm}
                      className="text-[11px] font-bold text-zinc-400 hover:text-white"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                      Rate Label *
                    </label>
                    <input
                      required
                      value={rateName}
                      onChange={(e) => setRateName(e.target.value)}
                      placeholder="e.g., Rehearsal Classroom, Show Weekend Package, Custodial Fee"
                      className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                      Unit Type
                    </label>
                    <select
                      value={rateUnitType}
                      onChange={(e) => setRateUnitType(e.target.value as RentalRateUnitType)}
                      className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white outline-none focus:border-emerald-500"
                    >
                      <option value="hourly">Hourly</option>
                      <option value="daily">Daily</option>
                      <option value="weekend">Weekend</option>
                      <option value="flat">Flat / Run</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                      Rate ($ USD) *
                    </label>
                    <input
                      required
                      type="number"
                      step="0.01"
                      min={0}
                      value={rateDollars}
                      onChange={(e) => setRateDollars(e.target.value)}
                      placeholder="e.g., 75.00"
                      className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white outline-none focus:border-emerald-500"
                    />
                  </div>
                  {venue.spaces.length > 0 && (
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                        Associate with Space (Optional)
                      </label>
                      <select
                        value={rateSpaceId}
                        onChange={(e) => setRateSpaceId(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white outline-none focus:border-emerald-500"
                      >
                        <option value="">Whole Venue / General</option>
                        {venue.spaces.map((sp) => (
                          <option key={sp.id} value={sp.id}>
                            {sp.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider disabled:opacity-50"
                  >
                    {busy ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : editingRateId ? (
                      <Save size={14} />
                    ) : (
                      <Plus size={14} />
                    )}
                    {editingRateId ? "Update Rate" : "Add Rate"}
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                {venue.rentalRates.length === 0 ? (
                  <p className="text-xs text-zinc-500 italic text-center py-8 border border-dashed border-white/10 rounded-2xl">
                    No rental rates saved yet. Add hourly, daily, weekend, or flat rates above.
                  </p>
                ) : (
                  venue.rentalRates.map((rr) => (
                    <div
                      key={rr.id}
                      className="p-3.5 rounded-xl bg-zinc-900/60 border border-white/10 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-white truncate">{rr.name}</div>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-black uppercase">
                            {UNIT_LABELS[rr.unitType]}
                          </span>
                          <span className="text-xs font-black text-zinc-200">
                            {formatCentsUsd(rr.rateCents)}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => startEditRate(rr)}
                          className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 transition-colors"
                          title="Edit rate"
                        >
                          <Edit3 size={13} />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeleteRate(rr)}
                          className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-colors"
                          title="Delete rate"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* LEASE & NOTICE TAB */}
          {tab === "lease" && (
            <form onSubmit={handleSaveLease} className="space-y-4">
              <div className="p-4 rounded-2xl bg-zinc-900/70 border border-white/10 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                      Lease Start
                    </label>
                    <input
                      type="date"
                      value={leaseStart}
                      onChange={(e) => setLeaseStart(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                      Lease End
                    </label>
                    <input
                      type="date"
                      value={leaseEnd}
                      onChange={(e) => setLeaseEnd(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-amber-400 mb-1">
                      Notice Deadline
                    </label>
                    <input
                      type="date"
                      value={noticeDeadline}
                      onChange={(e) => setNoticeDeadline(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-amber-500/30 text-xs text-white outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                      Security Deposit ($ USD)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={depositDollars}
                      onChange={(e) => setDepositDollars(e.target.value)}
                      placeholder="e.g., 500.00"
                      className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white outline-none focus:border-amber-500"
                    />
                  </div>
                  <label className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-zinc-950 border border-white/10 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={depositPaid}
                      onChange={(e) => setDepositPaid(e.target.checked)}
                      className="rounded border-white/20 bg-zinc-900 text-emerald-500 focus:ring-0"
                    />
                    <span className="text-xs font-bold text-zinc-200">Deposit Paid</span>
                  </label>
                  <label className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-zinc-950 border border-white/10 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={insuranceCertOnFile}
                      onChange={(e) => setInsuranceCertOnFile(e.target.checked)}
                      className="rounded border-white/20 bg-zinc-900 text-blue-500 focus:ring-0"
                    />
                    <span className="text-xs font-bold text-zinc-200 flex items-center gap-1">
                      <ShieldCheck size={13} className="text-blue-400" /> COI on File
                    </span>
                  </label>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                    Church / Facility Contact &amp; Key Access Notes
                  </label>
                  <textarea
                    rows={4}
                    value={contactNotes}
                    onChange={(e) => setContactNotes(e.target.value)}
                    placeholder="Facility coordinator name/phone, lockbox codes, custodial checklist, renewal terms..."
                    className="w-full px-3 py-2.5 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white outline-none focus:border-amber-500 resize-y"
                  />
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-white/10">
                  <span className="text-[11px] text-zinc-500">
                    Venues with notice deadlines or lease ends within 45 days trigger a top alert.
                  </span>
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-black uppercase tracking-wider disabled:opacity-50"
                  >
                    {busy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                    Save Lease
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
