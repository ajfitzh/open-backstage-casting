"use client";

import React, { useState, useTransition } from "react";
import { GraduationCap, LayoutGrid, Loader2, Music2, Package, Theater } from "lucide-react";
import { toast } from "@/app/components/ToastProvider";
import { updateOrgEnabledModulesAction } from "@/app/actions/org-modules";
import {
  getEnabledModuleList,
  normalizeOrgModules,
  ORG_MODULE_KEYS,
  ORG_MODULE_META,
  type OrgModuleKey,
  type OrgModules,
} from "@/app/lib/org-modules";

const MODULE_ICONS: Record<OrgModuleKey, React.ComponentType<{ size?: number; className?: string }>> = {
  theater: Theater,
  education: GraduationCap,
  rentals: Package,
  worship: Music2,
};

export function WorkspaceModulesSection({
  tenant,
  initialModules,
}: {
  tenant: string;
  initialModules: OrgModules;
}) {
  const [modules, setModules] = useState<OrgModules>(() => normalizeOrgModules(initialModules));
  const [isPending, startTransition] = useTransition();

  const enabledCount = getEnabledModuleList(modules).length;

  const handleToggle = (key: OrgModuleKey) => {
    const nextValue = !modules[key];
    if (!nextValue && enabledCount <= 1) {
      toast.error("At least one workspace module must remain enabled.");
      return;
    }

    const previous = modules;
    const next: OrgModules = { ...modules, [key]: nextValue };
    setModules(next);

    startTransition(async () => {
      const res = await updateOrgEnabledModulesAction(tenant, next);
      if (!res.ok) {
        setModules(previous);
        toast.error(res.error);
        return;
      }
      setModules(res.modules);
      toast.success(
        `${ORG_MODULE_META[key].label} ${nextValue ? "enabled" : "hidden"} for this organization.`
      );
    });
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <LayoutGrid size={20} className="text-blue-600 dark:text-blue-400" />
            Workspace Modules
          </h2>
          <p className="text-sm text-slate-600 dark:text-zinc-400 mt-1 max-w-2xl">
            Choose which apps appear in your sidebar and the 3×3 waffle switcher. Disabling a module hides it from navigation without deleting data or blocking direct URLs.
          </p>
        </div>
        {isPending && (
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-500">
            <Loader2 size={13} className="animate-spin" /> Saving...
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {ORG_MODULE_KEYS.map((key) => {
          const meta = ORG_MODULE_META[key];
          const Icon = MODULE_ICONS[key];
          const enabled = modules[key];
          const isLastEnabled = enabled && enabledCount <= 1;

          return (
            <div
              key={key}
              className={`rounded-2xl border p-5 transition-colors flex flex-col justify-between gap-4 ${
                enabled
                  ? "bg-white dark:bg-zinc-950 border-slate-300 dark:border-white/15"
                  : "bg-slate-50 dark:bg-zinc-950/50 border-slate-200 dark:border-white/5 opacity-75"
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${meta.badgeBgClass} ${meta.accentClass}`}
                >
                  <Icon size={20} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">
                    {meta.label}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-zinc-400 mt-0.5 leading-relaxed">
                    {meta.description}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-white/5">
                <span
                  className={`text-[10px] font-black uppercase tracking-widest ${
                    enabled ? "text-emerald-600 dark:text-emerald-400" : "text-slate-500 dark:text-zinc-500"
                  }`}
                >
                  {enabled ? "Enabled" : "Hidden"}
                  {isLastEnabled ? " (Minimum 1)" : ""}
                </span>

                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  aria-label={`Toggle ${meta.label}`}
                  disabled={isPending || isLastEnabled}
                  onClick={() => handleToggle(key)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
                    enabled ? "bg-blue-600" : "bg-slate-300 dark:bg-zinc-700"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      enabled ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-xs text-slate-500 dark:text-zinc-500">
        {enabledCount >= 2
          ? `Waffle switcher is active (${enabledCount} modules enabled).`
          : "Only 1 module is enabled — the 3×3 waffle switcher is automatically hidden."}
      </p>
    </div>
  );
}
