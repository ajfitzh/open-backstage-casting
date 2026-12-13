"use client";

import React from "react";
import { AlertTriangle } from "lucide-react";
import type { evaluateLeaseNoticeAlerts } from "@/app/lib/venue-lease-helpers";

type LeaseAlert = ReturnType<typeof evaluateLeaseNoticeAlerts>[number];

interface LeaseAlertsBannerProps {
  leaseAlerts: LeaseAlert[];
  onOpenLeaseDrawer: (venueId: number) => void;
}

export function LeaseAlertsBanner({
  leaseAlerts,
  onOpenLeaseDrawer,
}: LeaseAlertsBannerProps) {
  if (leaseAlerts.length === 0) return null;

  return (
    <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-amber-500/20 border border-amber-400/30 text-amber-300 shrink-0">
            <AlertTriangle size={16} />
          </div>
          <div>
            <h2 className="text-xs font-black uppercase tracking-wider text-amber-200">
              Upcoming Lease &amp; Notice Deadlines ({leaseAlerts.length})
            </h2>
            <p className="text-[11px] text-amber-200/75">
              Action needed within 45 days for church / facility renewals or notice windows.
            </p>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {leaseAlerts.map((alert) => (
          <button
            key={`${alert.venueId}-${alert.kind}`}
            type="button"
            onClick={() => onOpenLeaseDrawer(alert.venueId)}
            className={`text-left px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
              alert.severity === "overdue"
                ? "bg-red-500/15 border-red-500/40 hover:bg-red-500/20 text-red-200"
                : alert.severity === "urgent"
                  ? "bg-amber-500/20 border-amber-400/45 hover:bg-amber-500/25 text-amber-100"
                  : "bg-zinc-950/70 border-amber-500/25 hover:border-amber-400/50 text-amber-200"
            }`}
          >
            <div className="min-w-0">
              <div className="text-xs font-black truncate">{alert.venueName}</div>
              <div className="text-[11px] opacity-85">
                {alert.kind === "notice_deadline" ? "Notice deadline" : "Lease ends"}:{" "}
                <span className="font-bold">{alert.dateIso}</span>
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider shrink-0 ${
                alert.severity === "overdue"
                  ? "bg-red-500/30 text-red-100"
                  : alert.severity === "urgent"
                    ? "bg-amber-500/30 text-amber-100"
                    : "bg-amber-500/15 text-amber-300"
              }`}
            >
              {alert.daysUntil < 0
                ? `${Math.abs(alert.daysUntil)}d overdue`
                : alert.daysUntil === 0
                  ? "Today"
                  : `${alert.daysUntil}d left`}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
