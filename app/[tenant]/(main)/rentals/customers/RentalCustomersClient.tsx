"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import {
  AlertTriangle,
  Building2,
  Download,
  Edit3,
  FileCheck2,
  History,
  Mail,
  MapPin,
  Package,
  Phone,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import {
  createRentalCustomerAction,
  deleteRentalCustomerAction,
  updateRentalCustomerAction,
} from "@/app/actions/rentals";
import {
  computeRentalCrmSummary,
  exportRentalCustomersCsv,
  filterRentalCustomers,
  formatCentsUsd,
  getAccountStandingLabel,
  getCustomerTypeLabel,
  getDepositTierLabel,
  RENTAL_ACCOUNT_STANDINGS,
  RENTAL_CUSTOMER_TYPES,
  RENTAL_DEPOSIT_TIERS,
  type RentalAccountStanding,
  type RentalCustomerDto,
  type RentalCustomerType,
  type RentalDepositTier,
} from "@/app/lib/rental-crm-helpers";

interface Props {
  tenant: string;
  initialCustomers: RentalCustomerDto[];
}

interface FormState {
  name: string;
  customerType: RentalCustomerType;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  billingAddress: string;
  taxExempt: boolean;
  taxExemptCert: string;
  taxExemptExpires: string;
  depositTier: RentalDepositTier;
  doNotRent: boolean;
  standingReason: string;
  notes: string;
}

const EMPTY_FORM: FormState = {
  name: "",
  customerType: "community_theater",
  contactName: "",
  contactEmail: "",
  contactPhone: "",
  billingAddress: "",
  taxExempt: false,
  taxExemptCert: "",
  taxExemptExpires: "",
  depositTier: "standard",
  doNotRent: false,
  standingReason: "",
  notes: "",
};

const STANDING_BADGE_CLASS: Record<RentalAccountStanding, string> = {
  good_standing: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  deposit_held: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  balance_due: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  do_not_rent: "bg-rose-500/15 text-rose-300 border-rose-500/30",
};

const TYPE_BADGE_CLASS: Record<RentalCustomerType, string> = {
  school: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  university: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  church: "bg-teal-500/15 text-teal-300 border-teal-500/30",
  community_theater: "bg-amber-500/15 text-amber-200 border-amber-500/30",
  commercial: "bg-zinc-700/60 text-zinc-200 border-zinc-600",
  individual: "bg-zinc-800 text-zinc-300 border-zinc-700",
};

export default function RentalCustomersClient({
  tenant,
  initialCustomers,
}: Props) {
  const [customers, setCustomers] =
    useState<RentalCustomerDto[]>(initialCustomers);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<RentalCustomerType | "all">(
    "all"
  );
  const [standingFilter, setStandingFilter] = useState<
    RentalAccountStanding | "all"
  >("all");
  const [taxExemptOnly, setTaxExemptOnly] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] =
    useState<RentalCustomerDto | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [drawerCustomer, setDrawerCustomer] =
    useState<RentalCustomerDto | null>(null);
  const [isPending, startTransition] = useTransition();

  const summary = useMemo(
    () => computeRentalCrmSummary(customers),
    [customers]
  );

  const filtered = useMemo(
    () =>
      filterRentalCustomers(customers, {
        query,
        customerType: typeFilter,
        standing: standingFilter,
        taxExemptOnly,
      }),
    [customers, query, typeFilter, standingFilter, taxExemptOnly]
  );

  function openCreateModal() {
    setEditingCustomer(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(customer: RentalCustomerDto) {
    setEditingCustomer(customer);
    setForm({
      name: customer.name,
      customerType: customer.customerType,
      contactName: customer.contactName,
      contactEmail: customer.contactEmail,
      contactPhone: customer.contactPhone,
      billingAddress: customer.billingAddress,
      taxExempt: customer.taxExempt,
      taxExemptCert: customer.taxExemptCert,
      taxExemptExpires: customer.taxExemptExpires || "",
      depositTier: customer.depositTier,
      doNotRent: customer.doNotRent,
      standingReason: customer.standingReason,
      notes: customer.notes,
    });
    setFormError(null);
    setModalOpen(true);
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    startTransition(async () => {
      const payload = {
        tenant,
        name: form.name,
        customerType: form.customerType,
        contactName: form.contactName,
        contactEmail: form.contactEmail,
        contactPhone: form.contactPhone,
        billingAddress: form.billingAddress,
        taxExempt: form.taxExempt,
        taxExemptCert: form.taxExempt ? form.taxExemptCert : "",
        taxExemptExpires:
          form.taxExempt && form.taxExemptExpires.trim()
            ? form.taxExemptExpires.trim()
            : null,
        depositTier: form.depositTier,
        doNotRent: form.doNotRent,
        standingReason: form.standingReason,
        notes: form.notes,
      };

      const res = editingCustomer
        ? await updateRentalCustomerAction({
            ...payload,
            customerId: editingCustomer.id,
          })
        : await createRentalCustomerAction(payload);

      if (!res.success || !res.customer) {
        setFormError(res.error || "Could not save renter profile.");
        return;
      }

      const saved = res.customer;
      setCustomers((prev) =>
        editingCustomer
          ? prev.map((c) => (c.id === saved.id ? saved : c))
          : [saved, ...prev]
      );
      if (drawerCustomer?.id === saved.id) {
        setDrawerCustomer(saved);
      }
      setModalOpen(false);
      setBanner({
        type: "success",
        text: editingCustomer
          ? `Updated ${saved.name}.`
          : `Added ${saved.name} to your External Renter CRM.`,
      });
    });
  }

  function handleDelete(customer: RentalCustomerDto) {
    if (
      !window.confirm(
        `Delete "${customer.name}" from the External Renter CRM? This cannot be undone.`
      )
    ) {
      return;
    }
    setBanner(null);
    startTransition(async () => {
      const res = await deleteRentalCustomerAction({
        tenant,
        customerId: customer.id,
      });
      if (!res.success) {
        setBanner({
          type: "error",
          text: res.error || "Could not delete renter.",
        });
        return;
      }
      setCustomers((prev) => prev.filter((c) => c.id !== customer.id));
      if (drawerCustomer?.id === customer.id) {
        setDrawerCustomer(null);
      }
      setBanner({
        type: "success",
        text: `Removed ${customer.name}.`,
      });
    });
  }

  function handleExportCsv() {
    const csv = exportRentalCustomersCsv(filtered);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${tenant}-external-renters.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-amber-400">
              <Building2 className="h-4 w-4" />
              Outbound Rentals Business
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              External Renter &amp; Sister-Theater CRM
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              Manage local schools, churches, universities, and sister theaters
              with tax-exempt certificates, deposit tiers, and order standing.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/${tenant}/inventory/props`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm font-medium text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800"
            >
              <Package className="h-4 w-4 text-zinc-400" />
              Prop &amp; Tech Catalog
            </Link>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm font-medium text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800"
            >
              <Download className="h-4 w-4 text-zinc-400" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
            >
              <Plus className="h-4 w-4" />
              Add Renter
            </button>
          </div>
        </div>

        {/* Banner */}
        {banner && (
          <div
            className={`mt-4 flex items-center justify-between rounded-lg border px-4 py-3 text-sm ${
              banner.type === "error"
                ? "border-rose-500/40 bg-rose-500/10 text-rose-200"
                : "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
            }`}
          >
            <span>{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="ml-4 text-zinc-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Top Summary Strip */}
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-4">
            <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-zinc-400">
              <span>Total Renters</span>
              <Building2 className="h-4 w-4 text-zinc-500" />
            </div>
            <div className="mt-2 text-2xl font-bold text-white">
              {summary.totalRenters}
            </div>
            <div className="mt-1 text-xs text-zinc-400">
              {formatCentsUsd(summary.totalLifetimeBilledCents)} lifetime billed
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-4">
            <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-zinc-400">
              <span>Tax-Exempt Orgs</span>
              <FileCheck2 className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-emerald-300">
              {summary.taxExemptCount}
            </div>
            <div className="mt-1 text-xs text-zinc-400">
              Verified certificates on file
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-4">
            <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-zinc-400">
              <span>Active Deposits Held</span>
              <Wallet className="h-4 w-4 text-sky-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-sky-300">
              {formatCentsUsd(summary.activeDepositsHeldCents)}
            </div>
            <div className="mt-1 text-xs text-zinc-400">
              Across {summary.activeDepositCustomerCount} active account
              {summary.activeDepositCustomerCount === 1 ? "" : "s"}
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-4">
            <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-zinc-400">
              <span>Flagged Accounts</span>
              <ShieldAlert className="h-4 w-4 text-rose-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-rose-300">
              {summary.flaggedCount}
            </div>
            <div className="mt-1 text-xs text-zinc-400">
              Balance due or Do Not Rent
            </div>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="mt-6 space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search organization, contact, email, phone, tax ID, or notes..."
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 py-2 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setTaxExemptOnly((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  taxExemptOnly
                    ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-200"
                    : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                }`}
              >
                <FileCheck2 className="h-3.5 w-3.5" />
                Tax-Exempt Only
              </button>
              <select
                value={standingFilter}
                onChange={(e) =>
                  setStandingFilter(
                    e.target.value as RentalAccountStanding | "all"
                  )
                }
                className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 focus:border-amber-500 focus:outline-none"
              >
                <option value="all">All Standings</option>
                {RENTAL_ACCOUNT_STANDINGS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Type filter pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTypeFilter("all")}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                typeFilter === "all"
                  ? "bg-amber-500 text-zinc-950"
                  : "bg-zinc-950 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              All Types ({customers.length})
            </button>
            {RENTAL_CUSTOMER_TYPES.map((t) => {
              const countForType = customers.filter(
                (c) => c.customerType === t.value
              ).length;
              return (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setTypeFilter(t.value)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    typeFilter === t.value
                      ? "bg-amber-500 text-zinc-950"
                      : "bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {t.label} ({countForType})
                </button>
              );
            })}
          </div>
        </div>

        {/* Directory Table */}
        <div className="mt-6 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/60">
          {filtered.length === 0 ? (
            <div className="p-12 text-center">
              <Building2 className="mx-auto h-10 w-10 text-zinc-600" />
              <h3 className="mt-3 text-base font-semibold text-zinc-200">
                {customers.length === 0
                  ? "No external renters yet"
                  : "No renters match your filters"}
              </h3>
              <p className="mt-1 text-sm text-zinc-400">
                {customers.length === 0
                  ? "Add your first local school, church, or sister theater to track tax-exempt certificates and deposit history."
                  : "Try clearing your search query or switching filter pills."}
              </p>
              {customers.length === 0 && (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
                >
                  <Plus className="h-4 w-4" />
                  Add First Renter
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-zinc-800 text-left text-sm">
                <thead className="bg-zinc-900 text-xs uppercase tracking-wider text-zinc-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">
                      Organization &amp; Type
                    </th>
                    <th className="px-4 py-3 font-medium">Primary Contact</th>
                    <th className="px-4 py-3 font-medium">Tax-Exempt</th>
                    <th className="px-4 py-3 font-medium">
                      Orders &amp; Deposits
                    </th>
                    <th className="px-4 py-3 font-medium">Standing</th>
                    <th className="px-4 py-3 text-right font-medium">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/80">
                  {filtered.map((customer) => (
                    <tr
                      key={customer.id}
                      className="transition hover:bg-zinc-800/40"
                    >
                      <td className="px-4 py-3.5 align-top">
                        <div className="font-semibold text-white">
                          {customer.name}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                              TYPE_BADGE_CLASS[customer.customerType]
                            }`}
                          >
                            {getCustomerTypeLabel(customer.customerType)}
                          </span>
                          <span className="text-[11px] text-zinc-500">
                            {getDepositTierLabel(customer.depositTier)}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <div className="font-medium text-zinc-200">
                          {customer.contactName || "—"}
                        </div>
                        {customer.contactEmail && (
                          <div className="mt-0.5 flex items-center gap-1 text-xs text-zinc-400">
                            <Mail className="h-3 w-3 text-zinc-500" />
                            {customer.contactEmail}
                          </div>
                        )}
                        {customer.contactPhone && (
                          <div className="mt-0.5 flex items-center gap-1 text-xs text-zinc-400">
                            <Phone className="h-3 w-3 text-zinc-500" />
                            {customer.contactPhone}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        {customer.taxExempt ? (
                          <div>
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                              <FileCheck2 className="h-3 w-3" />
                              Tax-Exempt
                            </span>
                            <div className="mt-1 font-mono text-xs text-zinc-300">
                              {customer.taxExemptCert}
                            </div>
                            {customer.taxExemptExpires && (
                              <div className="text-[11px] text-zinc-500">
                                Exp. {customer.taxExemptExpires}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-zinc-500">
                            Standard Tax
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <div className="text-xs text-zinc-200">
                          <span className="font-semibold text-white">
                            {customer.activeOrderCount}
                          </span>{" "}
                          active ·{" "}
                          <span className="font-semibold text-white">
                            {customer.lifetimeOrderCount}
                          </span>{" "}
                          lifetime
                        </div>
                        <div className="mt-0.5 text-xs text-zinc-400">
                          Billed: {formatCentsUsd(customer.totalBilledCents)}
                        </div>
                        {customer.depositsHeldCents > 0 && (
                          <div className="mt-0.5 text-xs text-sky-300">
                            Held: {formatCentsUsd(customer.depositsHeldCents)}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                            STANDING_BADGE_CLASS[customer.standing]
                          }`}
                        >
                          {customer.standing === "good_standing" && (
                            <ShieldCheck className="h-3.5 w-3.5" />
                          )}
                          {(customer.standing === "balance_due" ||
                            customer.standing === "do_not_rent") && (
                            <AlertTriangle className="h-3.5 w-3.5" />
                          )}
                          {getAccountStandingLabel(customer.standing)}
                        </span>
                        {customer.standingReason && (
                          <div className="mt-1 max-w-[180px] truncate text-[11px] text-zinc-400">
                            {customer.standingReason}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-right align-top">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setDrawerCustomer(customer)}
                            title="View order & deposit history"
                            className="rounded-lg border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-300 hover:border-zinc-700 hover:text-white"
                          >
                            <History className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(customer)}
                            title="Edit renter"
                            className="rounded-lg border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-300 hover:border-zinc-700 hover:text-white"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(customer)}
                            disabled={isPending}
                            title="Delete renter"
                            className="rounded-lg border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-400 hover:border-rose-500/40 hover:text-rose-300 disabled:opacity-40"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Add / Edit Renter Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
              <h2 className="text-lg font-bold text-white">
                {editingCustomer
                  ? `Edit ${editingCustomer.name}`
                  : "Add External Renter / Sister Theater"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {formError && (
              <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
                {formError}
              </div>
            )}

            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-300">
                    Organization / Theater Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, name: e.target.value }))
                    }
                    placeholder="e.g. Lincoln High School Drama Dept."
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Customer Type
                  </label>
                  <select
                    value={form.customerType}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        customerType: e.target.value as RentalCustomerType,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                  >
                    {RENTAL_CUSTOMER_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Default Deposit Tier
                  </label>
                  <select
                    value={form.depositTier}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        depositTier: e.target.value as RentalDepositTier,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                  >
                    {RENTAL_DEPOSIT_TIERS.map((tier) => (
                      <option key={tier.value} value={tier.value}>
                        {tier.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Primary Contact Name
                  </label>
                  <input
                    type="text"
                    value={form.contactName}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, contactName: e.target.value }))
                    }
                    placeholder="Jane Doe"
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Contact Email
                  </label>
                  <input
                    type="email"
                    value={form.contactEmail}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, contactEmail: e.target.value }))
                    }
                    placeholder="drama@school.edu"
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Contact Phone
                  </label>
                  <input
                    type="text"
                    value={form.contactPhone}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, contactPhone: e.target.value }))
                    }
                    placeholder="(555) 234-5678"
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Billing Address
                  </label>
                  <input
                    type="text"
                    value={form.billingAddress}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, billingAddress: e.target.value }))
                    }
                    placeholder="123 Main St, Springfield, IL 62701"
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Tax Exempt Section */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4">
                <label className="flex items-center gap-2 text-sm font-medium text-zinc-200">
                  <input
                    type="checkbox"
                    checked={form.taxExempt}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, taxExempt: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-zinc-600 bg-zinc-900 accent-emerald-500"
                  />
                  Tax-Exempt Organization (501(c)(3) / Public School / Church)
                </label>

                {form.taxExempt && (
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300">
                        Tax-Exempt Certificate / EIN *
                      </label>
                      <input
                        type="text"
                        required
                        value={form.taxExemptCert}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            taxExemptCert: e.target.value,
                          }))
                        }
                        placeholder="EX-99-1234567"
                        className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-sm text-white focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-300">
                        Certificate Expiration (optional)
                      </label>
                      <input
                        type="date"
                        value={form.taxExemptExpires}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            taxExemptExpires: e.target.value,
                          }))
                        }
                        className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Account Hold / Do Not Rent */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4">
                <label className="flex items-center gap-2 text-sm font-medium text-rose-200">
                  <input
                    type="checkbox"
                    checked={form.doNotRent}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, doNotRent: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-zinc-600 bg-zinc-900 accent-rose-500"
                  />
                  Flag Account as &ldquo;Do Not Rent&rdquo;
                </label>
                {form.doNotRent && (
                  <div className="mt-3">
                    <label className="block text-xs font-medium text-zinc-300">
                      Reason / Hold Note
                    </label>
                    <input
                      type="text"
                      value={form.standingReason}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          standingReason: e.target.value,
                        }))
                      }
                      placeholder="e.g. Unpaid damage invoice from Fall 2025 rental"
                      className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white focus:border-rose-500 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300">
                  Internal Notes
                </label>
                <textarea
                  rows={3}
                  value={form.notes}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, notes: e.target.value }))
                  }
                  placeholder="Loading dock hours, reciprocal sister-theater terms, preferred pickup contact..."
                  className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-zinc-800 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-300 hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
                >
                  {isPending
                    ? "Saving..."
                    : editingCustomer
                      ? "Save Changes"
                      : "Create Renter"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Order & Deposit History Slide-Over Drawer */}
      {drawerCustomer && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/70">
          <div className="flex h-full w-full max-w-lg flex-col border-l border-zinc-800 bg-zinc-900 shadow-2xl">
            <div className="flex items-start justify-between border-b border-zinc-800 p-5">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold text-white">
                    {drawerCustomer.name}
                  </h2>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                      STANDING_BADGE_CLASS[drawerCustomer.standing]
                    }`}
                  >
                    {getAccountStandingLabel(drawerCustomer.standing)}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-zinc-400">
                  {getCustomerTypeLabel(drawerCustomer.customerType)} ·{" "}
                  {getDepositTierLabel(drawerCustomer.depositTier)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerCustomer(null)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {/* Contact & Billing */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4 text-xs">
                <div className="font-semibold uppercase tracking-wider text-zinc-400">
                  Contact &amp; Billing
                </div>
                <div className="mt-2 space-y-1.5 text-zinc-300">
                  <div>
                    <span className="text-zinc-500">Contact:</span>{" "}
                    {drawerCustomer.contactName || "—"}
                  </div>
                  {drawerCustomer.contactEmail && (
                    <div className="flex items-center gap-1.5">
                      <Mail className="h-3.5 w-3.5 text-zinc-500" />
                      {drawerCustomer.contactEmail}
                    </div>
                  )}
                  {drawerCustomer.contactPhone && (
                    <div className="flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5 text-zinc-500" />
                      {drawerCustomer.contactPhone}
                    </div>
                  )}
                  {drawerCustomer.billingAddress && (
                    <div className="flex items-start gap-1.5">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500" />
                      <span>{drawerCustomer.billingAddress}</span>
                    </div>
                  )}
                  {drawerCustomer.taxExempt && (
                    <div className="pt-1 text-emerald-300">
                      Tax-Exempt Cert:{" "}
                      <span className="font-mono">
                        {drawerCustomer.taxExemptCert}
                      </span>
                      {drawerCustomer.taxExemptExpires
                        ? ` (expires ${drawerCustomer.taxExemptExpires})`
                        : ""}
                    </div>
                  )}
                  {drawerCustomer.notes && (
                    <div className="mt-2 border-t border-zinc-800 pt-2 text-zinc-400">
                      {drawerCustomer.notes}
                    </div>
                  )}
                </div>
              </div>

              {/* Deposit Standing Breakdown */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
                  <div className="text-[11px] uppercase text-zinc-500">
                    Held
                  </div>
                  <div className="mt-1 text-sm font-bold text-sky-300">
                    {formatCentsUsd(drawerCustomer.depositsHeldCents)}
                  </div>
                </div>
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
                  <div className="text-[11px] uppercase text-zinc-500">
                    Returned
                  </div>
                  <div className="mt-1 text-sm font-bold text-emerald-300">
                    {formatCentsUsd(drawerCustomer.depositsReturnedCents)}
                  </div>
                </div>
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
                  <div className="text-[11px] uppercase text-zinc-500">
                    Forfeited
                  </div>
                  <div className="mt-1 text-sm font-bold text-rose-300">
                    {formatCentsUsd(drawerCustomer.depositsForfeitedCents)}
                  </div>
                </div>
              </div>

              {/* Recent Orders */}
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Rental Order History ({drawerCustomer.lifetimeOrderCount})
                  </h3>
                  <span className="text-xs text-zinc-400">
                    Total Billed:{" "}
                    <strong className="text-white">
                      {formatCentsUsd(drawerCustomer.totalBilledCents)}
                    </strong>
                  </span>
                </div>

                {drawerCustomer.recentOrders.length === 0 ? (
                  <div className="mt-3 rounded-xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
                    No rental orders recorded for this organization yet.
                  </div>
                ) : (
                  <div className="mt-3 space-y-2">
                    {drawerCustomer.recentOrders.map((order) => (
                      <div
                        key={order.id}
                        className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-semibold text-white">
                            {order.orderNumber}
                          </span>
                          <span className="rounded bg-zinc-800 px-2 py-0.5 text-[11px] capitalize text-zinc-300">
                            {order.status.replace("_", " ")}
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-zinc-400">
                          <span>
                            {order.pickupOn || "TBD"} → {order.dueOn || "TBD"}
                          </span>
                          <span className="font-semibold text-zinc-200">
                            {formatCentsUsd(order.totalCents)}
                          </span>
                        </div>
                        {order.depositCents > 0 && (
                          <div className="mt-1 text-[11px] text-zinc-500">
                            Deposit: {formatCentsUsd(order.depositCents)} (
                            {order.depositStatus})
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-zinc-800 p-4">
              <button
                type="button"
                onClick={() => {
                  const target = drawerCustomer;
                  setDrawerCustomer(null);
                  openEditModal(target);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Profile
              </button>
              <button
                type="button"
                onClick={() => setDrawerCustomer(null)}
                className="rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
