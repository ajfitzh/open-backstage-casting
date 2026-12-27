"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Loader2,
  Mail,
  MapPin,
  Send,
  X,
} from "lucide-react";
import { toast } from "@/app/components/ToastProvider";
import { sendCallbackInvitesAction } from "@/app/actions/audition-panel";
import type { AuditionDeckPerformer } from "@/app/lib/db/audition-panel-repo";
import { useDialogA11y } from "@/app/hooks/useDialogA11y";

interface CallbackInviteModalProps {
  tenant: string;
  productionId: number;
  productionTitle: string;
  performers: AuditionDeckPerformer[];
  onClose: () => void;
  onSent: (notifiedAuditionIds: number[], notifiedAtIso: string) => void;
}

function formatNotifiedShort(iso: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function CallbackInviteModal({
  tenant,
  productionId,
  productionTitle,
  performers,
  onClose,
  onSent,
}: CallbackInviteModalProps) {
  // Default selection: all called-back performers not yet notified (or all if everyone was notified)
  const [selectedIds, setSelectedIds] = useState<number[]>(() => {
    const unnotified = performers.filter((p) => !p.callbackNotifiedAt).map((p) => p.id);
    return unnotified.length > 0 ? unnotified : performers.map((p) => p.id);
  });
  const [dateTime, setDateTime] = useState("");
  const [location, setLocation] = useState("");
  const [prepNotes, setPrepNotes] = useState("");
  const [confirmResend, setConfirmResend] = useState(false);
  const [sending, setSending] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogA11y({
    isOpen: true,
    dialogRef,
    onClose,
    canClose: !sending,
  });

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const alreadyNotifiedSelected = useMemo(
    () => performers.filter((p) => selectedSet.has(p.id) && Boolean(p.callbackNotifiedAt)),
    [performers, selectedSet]
  );

  const toggleId = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
    setConfirmResend(false);
  };

  const selectUnnotified = () => {
    setSelectedIds(performers.filter((p) => !p.callbackNotifiedAt).map((p) => p.id));
    setConfirmResend(false);
  };

  const selectAll = () => {
    setSelectedIds(performers.map((p) => p.id));
    setConfirmResend(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0) {
      toast.error("Select at least one callback performer.");
      return;
    }
    if (!dateTime.trim() || !location.trim()) {
      toast.error("Callback date/time and location are required.");
      return;
    }
    if (alreadyNotifiedSelected.length > 0 && !confirmResend) {
      toast.error("Please confirm resending to already-notified performers.");
      return;
    }

    setSending(true);
    try {
      const res = await sendCallbackInvitesAction(tenant, productionId, selectedIds, {
        dateTime: dateTime.trim(),
        location: location.trim(),
        prepNotes: prepNotes.trim(),
        confirmResend,
      });

      if (!res.success) {
        toast.error(res.error || "Could not send callback invites.");
        return;
      }

      onSent(res.notifiedAuditionIds, res.notifiedAt);
      const extras = [
        res.skippedNoEmail > 0 ? `${res.skippedNoEmail} missing email` : "",
        res.failed > 0 ? `${res.failed} failed` : "",
      ]
        .filter(Boolean)
        .join(", ");
      toast.success(
        `Sent callback invites to ${res.sent} performer${res.sent === 1 ? "" : "s"}${
          extras ? ` (${extras})` : ""
        }.`
      );
      onClose();
    } catch {
      toast.error("Failed to send callback invites.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Send Callback Invites"
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] bg-zinc-950 border border-purple-500/30 rounded-3xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* HEADER */}
        <div className="px-6 py-4 bg-zinc-900/90 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-purple-300">
              <Mail size={12} /> Callback Communications
            </div>
            <h2 className="text-lg font-black text-white mt-0.5">
              Send Callback Invites — {productionTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition-colors"
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* BODY */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* CALLBACK DETAILS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-black uppercase tracking-wider text-zinc-400 mb-1 flex items-center gap-1">
                <CalendarClock size={12} className="text-purple-400" /> Callback Date &amp; Time *
              </label>
              <input
                required
                value={dateTime}
                onChange={(e) => setDateTime(e.target.value)}
                placeholder="e.g., Saturday, May 9 • 9:00 AM – 12:30 PM"
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:border-purple-500"
              />
            </div>
            <div>
              <label className="block text-[10px] font-black uppercase tracking-wider text-zinc-400 mb-1 flex items-center gap-1">
                <MapPin size={12} className="text-purple-400" /> Location / Room *
              </label>
              <input
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g., Kingdom Baptist — Sanctuary & Room 204"
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:border-purple-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-black uppercase tracking-wider text-zinc-400 mb-1">
              Preparation Notes / Sides / Music Cuts
            </label>
            <textarea
              rows={3}
              value={prepNotes}
              onChange={(e) => setPrepNotes(e.target.value)}
              placeholder="Wear dance shoes, bring water, review callback sides posted in the Family Portal..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:border-purple-500 resize-y"
            />
          </div>

          {/* RECIPIENT PICKER */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
                Recipients ({selectedIds.length} of {performers.length} selected)
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={selectUnnotified}
                  className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[10px] font-bold text-zinc-300"
                >
                  Un-notified Only
                </button>
                <button
                  type="button"
                  onClick={selectAll}
                  className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[10px] font-bold text-zinc-300"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedIds([]);
                    setConfirmResend(false);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[10px] font-bold text-zinc-400"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1 custom-scrollbar">
              {performers.map((p) => {
                const checked = selectedSet.has(p.id);
                const notifiedLabel = formatNotifiedShort(p.callbackNotifiedAt);
                return (
                  <label
                    key={p.id}
                    className={`flex items-center justify-between gap-3 px-3 py-2 rounded-xl border cursor-pointer transition-colors ${
                      checked
                        ? "bg-purple-500/10 border-purple-500/40"
                        : "bg-zinc-900/60 border-white/5 hover:border-white/15"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleId(p.id)}
                        className="rounded border-white/20 bg-zinc-950 text-purple-500 focus:ring-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">
                          {p.name}{" "}
                          {p.auditionNumber && (
                            <span className="text-[10px] text-zinc-500 font-semibold">
                              #{p.auditionNumber}
                            </span>
                          )}
                        </div>
                        {p.callbackStatus && (
                          <div className="text-[10px] text-purple-300 truncate">
                            {p.callbackStatus}
                          </div>
                        )}
                      </div>
                    </div>
                    {notifiedLabel ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold shrink-0">
                        <CheckCircle2 size={10} /> Notified {notifiedLabel}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400 text-[10px] font-bold shrink-0">
                        Not sent yet
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
            <p className="text-[11px] text-zinc-500">
              Verified student &amp; guardian email addresses are resolved automatically from the
              database at send time.
            </p>
          </div>

          {/* RESEND CONFIRMATION STEP */}
          {alreadyNotifiedSelected.length > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35 space-y-2">
              <div className="flex items-start gap-2 text-xs text-amber-200 font-semibold">
                <AlertTriangle size={15} className="text-amber-400 shrink-0 mt-0.5" />
                <span>
                  {alreadyNotifiedSelected.length} selected performer
                  {alreadyNotifiedSelected.length === 1 ? " was" : "s were"} already sent a
                  callback invite (
                  {alreadyNotifiedSelected
                    .slice(0, 3)
                    .map((p) => p.name)
                    .join(", ")}
                  {alreadyNotifiedSelected.length > 3
                    ? ` +${alreadyNotifiedSelected.length - 3} more`
                    : ""}
                  ).
                </span>
              </div>
              <label className="flex items-center gap-2 text-xs font-bold text-amber-100 cursor-pointer pl-6">
                <input
                  type="checkbox"
                  checked={confirmResend}
                  onChange={(e) => setConfirmResend(e.target.checked)}
                  className="rounded border-amber-400/40 bg-zinc-950 text-amber-500 focus:ring-0"
                />
                Confirm sending an updated callback email to already-notified performers
              </label>
            </div>
          )}

          {/* ACTIONS */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={onClose}
              disabled={sending}
              className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-black uppercase tracking-wider disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                sending ||
                selectedIds.length === 0 ||
                (alreadyNotifiedSelected.length > 0 && !confirmResend)
              }
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-purple-900/30 disabled:opacity-50"
            >
              {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              {sending
                ? "Sending..."
                : `Send to ${selectedIds.length} Performer${selectedIds.length === 1 ? "" : "s"}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
