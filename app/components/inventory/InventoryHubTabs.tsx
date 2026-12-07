"use client";

import React from "react";
import Link from "next/link";
import { Building2, Package, Receipt, Wrench } from "lucide-react";

type InventoryHubTab = "equipment" | "props" | "orders" | "customers";

const TABS: Array<{
  id: InventoryHubTab;
  label: string;
  href: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}> = [
  { id: "equipment", label: "Tech Gear & QR", href: "/inventory", icon: Wrench },
  { id: "props", label: "Props Inventory", href: "/inventory/props", icon: Package },
  { id: "orders", label: "Rental Orders", href: "/rentals/orders", icon: Receipt },
  { id: "customers", label: "External Renters", href: "/rentals/customers", icon: Building2 },
];

export default function InventoryHubTabs({
  activeTab,
}: {
  activeTab: InventoryHubTab;
}) {
  return (
    <nav
      aria-label="Inventory and Rentals Hub"
      className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-white/10"
    >
      {TABS.map((tab) => {
        const Icon = tab.icon;
        const isActive = tab.id === activeTab;
        return (
          <Link
            key={tab.id}
            href={tab.href}
            prefetch
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-t-xl text-xs font-bold whitespace-nowrap border-b-2 transition-colors ${
              isActive
                ? "border-blue-500 text-white bg-zinc-900/90"
                : "border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/50"
            }`}
          >
            <Icon size={14} className={isActive ? "text-blue-400" : "text-zinc-500"} />
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
