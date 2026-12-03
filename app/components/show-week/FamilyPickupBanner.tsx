"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Sparkles } from "lucide-react";
import {
  LIVE_STATE_UPDATED_EVENT,
  type ProductionLiveStateDto,
} from "@/app/lib/show-week-types";

interface FamilyPickupBannerProps {
  tenantSlug: string;
  productionId: number;
  productionTitle: string;
  initialDismissed?: boolean;
  initialUpdatedAt?: string | null;
}

export default function FamilyPickupBanner({
  tenantSlug,
  productionId,
  productionTitle,
  initialDismissed = false,
  initialUpdatedAt = null,
}: FamilyPickupBannerProps) {
  const [dismissed, setDismissed] = useState(initialDismissed);
  const [updatedAt, setUpdatedAt] = useState<string | null>(initialUpdatedAt);

  const pollStatus = useCallback(async () => {
    if (!productionId || productionId <= 0) return;
    if (typeof document !== "undefined" && document.hidden) return;
    try {
      const res = await fetch(
        `/api/productions/${productionId}/live-state?tenant=${encodeURIComponent(
          tenantSlug
        )}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = (await res.json()) as ProductionLiveStateDto;
      setDismissed(Boolean(data.rehearsalDismissed));
      setUpdatedAt(data.updatedAt ?? null);
    } catch {
      // Ignore transient network errors
    }
  }, [productionId, tenantSlug]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void pollStatus();
    }, 4000);

    const onCustomUpdate = (ev: Event) => {
      const custom = ev as CustomEvent<ProductionLiveStateDto>;
      if (custom.detail && custom.detail.productionId === productionId) {
        setDismissed(Boolean(custom.detail.rehearsalDismissed));
        setUpdatedAt(custom.detail.updatedAt ?? null);
      }
    };
    window.addEventListener(LIVE_STATE_UPDATED_EVENT, onCustomUpdate);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener(LIVE_STATE_UPDATED_EVENT, onCustomUpdate);
    };
  }, [pollStatus, productionId]);

  if (!dismissed) return null;

  const formattedTime = updatedAt
    ? new Date(updatedAt).toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      })
    : null;

  return (
    <div className="rounded-3xl border-2 border-emerald-400 dark:border-emerald-500/50 bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-50 dark:from-emerald-950/90 dark:via-emerald-900/50 dark:to-teal-950/80 p-5 sm:p-6 shadow-sm dark:shadow-xl animate-in fade-in slide-in-from-top-2">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-100 dark:bg-emerald-500/20 border border-emerald-300 dark:border-emerald-400/40 flex items-center justify-center shrink-0 text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 size={24} />
          </div>
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5 mb-0.5">
              <Sparkles size={12} /> Live Rehearsal Update
            </p>
            <h2 className="text-xl sm:text-2xl font-black text-emerald-950 dark:text-white tracking-tight">
              Dismissed / Ready for Pickup
            </h2>
            <p className="text-xs sm:text-sm text-emerald-900/85 dark:text-emerald-100/80 font-medium mt-0.5">
              {productionTitle} rehearsal has wrapped. Students are ready at the pickup area.
            </p>
          </div>
        </div>
        {formattedTime && (
          <span className="inline-flex items-center self-start sm:self-center px-3 py-1.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 border border-emerald-300 dark:border-emerald-400/30 text-[11px] font-bold text-emerald-900 dark:text-emerald-200 shrink-0">
            Updated {formattedTime}
          </span>
        )}
      </div>
    </div>
  );
}
