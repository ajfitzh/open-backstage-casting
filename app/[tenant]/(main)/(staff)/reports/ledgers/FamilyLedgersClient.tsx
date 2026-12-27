"use client";

import React, { useMemo, useState, useTransition } from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  CreditCard,
  DollarSign,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Ticket,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import {
  addFamilyLedgerEntryAction,
  deleteFamilyLedgerEntryAction,
  issueFamilySeasonPassAction,
  redeemFamilySeasonPassAction,
  restoreFamilySeasonPassRedemptionAction,
  toggleRevokeFamilySeasonPassAction,
  updateSiblingDiscountRuleAction,
} from "@/app/actions/family-ledgers";
import type { FamilyLedgersDashboardBundle } from "@/app/lib/db/family-ledgers-repo";
import {
  computeFamilyLedgerSummary,
  computeOrganizationLedgerRollup,
  computeSiblingDiscountCents,
  evaluateSeasonPassStatus,
  filterFamilyAccounts,
  formatCents,
  LEDGER_CATEGORIES,
  parseDollarsToCents,
  type FamilyAccountView,
  type FamilyBalanceStatus,
  type FamilyLedgerFilter,
  type LedgerEntryCategory,
  type OrganizationLedgersState,
  type SeasonPassStatus,
  type SiblingDiscountMode,
} from "@/app/lib/family-ledger-helpers";

interface FamilyLedgersClientProps {
  initialDashboard: FamilyLedgersDashboardBundle;
}

const CATEGORY_LABELS: Readonly<Record<LedgerEntryCategory, string>> = {
  tuition: "Tuition",
  "production-fee": "Production Fee",
  "season-pass": "Season Pass",
  "ticket-credit": "Ticket Credit",
  "costume-fee": "Costume Fee",
  "scholarship-credit": "Scholarship Credit",
  payment: "Payment",
  refund: "Refund",
};

const BALANCE_BADGE_STYLES: Readonly<Record<FamilyBalanceStatus, string>> = {
  "balance-due": "bg-amber-500/15 text-amber-300 border-amber-500/40",
  "paid-in-full": "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  credit: "bg-sky-500/15 text-sky-300 border-sky-500/40",
};

const PASS_STATUS_STYLES: Readonly<Record<SeasonPassStatus, string>> = {
  active: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  exhausted: "bg-zinc-800 text-zinc-400 border-zinc-700",
  expired: "bg-amber-500/15 text-amber-300 border-amber-500/40",
  revoked: "bg-rose-500/15 text-rose-300 border-rose-500/40",
};

const FILTER_OPTIONS: Array<{ value: FamilyLedgerFilter; label: string }> = [
  { value: "all", label: "All Families" },
  { value: "balance-due", label: "Balance Due" },
  { value: "paid-in-full", label: "Paid in Full" },
  { value: "credit", label: "Credit" },
  { value: "pass-holder", label: "Pass Holders" },
];

export default function FamilyLedgersClient({
  initialDashboard,
}: FamilyLedgersClientProps) {
  const [state, setState] = useState<OrganizationLedgersState>(initialDashboard.state);
  const [filter, setFilter] = useState<FamilyLedgerFilter>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedFamilyId, setSelectedFamilyId] = useState<number | null>(
    initialDashboard.families[0]?.familyId ?? null
  );
  const [feedback, setFeedback] = useState<{ tone: "ok" | "error"; text: string } | null>(
    null
  );

  // Add Ledger Entry form
  const [entryCategory, setEntryCategory] = useState<LedgerEntryCategory>("production-fee");
  const [entryDescription, setEntryDescription] = useState<string>("");
  const [entryDollars, setEntryDollars] = useState<string>("125.00");
  const [entryDate, setEntryDate] = useState<string>(initialDashboard.referenceDate);
  const [entryDueDate, setEntryDueDate] = useState<string>("");
  const [entryProductionId, setEntryProductionId] = useState<string>("");
  const [entryReferenceNote, setEntryReferenceNote] = useState<string>("");

  // Issue Season Pass form
  const [passName, setPassName] = useState<string>("Family All-Access Season Pass");
  const [passSeasonId, setPassSeasonId] = useState<string>(
    initialDashboard.seasons[0] ? String(initialDashboard.seasons[0].id) : ""
  );
  const [passCredits, setPassCredits] = useState<number>(8);
  const [passPriceDollars, setPassPriceDollars] = useState<string>("120.00");
  const [passExpiresDate, setPassExpiresDate] = useState<string>("");
  const [postPassCharge, setPostPassCharge] = useState<boolean>(true);

  // Redeem pass credits inputs keyed by passId
  const [redeemCreditsByPass, setRedeemCreditsByPass] = useState<Record<string, number>>({});
  const [redeemProdByPass, setRedeemProdByPass] = useState<Record<string, string>>({});
  const [redeemPerfByPass, setRedeemPerfByPass] = useState<Record<string, string>>({});

  // Sibling discount rule form
  const [discountMode, setDiscountMode] = useState<SiblingDiscountMode>(
    state.siblingDiscountRule.mode
  );
  const [secondChildVal, setSecondChildVal] = useState<number>(
    state.siblingDiscountRule.secondChildValue
  );
  const [thirdChildVal, setThirdChildVal] = useState<number>(
    state.siblingDiscountRule.thirdPlusChildValue
  );

  const [isPending, startTransition] = useTransition();

  const accounts: FamilyAccountView[] = useMemo(() => {
    return initialDashboard.families.map((fam) => {
      const ledger = computeFamilyLedgerSummary(
        fam.familyId,
        state.entries,
        initialDashboard.referenceDate
      );
      const famPasses = state.passes
        .filter((p) => p.familyId === fam.familyId)
        .map((p) => ({
          ...p,
          evaluation: evaluateSeasonPassStatus(p, initialDashboard.referenceDate),
        }));
      return {
        familyId: fam.familyId,
        familyName: fam.familyName,
        email: fam.email,
        studentCount: fam.studentNames.length,
        studentNames: fam.studentNames,
        ledger,
        passes: famPasses,
        hasActivePass: famPasses.some((p) => p.evaluation.status === "active"),
      };
    });
  }, [initialDashboard.families, initialDashboard.referenceDate, state.entries, state.passes]);

  const rollup = useMemo(
    () =>
      computeOrganizationLedgerRollup(
        accounts.map((a) => a.ledger),
        state.passes,
        initialDashboard.referenceDate
      ),
    [accounts, state.passes, initialDashboard.referenceDate]
  );

  const filteredAccounts = useMemo(
    () => filterFamilyAccounts(accounts, filter, searchQuery),
    [accounts, filter, searchQuery]
  );

  const selectedAccount = useMemo(
    () =>
      accounts.find((a) => a.familyId === selectedFamilyId) ??
      filteredAccounts[0] ??
      null,
    [accounts, filteredAccounts, selectedFamilyId]
  );

  const siblingPreview = useMemo(() => {
    const baseCents = parseDollarsToCents(entryDollars) ?? 0;
    const childCount = Math.max(1, selectedAccount?.studentCount ?? 1);
    return computeSiblingDiscountCents({
      baseFeeCents: baseCents,
      childCount,
      rule: state.siblingDiscountRule,
    });
  }, [entryDollars, selectedAccount, state.siblingDiscountRule]);

  const handleAddEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount) return;
    const amountCents = parseDollarsToCents(entryDollars);
    if (!amountCents || amountCents <= 0) {
      setFeedback({ tone: "error", text: "Enter a valid positive dollar amount (e.g. 125.00)." });
      return;
    }

    const prod = initialDashboard.productions.find(
      (p) => String(p.id) === entryProductionId
    );
    setFeedback(null);
    startTransition(async () => {
      const res = await addFamilyLedgerEntryAction({
        tenant: initialDashboard.tenantSlug,
        familyId: selectedAccount.familyId,
        productionId: prod?.id ?? null,
        productionTitle: prod?.title ?? null,
        category: entryCategory,
        description: entryDescription || CATEGORY_LABELS[entryCategory],
        amountCents,
        entryDate,
        dueDate: entryDueDate.trim() || null,
        referenceNote: entryReferenceNote.trim() || null,
      });
      if (res.success && res.state) {
        setState(res.state);
        setEntryDescription("");
        setEntryReferenceNote("");
        setFeedback({ tone: "ok", text: "Ledger entry recorded." });
      } else {
        setFeedback({ tone: "error", text: res.error || "Failed to add ledger entry." });
      }
    });
  };

  const handleDeleteEntry = (entryId: string) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteFamilyLedgerEntryAction({
        tenant: initialDashboard.tenantSlug,
        entryId,
      });
      if (res.success && res.state) {
        setState(res.state);
        setFeedback({ tone: "ok", text: "Ledger entry deleted." });
      } else {
        setFeedback({ tone: "error", text: res.error || "Failed to delete entry." });
      }
    });
  };

  const handleIssuePass = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount) return;
    const priceCents = parseDollarsToCents(passPriceDollars) ?? 0;
    const season = initialDashboard.seasons.find((s) => String(s.id) === passSeasonId);
    setFeedback(null);

    startTransition(async () => {
      const res = await issueFamilySeasonPassAction({
        tenant: initialDashboard.tenantSlug,
        familyId: selectedAccount.familyId,
        seasonId: season?.id ?? null,
        seasonLabel: season?.name || "Current Season",
        passName,
        totalCredits: passCredits,
        expiresDate: passExpiresDate.trim() || null,
        priceCents,
        postChargeToLedger: postPassCharge,
      });
      if (res.success && res.state) {
        setState(res.state);
        setFeedback({ tone: "ok", text: `Issued "${passName}" to ${selectedAccount.familyName}.` });
      } else {
        setFeedback({ tone: "error", text: res.error || "Failed to issue season pass." });
      }
    });
  };

  const handleRedeemCredits = (passId: string) => {
    const credits = redeemCreditsByPass[passId] ?? 1;
    const prodIdStr =
      redeemProdByPass[passId] ??
      (initialDashboard.productions[0] ? String(initialDashboard.productions[0].id) : "");
    const prod = initialDashboard.productions.find((p) => String(p.id) === prodIdStr);
    const perfLabel = redeemPerfByPass[passId] ?? "";

    setFeedback(null);
    startTransition(async () => {
      const res = await redeemFamilySeasonPassAction({
        tenant: initialDashboard.tenantSlug,
        passId,
        credits,
        productionId: prod?.id ?? null,
        productionTitle: prod?.title || "Production",
        performanceLabel: perfLabel,
      });
      if (res.success && res.state) {
        setState(res.state);
        setRedeemPerfByPass((prev) => ({ ...prev, [passId]: "" }));
        setFeedback({ tone: "ok", text: `Redeemed ${credits} pass credit(s).` });
      } else {
        setFeedback({ tone: "error", text: res.error || "Failed to redeem pass credits." });
      }
    });
  };

  const handleRestoreRedemption = (passId: string, redemptionId: string) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await restoreFamilySeasonPassRedemptionAction({
        tenant: initialDashboard.tenantSlug,
        passId,
        redemptionId,
      });
      if (res.success && res.state) {
        setState(res.state);
        setFeedback({ tone: "ok", text: "Pass credit redemption restored." });
      } else {
        setFeedback({ tone: "error", text: res.error || "Failed to restore redemption." });
      }
    });
  };

  const handleToggleRevokePass = (passId: string, revoked: boolean) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await toggleRevokeFamilySeasonPassAction({
        tenant: initialDashboard.tenantSlug,
        passId,
        revoked,
      });
      if (res.success && res.state) {
        setState(res.state);
        setFeedback({
          tone: "ok",
          text: revoked ? "Season pass revoked." : "Season pass reinstated.",
        });
      } else {
        setFeedback({ tone: "error", text: res.error || "Failed to update pass." });
      }
    });
  };

  const handleSaveSiblingRule = () => {
    setFeedback(null);
    startTransition(async () => {
      const res = await updateSiblingDiscountRuleAction({
        tenant: initialDashboard.tenantSlug,
        rule: {
          mode: discountMode,
          secondChildValue: secondChildVal,
          thirdPlusChildValue: thirdChildVal,
        },
      });
      if (res.success && res.state) {
        setState(res.state);
        setFeedback({ tone: "ok", text: "Multi-child sibling discount rule saved." });
      } else {
        setFeedback({ tone: "error", text: res.error || "Failed to save discount rule." });
      }
    });
  };

  return (
    <main className="min-h-screen bg-zinc-950 text-white p-4 sm:p-6 lg:p-8 space-y-6">
      <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-zinc-800 pb-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-amber-400">
            Business Office · Milestone G2
          </p>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight mt-1">
            Unified Family Ledgers &amp; Season Passes
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Integer-cent household accounting across tuition, production fees, scholarships,
            refunds, and redeemable Family Season Pass ticket credits.
          </p>
        </div>

        {/* Sibling Discount Rule Quick Bar */}
        <div className="flex flex-wrap items-center gap-2 bg-zinc-900 border border-zinc-800 rounded-2xl px-4 py-2.5 text-xs">
          <span className="font-bold uppercase tracking-wider text-zinc-400">
            Sibling Discount:
          </span>
          <select
            aria-label="Sibling discount mode"
            value={discountMode}
            onChange={(e) => setDiscountMode(e.target.value as SiblingDiscountMode)}
            className="bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-white font-semibold"
          >
            <option value="percent">% Off</option>
            <option value="flat">Flat Cents</option>
          </select>
          <label className="flex items-center gap-1 text-zinc-300">
            <span>2nd:</span>
            <input
              type="number"
              min={0}
              value={secondChildVal}
              onChange={(e) => setSecondChildVal(Math.max(0, Number(e.target.value) || 0))}
              className="w-16 bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-white"
            />
          </label>
          <label className="flex items-center gap-1 text-zinc-300">
            <span>3rd+:</span>
            <input
              type="number"
              min={0}
              value={thirdChildVal}
              onChange={(e) => setThirdChildVal(Math.max(0, Number(e.target.value) || 0))}
              className="w-16 bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-white"
            />
          </label>
          <button
            type="button"
            disabled={isPending}
            onClick={handleSaveSiblingRule}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-black"
          >
            <Save className="w-3.5 h-3.5" />
            Save
          </button>
        </div>
      </header>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl px-4 py-3 border text-sm font-semibold flex items-center gap-2.5 ${
            feedback.tone === "ok"
              ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
              : "bg-rose-500/15 border-rose-500/40 text-rose-200"
          }`}
        >
          {feedback.tone === "ok" ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Season-Wide Financial Rollup Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-zinc-400">
            <span>Total Billed</span>
            <DollarSign className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-white mt-2 tabular-nums">
            {formatCents(rollup.totalBilledCents)}
          </p>
          <p className="text-xs text-zinc-400 mt-1">
            {formatCents(rollup.totalCreditsCents)} in credits/scholarships
          </p>
        </div>

        <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-zinc-400">
            <span>Net Collected</span>
            <CreditCard className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-emerald-400 mt-2 tabular-nums">
            {formatCents(rollup.totalCollectedCents)}
          </p>
          <p className="text-xs text-zinc-400 mt-1">
            {formatCents(rollup.totalRefundsCents)} refunded
          </p>
        </div>

        <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-zinc-400">
            <span>Outstanding</span>
            <Wallet className="w-4 h-4 text-rose-400" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-amber-300 mt-2 tabular-nums">
            {formatCents(rollup.totalOutstandingCents)}
          </p>
          <p className="text-xs text-zinc-400 mt-1">
            {formatCents(rollup.totalOverdueCents)} overdue · {rollup.familiesWithBalanceDue}{" "}
            families
          </p>
        </div>

        <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-zinc-400">
            <span>Season Passes</span>
            <Ticket className="w-4 h-4 text-sky-400" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-sky-300 mt-2 tabular-nums">
            {rollup.activePassesCount} active
          </p>
          <p className="text-xs text-zinc-400 mt-1">
            {rollup.totalPassCreditsRedeemed} redeemed · {rollup.totalPassCreditsRemaining}{" "}
            credits left
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Unified Family Directory */}
        <section className="xl:col-span-4 bg-zinc-900/80 border border-zinc-800 rounded-2xl p-4 space-y-4 h-fit">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search family, email, or student..."
              className="w-full bg-zinc-950 border border-zinc-700 rounded-xl pl-10 pr-4 py-2 text-sm text-white placeholder:text-zinc-500"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setFilter(opt.value)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                  filter === opt.value
                    ? "bg-amber-500 text-zinc-950"
                    : "bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="divide-y divide-zinc-800 max-h-[600px] overflow-y-auto">
            {filteredAccounts.length === 0 ? (
              <p className="py-10 text-center text-sm text-zinc-500">
                No families match this filter.
              </p>
            ) : (
              filteredAccounts.map((acc) => {
                const isSelected = selectedAccount?.familyId === acc.familyId;
                return (
                  <button
                    key={acc.familyId}
                    type="button"
                    onClick={() => setSelectedFamilyId(acc.familyId)}
                    className={`w-full text-left py-3 px-3 rounded-xl transition-colors ${
                      isSelected ? "bg-zinc-800/90" : "hover:bg-zinc-800/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-sm text-white truncate">
                        {acc.familyName}
                      </p>
                      <span
                        className={`text-xs font-black tabular-nums px-2 py-0.5 rounded-full border ${
                          BALANCE_BADGE_STYLES[acc.ledger.status]
                        }`}
                      >
                        {formatCents(acc.ledger.balanceCents)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-zinc-400 mt-1">
                      <span className="truncate">
                        {acc.studentCount > 0
                          ? `${acc.studentCount} student${acc.studentCount === 1 ? "" : "s"}`
                          : acc.email || "Household"}
                      </span>
                      {acc.hasActivePass && (
                        <span className="text-[10px] font-black uppercase text-sky-300">
                          Pass Holder
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Right: Selected Family Ledger & Season Passes */}
        <section className="xl:col-span-8 space-y-6">
          {!selectedAccount ? (
            <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-12 text-center text-zinc-400">
              <Users className="w-10 h-10 mx-auto mb-3 text-zinc-600" />
              Select a family to view their ledger and season passes.
            </div>
          ) : (
            <>
              {/* Family Summary Banner */}
              <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-black text-white">
                    {selectedAccount.familyName}
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {selectedAccount.email || "No email on file"}
                    {selectedAccount.studentNames.length > 0
                      ? ` · Students: ${selectedAccount.studentNames.join(", ")}`
                      : ""}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Current Balance
                  </p>
                  <p className="text-3xl font-black tabular-nums text-white">
                    {formatCents(selectedAccount.ledger.balanceCents)}
                  </p>
                  {selectedAccount.ledger.overdueCents > 0 && (
                    <p className="text-xs font-bold text-rose-400">
                      {formatCents(selectedAccount.ledger.overdueCents)} overdue
                    </p>
                  )}
                </div>
              </div>

              {/* Record Charge / Payment / Scholarship / Refund */}
              <form
                onSubmit={handleAddEntry}
                className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-5 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-black text-white flex items-center gap-2">
                    <Plus className="w-4 h-4 text-amber-400" />
                    Record Ledger Transaction
                  </h3>
                  {selectedAccount.studentCount >= 2 && siblingPreview.totalDiscountCents > 0 && (
                    <span className="text-xs font-semibold text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-2.5 py-1">
                      Sibling Preview ({selectedAccount.studentCount} kids):{" "}
                      {formatCents(siblingPreview.netCents)} (saves{" "}
                      {formatCents(siblingPreview.totalDiscountCents)})
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="ledger-entry-category" className="block text-xs font-bold text-zinc-400 mb-1">
                      Category
                    </label>
                    <select
                      id="ledger-entry-category"
                      value={entryCategory}
                      onChange={(e) =>
                        setEntryCategory(e.target.value as LedgerEntryCategory)
                      }
                      className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-white"
                    >
                      {LEDGER_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {CATEGORY_LABELS[cat]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ledger-entry-amount" className="block text-xs font-bold text-zinc-400 mb-1">
                      Amount (USD)
                    </label>
                    <input
                      id="ledger-entry-amount"
                      type="text"
                      required
                      value={entryDollars}
                      onChange={(e) => setEntryDollars(e.target.value)}
                      placeholder="125.00"
                      className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm font-mono text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="ledger-entry-production" className="block text-xs font-bold text-zinc-400 mb-1">
                      Production (Optional)
                    </label>
                    <select
                      id="ledger-entry-production"
                      value={entryProductionId}
                      onChange={(e) => setEntryProductionId(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-white"
                    >
                      <option value="">General / Season-Wide</option>
                      {initialDashboard.productions.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label htmlFor="ledger-entry-description" className="block text-xs font-bold text-zinc-400 mb-1">
                      Description
                    </label>
                    <input
                      id="ledger-entry-description"
                      type="text"
                      required
                      value={entryDescription}
                      onChange={(e) => setEntryDescription(e.target.value)}
                      placeholder="Fall Musical production fee / Check #1042"
                      className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="ledger-entry-date" className="block text-xs font-bold text-zinc-400 mb-1">
                      Entry Date
                    </label>
                    <input
                      id="ledger-entry-date"
                      type="date"
                      required
                      value={entryDate}
                      onChange={(e) => setEntryDate(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-2.5 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="ledger-entry-due-date" className="block text-xs font-bold text-zinc-400 mb-1">
                      Due Date (Opt.)
                    </label>
                    <input
                      id="ledger-entry-due-date"
                      type="date"
                      value={entryDueDate}
                      onChange={(e) => setEntryDueDate(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-2.5 py-2 text-xs text-white"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <input
                    type="text"
                    aria-label="Reference note"
                    value={entryReferenceNote}
                    onChange={(e) => setEntryReferenceNote(e.target.value)}
                    placeholder="Reference note (e.g. Check #1042, Scholarship Grant — no card numbers)"
                    className="flex-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={isPending}
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-black text-xs shrink-0"
                  >
                    Post Entry
                  </button>
                </div>
              </form>

              {/* Running Balance Ledger Table */}
              <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-5 space-y-3">
                <h3 className="text-base font-black text-white">
                  Ledger History ({selectedAccount.ledger.entries.length})
                </h3>
                {selectedAccount.ledger.entries.length === 0 ? (
                  <p className="text-sm text-zinc-500 py-6 text-center">
                    No ledger transactions recorded for this family yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-[11px] uppercase tracking-wider text-zinc-500 border-b border-zinc-800">
                        <tr>
                          <th className="text-left py-2">Date</th>
                          <th className="text-left py-2">Category</th>
                          <th className="text-left py-2">Description</th>
                          <th className="text-right py-2">Amount</th>
                          <th className="text-right py-2">Balance</th>
                          <th className="text-right py-2"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800/80">
                        {selectedAccount.ledger.entries.map((entry) => (
                          <tr key={entry.id}>
                            <td className="py-2.5 text-xs text-zinc-400 whitespace-nowrap">
                              {entry.entryDate}
                            </td>
                            <td className="py-2.5">
                              <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-zinc-800 text-zinc-200">
                                {CATEGORY_LABELS[entry.category]}
                              </span>
                            </td>
                            <td className="py-2.5 text-zinc-200">
                              <p className="font-semibold">{entry.description}</p>
                              {entry.productionTitle && (
                                <p className="text-[11px] text-zinc-400">
                                  {entry.productionTitle}
                                </p>
                              )}
                            </td>
                            <td
                              className={`py-2.5 text-right font-mono font-bold whitespace-nowrap ${
                                entry.signedImpactCents < 0
                                  ? "text-emerald-400"
                                  : "text-white"
                              }`}
                            >
                              {entry.signedImpactCents < 0 ? "-" : "+"}
                              {formatCents(entry.amountCents)}
                            </td>
                            <td className="py-2.5 text-right font-mono text-zinc-300 whitespace-nowrap">
                              {formatCents(entry.runningBalanceCents)}
                            </td>
                            <td className="py-2.5 text-right">
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleDeleteEntry(entry.id)}
                                aria-label="Delete ledger entry"
                                className="p-1 text-zinc-500 hover:text-rose-400"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Family Season Passes Section */}
              <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-5 space-y-5">
                <h3 className="text-base font-black text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-sky-400" />
                  Family Season Passes ({selectedAccount.passes.length})
                </h3>

                {/* Issue Pass Form */}
                <form
                  onSubmit={handleIssuePass}
                  className="bg-zinc-950/90 border border-zinc-800 rounded-xl p-4 space-y-3"
                >
                  <p className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                    Issue New Season Pass
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <input
                      type="text"
                      required
                      value={passName}
                      onChange={(e) => setPassName(e.target.value)}
                      placeholder="Pass Name"
                      className="sm:col-span-2 bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={passCredits}
                      onChange={(e) => setPassCredits(Math.max(1, Number(e.target.value) || 1))}
                      placeholder="Credits"
                      className="bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="text"
                      value={passPriceDollars}
                      onChange={(e) => setPassPriceDollars(e.target.value)}
                      placeholder="Price (120.00)"
                      className="bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-xs font-mono text-white"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <select
                        aria-label="Season pass season"
                        value={passSeasonId}
                        onChange={(e) => setPassSeasonId(e.target.value)}
                        className="bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value="">Current Season</option>
                        {initialDashboard.seasons.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="date"
                        value={passExpiresDate}
                        onChange={(e) => setPassExpiresDate(e.target.value)}
                        aria-label="Pass expiration date"
                        className="bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                      />
                      <label className="flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={postPassCharge}
                          onChange={(e) => setPostPassCharge(e.target.checked)}
                        />
                        Post charge to ledger
                      </label>
                    </div>
                    <button
                      type="submit"
                      disabled={isPending}
                      className="px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-zinc-950 font-black text-xs"
                    >
                      Issue Pass
                    </button>
                  </div>
                </form>

                {/* Existing Passes & Redemption Controls */}
                {selectedAccount.passes.map((pass) => (
                  <div
                    key={pass.id}
                    className="bg-zinc-950/90 border border-zinc-800 rounded-xl p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="font-bold text-sm text-white">{pass.passName}</p>
                          <span
                            className={`text-[11px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                              PASS_STATUS_STYLES[pass.evaluation.status]
                            }`}
                          >
                            {pass.evaluation.status}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          {pass.seasonLabel || "Season Pass"} ·{" "}
                          {pass.evaluation.remainingCredits} / {pass.evaluation.totalCredits}{" "}
                          credits remaining
                          {pass.expiresDate ? ` · Expires ${pass.expiresDate}` : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleToggleRevokePass(pass.id, !pass.revoked)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-300"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        {pass.revoked ? "Reinstate" : "Revoke"}
                      </button>
                    </div>

                    {pass.evaluation.status === "active" && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <select
                          aria-label="Production for pass redemption"
                          value={
                            redeemProdByPass[pass.id] ??
                            (initialDashboard.productions[0]
                              ? String(initialDashboard.productions[0].id)
                              : "")
                          }
                          onChange={(e) =>
                            setRedeemProdByPass((prev) => ({
                              ...prev,
                              [pass.id]: e.target.value,
                            }))
                          }
                          className="flex-1 min-w-[160px] bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                        >
                          {initialDashboard.productions.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.title}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={redeemPerfByPass[pass.id] ?? ""}
                          onChange={(e) =>
                            setRedeemPerfByPass((prev) => ({
                              ...prev,
                              [pass.id]: e.target.value,
                            }))
                          }
                          placeholder="Showtime (e.g. Fri 7pm)"
                          className="w-36 bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                        />
                        <input
                          type="number"
                          min={1}
                          max={pass.evaluation.remainingCredits}
                          value={redeemCreditsByPass[pass.id] ?? 1}
                          onChange={(e) =>
                            setRedeemCreditsByPass((prev) => ({
                              ...prev,
                              [pass.id]: Math.max(1, Number(e.target.value) || 1),
                            }))
                          }
                          className="w-16 bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1.5 text-xs text-white"
                        />
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleRedeemCredits(pass.id)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-black"
                        >
                          Redeem
                        </button>
                      </div>
                    )}

                    {pass.redemptions.length > 0 && (
                      <div className="space-y-1.5 pt-2 border-t border-zinc-800/80">
                        {pass.redemptions.map((red) => (
                          <div
                            key={red.id}
                            className="flex items-center justify-between text-xs text-zinc-300"
                          >
                            <span>
                              -{red.creditsUsed} credit{red.creditsUsed === 1 ? "" : "s"} ·{" "}
                              {red.productionTitle}
                              {red.performanceLabel ? ` (${red.performanceLabel})` : ""}
                            </span>
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleRestoreRedemption(pass.id, red.id)}
                              className="inline-flex items-center gap-1 text-zinc-400 hover:text-amber-300 font-semibold"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Restore
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
