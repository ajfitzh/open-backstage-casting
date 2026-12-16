"use client";

import Link from "next/link";
import { Building2, Download, Package, Plus, X } from "lucide-react";

interface RentalCustomersHeaderProps {
  tenant: string;
  banner: {
    type: "success" | "error";
    text: string;
  } | null;
  onDismissBanner: () => void;
  onExportCsv: () => void;
  onAddRenter: () => void;
}

export default function RentalCustomersHeader({
  tenant,
  banner,
  onDismissBanner,
  onExportCsv,
  onAddRenter,
}: RentalCustomersHeaderProps) {
  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-amber-400">
            <Building2 className="h-4 w-4" />
            Outbound Rentals Business
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
            External Renter &amp; Sister-Theater CRM
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Manage local schools, churches, universities, and sister theaters
            with tax-exempt certificates, deposit tiers, and order standing.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/${tenant}/inventory/props`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm font-medium text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800"
          >
            <Package className="h-4 w-4 text-zinc-400" />
            Prop &amp; Tech Catalog
          </Link>
          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm font-medium text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800"
          >
            <Download className="h-4 w-4 text-zinc-400" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={onAddRenter}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
          >
            <Plus className="h-4 w-4" />
            Add Renter
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`mt-4 flex items-center justify-between rounded-lg border px-4 py-3 text-sm ${
            banner.type === "error"
              ? "border-rose-500/40 bg-rose-500/10 text-rose-200"
              : "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={onDismissBanner}
            className="ml-4 text-zinc-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </>
  );
}
