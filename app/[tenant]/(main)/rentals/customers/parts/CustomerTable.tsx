"use client";

import {
  AlertTriangle,
  Building2,
  Edit3,
  FileCheck2,
  History,
  Mail,
  Phone,
  Plus,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  formatCentsUsd,
  getAccountStandingLabel,
  getCustomerTypeLabel,
  getDepositTierLabel,
  type RentalCustomerDto,
} from "@/app/lib/rental-crm-helpers";
import {
  STANDING_BADGE_CLASS,
  TYPE_BADGE_CLASS,
} from "../useRentalCustomersState";

interface CustomerTableProps {
  filtered: RentalCustomerDto[];
  totalCustomersCount: number;
  isPending: boolean;
  onOpenCreate: () => void;
  onOpenDrawer: (customer: RentalCustomerDto) => void;
  onOpenEdit: (customer: RentalCustomerDto) => void;
  onDelete: (customer: RentalCustomerDto) => void;
}

export default function CustomerTable({
  filtered,
  totalCustomersCount,
  isPending,
  onOpenCreate,
  onOpenDrawer,
  onOpenEdit,
  onDelete,
}: CustomerTableProps) {
  return (
    <div className="mt-6 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/60">
      {filtered.length === 0 ? (
        <div className="p-12 text-center">
          <Building2 className="mx-auto h-10 w-10 text-zinc-600" />
          <h3 className="mt-3 text-base font-semibold text-zinc-200">
            {totalCustomersCount === 0
              ? "No external renters yet"
              : "No renters match your filters"}
          </h3>
          <p className="mt-1 text-sm text-zinc-400">
            {totalCustomersCount === 0
              ? "Add your first local school, church, or sister theater to track tax-exempt certificates and deposit history."
              : "Try clearing your search query or switching filter pills."}
          </p>
          {totalCustomersCount === 0 && (
            <button
              type="button"
              onClick={onOpenCreate}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
            >
              <Plus className="h-4 w-4" />
              Add First Renter
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-800 text-left text-sm">
            <thead className="bg-zinc-900 text-xs uppercase tracking-wider text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">Organization &amp; Type</th>
                <th className="px-4 py-3 font-medium">Primary Contact</th>
                <th className="px-4 py-3 font-medium">Tax-Exempt</th>
                <th className="px-4 py-3 font-medium">Orders &amp; Deposits</th>
                <th className="px-4 py-3 font-medium">Standing</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {filtered.map((customer) => (
                <tr
                  key={customer.id}
                  className="transition hover:bg-zinc-800/40"
                >
                  <td className="px-4 py-3.5 align-top">
                    <div className="font-semibold text-white">{customer.name}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                          TYPE_BADGE_CLASS[customer.customerType]
                        }`}
                      >
                        {getCustomerTypeLabel(customer.customerType)}
                      </span>
                      <span className="text-[11px] text-zinc-500">
                        {getDepositTierLabel(customer.depositTier)}
                      </span>
                    </div>
                  </td>

                  <td className="px-4 py-3.5 align-top">
                    <div className="font-medium text-zinc-200">
                      {customer.contactName || "—"}
                    </div>
                    {customer.contactEmail && (
                      <div className="mt-0.5 flex items-center gap-1 text-xs text-zinc-400">
                        <Mail className="h-3 w-3 text-zinc-500" />
                        {customer.contactEmail}
                      </div>
                    )}
                    {customer.contactPhone && (
                      <div className="mt-0.5 flex items-center gap-1 text-xs text-zinc-400">
                        <Phone className="h-3 w-3 text-zinc-500" />
                        {customer.contactPhone}
                      </div>
                    )}
                  </td>

                  <td className="px-4 py-3.5 align-top">
                    {customer.taxExempt ? (
                      <div>
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                          <FileCheck2 className="h-3 w-3" />
                          Tax-Exempt
                        </span>
                        <div className="mt-1 font-mono text-xs text-zinc-300">
                          {customer.taxExemptCert}
                        </div>
                        {customer.taxExemptExpires && (
                          <div className="text-[11px] text-zinc-500">
                            Exp. {customer.taxExemptExpires}
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="text-xs text-zinc-500">
                        Standard Tax
                      </span>
                    )}
                  </td>

                  <td className="px-4 py-3.5 align-top">
                    <div className="text-xs text-zinc-200">
                      <span className="font-semibold text-white">
                        {customer.activeOrderCount}
                      </span>{" "}
                      active ·{" "}
                      <span className="font-semibold text-white">
                        {customer.lifetimeOrderCount}
                      </span>{" "}
                      lifetime
                    </div>
                    <div className="mt-0.5 text-xs text-zinc-400">
                      Billed: {formatCentsUsd(customer.totalBilledCents)}
                    </div>
                    {customer.depositsHeldCents > 0 && (
                      <div className="mt-0.5 text-xs text-sky-300">
                        Held: {formatCentsUsd(customer.depositsHeldCents)}
                      </div>
                    )}
                  </td>

                  <td className="px-4 py-3.5 align-top">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                        STANDING_BADGE_CLASS[customer.standing]
                      }`}
                    >
                      {customer.standing === "good_standing" && (
                        <ShieldCheck className="h-3.5 w-3.5" />
                      )}
                      {(customer.standing === "balance_due" ||
                        customer.standing === "do_not_rent") && (
                        <AlertTriangle className="h-3.5 w-3.5" />
                      )}
                      {getAccountStandingLabel(customer.standing)}
                    </span>
                    {customer.standingReason && (
                      <div className="mt-1 max-w-[180px] truncate text-[11px] text-zinc-400">
                        {customer.standingReason}
                      </div>
                    )}
                  </td>

                  <td className="px-4 py-3.5 text-right align-top">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onOpenDrawer(customer)}
                        title="View order &amp; deposit history"
                        className="rounded-lg border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-300 hover:border-zinc-700 hover:text-white"
                      >
                        <History className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenEdit(customer)}
                        title="Edit renter"
                        className="rounded-lg border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-300 hover:border-zinc-700 hover:text-white"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(customer)}
                        disabled={isPending}
                        title="Delete renter"
                        className="rounded-lg border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-400 hover:border-rose-500/40 hover:text-rose-300 disabled:opacity-40"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
