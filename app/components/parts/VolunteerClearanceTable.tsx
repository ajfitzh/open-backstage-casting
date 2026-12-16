"use client";

import React from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import type { EvaluatedVolunteer } from "../complianceTypes";

interface VolunteerClearanceTableProps {
  volunteers: EvaluatedVolunteer[];
}

export default function VolunteerClearanceTable({ volunteers }: VolunteerClearanceTableProps) {
  if (volunteers.length === 0) {
    return (
      <div className="p-12 text-center rounded-3xl border border-zinc-800 shadow-2xl bg-zinc-900/30">
        <ShieldCheck className="mx-auto h-10 w-10 text-emerald-500 mb-3" />
        <h3 className="text-lg font-black text-white uppercase tracking-widest">
          All Volunteers Cleared
        </h3>
        <p className="text-sm text-zinc-500 mt-1">
          No adult volunteers have expired, expiring (&lt; 30d), or missing background checks.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-3xl border border-zinc-800 shadow-2xl bg-zinc-900/30">
      <table className="w-full text-left text-sm whitespace-nowrap">
        <thead className="bg-zinc-900/80 text-zinc-500 uppercase text-[10px] font-black tracking-widest border-b border-zinc-800">
          <tr>
            <th className="px-6 py-4">Volunteer</th>
            <th className="px-6 py-4">Committee</th>
            <th className="px-6 py-4">Clearance Status</th>
            <th className="px-6 py-4">Last Checked</th>
            <th className="px-6 py-4">Expires</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-800/70">
          {volunteers.map((vol) => {
            const statusStyle =
              vol.clearance.status === "Expired"
                ? "bg-red-500/15 border-red-500/35 text-red-300"
                : vol.clearance.status === "Expiring < 30d"
                  ? "bg-amber-500/15 border-amber-500/35 text-amber-300"
                  : "bg-zinc-800 border-zinc-700 text-zinc-300";
            return (
              <tr key={vol.id} className="hover:bg-zinc-900/60 transition-colors">
                <td className="px-6 py-4">
                  <div className="font-bold text-white flex items-center gap-2">
                    <span>{vol.name}</span>
                    {vol.isChair && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[9px] font-black uppercase">
                        Chair
                      </span>
                    )}
                  </div>
                  {vol.email && <div className="text-xs text-zinc-500">{vol.email}</div>}
                </td>
                <td className="px-6 py-4 text-zinc-300 font-semibold">{vol.committee}</td>
                <td className="px-6 py-4">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10px] font-black uppercase tracking-wider ${statusStyle}`}
                  >
                    <ShieldAlert size={11} /> {vol.clearance.status}
                  </span>
                </td>
                <td className="px-6 py-4 text-xs text-zinc-400">
                  {vol.clearance.completedDateIso || "Not recorded"}
                </td>
                <td className="px-6 py-4 text-xs text-zinc-400">
                  {vol.clearance.expiresAtIso ? (
                    <span>
                      {vol.clearance.expiresAtIso}{" "}
                      <span className="text-zinc-500">
                        (
                        {(vol.clearance.daysRemaining ?? 0) < 0
                          ? `${Math.abs(vol.clearance.daysRemaining ?? 0)}d overdue`
                          : `${vol.clearance.daysRemaining}d left`}
                        )
                      </span>
                    </span>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
