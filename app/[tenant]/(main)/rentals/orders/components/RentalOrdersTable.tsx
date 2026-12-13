"use client";

import {
  ClipboardCheck,
  ClipboardList,
  FileText,
  Plus,
  Search,
} from "lucide-react";
import {
  formatCentsUsd,
  getDepositTierLabel,
} from "@/app/lib/rental-crm-helpers";
import {
  RENTAL_ORDER_STATUSES,
  type RentalOrderDto,
  type RentalOrderStatus,
} from "@/app/lib/rental-order-helpers";
import { computeOrderBalanceDueCents } from "@/app/lib/rental-billing-helpers";
import { STATUS_BADGE_CLASS } from "./types";

interface RentalOrdersTableProps {
  totalOrdersCount: number;
  filteredOrders: RentalOrderDto[];
  query: string;
  onQueryChange: (val: string) => void;
  statusFilter: RentalOrderStatus | "all";
  onStatusFilterChange: (status: RentalOrderStatus | "all") => void;
  isPending: boolean;
  onStatusChange: (orderId: number, nextStatus: RentalOrderStatus) => void;
  onOpenInvoice: (order: RentalOrderDto) => void;
  onOpenInspect: (order: RentalOrderDto) => void;
  onOpenNewOrder: () => void;
}

export function RentalOrdersTable({
  totalOrdersCount,
  filteredOrders,
  query,
  onQueryChange,
  statusFilter,
  onStatusFilterChange,
  isPending,
  onStatusChange,
  onOpenInvoice,
  onOpenInspect,
  onOpenNewOrder,
}: RentalOrdersTableProps) {
  return (
    <div className="mt-5 space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 md:flex-row md:items-center md:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Search order #, customer, prop name, or SKU..."
            className="w-full rounded-lg border border-zinc-800 bg-zinc-950 py-2 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onStatusFilterChange("all")}
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              statusFilter === "all"
                ? "bg-amber-500 text-zinc-950"
                : "bg-zinc-950 text-zinc-400 hover:text-zinc-200"
            }`}
          >
            All ({totalOrdersCount})
          </button>
          {RENTAL_ORDER_STATUSES.map((s) => (
            <button
              key={s.value}
              type="button"
              onClick={() => onStatusFilterChange(s.value)}
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                statusFilter === s.value
                  ? "bg-amber-500 text-zinc-950"
                  : "bg-zinc-950 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/60">
        {filteredOrders.length === 0 ? (
          <div className="p-12 text-center">
            <ClipboardList className="mx-auto h-10 w-10 text-zinc-600" />
            <h3 className="mt-3 text-base font-semibold text-zinc-200">
              {totalOrdersCount === 0
                ? "No rental orders yet"
                : "No orders match your filters"}
            </h3>
            <p className="mt-1 text-sm text-zinc-400">
              {totalOrdersCount === 0
                ? "Create your first outbound rental order to reserve props and prevent double-bookings."
                : "Try clearing your search or selecting All statuses."}
            </p>
            {totalOrdersCount === 0 && (
              <button
                type="button"
                onClick={onOpenNewOrder}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
              >
                <Plus className="h-4 w-4" />
                New Rental Order
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-zinc-800 text-left text-sm">
              <thead className="bg-zinc-900 text-xs uppercase tracking-wider text-zinc-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Order</th>
                  <th className="px-4 py-3 font-medium">Renter</th>
                  <th className="px-4 py-3 font-medium">Dates</th>
                  <th className="px-4 py-3 font-medium">Items</th>
                  <th className="px-4 py-3 font-medium">Totals</th>
                  <th className="px-4 py-3 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {filteredOrders.map((order) => (
                  <tr key={order.id} className="hover:bg-zinc-800/40">
                    <td className="px-4 py-3.5 align-top">
                      <div className="font-mono font-semibold text-white">
                        {order.orderNumber}
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-500">
                        {order.createdAt.slice(0, 10)}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <div className="font-medium text-zinc-100">
                        {order.customerName}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-[11px]">
                        {order.customerTaxExempt && (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
                            Tax-Exempt
                          </span>
                        )}
                        <span className="text-zinc-500">
                          {getDepositTierLabel(order.customerDepositTier)}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 align-top text-xs text-zinc-300">
                      <div>Pickup: {order.pickupOn || "TBD"}</div>
                      <div>Return: {order.dueOn || "TBD"}</div>
                      {order.returnedOn && (
                        <div className="text-emerald-400">
                          Returned: {order.returnedOn}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 align-top text-xs text-zinc-300">
                      {order.items.slice(0, 3).map((item) => (
                        <div key={item.id}>
                          <span className="font-medium text-white">
                            {item.propName}
                          </span>{" "}
                          ×{item.quantity}{" "}
                          <span className="text-zinc-500">({item.rateBasis})</span>
                        </div>
                      ))}
                      {order.items.length > 3 && (
                        <div className="text-zinc-500">
                          +{order.items.length - 3} more
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 align-top text-xs">
                      <div className="font-semibold text-white">
                        {formatCentsUsd(order.totalCents)}
                      </div>
                      <div className="text-zinc-400">
                        Deposit: {formatCentsUsd(order.depositCents)} (
                        {order.depositStatus})
                      </div>
                      {computeOrderBalanceDueCents(order, order.billingMeta) === 0 ? (
                        <div className="mt-0.5 text-[11px] font-medium text-emerald-400">
                          Paid in full
                        </div>
                      ) : (
                        <div className="mt-0.5 text-[11px] text-amber-300">
                          Bal:{" "}
                          {formatCentsUsd(
                            computeOrderBalanceDueCents(order, order.billingMeta)
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right align-top">
                      <div className="flex flex-col items-end gap-1.5">
                        <select
                          value={order.status}
                          disabled={isPending}
                          onChange={(e) =>
                            onStatusChange(
                              order.id,
                              e.target.value as RentalOrderStatus
                            )
                          }
                          className={`rounded-lg border px-2.5 py-1 text-xs font-medium focus:outline-none ${
                            STATUS_BADGE_CLASS[order.status]
                          }`}
                        >
                          {RENTAL_ORDER_STATUSES.map((s) => (
                            <option
                              key={s.value}
                              value={s.value}
                              className="bg-zinc-900 text-zinc-100"
                            >
                              {s.label}
                            </option>
                          ))}
                        </select>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenInvoice(order)}
                            className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800"
                          >
                            <FileText className="h-3 w-3 text-amber-400" />
                            Invoice
                          </button>
                          {order.status === "checked_out" && (
                            <button
                              type="button"
                              onClick={() => onOpenInspect(order)}
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
                            >
                              <ClipboardCheck className="h-3 w-3" />
                              Inspect Return
                            </button>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
