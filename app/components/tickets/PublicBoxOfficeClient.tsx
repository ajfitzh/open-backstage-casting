// app/components/tickets/PublicBoxOfficeClient.tsx
"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Calendar,
  CreditCard,
  Heart,
  Loader2,
  MapPin,
  Minus,
  Plus,
  Ticket,
  Users,
} from "lucide-react";
import { formatPerformanceCalendarDate } from "@/app/lib/performance-date";
import { MAX_TICKETS_PER_ORDER } from "@/app/lib/ticketing-helpers";
import {
  PRESET_DONATION_AMOUNTS_CENTS,
  validateOptionalDonationCents,
} from "@/app/lib/donations-helpers";
import {
  formatShortSeatTag,
  type PublicSeatItem,
} from "@/app/lib/seat-picker-helpers";
import PublicSeatPicker from "@/app/components/tickets/PublicSeatPicker";
import ApplePayTicketButton from "@/app/components/tickets/ApplePayTicketButton";
import { openNativeCheckoutUrl } from "@/app/lib/capacitor-native";

interface PerformanceOption {
  id: number;
  label: string;
  performanceDate: string;
  doorsOpenAt: string;
  ticketPrice: number;
  totalInventory: number;
  ticketsSold: number;
  remainingSeats: number;
}

interface PublicShow {
  productionId: number;
  title: string;
  location: string;
  image: string | null;
  defaultPrice: number;
  performances: PerformanceOption[];
  castMembers: { id: number; name: string }[];
}

interface SeatMapState {
  hasSeatingMap: boolean;
  venueName: string;
  seats: PublicSeatItem[];
}

function cleanPerfLabel(label: string): string {
  if (!label) return "General Admission";
  return label
    .replace(/^\[\s*\{\s*"id"\s*:\s*\d+\s*,\s*"value"\s*:\s*"[^"]+"\s*\}\s*\]\s*-\s*/, "")
    .trim();
}

export default function PublicBoxOfficeClient({
  tenant,
  orgName,
  shows,
  initialProductionId,
  wasCanceled,
  logoUrl = "",
  primaryColor = "",
  timeZone = "",
}: {
  tenant: string;
  orgName: string;
  shows: PublicShow[];
  initialProductionId?: number | null;
  wasCanceled?: boolean;
  logoUrl?: string;
  primaryColor?: string;
  timeZone?: string;
}) {
  const orderedShows = useMemo(() => {
    if (!initialProductionId) return shows;
    const idx = shows.findIndex((s) => s.productionId === initialProductionId);
    if (idx <= 0) return shows;
    return [shows[idx], ...shows.slice(0, idx), ...shows.slice(idx + 1)];
  }, [shows, initialProductionId]);

  const [selectedPerf, setSelectedPerf] = useState<{
    show: PublicShow;
    perf: PerformanceOption;
  } | null>(() => {
    if (initialProductionId) {
      const targetShow = shows.find((s) => s.productionId === initialProductionId);
      if (targetShow) {
        const open = targetShow.performances.find((p) => p.remainingSeats > 0) || targetShow.performances[0];
        if (open) return { show: targetShow, perf: open };
      }
    }
    for (const s of shows) {
      const open = s.performances.find((p) => p.remainingSeats > 0);
      if (open) return { show: s, perf: open };
    }
    return null;
  });

  const [quantity, setQuantity] = useState(2);
  const [seatMap, setSeatMap] = useState<SeatMapState>({
    hasSeatingMap: false,
    venueName: "",
    seats: [],
  });
  const [loadingSeats, setLoadingSeats] = useState(false);
  const [selectedSeatIds, setSelectedSeatIds] = useState<number[]>([]);
  const [seatRefreshNonce, setSeatRefreshNonce] = useState(0);

  const [buyerName, setBuyerName] = useState("");
  const [buyerEmail, setBuyerEmail] = useState("");
  const [referredByPersonId, setReferredByPersonId] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [donationPresetCents, setDonationPresetCents] = useState<number | "custom" | null>(null);
  const [customDonationDollars, setCustomDonationDollars] = useState("");
  const [donationIsAnonymous, setDonationIsAnonymous] = useState(false);
  const [compSuccess, setCompSuccess] = useState<{ orderId: number; codes: string[] } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const seatPickerRef = useRef<HTMLDivElement>(null);

  const selectedPerfId = selectedPerf?.perf.id ?? null;

  useEffect(() => {
    if (!loadingSeats && seatMap.hasSeatingMap && selectedPerfId && seatPickerRef.current) {
      if (typeof window !== "undefined" && window.innerWidth < 1024) {
        seatPickerRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  }, [loadingSeats, seatMap.hasSeatingMap, selectedPerfId]);

  // Load live seat availability whenever the selected performance changes
  useEffect(() => {
    if (!selectedPerfId) return;
    let active = true;
    (async () => {
      setLoadingSeats(true);
      try {
        const res = await fetch(
          `/api/tickets/seats?tenant=${encodeURIComponent(tenant)}&performanceId=${selectedPerfId}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (active) {
          setSeatMap({
            hasSeatingMap: Boolean(data.hasSeatingMap),
            venueName: data.venueName || "",
            seats: Array.isArray(data.seats) ? data.seats : [],
          });
          setSelectedSeatIds([]);
        }
      } catch {
        if (active) {
          setSeatMap({ hasSeatingMap: false, venueName: "", seats: [] });
        }
      } finally {
        if (active) setLoadingSeats(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [tenant, selectedPerfId, seatRefreshNonce]);

  const maxAllowed = selectedPerf
    ? Math.min(MAX_TICKETS_PER_ORDER, Math.max(1, selectedPerf.perf.remainingSeats))
    : 1;

  const effectiveQuantity = seatMap.hasSeatingMap ? selectedSeatIds.length : quantity;
  const ticketTotalCents = selectedPerf
    ? Math.round(selectedPerf.perf.ticketPrice * effectiveQuantity * 100)
    : 0;
  const donationCents = useMemo(() => {
    if (donationPresetCents === null) return 0;
    if (donationPresetCents === "custom") {
      const parsed = Number(customDonationDollars);
      if (!Number.isFinite(parsed) || parsed <= 0) return 0;
      return Math.round(parsed * 100);
    }
    return donationPresetCents;
  }, [donationPresetCents, customDonationDollars]);
  const combinedTotalCents = ticketTotalCents + donationCents;
  const totalPrice = combinedTotalCents / 100;

  const seatById = useMemo(
    () => new Map(seatMap.seats.map((s) => [s.id, s])),
    [seatMap.seats]
  );

  const handleToggleSeat = (seatId: number) => {
    setError(null);
    setSelectedSeatIds((prev) => {
      if (prev.includes(seatId)) return prev.filter((id) => id !== seatId);
      if (prev.length >= maxAllowed) return prev;
      return [...prev, seatId];
    });
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPerf || submittingRef.current) return;
    if (seatMap.hasSeatingMap && selectedSeatIds.length === 0) {
      setError("Please choose at least one seat on the seating map before checking out.");
      return;
    }

    if (donationPresetCents === "custom" && customDonationDollars.trim() !== "") {
      const check = validateOptionalDonationCents(donationCents);
      if (!check.valid) {
        setError(check.error);
        return;
      }
    }

    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    setCompSuccess(null);

    try {
      const res = await fetch("/api/tickets/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenant,
          performanceId: selectedPerf.perf.id,
          quantity: effectiveQuantity,
          seatIds: seatMap.hasSeatingMap ? selectedSeatIds : undefined,
          buyerName,
          buyerEmail,
          referredByPersonId: referredByPersonId ? Number(referredByPersonId) : null,
          promoCode: promoCode.trim() || undefined,
          donationCents: donationCents > 0 ? donationCents : undefined,
          donationIsAnonymous: donationCents > 0 ? donationIsAnonymous : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409) {
          // Refresh live seat map so conflicting seats show as taken
          setSeatRefreshNonce((n) => n + 1);
        }
        throw new Error(data.error || "Unable to start checkout.");
      }
      if (data.compOrder) {
        setCompSuccess({
          orderId: data.orderId,
          codes: (data.tickets || []).map((t: { code: string }) => t.code),
        });
        setSeatRefreshNonce((n) => n + 1);
        submittingRef.current = false;
        setSubmitting(false);
        return;
      }
      if (!data.url) {
        throw new Error(data.error || "Unable to start Stripe Checkout.");
      }
      // On native iOS, opens Stripe Checkout in SFSafariViewController so native Apple Pay works.
      await openNativeCheckoutUrl(data.url, () => {
        submittingRef.current = false;
        setSubmitting(false);
      });
    } catch (err: unknown) {
      setError(err instanceof Error && err.message ? err.message : "Something went wrong. Please try again.");
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-white">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-8">
        {/* Header */}
        <header className="space-y-3 border-b border-slate-200 dark:border-white/10 pb-6">
          <div className="flex items-center gap-3">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={orgName}
                className="h-10 w-auto max-w-[140px] object-contain rounded-lg"
              />
            ) : null}
            <p
              className="text-[11px] font-black uppercase tracking-[0.25em] text-blue-600 dark:text-blue-400"
              style={primaryColor ? { color: primaryColor } : undefined}
            >
              {orgName} • Online Box Office
            </p>
          </div>
          <h1 className="text-3xl sm:text-5xl font-black tracking-tight flex items-center gap-3 text-slate-900 dark:text-white">
            <Ticket className="text-blue-600 dark:text-blue-500 shrink-0" size={36} />
            {seatMap.hasSeatingMap ? "Reserved & Admission Tickets" : "Show Tickets"}
          </h1>
          <p className="text-sm text-slate-600 dark:text-zinc-400 max-w-2xl">
            Choose a performance below to reserve your seats. Your scannable QR tickets are emailed
            immediately after checkout.
          </p>
        </header>

        {wasCanceled && (
          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-sm font-medium flex items-center gap-2.5">
            <AlertCircle size={18} className="shrink-0" />
            Checkout was canceled — no charge was made. You can select seats below anytime.
          </div>
        )}

        {shows.length === 0 ? (
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/10 rounded-3xl p-12 text-center space-y-3 shadow-sm dark:shadow-none">
            <Ticket size={44} className="mx-auto text-slate-400 dark:text-zinc-600" />
            <h2 className="text-xl font-black text-slate-900 dark:text-white">No Performances On Sale Yet</h2>
            <p className="text-sm text-slate-600 dark:text-zinc-400 max-w-md mx-auto">
              Check back soon for upcoming showtimes from {orgName}.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Show, Performance & Interactive Seat Picker */}
            <div className="lg:col-span-7 space-y-6">
              {orderedShows.map((show) => (
                <section
                  key={show.productionId}
                  className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/10 rounded-3xl p-5 sm:p-6 space-y-4 shadow-sm dark:shadow-none"
                >
                  <div className="flex items-center gap-4">
                    {show.image && (
                      <div className="w-24 h-16 rounded-2xl bg-slate-100 dark:bg-black/50 border border-slate-200 dark:border-white/10 p-1.5 shrink-0 flex items-center justify-center">
                        <img
                          src={show.image}
                          alt={show.title}
                          className="w-full h-full object-contain rounded-xl"
                        />
                      </div>
                    )}
                    <div className="min-w-0">
                      <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white truncate">
                        {show.title}
                      </h2>
                      <p className="text-xs text-slate-600 dark:text-zinc-400 flex items-center gap-1.5 mt-0.5">
                        <MapPin size={13} className="text-slate-400 dark:text-zinc-500 shrink-0" />
                        {show.location}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {show.performances.map((perf) => {
                      const soldOut = perf.remainingSeats <= 0;
                      const isSelected = selectedPerf?.perf.id === perf.id;
                      return (
                        <button
                          key={perf.id}
                          type="button"
                          disabled={soldOut}
                          onClick={() => {
                            setSelectedPerf({ show, perf });
                            setQuantity((q) => Math.min(q, Math.max(1, perf.remainingSeats)));
                            setSelectedSeatIds([]);
                            setReferredByPersonId("");
                            setError(null);
                          }}
                          className={`w-full text-left p-4 rounded-2xl border transition-all flex items-center justify-between gap-4 ${
                            soldOut
                              ? "bg-slate-100/60 dark:bg-zinc-950/60 border-slate-200 dark:border-white/5 opacity-50 cursor-not-allowed"
                              : isSelected
                                ? "bg-blue-600/10 dark:bg-blue-600/15 border-blue-500 ring-1 ring-blue-500/40"
                                : "bg-slate-50 dark:bg-zinc-950 border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/25"
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="font-black text-slate-900 dark:text-white text-sm sm:text-base truncate">
                              {cleanPerfLabel(perf.label)}
                            </p>
                            <p className="text-xs text-slate-600 dark:text-zinc-400 flex items-center gap-2 mt-0.5">
                              <Calendar size={12} className="text-blue-600 dark:text-blue-400 shrink-0" />
                              {formatPerformanceCalendarDate(perf.performanceDate, timeZone)}
                              {perf.doorsOpenAt ? ` • Doors ${perf.doorsOpenAt}` : ""}
                            </p>
                          </div>

                          <div className="text-right shrink-0">
                            <p className="text-base font-black text-slate-900 dark:text-white">
                              ${perf.ticketPrice.toFixed(2)}
                            </p>
                            {soldOut ? (
                              <span className="inline-block mt-0.5 px-2 py-0.5 rounded-full bg-red-500/20 text-red-700 dark:text-red-300 text-[10px] font-black uppercase">
                                Sold Out
                              </span>
                            ) : (
                              <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                                {perf.remainingSeats} left
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}

              {/* INTERACTIVE RESERVED SEAT MAP (shown automatically when venue has seats configured) */}
              {selectedPerf && (loadingSeats || seatMap.hasSeatingMap) && (
                <div ref={seatPickerRef} className="scroll-mt-20">
                  <PublicSeatPicker
                    venueName={seatMap.venueName || selectedPerf.show.location}
                    seats={seatMap.seats}
                    selectedSeatIds={selectedSeatIds}
                    maxSelectable={maxAllowed}
                    loading={loadingSeats}
                    onToggleSeat={handleToggleSeat}
                    onClearSelection={() => setSelectedSeatIds([])}
                  />
                </div>
              )}

              {selectedPerf &&
                !loadingSeats &&
                !seatMap.hasSeatingMap &&
                /reserved/i.test(selectedPerf.perf.label) && (
                  <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
                    The seating chart for this reserved performance hasn&apos;t been published yet.
                    You can still select your ticket quantity in Order Summary.
                  </div>
                )}
            </div>

            {/* Right: Checkout Summary Card */}
            <form
              onSubmit={handleCheckout}
              className="lg:col-span-5 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/10 rounded-3xl p-6 space-y-5 lg:sticky lg:top-6 shadow-sm dark:shadow-none"
            >
              <h3 className="text-sm font-black uppercase tracking-widest text-blue-600 dark:text-blue-400">
                Order Summary
              </h3>

              {!selectedPerf ? (
                <p className="text-sm text-slate-600 dark:text-zinc-400">
                  Select an available performance on the left to continue.
                </p>
              ) : (
                <>
                  <div className="bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-white/10 rounded-2xl p-4 space-y-1">
                    <p className="text-base font-black text-slate-900 dark:text-white">{selectedPerf.show.title}</p>
                    <p className="text-xs text-slate-600 dark:text-zinc-400">
                      {cleanPerfLabel(selectedPerf.perf.label)}
                      {selectedPerf.perf.performanceDate
                        ? ` • ${formatPerformanceCalendarDate(selectedPerf.perf.performanceDate, timeZone)}`
                        : ""}
                    </p>
                    <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400 pt-1">
                      ${selectedPerf.perf.ticketPrice.toFixed(2)} each •{" "}
                      {selectedPerf.perf.remainingSeats} seats available
                    </p>
                  </div>

                  {/* Quantity Picker (GA) or Selected Seats Summary (Reserved) */}
                  {seatMap.hasSeatingMap ? (
                    <div className="bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-white/10 rounded-2xl p-3.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black uppercase tracking-widest text-slate-700 dark:text-zinc-300">
                          Selected Seats
                        </span>
                        <span className="text-sm font-black font-mono text-blue-600 dark:text-blue-400">
                          {selectedSeatIds.length} {selectedSeatIds.length === 1 ? "seat" : "seats"}
                        </span>
                      </div>
                      {selectedSeatIds.length === 0 ? (
                        <p className="text-[11px] text-slate-500 dark:text-zinc-500">
                          Tap available seats on the seating map to add them to your order.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {selectedSeatIds.map((sid) => {
                            const s = seatById.get(sid);
                            if (!s) return null;
                            return (
                              <span
                                key={sid}
                                className="px-2 py-0.5 rounded-md bg-blue-500/15 border border-blue-500/30 text-[10px] font-bold text-blue-700 dark:text-blue-200"
                              >
                                {s.section} {formatShortSeatTag(s)}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center justify-between bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-white/10 rounded-2xl p-3.5">
                      <span className="text-xs font-black uppercase tracking-widest text-slate-700 dark:text-zinc-300">
                        Tickets
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                          className="w-11 h-11 rounded-xl bg-white dark:bg-zinc-900 hover:bg-slate-100 dark:hover:bg-zinc-800 border border-slate-300 dark:border-white/10 flex items-center justify-center text-slate-900 dark:text-white"
                          aria-label="Decrease quantity"
                        >
                          <Minus size={15} />
                        </button>
                        <span className="w-8 text-center text-lg font-black font-mono text-slate-900 dark:text-white">
                          {quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => setQuantity((q) => Math.min(maxAllowed, q + 1))}
                          className="w-11 h-11 rounded-xl bg-white dark:bg-zinc-900 hover:bg-slate-100 dark:hover:bg-zinc-800 border border-slate-300 dark:border-white/10 flex items-center justify-center text-slate-900 dark:text-white"
                          aria-label="Increase quantity"
                        >
                          <Plus size={15} />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Buyer Info */}
                  <div className="space-y-3">
                    <div>
                      <label htmlFor="public-ticket-buyer-name" className="block text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-zinc-400 mb-1">
                        Full Name *
                      </label>
                      <input
                        id="public-ticket-buyer-name"
                        required
                        type="text"
                        value={buyerName}
                        onChange={(e) => setBuyerName(e.target.value)}
                        placeholder="Jane Doe"
                        className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-300 dark:border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label htmlFor="public-ticket-buyer-email" className="block text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-zinc-400 mb-1">
                        Email for QR Tickets *
                      </label>
                      <input
                        id="public-ticket-buyer-email"
                        required
                        type="email"
                        value={buyerEmail}
                        onChange={(e) => setBuyerEmail(e.target.value)}
                        placeholder="family@example.com"
                        className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-300 dark:border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 outline-none focus:border-blue-500"
                      />
                    </div>

                    {selectedPerf.show.castMembers.length > 0 && (
                      <div>
                        <label htmlFor="public-ticket-credit-cast" className="block text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-zinc-400 mb-1 flex items-center gap-1">
                          <Users size={11} /> Credit a Cast Member (Optional)
                        </label>
                        <select
                          id="public-ticket-credit-cast"
                          value={referredByPersonId}
                          onChange={(e) => setReferredByPersonId(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-300 dark:border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500"
                        >
                          <option value="">General Box Office</option>
                          {selectedPerf.show.castMembers.map((actor) => (
                            <option key={actor.id} value={String(actor.id)}>
                              {actor.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div>
                      <label htmlFor="public-ticket-promo-code" className="block text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-zinc-400 mb-1">
                        Promo / Comp Code (Optional)
                      </label>
                      <input
                        id="public-ticket-promo-code"
                        type="text"
                        value={promoCode}
                        onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                        placeholder="CASTFAMILY or COMP"
                        className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-300 dark:border-white/10 rounded-xl px-3.5 py-2.5 text-sm font-mono uppercase text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 outline-none focus:border-blue-500"
                      />
                    </div>

                    {/* Optional Support the Show Donation Add-On */}
                    <div className="p-3.5 rounded-2xl bg-rose-50/70 dark:bg-rose-500/5 border border-rose-200 dark:border-rose-500/20 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-black uppercase tracking-widest text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                          <Heart size={12} className="fill-rose-500 text-rose-500" /> Support the Show (Optional)
                        </span>
                        {donationCents > 0 && (
                          <span className="text-xs font-black text-rose-700 dark:text-rose-300">
                            +${(donationCents / 100).toFixed(2)}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {PRESET_DONATION_AMOUNTS_CENTS.map((cents) => {
                          const active = donationPresetCents === cents;
                          return (
                            <button
                              key={cents}
                              type="button"
                              onClick={() =>
                                setDonationPresetCents((prev) => (prev === cents ? null : cents))
                              }
                              className={`py-2 rounded-xl text-xs font-black border transition-colors ${
                                active
                                  ? "bg-rose-600 text-white border-rose-600"
                                  : "bg-white dark:bg-zinc-950 text-slate-700 dark:text-zinc-200 border-slate-300 dark:border-white/10 hover:border-rose-400"
                              }`}
                            >
                              ${cents / 100}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() =>
                            setDonationPresetCents((prev) => (prev === "custom" ? null : "custom"))
                          }
                          className={`py-2 rounded-xl text-xs font-black border transition-colors ${
                            donationPresetCents === "custom"
                              ? "bg-rose-600 text-white border-rose-600"
                              : "bg-white dark:bg-zinc-950 text-slate-700 dark:text-zinc-200 border-slate-300 dark:border-white/10 hover:border-rose-400"
                          }`}
                        >
                          Custom
                        </button>
                      </div>
                      {donationPresetCents === "custom" && (
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                            $
                          </span>
                          <input
                            type="number"
                            aria-label="Custom donation amount in dollars"
                            min="1"
                            step="1"
                            inputMode="decimal"
                            value={customDonationDollars}
                            onChange={(e) => setCustomDonationDollars(e.target.value)}
                            placeholder="15"
                            className="w-full bg-white dark:bg-zinc-950 border border-slate-300 dark:border-white/10 rounded-xl pl-7 pr-3 py-2 text-sm text-slate-900 dark:text-white outline-none focus:border-rose-500"
                          />
                        </div>
                      )}
                      {donationCents > 0 && (
                        <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-zinc-400 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={donationIsAnonymous}
                            onChange={(e) => setDonationIsAnonymous(e.target.checked)}
                            className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                          />
                          List my gift anonymously
                        </label>
                      )}
                    </div>
                  </div>

                  {compSuccess && (
                    <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-800 dark:text-emerald-200 space-y-1.5">
                      <p className="font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                        Comp Tickets Confirmed (Order #{compSuccess.orderId})
                      </p>
                      <p className="text-slate-600 dark:text-zinc-300">
                        Present these ticket code(s) at the door:
                      </p>
                      <p className="font-mono font-bold text-slate-900 dark:text-white break-all">
                        {compSuccess.codes.join(" • ")}
                      </p>
                    </div>
                  )}

                  {error && (
                    <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs font-bold text-red-600 dark:text-red-300">
                      {error}
                    </div>
                  )}

                  <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-3">
                    {donationCents > 0 && (
                      <div className="space-y-1 text-xs text-slate-600 dark:text-zinc-400">
                        <div className="flex items-center justify-between">
                          <span>Tickets</span>
                          <span className="font-semibold">${(ticketTotalCents / 100).toFixed(2)}</span>
                        </div>
                        <div className="flex items-center justify-between text-rose-600 dark:text-rose-400">
                          <span>Support the Show</span>
                          <span className="font-semibold">${(donationCents / 100).toFixed(2)}</span>
                        </div>
                      </div>
                    )}
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-600 dark:text-zinc-400">Total</span>
                      <span className="text-2xl font-black text-slate-900 dark:text-white">
                        ${totalPrice.toFixed(2)}
                      </span>
                    </div>

                    <ApplePayTicketButton
                      tenant={tenant}
                      performanceId={selectedPerf.perf.id}
                      label={`${selectedPerf.show.title} (${effectiveQuantity})`}
                      quantity={effectiveQuantity}
                      totalCents={combinedTotalCents}
                      seatIds={seatMap.hasSeatingMap ? selectedSeatIds : undefined}
                      buyerName={buyerName}
                      buyerEmail={buyerEmail}
                      referredByPersonId={referredByPersonId ? Number(referredByPersonId) : null}
                      promoCode={promoCode}
                      donationCents={donationCents}
                      donationIsAnonymous={donationIsAnonymous}
                      disabled={submitting || (seatMap.hasSeatingMap && selectedSeatIds.length === 0)}
                      onError={(msg) => setError(msg)}
                      onSeatConflict={() => setSeatRefreshNonce((n) => n + 1)}
                    />

                    <button
                      type="submit"
                      disabled={submitting || (seatMap.hasSeatingMap && selectedSeatIds.length === 0)}
                      className="w-full min-h-[44px] py-3.5 rounded-2xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 shadow-lg transition-all"
                    >
                      {submitting ? (
                        <Loader2 size={16} className="animate-spin" />
                      ) : (
                        <CreditCard size={16} />
                      )}
                      {submitting ? "Processing..." : "Checkout"}
                    </button>

                    <p className="text-[11px] text-center text-slate-500 dark:text-zinc-500 font-medium">
                      Apple Pay, Google Pay &amp; major credit cards accepted
                    </p>
                  </div>
                </>
              )}
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
