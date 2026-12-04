"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  Edit3,
  Loader2,
  Plus,
  Save,
  X,
} from "lucide-react";
import { saveCommitteeBudgetsAction } from "@/app/actions/committees";
import {
  computeCommitteeBudgetRollups,
  formatBudgetCents,
  type CommitteeExpenseReportInput,
} from "@/app/lib/compliance-helpers";

const DEFAULT_BUDGET_COMMITTEES = [
  "Costumes",
  "Sets",
  "Set Dressing",
  "Props",
  "Makeup",
  "Hair",
  "Publicity",
  "Tech",
  "Green Room",
  "Raffles",
  "Concessions",
];

interface CommitteeBudgetRollupPanelProps {
  tenant: string;
  productionId: number;
  reports: CommitteeExpenseReportInput[];
  initialBudgets: Record<string, number>;
}

export default function CommitteeBudgetRollupPanel({
  tenant,
  productionId,
  reports,
  initialBudgets,
}: CommitteeBudgetRollupPanelProps) {
  const [budgets, setBudgets] = useState<Record<string, number>>(initialBudgets || {});
  const [editing, setEditing] = useState(false);
  const [draftDollars, setDraftDollars] = useState<Record<string, string>>({});
  const [newCommitteeName, setNewCommitteeName] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const rollups = useMemo(
    () => computeCommitteeBudgetRollups(reports, budgets),
    [reports, budgets]
  );

  const totals = useMemo(() => {
    const totalSpentCents = rollups.reduce((acc, r) => acc + r.spentCents, 0);
    const totalBudgetCents = rollups.reduce((acc, r) => acc + r.budgetCents, 0);
    const warningCount = rollups.filter((r) => r.health === "warning" || r.health === "over").length;
    return { totalSpentCents, totalBudgetCents, warningCount };
  }, [rollups]);

  const openEditor = () => {
    const names = new Set<string>([
      ...DEFAULT_BUDGET_COMMITTEES,
      ...Object.keys(budgets),
      ...reports.map((r) => (r.committee || "").trim()).filter(Boolean),
    ]);
    const nextDraft: Record<string, string> = {};
    for (const name of Array.from(names).sort()) {
      const cents = budgets[name];
      nextDraft[name] = typeof cents === "number" && cents > 0 ? String(cents / 100) : "";
    }
    setDraftDollars(nextDraft);
    setNotice(null);
    setEditing(true);
  };

  const handleAddCommitteeDraft = () => {
    const clean = newCommitteeName.trim();
    if (!clean) return;
    setDraftDollars((prev) => (prev[clean] !== undefined ? prev : { ...prev, [clean]: "" }));
    setNewCommitteeName("");
  };

  const handleSaveBudgets = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextCents: Record<string, number> = {};
    for (const [name, raw] of Object.entries(draftDollars)) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      const dollars = Number(trimmed);
      if (!Number.isFinite(dollars) || dollars < 0) {
        setNotice({ type: "error", text: `Invalid budget amount for ${name}.` });
        return;
      }
      nextCents[name] = Math.round(dollars * 100);
    }

    setSaving(true);
    setNotice(null);
    const res = await saveCommitteeBudgetsAction(tenant, productionId, nextCents);
    setSaving(false);
    if (res.success) {
      setBudgets(res.budgets);
      setEditing(false);
      setNotice({ type: "success", text: "Committee budget caps saved." });
    } else {
      setNotice({ type: "error", text: res.error || "Could not save committee budgets." });
    }
  };

  return (
    <section className="bg-zinc-900 border border-white/5 rounded-3xl p-6 space-y-5 shadow-xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-black uppercase tracking-tight text-white flex items-center gap-2">
              <DollarSign size={18} className="text-emerald-400" />
              Committee Budget vs. Actual Spend
            </h2>
            {totals.warningCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-black uppercase tracking-wider">
                <AlertTriangle size={11} /> {totals.warningCount} Near / Over Cap
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            Live rollup of expenses logged in Form L reports against director-approved committee caps.
            {totals.totalBudgetCents > 0 && (
              <span className="ml-2 text-zinc-200 font-bold">
                Total: {formatBudgetCents(totals.totalSpentCents)} /{" "}
                {formatBudgetCents(totals.totalBudgetCents)}
              </span>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => (editing ? setEditing(false) : openEditor())}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-white/10 text-xs font-black uppercase tracking-wider text-white transition-colors shrink-0"
        >
          {editing ? <X size={14} /> : <Edit3 size={14} />}
          {editing ? "Close Editor" : "Set Budget Caps"}
        </button>
      </div>

      {notice && (
        <div
          className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 border ${
            notice.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
              : "bg-red-500/10 border-red-500/30 text-red-300"
          }`}
        >
          {notice.type === "success" ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
          <span>{notice.text}</span>
        </div>
      )}

      {editing ? (
        <form onSubmit={handleSaveBudgets} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {Object.entries(draftDollars).map(([committee, val]) => (
              <label
                key={committee}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-white/10"
              >
                <span className="text-xs font-bold text-zinc-200 truncate">{committee}</span>
                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-xs text-zinc-500 font-bold">$</span>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={val}
                    onChange={(e) =>
                      setDraftDollars((prev) => ({ ...prev, [committee]: e.target.value }))
                    }
                    placeholder="0"
                    className="w-24 px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-white/10 text-xs font-bold text-white text-right outline-none focus:border-blue-500"
                  />
                </div>
              </label>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10">
            <div className="flex items-center gap-2">
              <input
                value={newCommitteeName}
                onChange={(e) => setNewCommitteeName(e.target.value)}
                placeholder="Add committee name..."
                className="px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-blue-500"
              />
              <button
                type="button"
                onClick={handleAddCommitteeDraft}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200"
              >
                <Plus size={13} /> Add
              </button>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider disabled:opacity-50"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              Save Budgets
            </button>
          </div>
        </form>
      ) : rollups.length === 0 ? (
        <div className="text-xs text-zinc-500 italic py-6 text-center border border-dashed border-white/10 rounded-2xl">
          No committee budgets or reported expenses yet. Click &ldquo;Set Budget Caps&rdquo; to
          configure budgets for this production.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {rollups.map((item) => {
            const clampedPct = Math.min(100, item.utilizationPct);
            const barColor =
              item.health === "over"
                ? "bg-red-500"
                : item.health === "warning"
                  ? "bg-amber-400"
                  : item.health === "ok"
                    ? "bg-emerald-500"
                    : "bg-blue-500/60";

            const cardBorder =
              item.health === "over"
                ? "border-red-500/40 bg-red-500/5"
                : item.health === "warning"
                  ? "border-amber-500/35 bg-amber-500/5"
                  : "border-white/5 bg-zinc-950/70";

            return (
              <div key={item.committee} className={`p-4 rounded-2xl border space-y-2.5 ${cardBorder}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-black text-white truncate">{item.committee}</span>
                  {item.health === "over" && (
                    <span className="px-2 py-0.5 rounded-full bg-red-500/20 border border-red-500/40 text-red-300 text-[9px] font-black uppercase">
                      Over Budget
                    </span>
                  )}
                  {item.health === "warning" && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[9px] font-black uppercase">
                      {item.utilizationPct}% Used
                    </span>
                  )}
                  {item.health === "ok" && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[9px] font-black uppercase">
                      {item.utilizationPct}% Used
                    </span>
                  )}
                  {item.health === "unbudgeted" && (
                    <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400 text-[9px] font-bold uppercase">
                      No Cap
                    </span>
                  )}
                </div>

                <div className="flex items-baseline justify-between text-xs">
                  <span className="font-black text-zinc-100">
                    {formatBudgetCents(item.spentCents)}
                    <span className="text-zinc-500 font-semibold">
                      {" "}
                      / {item.budgetCents > 0 ? formatBudgetCents(item.budgetCents) : "—"}
                    </span>
                  </span>
                  <span className="text-[10px] text-zinc-500 font-semibold">
                    {item.reportCount} {item.reportCount === 1 ? "report" : "reports"}
                  </span>
                </div>

                <div className="h-2 rounded-full bg-zinc-900 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${barColor}`}
                    style={{ width: `${item.budgetCents > 0 ? clampedPct : item.spentCents > 0 ? 100 : 0}%` }}
                  />
                </div>

                {item.budgetCents > 0 && (
                  <div
                    className={`text-[10px] font-bold ${
                      item.remainingCents < 0 ? "text-red-400" : "text-zinc-500"
                    }`}
                  >
                    {item.remainingCents < 0
                      ? `${formatBudgetCents(Math.abs(item.remainingCents))} over budget`
                      : `${formatBudgetCents(item.remainingCents)} remaining`}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
