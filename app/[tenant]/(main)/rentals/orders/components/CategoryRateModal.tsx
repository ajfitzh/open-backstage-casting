"use client";

import { useState, useTransition } from "react";
import { X } from "lucide-react";
import { saveRentalItemRateAction } from "@/app/actions/rentals";
import {
  PROP_CATEGORY_META,
  PROP_INVENTORY_CATEGORIES,
} from "@/app/lib/prop-inventory-helpers";
import type { RentalItemRateDto } from "@/app/lib/rental-order-helpers";

interface CategoryRateModalProps {
  tenant: string;
  rates: RentalItemRateDto[];
  onClose: () => void;
  onRateSaved: (rate: RentalItemRateDto, category: string) => void;
}

export function CategoryRateModal({
  tenant,
  rates,
  onClose,
  onRateSaved,
}: CategoryRateModalProps) {
  const [rateCategory, setRateCategory] = useState<string>("prop");
  const [rateDailyDollars, setRateDailyDollars] = useState("15");
  const [rateWeeklyDollars, setRateWeeklyDollars] = useState("50");
  const [rateDepositDollars, setRateDepositDollars] = useState("25");
  const [rateBufferDays, setRateBufferDays] = useState("1");
  const [rateError, setRateError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSaveRate(e: React.FormEvent) {
    e.preventDefault();
    setRateError(null);
    const dailyCents = rateDailyDollars.trim()
      ? Math.round(Number.parseFloat(rateDailyDollars) * 100)
      : null;
    const weeklyCents = rateWeeklyDollars.trim()
      ? Math.round(Number.parseFloat(rateWeeklyDollars) * 100)
      : null;
    const depositCents = Math.max(
      0,
      Math.round((Number.parseFloat(rateDepositDollars) || 0) * 100)
    );
    const bufferDays = Math.max(0, Number.parseInt(rateBufferDays, 10) || 0);

    const existing = rates.find(
      (r) => r.itemType === "prop" && r.category === rateCategory
    );

    startTransition(async () => {
      const res = await saveRentalItemRateAction({
        tenant,
        rateId: existing?.id,
        itemType: "prop",
        category: rateCategory,
        dailyCents,
        weeklyCents,
        flatCents: null,
        depositCents,
        bufferDays,
        active: true,
      });
      if (!res.success || !res.rate) {
        setRateError(res.error || "Failed to save rate.");
        return;
      }
      onRateSaved(res.rate, rateCategory);
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <h2 className="text-base font-bold text-white">Category Rental Rates</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {rateError && (
          <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {rateError}
          </div>
        )}

        <form onSubmit={handleSaveRate} className="mt-4 space-y-3 text-sm">
          <div>
            <label className="block text-xs font-medium text-zinc-300">
              Prop / Tech Category
            </label>
            <select
              value={rateCategory}
              onChange={(e) => setRateCategory(e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            >
              {PROP_INVENTORY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {PROP_CATEGORY_META[c].label}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Daily Rate ($)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={rateDailyDollars}
                onChange={(e) => setRateDailyDollars(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Weekly Rate ($)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={rateWeeklyDollars}
                onChange={(e) => setRateWeeklyDollars(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Deposit / Unit ($)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={rateDepositDollars}
                onChange={(e) => setRateDepositDollars(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Turnaround Buffer (days)
              </label>
              <input
                type="number"
                min="0"
                max="30"
                value={rateBufferDays}
                onChange={(e) => setRateBufferDays(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded-lg bg-amber-500 px-4 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
            >
              {isPending ? "Saving..." : "Save Rate"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
