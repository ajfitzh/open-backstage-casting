export const PROP_INVENTORY_CATEGORIES = [
  "prop",
  "set_piece",
  "av_gear",
  "lighting",
  "sound",
  "furniture",
  "other",
] as const;

export type PropInventoryCategory = (typeof PROP_INVENTORY_CATEGORIES)[number];

export const PROP_INVENTORY_CONDITIONS = [
  "excellent",
  "good",
  "fair",
  "needs_repair",
  "retired",
] as const;

export type PropInventoryCondition = (typeof PROP_INVENTORY_CONDITIONS)[number];

export interface PropInventoryItemDto {
  id: number;
  sku: string;
  qrCodeValue: string;
  name: string;
  category: PropInventoryCategory;
  condition: PropInventoryCondition;
  binLocation: string;
  photoUrl: string | null;
  quantityTotal: number;
  replacementValueCents: number | null;
  rentalEligible: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface PropInventoryFilterInput {
  query?: string;
  category?: "all" | PropInventoryCategory;
  condition?: "all" | PropInventoryCondition;
  location?: string;
  rentalOnly?: boolean;
}

export interface PropInventorySummary {
  totalItems: number;
  totalUnits: number;
  rentalReadyCount: number;
  needsRepairCount: number;
  totalReplacementValueCents: number;
}

export const PROP_CATEGORY_META: Record<
  PropInventoryCategory,
  { label: string; skuPrefix: string }
> = {
  prop: { label: "Prop", skuPrefix: "PROP" },
  set_piece: { label: "Set Piece", skuPrefix: "SET" },
  av_gear: { label: "AV Gear", skuPrefix: "AV" },
  lighting: { label: "Lighting", skuPrefix: "LX" },
  sound: { label: "Sound", skuPrefix: "SND" },
  furniture: { label: "Furniture", skuPrefix: "FURN" },
  other: { label: "Other", skuPrefix: "ITEM" },
};

export const PROP_CONDITION_META: Record<
  PropInventoryCondition,
  { label: string; badgeClass: string }
> = {
  excellent: {
    label: "Excellent",
    badgeClass: "bg-emerald-500/15 border-emerald-400/40 text-emerald-200",
  },
  good: {
    label: "Good",
    badgeClass: "bg-sky-500/15 border-sky-400/40 text-sky-200",
  },
  fair: {
    label: "Fair",
    badgeClass: "bg-amber-500/15 border-amber-400/40 text-amber-200",
  },
  needs_repair: {
    label: "Needs Repair",
    badgeClass: "bg-rose-500/15 border-rose-400/45 text-rose-200",
  },
  retired: {
    label: "Retired",
    badgeClass: "bg-zinc-700/40 border-zinc-500/40 text-zinc-400",
  },
};

function csvCell(value: unknown): string {
  const raw = value == null ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function normalizePropCategory(raw: unknown): PropInventoryCategory {
  if (typeof raw === "string") {
    const clean = raw.trim().toLowerCase();
    if ((PROP_INVENTORY_CATEGORIES as readonly string[]).includes(clean)) {
      return clean as PropInventoryCategory;
    }
  }
  return "prop";
}

export function normalizePropCondition(raw: unknown): PropInventoryCondition {
  if (typeof raw === "string") {
    const clean = raw.trim().toLowerCase();
    if ((PROP_INVENTORY_CONDITIONS as readonly string[]).includes(clean)) {
      return clean as PropInventoryCondition;
    }
    if (clean === "available" || clean === "checked out" || clean === "checked_out") {
      return "good";
    }
    if (clean.includes("repair") || clean.includes("damaged")) {
      return "needs_repair";
    }
  }
  return "good";
}

export function generateAssetSku(
  category: PropInventoryCategory,
  sequenceNumber: number
): string {
  const prefix = PROP_CATEGORY_META[category]?.skuPrefix || "PROP";
  const seq = Math.max(1, Math.floor(Number.isFinite(sequenceNumber) ? sequenceNumber : 1));
  return `${prefix}-${String(seq).padStart(4, "0")}`;
}

export function buildPropQrUrl(tenant: string, itemId: number): string {
  const cleanTenant = tenant.trim().toLowerCase();
  return `/${cleanTenant}/inventory/props?item=${itemId}`;
}

export function formatCurrencyCents(cents: number | null | undefined): string {
  if (cents == null || !Number.isFinite(cents)) return "$0.00";
  return `$${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function filterPropInventory(
  items: readonly PropInventoryItemDto[],
  filters: PropInventoryFilterInput
): PropInventoryItemDto[] {
  const q = (filters.query || "").trim().toLowerCase();
  const loc = (filters.location || "").trim().toLowerCase();

  return items.filter((item) => {
    if (filters.category && filters.category !== "all" && item.category !== filters.category) {
      return false;
    }
    if (
      filters.condition &&
      filters.condition !== "all" &&
      item.condition !== filters.condition
    ) {
      return false;
    }
    if (filters.rentalOnly && !item.rentalEligible) {
      return false;
    }
    if (loc && !item.binLocation.toLowerCase().includes(loc)) {
      return false;
    }
    if (q) {
      const hay = `${item.sku} ${item.name} ${item.binLocation} ${item.notes} ${item.category}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function computePropInventorySummary(
  items: readonly PropInventoryItemDto[]
): PropInventorySummary {
  let totalUnits = 0;
  let rentalReadyCount = 0;
  let needsRepairCount = 0;
  let totalReplacementValueCents = 0;

  for (const item of items) {
    totalUnits += Math.max(1, item.quantityTotal);
    if (
      item.rentalEligible &&
      item.condition !== "needs_repair" &&
      item.condition !== "retired"
    ) {
      rentalReadyCount += 1;
    }
    if (item.condition === "needs_repair") {
      needsRepairCount += 1;
    }
    if (item.replacementValueCents && item.replacementValueCents > 0) {
      totalReplacementValueCents +=
        item.replacementValueCents * Math.max(1, item.quantityTotal);
    }
  }

  return {
    totalItems: items.length,
    totalUnits,
    rentalReadyCount,
    needsRepairCount,
    totalReplacementValueCents,
  };
}

export function exportPropInventoryCsv(
  items: readonly PropInventoryItemDto[]
): string {
  const headers = [
    "SKU",
    "Name",
    "Category",
    "Condition",
    "Storage Location",
    "Quantity",
    "Replacement Value ($)",
    "Rental Eligible",
    "QR URL",
    "Notes",
  ];
  const rows: string[] = [headers.map(csvCell).join(",")];

  for (const item of items) {
    rows.push(
      [
        item.sku,
        item.name,
        PROP_CATEGORY_META[item.category]?.label || item.category,
        PROP_CONDITION_META[item.condition]?.label || item.condition,
        item.binLocation,
        String(item.quantityTotal),
        item.replacementValueCents != null
          ? (item.replacementValueCents / 100).toFixed(2)
          : "",
        item.rentalEligible ? "Yes" : "No",
        item.qrCodeValue,
        item.notes,
      ]
        .map(csvCell)
        .join(",")
    );
  }

  return rows.join("\n");
}
