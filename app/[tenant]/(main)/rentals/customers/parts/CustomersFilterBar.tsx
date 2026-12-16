"use client";

import { FileCheck2, Search } from "lucide-react";
import {
  RENTAL_ACCOUNT_STANDINGS,
  RENTAL_CUSTOMER_TYPES,
  type RentalAccountStanding,
  type RentalCustomerDto,
  type RentalCustomerType,
} from "@/app/lib/rental-crm-helpers";

interface CustomersFilterBarProps {
  query: string;
  setQuery: (query: string) => void;
  taxExemptOnly: boolean;
  setTaxExemptOnly: React.Dispatch<React.SetStateAction<boolean>>;
  standingFilter: RentalAccountStanding | "all";
  setStandingFilter: (standing: RentalAccountStanding | "all") => void;
  typeFilter: RentalCustomerType | "all";
  setTypeFilter: (type: RentalCustomerType | "all") => void;
  customers: RentalCustomerDto[];
}

export default function CustomersFilterBar({
  query,
  setQuery,
  taxExemptOnly,
  setTaxExemptOnly,
  standingFilter,
  setStandingFilter,
  typeFilter,
  setTypeFilter,
  customers,
}: CustomersFilterBarProps) {
  return (
    <div className="mt-6 space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search organization, contact, email, phone, tax ID, or notes..."
            className="w-full rounded-lg border border-zinc-800 bg-zinc-950 py-2 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTaxExemptOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
              taxExemptOnly
                ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-200"
                : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
            }`}
          >
            <FileCheck2 className="h-3.5 w-3.5" />
            Tax-Exempt Only
          </button>
          <select
            value={standingFilter}
            onChange={(e) =>
              setStandingFilter(
                e.target.value as RentalAccountStanding | "all"
              )
            }
            className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 focus:border-amber-500 focus:outline-none"
          >
            <option value="all">All Standings</option>
            {RENTAL_ACCOUNT_STANDINGS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Type filter pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setTypeFilter("all")}
          className={`rounded-full px-3 py-1 text-xs font-medium transition ${
            typeFilter === "all"
              ? "bg-amber-500 text-zinc-950"
              : "bg-zinc-950 text-zinc-400 hover:text-zinc-200"
          }`}
        >
          All Types ({customers.length})
        </button>
        {RENTAL_CUSTOMER_TYPES.map((t) => {
          const countForType = customers.filter(
            (c) => c.customerType === t.value
          ).length;
          return (
            <button
              key={t.value}
              type="button"
              onClick={() => setTypeFilter(t.value)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                typeFilter === t.value
                  ? "bg-amber-500 text-zinc-950"
                  : "bg-zinc-950 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {t.label} ({countForType})
            </button>
          );
        })}
      </div>
    </div>
  );
}
