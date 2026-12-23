// app/components/tickets/OrderTicketsClient.tsx
"use client";

import React from "react";
import Link from "next/link";
import { Calendar, CheckCircle2, Clock, MapPin, Printer, Ticket } from "lucide-react";

interface TicketItem {
  id: number;
  code: string;
  holderName: string;
  status: string;
  checkedInAt: string | null;
  qrDataUrl: string;
}

export default function OrderTicketsClient({
  orgName,
  orderId,
  status,
  buyerName,
  buyerEmail,
  totalCents,
  donationCents = 0,
  productionTitle,
  productionLocation,
  performanceLabel,
  performanceDate,
  tickets,
  conflictMessage = null,
  logoUrl = "",
  primaryColor = "",
}: {
  orgName: string;
  orderId: number;
  status: string;
  buyerName: string;
  buyerEmail: string;
  totalCents: number;
  donationCents?: number;
  productionTitle: string;
  productionLocation: string;
  performanceLabel: string;
  performanceDate: string;
  tickets: TicketItem[];
  conflictMessage?: string | null;
  logoUrl?: string;
  primaryColor?: string;
}) {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-white print:bg-white print:text-black">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-6 print:border-black">
          <div>
            <div className="flex items-center gap-3">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={orgName}
                  className="h-9 w-auto max-w-[130px] object-contain rounded-lg print:hidden"
                />
              ) : null}
              <p
                className="text-[11px] font-black uppercase tracking-[0.2em] text-blue-600 dark:text-blue-400 print:text-black"
                style={primaryColor ? { color: primaryColor } : undefined}
              >
                {orgName} • Order #{orderId}
              </p>
            </div>
            <h1 className="text-3xl font-black tracking-tight mt-1 text-slate-900 dark:text-white print:text-black">
              {productionTitle}
            </h1>
            <p className="text-sm text-slate-600 dark:text-zinc-400 print:text-black flex flex-wrap items-center gap-3 mt-1.5">
              <span className="inline-flex items-center gap-1">
                <Calendar size={14} /> {performanceLabel}
                {performanceDate ? ` • ${performanceDate}` : ""}
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin size={14} /> {productionLocation}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black uppercase tracking-widest flex items-center gap-2"
            >
              <Printer size={15} /> Print Tickets
            </button>
            <Link
              href="/tickets"
              className="px-4 py-2.5 rounded-xl bg-white dark:bg-zinc-900 hover:bg-slate-100 dark:hover:bg-zinc-800 border border-slate-300 dark:border-white/10 text-xs font-bold text-slate-800 dark:text-zinc-200"
            >
              Buy More
            </Link>
          </div>
        </div>

        {conflictMessage ? (
          <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-6 text-red-700 dark:text-red-200">
            <p className="font-black text-sm">This order could not be completed</p>
            <p className="text-xs text-red-600 dark:text-red-200/80 mt-0.5">{conflictMessage}</p>
          </div>
        ) : status !== "paid" && status !== "comp" ? (
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-6 flex items-center gap-3 text-amber-800 dark:text-amber-200">
            <Clock size={22} className="shrink-0" />
            <div>
              <p className="font-black text-sm">Payment Processing</p>
              <p className="text-xs text-amber-700 dark:text-amber-200/80 mt-0.5">
                Your payment is being confirmed by Stripe. Refresh this page in a few seconds to
                view your QR tickets.
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-4 flex items-center gap-3 text-emerald-800 dark:text-emerald-300 print:hidden">
              <CheckCircle2 size={20} className="shrink-0" />
              <div className="text-xs">
                <strong>Confirmed!</strong> {tickets.length} general admission ticket
                {tickets.length === 1 ? "" : "s"} (${(totalCents / 100).toFixed(2)}) sent to{" "}
                <strong>{buyerEmail}</strong>. Show the QR codes below at the door.
                {donationCents > 0 && (
                  <span className="block mt-1 font-semibold">
                    Thank you for your ${(donationCents / 100).toFixed(2)} donation to support the show!
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 print:grid-cols-2">
              {tickets.map((t) => (
                <div
                  key={t.id}
                  className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/10 rounded-3xl p-5 flex flex-col items-center text-center gap-3 break-inside-avoid shadow-sm dark:shadow-none print:bg-white print:border-2 print:border-black print:rounded-xl"
                >
                  <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-blue-600 dark:text-blue-400 print:text-black">
                    <Ticket size={13} /> General Admission
                  </div>
                  <p className="text-base font-black text-slate-900 dark:text-white print:text-black">
                    {productionTitle}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-zinc-400 print:text-black">
                    {performanceLabel}
                    {performanceDate ? ` • ${performanceDate}` : ""}
                  </p>

                  <div className="bg-white p-3 rounded-2xl border border-slate-200 dark:border-white/10 print:border-black">
                    <img src={t.qrDataUrl} alt={`Ticket QR ${t.code}`} className="w-44 h-44" />
                  </div>

                  <div>
                    <p className="font-mono text-sm font-black tracking-wider text-slate-900 dark:text-white print:text-black">
                      {t.code}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-zinc-400 print:text-black mt-0.5">{t.holderName}</p>
                    {t.status === "checked_in" && (
                      <span className="inline-block mt-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[10px] font-black uppercase print:border print:border-black print:text-black">
                        Admitted
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        <p className="text-center text-[11px] text-slate-500 dark:text-zinc-500 print:text-black pt-4">
          Purchased by {buyerName} ({buyerEmail}) • {orgName}
        </p>
      </div>
    </div>
  );
}
