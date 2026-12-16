"use client";

import {
  Edit3,
  Mail,
  MapPin,
  Phone,
  X,
} from "lucide-react";
import {
  formatCentsUsd,
  getAccountStandingLabel,
  getCustomerTypeLabel,
  getDepositTierLabel,
  type RentalCustomerDto,
} from "@/app/lib/rental-crm-helpers";
import { STANDING_BADGE_CLASS } from "../useRentalCustomersState";

interface BalanceDrawerProps {
  customer: RentalCustomerDto | null;
  onClose: () => void;
  onEdit: (customer: RentalCustomerDto) => void;
}

export default function BalanceDrawer({
  customer,
  onClose,
  onEdit,
}: BalanceDrawerProps) {
  if (!customer) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70">
      <div className="flex h-full w-full max-w-lg flex-col border-l border-zinc-800 bg-zinc-900 shadow-2xl">
        <div className="flex items-start justify-between border-b border-zinc-800 p-5">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-white">
                {customer.name}
              </h2>
              <span
                className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                  STANDING_BADGE_CLASS[customer.standing]
                }`}
              >
                {getAccountStandingLabel(customer.standing)}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-zinc-400">
              {getCustomerTypeLabel(customer.customerType)} ·{" "}
              {getDepositTierLabel(customer.depositTier)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Contact & Billing */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4 text-xs">
            <div className="font-semibold uppercase tracking-wider text-zinc-400">
              Contact &amp; Billing
            </div>
            <div className="mt-2 space-y-1.5 text-zinc-300">
              <div>
                <span className="text-zinc-500">Contact:</span>{" "}
                {customer.contactName || "—"}
              </div>
              {customer.contactEmail && (
                <div className="flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-zinc-500" />
                  {customer.contactEmail}
                </div>
              )}
              {customer.contactPhone && (
                <div className="flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5 text-zinc-500" />
                  {customer.contactPhone}
                </div>
              )}
              {customer.billingAddress && (
                <div className="flex items-start gap-1.5">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500" />
                  <span>{customer.billingAddress}</span>
                </div>
              )}
              {customer.taxExempt && (
                <div className="pt-1 text-emerald-300">
                  Tax-Exempt Cert:{" "}
                  <span className="font-mono">
                    {customer.taxExemptCert}
                  </span>
                  {customer.taxExemptExpires
                    ? ` (expires ${customer.taxExemptExpires})`
                    : ""}
                </div>
              )}
              {customer.notes && (
                <div className="mt-2 border-t border-zinc-800 pt-2 text-zinc-400">
                  {customer.notes}
                </div>
              )}
            </div>
          </div>

          {/* Deposit Standing Breakdown */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
              <div className="text-[11px] uppercase text-zinc-500">
                Held
              </div>
              <div className="mt-1 text-sm font-bold text-sky-300">
                {formatCentsUsd(customer.depositsHeldCents)}
              </div>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
              <div className="text-[11px] uppercase text-zinc-500">
                Returned
              </div>
              <div className="mt-1 text-sm font-bold text-emerald-300">
                {formatCentsUsd(customer.depositsReturnedCents)}
              </div>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
              <div className="text-[11px] uppercase text-zinc-500">
                Forfeited
              </div>
              <div className="mt-1 text-sm font-bold text-rose-300">
                {formatCentsUsd(customer.depositsForfeitedCents)}
              </div>
            </div>
          </div>

          {/* Recent Orders */}
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Rental Order History ({customer.lifetimeOrderCount})
              </h3>
              <span className="text-xs text-zinc-400">
                Total Billed:{" "}
                <strong className="text-white">
                  {formatCentsUsd(customer.totalBilledCents)}
                </strong>
              </span>
            </div>

            {customer.recentOrders.length === 0 ? (
              <div className="mt-3 rounded-xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
                No rental orders recorded for this organization yet.
              </div>
            ) : (
              <div className="mt-3 space-y-2">
                {customer.recentOrders.map((order) => (
                  <div
                    key={order.id}
                    className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-white">
                        {order.orderNumber}
                      </span>
                      <span className="rounded bg-zinc-800 px-2 py-0.5 text-[11px] capitalize text-zinc-300">
                        {order.status.replace("_", " ")}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-zinc-400">
                      <span>
                        {order.pickupOn || "TBD"} → {order.dueOn || "TBD"}
                      </span>
                      <span className="font-semibold text-zinc-200">
                        {formatCentsUsd(order.totalCents)}
                      </span>
                    </div>
                    {order.depositCents > 0 && (
                      <div className="mt-1 text-[11px] text-zinc-500">
                        Deposit: {formatCentsUsd(order.depositCents)} (
                        {order.depositStatus})
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-zinc-800 p-4">
          <button
            type="button"
            onClick={() => onEdit(customer)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            <Edit3 className="h-3.5 w-3.5" />
            Edit Profile
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
