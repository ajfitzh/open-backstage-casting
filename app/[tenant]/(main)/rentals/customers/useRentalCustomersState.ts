"use client";

import { useMemo, useState, useTransition } from "react";
import {
  createRentalCustomerAction,
  deleteRentalCustomerAction,
  updateRentalCustomerAction,
} from "@/app/actions/rentals";
import {
  computeRentalCrmSummary,
  exportRentalCustomersCsv,
  filterRentalCustomers,
  type RentalAccountStanding,
  type RentalCustomerDto,
  type RentalCustomerType,
  type RentalDepositTier,
} from "@/app/lib/rental-crm-helpers";

export interface FormState {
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

export const EMPTY_FORM: FormState = {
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

export const STANDING_BADGE_CLASS: Record<RentalAccountStanding, string> = {
  good_standing: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  deposit_held: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  balance_due: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  do_not_rent: "bg-rose-500/15 text-rose-300 border-rose-500/30",
};

export const TYPE_BADGE_CLASS: Record<RentalCustomerType, string> = {
  school: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  university: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  church: "bg-teal-500/15 text-teal-300 border-teal-500/30",
  community_theater: "bg-amber-500/15 text-amber-200 border-amber-500/30",
  commercial: "bg-zinc-700/60 text-zinc-200 border-zinc-600",
  individual: "bg-zinc-800 text-zinc-300 border-zinc-700",
};

export interface UseRentalCustomersStateParams {
  tenant: string;
  initialCustomers: RentalCustomerDto[];
}

export function useRentalCustomersState({
  tenant,
  initialCustomers,
}: UseRentalCustomersStateParams) {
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

  function closeModal() {
    setModalOpen(false);
    setFormError(null);
  }

  function openDrawer(customer: RentalCustomerDto) {
    setDrawerCustomer(customer);
  }

  function closeDrawer() {
    setDrawerCustomer(null);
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

  return {
    customers,
    query,
    setQuery,
    typeFilter,
    setTypeFilter,
    standingFilter,
    setStandingFilter,
    taxExemptOnly,
    setTaxExemptOnly,
    modalOpen,
    setModalOpen,
    editingCustomer,
    form,
    setForm,
    formError,
    banner,
    setBanner,
    drawerCustomer,
    setDrawerCustomer,
    isPending,
    summary,
    filtered,
    openCreateModal,
    openEditModal,
    closeModal,
    openDrawer,
    closeDrawer,
    handleSave,
    handleDelete,
    handleExportCsv,
  };
}
