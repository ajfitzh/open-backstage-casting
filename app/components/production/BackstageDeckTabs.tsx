"use client";

import React from "react";
import Link from "next/link";
import { Layers, Scissors } from "lucide-react";

export default function BackstageDeckTabs({
  productionId,
  activeTab,
}: {
  productionId: number;
  activeTab: "presets" | "quick-changes";
}) {
  const tabs = [
    {
      id: "presets" as const,
      label: "Preset Deck Sheets",
      href: `/production/${productionId}/presets`,
      icon: Layers,
    },
    {
      id: "quick-changes" as const,
      label: "Quick-Change Calculator",
      href: `/production/${productionId}/quick-changes`,
      icon: Scissors,
    },
  ];

  return (
    <nav
      aria-label="Backstage Deck Tools"
      className="flex items-center gap-1.5 overflow-x-auto px-4 sm:px-6 pt-4 pb-1 bg-zinc-950 border-b border-white/10"
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = tab.id === activeTab;
        return (
          <Link
            key={tab.id}
            href={tab.href}
            prefetch
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-t-xl text-xs font-bold whitespace-nowrap border-b-2 transition-colors ${
              isActive
                ? "border-cyan-500 text-white bg-zinc-900/90"
                : "border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/50"
            }`}
          >
            <Icon size={14} className={isActive ? "text-cyan-400" : "text-zinc-500"} />
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
