"use client";

import { Trash2 } from "lucide-react";
import type { PropInventoryItemDto } from "@/app/lib/prop-inventory-helpers";
import { formatCentsUsd } from "@/app/lib/rental-crm-helpers";
import type {
  calculateOrderPricing,
  checkItemAvailability,
  RentalRateBasis,
} from "@/app/lib/rental-order-helpers";
import type { DraftLine } from "./types";

type PricingResult = ReturnType<typeof calculateOrderPricing>;
type AvailabilityResult = ReturnType<typeof checkItemAvailability>;

interface OrderBuilderLineItemsProps {
  draftLines: DraftLine[];
  propById: Map<number, PropInventoryItemDto>;
  livePricing: PricingResult;
  draftAvailabilityByProp: Map<number, AvailabilityResult>;
  onDraftLinesChange: React.Dispatch<React.SetStateAction<DraftLine[]>>;
}

export function OrderBuilderLineItems({
  draftLines,
  propById,
  livePricing,
  draftAvailabilityByProp,
  onDraftLinesChange,
}: OrderBuilderLineItemsProps) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
        Order Line Items ({draftLines.length})
      </h3>
      {draftLines.length === 0 ? (
        <div className="mt-6 text-center text-xs text-zinc-500">
          Click &ldquo;+ Add&rdquo; on any available item on the left to build
          this rental order.
        </div>
      ) : (
        <div className="mt-2 max-h-60 space-y-2 overflow-y-auto pr-1">
          {draftLines.map((line, idx) => {
            const prop = propById.get(line.propId);
            const priced = livePricing.lines[idx];
            const avail = draftAvailabilityByProp.get(line.propId);
            const conflict = avail != null && line.quantity > avail.availableQty;
            return (
              <div
                key={`${line.propId}-${idx}`}
                className={`rounded-lg border p-2.5 text-xs ${
                  conflict
                    ? "border-rose-500/60 bg-rose-500/10"
                    : "border-zinc-800 bg-zinc-900/70"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white">
                    {prop?.name || `Prop #${line.propId}`}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onDraftLinesChange((prev) =>
                        prev.filter((_, i) => i !== idx)
                      )
                    }
                    className="text-zinc-500 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[10px] text-zinc-500">Qty</label>
                    <input
                      type="number"
                      min={1}
                      value={line.quantity}
                      onChange={(e) => {
                        const qty = Math.max(
                          1,
                          Number.parseInt(e.target.value, 10) || 1
                        );
                        onDraftLinesChange((prev) =>
                          prev.map((l, i) =>
                            i === idx ? { ...l, quantity: qty } : l
                          )
                        );
                      }}
                      className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-500">Basis</label>
                    <select
                      value={line.rateBasis || priced?.rateBasis || "daily"}
                      onChange={(e) =>
                        onDraftLinesChange((prev) =>
                          prev.map((l, i) =>
                            i === idx
                              ? {
                                  ...l,
                                  rateBasis: e.target.value as RentalRateBasis,
                                }
                              : l
                          )
                        )
                      }
                      className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-xs text-white"
                    >
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly</option>
                      <option value="flat">Flat</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-500">
                      Unit ($)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder={
                        priced
                          ? (priced.unitRateCents / 100).toFixed(2)
                          : "0.00"
                      }
                      value={line.unitRateOverrideDollars}
                      onChange={(e) =>
                        onDraftLinesChange((prev) =>
                          prev.map((l, i) =>
                            i === idx
                              ? {
                                  ...l,
                                  unitRateOverrideDollars: e.target.value,
                                }
                              : l
                          )
                        )
                      }
                      className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-white"
                    />
                  </div>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px]">
                  {conflict ? (
                    <span className="font-semibold text-rose-300">
                      Conflict: only {avail?.availableQty} available
                      {avail?.overlappingBookings.length
                        ? ` (${avail.overlappingBookings.map((b) => b.orderNumber).join(", ")})`
                        : ""}
                    </span>
                  ) : (
                    <span className="text-zinc-400">Line Total</span>
                  )}
                  <span className="font-semibold text-white">
                    {formatCentsUsd(priced?.lineTotalCents || 0)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
