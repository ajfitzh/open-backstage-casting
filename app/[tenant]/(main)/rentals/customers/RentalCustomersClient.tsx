"use client";

import { useRentalCustomersState } from "./useRentalCustomersState";
import RentalCustomersHeader from "./parts/RentalCustomersHeader";
import CustomersSummaryStrip from "./parts/CustomersSummaryStrip";
import CustomersFilterBar from "./parts/CustomersFilterBar";
import CustomerTable from "./parts/CustomerTable";
import BalanceDrawer from "./parts/BalanceDrawer";
import CustomerContractModal from "./parts/CustomerContractModal";
import type { RentalCustomerDto } from "@/app/lib/rental-crm-helpers";

interface Props {
  tenant: string;
  initialCustomers: RentalCustomerDto[];
}

export default function RentalCustomersClient({
  tenant,
  initialCustomers,
}: Props) {
  const {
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
    editingCustomer,
    form,
    setForm,
    formError,
    banner,
    setBanner,
    drawerCustomer,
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
  } = useRentalCustomersState({ tenant, initialCustomers });

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <RentalCustomersHeader
          tenant={tenant}
          banner={banner}
          onDismissBanner={() => setBanner(null)}
          onExportCsv={handleExportCsv}
          onAddRenter={openCreateModal}
        />

        <CustomersSummaryStrip summary={summary} />

        <CustomersFilterBar
          query={query}
          setQuery={setQuery}
          taxExemptOnly={taxExemptOnly}
          setTaxExemptOnly={setTaxExemptOnly}
          standingFilter={standingFilter}
          setStandingFilter={setStandingFilter}
          typeFilter={typeFilter}
          setTypeFilter={setTypeFilter}
          customers={customers}
        />

        <CustomerTable
          filtered={filtered}
          totalCustomersCount={customers.length}
          isPending={isPending}
          onOpenCreate={openCreateModal}
          onOpenDrawer={openDrawer}
          onOpenEdit={openEditModal}
          onDelete={handleDelete}
        />
      </div>

      <CustomerContractModal
        isOpen={modalOpen}
        isEditing={Boolean(editingCustomer)}
        editingCustomerName={editingCustomer?.name}
        form={form}
        setForm={setForm}
        formError={formError}
        isPending={isPending}
        onClose={closeModal}
        onSave={handleSave}
      />

      <BalanceDrawer
        customer={drawerCustomer}
        onClose={closeDrawer}
        onEdit={(customer) => {
          closeDrawer();
          openEditModal(customer);
        }}
      />
    </div>
  );
}
