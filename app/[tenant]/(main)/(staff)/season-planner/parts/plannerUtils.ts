import type { CatalogFilterKey } from "@/app/lib/season-planner-helpers";

export const FILTER_PILLS: { key: CatalogFilterKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "fits_90", label: "Fits 90+ Kids" },
  { key: "lite_kids", label: "Lite / KIDS" },
  { key: "never_produced", label: "Never Produced" },
  { key: "high_brand", label: "High Brand (4-5)" },
  { key: "vocal_easy", label: "Vocal <= 3" },
];

export function hasValidScore(score: number | null | undefined): score is number {
  return typeof score === "number" && Number.isFinite(score) && score > 0;
}

export function formatCurrency(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return "Est. TBD";
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatCastRange(
  minCast: number | null,
  maxCast: number | null,
  historical?: number | null
): string {
  if (minCast && maxCast) return `${minCast}–${maxCast} cast`;
  if (maxCast) return `Up to ${maxCast} cast`;
  if (minCast) return `${minCast}+ cast`;
  if (historical) return `~${historical} cast`;
  return "Cast TBD";
}

export function statusBadgeClasses(status: string): string {
  const s = (status || "").toLowerCase();
  if (s === "active") {
    return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
  }
  if (s === "upcoming") {
    return "bg-sky-500/15 text-sky-300 border-sky-500/30";
  }
  if (s === "planning") {
    return "bg-amber-500/15 text-amber-300 border-amber-500/30";
  }
  return "bg-zinc-800 text-zinc-400 border-zinc-700";
}
