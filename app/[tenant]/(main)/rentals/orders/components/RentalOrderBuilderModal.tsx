"use client";

import { useMemo, useState, useTransition } from "react";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import { createRentalOrderAction } from "@/app/actions/rentals";
import type { PropInventoryItemDto } from "@/app/lib/prop-inventory-helpers";
import {
  formatCentsUsd,
  getDepositTierLabel,
  type RentalCustomerDto,
} from "@/app/lib/rental-crm-helpers";
import {
  addDaysIso,
  calculateOrderPricing,
  checkItemAvailability,
  type extractActiveBookingSpans,
  type RentalItemRateDto,
  type RentalOrderDto,
} from "@/app/lib/rental-order-helpers";
import { todayIsoUtc, type DraftLine } from "./types";
import { OrderBuilderLineItems } from "./OrderBuilderLineItems";

type ActiveBookingSpans = ReturnType<typeof extractActiveBookingSpans>;

interface RentalOrderBuilderModalProps {
  tenant: string;
  customers: RentalCustomerDto[];
  rentableProps: PropInventoryItemDto[];
  propById: Map<number, PropInventoryItemDto>;
  rates: RentalItemRateDto[];
  activeSpans: ActiveBookingSpans;
  onClose: () => void;
  onCreated: (order: RentalOrderDto) => void;
}

export function RentalOrderBuilderModal({
  tenant,
  customers,
  rentableProps,
  propById,
  rates,
  activeSpans,
  onClose,
  onCreated,
}: RentalOrderBuilderModalProps) {
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(
    customers[0] ? String(customers[0].id) : ""
  );
  const [orderStatus, setOrderStatus] = useState<"draft" | "reserved">(
    "reserved"
  );
  const [pickupOn, setPickupOn] = useState(todayIsoUtc());
  const [dueOn, setDueOn] = useState(addDaysIso(todayIsoUtc(), 6));
  const [discountDollars, setDiscountDollars] = useState("0");
  const [orderNotes, setOrderNotes] = useState("");
  const [draftLines, setDraftLines] = useState<DraftLine[]>([]);
  const [itemSearch, setItemSearch] = useState("");
  const [builderError, setBuilderError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const selectedCustomer = useMemo(
    () => customers.find((c) => String(c.id) === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const draftAvailabilityByProp = useMemo(() => {
    const map = new Map<number, ReturnType<typeof checkItemAvailability>>();
    const requestedMap = new Map<number, number>();
    for (const l of draftLines) {
      requestedMap.set(l.propId, (requestedMap.get(l.propId) || 0) + l.quantity);
    }
    for (const prop of rentableProps) {
      const req = requestedMap.get(prop.id) || 0;
      map.set(
        prop.id,
        checkItemAvailability({
          propId: prop.id,
          totalQty: prop.quantityTotal,
          requestedQty: req > 0 ? req : 1,
          startOn: pickupOn,
          endOn: dueOn >= pickupOn ? dueOn : pickupOn,
          existingBookings: activeSpans,
        })
      );
    }
    return map;
  }, [rentableProps, draftLines, pickupOn, dueOn, activeSpans]);

  const hasAnyDraftConflict = useMemo(() => {
    const requestedMap = new Map<number, number>();
    for (const l of draftLines) {
      requestedMap.set(l.propId, (requestedMap.get(l.propId) || 0) + l.quantity);
    }
    for (const [propId, qty] of requestedMap.entries()) {
      const avail = draftAvailabilityByProp.get(propId);
      if (avail && qty > avail.availableQty) return true;
    }
    return false;
  }, [draftLines, draftAvailabilityByProp]);

  const livePricing = useMemo(() => {
    const discountCents = Math.max(
      0,
      Math.round((Number.parseFloat(discountDollars) || 0) * 100)
    );
    return calculateOrderPricing({
      items: draftLines
        .map((line) => {
          const prop = propById.get(line.propId);
          if (!prop) return null;
          const overrideParsed = Number.parseFloat(
            line.unitRateOverrideDollars
          );
          const unitRateOverrideCents =
            line.unitRateOverrideDollars.trim() !== "" &&
            Number.isFinite(overrideParsed) &&
            overrideParsed >= 0
              ? Math.round(overrideParsed * 100)
              : null;
          return {
            propId: line.propId,
            propCategory: prop.category,
            replacementValueCents: prop.replacementValueCents,
            quantity: line.quantity,
            preferredBasis: line.rateBasis,
            unitRateOverrideCents,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null),
      pickupOn,
      dueOn: dueOn >= pickupOn ? dueOn : pickupOn,
      taxExempt: Boolean(selectedCustomer?.taxExempt),
      taxRateBps: 825,
      discountCents,
      depositTier: selectedCustomer?.depositTier || "standard",
      rates,
    });
  }, [draftLines, propById, pickupOn, dueOn, selectedCustomer, discountDollars, rates]);

  const pickerProps = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return rentableProps.filter((p) => {
      if (!q) return true;
      return `${p.name} ${p.sku} ${p.category}`.toLowerCase().includes(q);
    });
  }, [rentableProps, itemSearch]);

  function addPropToDraft(propId: number) {
    setDraftLines((prev) => {
      const existing = prev.find((l) => l.propId === propId);
      if (existing) {
        return prev.map((l) =>
          l.propId === propId ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      return [...prev, { propId, quantity: 1, unitRateOverrideDollars: "" }];
    });
  }

  function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault();
    setBuilderError(null);

    if (!selectedCustomer) {
      setBuilderError("Please select an external renter.");
      return;
    }
    if (selectedCustomer.doNotRent) {
      setBuilderError(
        `Cannot book: ${selectedCustomer.name} is flagged as "Do Not Rent".`
      );
      return;
    }
    if (draftLines.length === 0) {
      setBuilderError("Add at least one prop or tech item to this order.");
      return;
    }
    if (hasAnyDraftConflict) {
      setBuilderError(
        "Resolve double-booking conflicts before creating this order."
      );
      return;
    }

    const discountCents = Math.max(
      0,
      Math.round((Number.parseFloat(discountDollars) || 0) * 100)
    );

    startTransition(async () => {
      const res = await createRentalOrderAction({
        tenant,
        customerId: selectedCustomer.id,
        status: orderStatus,
        pickupOn,
        dueOn,
        discountCents,
        taxRateBps: 825,
        notes: orderNotes,
        items: draftLines.map((l) => {
          const parsed = Number.parseFloat(l.unitRateOverrideDollars);
          return {
            propId: l.propId,
            quantity: l.quantity,
            rateBasis: l.rateBasis,
            unitRateOverrideCents:
              l.unitRateOverrideDollars.trim() !== "" &&
              Number.isFinite(parsed) &&
              parsed >= 0
                ? Math.round(parsed * 100)
                : null,
          };
        }),
      });

      if (!res.success || !res.order) {
        setBuilderError(res.error || "Could not create rental order.");
        return;
      }

      onCreated(res.order);
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
          <h2 className="text-lg font-bold text-white">
            New Outbound Rental Order
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {builderError && (
          <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
            {builderError}
          </div>
        )}

        <form onSubmit={handleCreateOrder} className="mt-4 space-y-5">
          {/* Customer & Dates */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-zinc-300">
                External Renter / Sister Theater *
              </label>
              <select
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
              >
                {customers.length === 0 && (
                  <option value="">No renters in CRM yet</option>
                )}
                {customers.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name} {c.doNotRent ? " [DO NOT RENT]" : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Pickup Date *
              </label>
              <input
                type="date"
                required
                value={pickupOn}
                onChange={(e) => {
                  setPickupOn(e.target.value);
                  if (dueOn < e.target.value) setDueOn(e.target.value);
                }}
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Return Date *
              </label>
              <input
                type="date"
                required
                min={pickupOn}
                value={dueOn}
                onChange={(e) => setDueOn(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Customer Standing Notices */}
          {selectedCustomer && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                selectedCustomer.doNotRent
                  ? "border-rose-500/50 bg-rose-500/15 text-rose-200"
                  : "border-zinc-800 bg-zinc-950/70 text-zinc-300"
              }`}
            >
              <div className="flex items-center gap-2">
                {selectedCustomer.doNotRent ? (
                  <AlertTriangle className="h-4 w-4 text-rose-400" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                )}
                <span>
                  {selectedCustomer.doNotRent
                    ? `BLOCKED: ${selectedCustomer.name} is flagged "Do Not Rent"${selectedCustomer.standingReason ? ` — ${selectedCustomer.standingReason}` : ""}.`
                    : `${selectedCustomer.name} · ${selectedCustomer.taxExempt ? `Tax-Exempt (${selectedCustomer.taxExemptCert})` : "Standard 8.25% Tax"} · ${getDepositTierLabel(selectedCustomer.depositTier)}`}
                </span>
              </div>
              <span className="font-mono text-zinc-400">
                {livePricing.rentalDays} day
                {livePricing.rentalDays === 1 ? "" : "s"}
              </span>
            </div>
          )}

          {/* Two-column Item Picker + Selected Lines */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Catalog Picker */}
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Available Prop &amp; Tech Catalog
                </h3>
                <span className="text-[11px] text-zinc-500">
                  {pickerProps.length} rentable
                </span>
              </div>
              <input
                type="text"
                value={itemSearch}
                onChange={(e) => setItemSearch(e.target.value)}
                placeholder="Filter props by name, SKU, category..."
                className="mt-2 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
              />
              <div className="mt-2 max-h-60 space-y-1.5 overflow-y-auto pr-1">
                {pickerProps.map((prop) => {
                  const avail = draftAvailabilityByProp.get(prop.id);
                  const availQty = avail?.availableQty ?? prop.quantityTotal;
                  const soldOut = availQty <= 0;
                  return (
                    <div
                      key={prop.id}
                      className="flex items-center justify-between rounded-lg border border-zinc-800/80 bg-zinc-900/70 px-2.5 py-2 text-xs"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="truncate font-medium text-zinc-100">
                          {prop.name}
                        </div>
                        <div className="flex items-center gap-2 text-[11px]">
                          <span className="font-mono text-zinc-500">
                            {prop.sku}
                          </span>
                          <span
                            className={
                              soldOut
                                ? "font-semibold text-rose-400"
                                : "text-emerald-400"
                            }
                          >
                            {availQty}/{prop.quantityTotal} avail
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={soldOut}
                        onClick={() => addPropToDraft(prop.id)}
                        className="shrink-0 rounded-md bg-zinc-800 px-2.5 py-1 text-xs font-semibold text-zinc-100 hover:bg-amber-500 hover:text-zinc-950 disabled:opacity-40"
                      >
                        + Add
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <OrderBuilderLineItems
              draftLines={draftLines}
              propById={propById}
              livePricing={livePricing}
              draftAvailabilityByProp={draftAvailabilityByProp}
              onDraftLinesChange={setDraftLines}
            />
          </div>

          {/* Pricing Summary + Status + Notes */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Order Status
                  </label>
                  <select
                    value={orderStatus}
                    onChange={(e) =>
                      setOrderStatus(e.target.value as "draft" | "reserved")
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                  >
                    <option value="reserved">Reserved</option>
                    <option value="draft">Draft Quote</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Discount ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={discountDollars}
                    onChange={(e) => setDiscountDollars(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300">
                  Order Notes
                </label>
                <textarea
                  rows={2}
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  placeholder="Pickup window, truck access, special packing..."
                  className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                />
              </div>
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-4 text-sm">
              <div className="space-y-1.5">
                <div className="flex justify-between text-zinc-400">
                  <span>Subtotal</span>
                  <span>{formatCentsUsd(livePricing.subtotalCents)}</span>
                </div>
                {livePricing.discountCents > 0 && (
                  <div className="flex justify-between text-emerald-400">
                    <span>Discount</span>
                    <span>-{formatCentsUsd(livePricing.discountCents)}</span>
                  </div>
                )}
                <div className="flex justify-between text-zinc-400">
                  <span>
                    Tax {selectedCustomer?.taxExempt ? "(Exempt)" : "(8.25%)"}
                  </span>
                  <span>{formatCentsUsd(livePricing.taxCents)}</span>
                </div>
                <div className="flex justify-between border-t border-zinc-800 pt-2 text-base font-bold text-white">
                  <span>Rental Total</span>
                  <span>{formatCentsUsd(livePricing.grandTotalCents)}</span>
                </div>
                <div className="flex justify-between text-xs text-sky-300">
                  <span>Security Deposit (refundable)</span>
                  <span>{formatCentsUsd(livePricing.depositCents)}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-zinc-800 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-300 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                isPending ||
                hasAnyDraftConflict ||
                Boolean(selectedCustomer?.doNotRent) ||
                draftLines.length === 0
              }
              className="rounded-lg bg-amber-500 px-5 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-40"
            >
              {isPending ? "Booking..." : "Create Rental Order"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
