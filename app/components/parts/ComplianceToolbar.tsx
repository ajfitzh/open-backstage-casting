"use client";

import React from "react";
import { Search, ShieldAlert } from "lucide-react";

interface ComplianceToolbarProps {
  activeTab: string;
  searchQuery: string;
  bgRenewalCount: number;
  onTabChange: (tab: string) => void;
  onSearchChange: (q: string) => void;
}

export default function ComplianceToolbar({
  activeTab,
  searchQuery,
  bgRenewalCount,
  onTabChange,
  onSearchChange,
}: ComplianceToolbarProps) {
  return (
    <div className="flex flex-col md:flex-row justify-between items-center gap-4 mb-6">
      <div className="flex gap-2 bg-zinc-900 p-1.5 rounded-2xl border border-zinc-800 w-full md:w-auto overflow-x-auto">
        {["All", "Pending", "Callbacks", "Cast", "Dropped", "BG Renewal"].map((tab) => (
          <button
            key={tab}
            onClick={() => onTabChange(tab)}
            className={`px-5 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all shrink-0 flex items-center gap-1.5 ${
              activeTab === tab
                ? tab === "BG Renewal"
                  ? "bg-amber-600 text-white shadow-lg"
                  : "bg-blue-600 text-white shadow-lg"
                : "text-zinc-500 hover:text-white hover:bg-zinc-800"
            }`}
          >
            {tab === "BG Renewal" && <ShieldAlert size={13} />}
            {tab}
            {tab === "BG Renewal" && bgRenewalCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-black/30 text-[10px]">
                {bgRenewalCount}
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="relative w-full md:w-72">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500" size={16} />
        <input
          type="text"
          placeholder={activeTab === "BG Renewal" ? "Search volunteers..." : "Search roster..."}
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          className="w-full bg-zinc-900 border border-zinc-800 text-white py-3 pl-12 pr-4 rounded-2xl text-sm font-bold outline-none focus:border-blue-500 focus:ring-1 ring-blue-500 transition-colors"
        />
      </div>
    </div>
  );
}
