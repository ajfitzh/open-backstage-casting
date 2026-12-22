// app/[tenant]/(main)/donations/donations-client.tsx
"use client";

import React, { useMemo, useState } from "react";
import { Download, Heart, Award, DollarSign, RotateCcw } from "lucide-react";
import {
  computeDonationSummary,
  formatDonationsCsv,
  formatUsdCents,
  type ProductionDonationTotal,
} from "@/app/lib/donations-helpers";

export interface DonationListItem {
  id: number;
  organizationId: number;
  productionId: number | null;
  productionTitle: string | null;
  personId: number | null;
  donorName: string;
  email: string;
  amountCents: number;
  currency: string;
  type: "one_time" | "ticket_addon" | "sponsor";
  sponsorTier: string | null;
  status: "pending" | "paid" | "refunded";
  stripePaymentIntentId: string | null;
  isAnonymous: boolean;
  message: string | null;
  createdAt: string;
}

interface ProductionOption {
  id: number;
  title: string;
}

interface DonationSummary {
  totalPaidCents: number;
  totalRefundedCents: number;
  paidCount: number;
  sponsorCount: number;
  byProduction: ProductionDonationTotal[];
}

const TYPE_LABELS: Record<string, string> = {
  one_time: "One-Time",
  ticket_addon: "Ticket Add-On",
  sponsor: "Sponsor",
};

const STATUS_STYLES: Record<string, string> = {
  paid: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  pending: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  refunded: "bg-red-500/15 text-red-300 border-red-500/30",
};

export default function DonationsClient({
  tenant,
  orgName,
  donations,
  productions,
  summary: initialSummary,
}: {
  tenant: string;
  orgName: string;
  donations: DonationListItem[];
  productions: ProductionOption[];
  summary: DonationSummary;
}) {
  const [productionFilter, setProductionFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");

  const filteredDonations = useMemo(() => {
    return donations.filter((d) => {
      if (productionFilter === "general" && d.productionId !== null) return false;
      if (
        productionFilter !== "all" &&
        productionFilter !== "general" &&
        String(d.productionId) !== productionFilter
      ) {
        return false;
      }
      if (typeFilter !== "all" && d.type !== typeFilter) return false;
      return true;
    });
  }, [donations, productionFilter, typeFilter]);

  const filteredSummary = useMemo(() => {
    if (productionFilter === "all" && typeFilter === "all") return initialSummary;
    return computeDonationSummary(filteredDonations);
  }, [filteredDonations, initialSummary, productionFilter, typeFilter]);

  const handleExportCsv = () => {
    const csv = formatDonationsCsv(filteredDonations);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const link = document.createElement("a");
    link.href = url;
    link.download = `donations-${tenant}-${dateStamp}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 text-white">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.2em] text-rose-400">
            {orgName} • Fundraising
          </p>
          <h1 className="text-3xl font-black tracking-tight mt-1">
            Donors &amp; Sponsors
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Track ticket add-on donations, one-time gifts, and show sponsors across productions.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filteredDonations.length === 0}
          className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 border border-white/10 text-xs font-black uppercase tracking-widest flex items-center gap-2 transition-colors"
        >
          <Download size={14} /> Export CSV
        </button>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-zinc-900 border border-white/10 rounded-2xl p-4">
          <div className="flex items-center justify-between text-zinc-400 text-[10px] font-black uppercase tracking-widest">
            <span>Total Raised</span>
            <DollarSign size={14} className="text-emerald-400" />
          </div>
          <p className="text-2xl font-black mt-2 text-emerald-300">
            {formatUsdCents(filteredSummary.totalPaidCents)}
          </p>
        </div>
        <div className="bg-zinc-900 border border-white/10 rounded-2xl p-4">
          <div className="flex items-center justify-between text-zinc-400 text-[10px] font-black uppercase tracking-widest">
            <span>Paid Gifts</span>
            <Heart size={14} className="text-rose-400" />
          </div>
          <p className="text-2xl font-black mt-2">{filteredSummary.paidCount}</p>
        </div>
        <div className="bg-zinc-900 border border-white/10 rounded-2xl p-4">
          <div className="flex items-center justify-between text-zinc-400 text-[10px] font-black uppercase tracking-widest">
            <span>Sponsors</span>
            <Award size={14} className="text-amber-400" />
          </div>
          <p className="text-2xl font-black mt-2">{filteredSummary.sponsorCount}</p>
        </div>
        <div className="bg-zinc-900 border border-white/10 rounded-2xl p-4">
          <div className="flex items-center justify-between text-zinc-400 text-[10px] font-black uppercase tracking-widest">
            <span>Refunded</span>
            <RotateCcw size={14} className="text-zinc-500" />
          </div>
          <p className="text-2xl font-black mt-2 text-zinc-300">
            {formatUsdCents(filteredSummary.totalRefundedCents)}
          </p>
        </div>
      </div>

      {/* Total Raised per Production */}
      {initialSummary.byProduction.length > 0 && (
        <section className="bg-zinc-900 border border-white/10 rounded-2xl p-5 space-y-3">
          <h2 className="text-xs font-black uppercase tracking-widest text-zinc-400">
            Total Raised by Production
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {initialSummary.byProduction.map((item) => (
              <div
                key={item.productionId ?? "general"}
                className="bg-zinc-950 border border-white/10 rounded-xl p-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate">
                    {item.productionTitle}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    {item.donationCount} {item.donationCount === 1 ? "gift" : "gifts"}
                  </p>
                </div>
                <span className="text-base font-black text-emerald-300 shrink-0">
                  {formatUsdCents(item.totalPaidCents)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={productionFilter}
          onChange={(e) => setProductionFilter(e.target.value)}
          aria-label="Filter by production"
          className="bg-zinc-900 border border-white/10 rounded-xl px-3.5 py-2 text-xs font-bold text-zinc-200 outline-none focus:border-rose-500"
        >
          <option value="all">All Productions</option>
          <option value="general">General / Organization</option>
          {productions.map((p) => (
            <option key={p.id} value={String(p.id)}>
              {p.title}
            </option>
          ))}
        </select>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          aria-label="Filter by type"
          className="bg-zinc-900 border border-white/10 rounded-xl px-3.5 py-2 text-xs font-bold text-zinc-200 outline-none focus:border-rose-500"
        >
          <option value="all">All Types</option>
          <option value="ticket_addon">Ticket Add-On</option>
          <option value="one_time">One-Time</option>
          <option value="sponsor">Sponsor</option>
        </select>

        <span className="text-xs text-zinc-500 ml-auto">
          Showing {filteredDonations.length} of {donations.length}
        </span>
      </div>

      {/* Donations Table */}
      <div className="bg-zinc-900 border border-white/10 rounded-2xl overflow-hidden">
        {filteredDonations.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Heart size={28} className="mx-auto text-zinc-700" />
            <p className="text-sm font-bold text-zinc-300">No donations recorded yet</p>
            <p className="text-xs text-zinc-500">
              Contributions from the public ticket checkout &ldquo;Support the Show&rdquo; add-on will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-[10px] font-black uppercase tracking-widest text-zinc-500">
                  <th className="py-3 px-4">Donor</th>
                  <th className="py-3 px-4">Production</th>
                  <th className="py-3 px-4">Type / Tier</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-sm">
                {filteredDonations.map((d) => (
                  <tr key={d.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-4">
                      <div className="font-bold text-white flex items-center gap-2">
                        <span>{d.donorName}</span>
                        {d.isAnonymous && (
                          <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 text-[10px] font-bold uppercase">
                            Anon
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-500">{d.email}</p>
                      {d.message && (
                        <p className="text-xs text-zinc-400 italic mt-0.5 max-w-xs truncate">
                          &ldquo;{d.message}&rdquo;
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-zinc-300">
                      {d.productionTitle || "General / Organization"}
                    </td>
                    <td className="py-3 px-4">
                      <span className="text-xs font-bold text-zinc-200">
                        {TYPE_LABELS[d.type] || d.type}
                      </span>
                      {d.sponsorTier && (
                        <span className="block text-[11px] text-amber-300">
                          {d.sponsorTier}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-black text-emerald-300 tabular-nums">
                      {formatUsdCents(d.amountCents, d.currency)}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wider ${
                          STATUS_STYLES[d.status] || "bg-zinc-800 text-zinc-300 border-white/10"
                        }`}
                      >
                        {d.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-zinc-400 whitespace-nowrap">
                      {new Date(d.createdAt).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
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
