"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { PropInventoryItemDto } from "@/app/lib/prop-inventory-helpers";
import {
  addDaysIso,
  buildAvailabilityCalendarRange,
  type RentalOrderDto,
} from "@/app/lib/rental-order-helpers";
import { todayIsoUtc } from "./types";

interface AvailabilityCalendarTabProps {
  rentableProps: PropInventoryItemDto[];
  orders: RentalOrderDto[];
}

export function AvailabilityCalendarTab({
  rentableProps,
  orders,
}: AvailabilityCalendarTabProps) {
  const [calendarStart, setCalendarStart] = useState(todayIsoUtc());
  const [calendarDays, setCalendarDays] = useState<14 | 30>(14);
  const [onlyBookedItems, setOnlyBookedItems] = useState(false);

  const calendarData = useMemo(() => {
    const built = buildAvailabilityCalendarRange({
      startDateIso: calendarStart,
      dayCount: calendarDays,
      props: rentableProps,
      orders,
    });
    if (!onlyBookedItems) return built;
    return {
      dates: built.dates,
      rows: built.rows.filter((r) => r.hasAnyBookingInRange),
    };
  }, [calendarStart, calendarDays, rentableProps, orders, onlyBookedItems]);

  return (
    <div className="mt-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCalendarStart((d) => addDaysIso(d, -calendarDays))}
            className="rounded-lg border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-300 hover:bg-zinc-800"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setCalendarStart(todayIsoUtc())}
            className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setCalendarStart((d) => addDaysIso(d, calendarDays))}
            className="rounded-lg border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-300 hover:bg-zinc-800"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <span className="ml-2 text-xs font-medium text-zinc-300">
            {calendarData.dates[0]} →{" "}
            {calendarData.dates[calendarData.dates.length - 1]}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-1.5 text-zinc-300">
            <input
              type="checkbox"
              checked={onlyBookedItems}
              onChange={(e) => setOnlyBookedItems(e.target.checked)}
              className="h-3.5 w-3.5 accent-amber-500"
            />
            Only booked items
          </label>
          <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5">
            <button
              type="button"
              onClick={() => setCalendarDays(14)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                calendarDays === 14
                  ? "bg-amber-500 text-zinc-950"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              14 Days
            </button>
            <button
              type="button"
              onClick={() => setCalendarDays(30)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                calendarDays === 30
                  ? "bg-amber-500 text-zinc-950"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              30 Days
            </button>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/60">
        {calendarData.rows.length === 0 ? (
          <div className="p-10 text-center text-sm text-zinc-400">
            No rentable items to display for this window.
          </div>
        ) : (
          <table className="min-w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-800 bg-zinc-900 text-zinc-400">
                <th className="sticky left-0 z-10 min-w-[200px] bg-zinc-900 px-3 py-2.5 text-left font-medium">
                  Item / Stock
                </th>
                {calendarData.dates.map((d) => (
                  <th
                    key={d}
                    className="min-w-[42px] px-1 py-2 text-center font-mono text-[10px]"
                  >
                    <div>
                      {d.slice(5, 7)}/{d.slice(8, 10)}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {calendarData.rows.map((row) => (
                <tr key={row.propId} className="hover:bg-zinc-800/30">
                  <td className="sticky left-0 z-10 bg-zinc-950/95 px-3 py-2.5">
                    <div className="font-medium text-zinc-100">{row.name}</div>
                    <div className="font-mono text-[10px] text-zinc-500">
                      {row.sku} · Qty {row.totalQty}
                    </div>
                  </td>
                  {row.days.map((cell) => {
                    const isFull = cell.bookedQty > 0 && cell.availableQty === 0;
                    const isPartial = cell.bookedQty > 0 && cell.availableQty > 0;
                    const bg = isFull
                      ? "bg-rose-500/30 text-rose-200 border-rose-500/40"
                      : isPartial
                        ? "bg-amber-500/25 text-amber-200 border-amber-500/40"
                        : "bg-emerald-500/5 text-emerald-500/60 border-zinc-800/40";
                    return (
                      <td
                        key={cell.dateIso}
                        title={
                          cell.bookedQty > 0
                            ? `${cell.dateIso}: ${cell.bookedQty}/${row.totalQty} booked (${cell.orderNumbers.join(", ")})`
                            : `${cell.dateIso}: ${row.totalQty} available`
                        }
                        className="p-0.5 text-center"
                      >
                        <div
                          className={`flex h-7 items-center justify-center rounded border font-mono text-[10px] font-semibold ${bg}`}
                        >
                          {cell.bookedQty > 0 ? `${cell.bookedQty}/${row.totalQty}` : "·"}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
