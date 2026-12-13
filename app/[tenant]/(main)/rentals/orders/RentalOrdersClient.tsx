"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import {
  Building2,
  Calendar,
  ClipboardList,
  DollarSign,
  Download,
  FileText,
  Package,
  Plus,
  Settings2,
  Truck,
  X,
} from "lucide-react";
import { updateRentalOrderStatusAction } from "@/app/actions/rentals";
import { formatCentsUsd } from "@/app/lib/rental-crm-helpers";
import {
  computeRentalOrdersSummary,
  exportRentalOrdersCsv,
  extractActiveBookingSpans,
  type RentalItemRateDto,
  type RentalOrderDto,
  type RentalOrderStatus,
} from "@/app/lib/rental-order-helpers";
import {
  exportRentalSettlementCsv,
  type RentalOrderBillingMeta,
} from "@/app/lib/rental-billing-helpers";
import {
  RentalInvoiceDrawer,
  RentalReturnInspectionModal,
} from "./RentalBillingModals";
import { downloadCsvFile, type RentalOrdersClientProps } from "./components/types";
import { RentalOrdersTable } from "./components/RentalOrdersTable";
import { AvailabilityCalendarTab } from "./components/AvailabilityCalendarTab";
import { RentalOrderBuilderModal } from "./components/RentalOrderBuilderModal";
import { CategoryRateModal } from "./components/CategoryRateModal";

export default function RentalOrdersClient({
  tenant,
  orgName,
  initialOrders,
  customers,
  propsInventory,
  initialRates,
}: RentalOrdersClientProps) {
  const [orders, setOrders] = useState<RentalOrderDto[]>(initialOrders);
  const [rates, setRates] = useState<RentalItemRateDto[]>(initialRates);
  const [activeTab, setActiveTab] = useState<"orders" | "calendar">("orders");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<RentalOrderStatus | "all">(
    "all"
  );
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [invoiceOrder, setInvoiceOrder] = useState<RentalOrderDto | null>(null);
  const [inspectOrder, setInspectOrder] = useState<RentalOrderDto | null>(null);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [rateModalOpen, setRateModalOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const rentableProps = useMemo(
    () => propsInventory.filter((p) => p.rentalEligible),
    [propsInventory]
  );

  const propById = useMemo(
    () => new Map(propsInventory.map((p) => [p.id, p])),
    [propsInventory]
  );

  const activeSpans = useMemo(
    () => extractActiveBookingSpans(orders),
    [orders]
  );

  const summary = useMemo(() => computeRentalOrdersSummary(orders), [orders]);

  const filteredOrders = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== "all" && o.status !== statusFilter) return false;
      if (q) {
        const hay = [
          o.orderNumber,
          o.customerName,
          o.notes,
          ...o.items.map((i) => `${i.propName} ${i.propSku}`),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, query, statusFilter]);

  function handleStatusChange(orderId: number, nextStatus: RentalOrderStatus) {
    setBanner(null);
    startTransition(async () => {
      const res = await updateRentalOrderStatusAction({
        tenant,
        orderId,
        status: nextStatus,
      });
      if (!res.success || !res.order) {
        setBanner({
          type: "error",
          text: res.error || "Failed to update order status.",
        });
        return;
      }
      setOrders((prev) =>
        prev.map((o) => (o.id === res.order!.id ? res.order! : o))
      );
      setBanner({
        type: "success",
        text: `Updated ${res.order.orderNumber} to ${nextStatus.replace("_", " ")}.`,
      });
    });
  }

  function handleExportCsv() {
    downloadCsvFile(
      exportRentalOrdersCsv(filteredOrders),
      `${tenant}-rental-orders.csv`
    );
  }

  function handleExportSettlementCsv() {
    const metaByOrder: Record<string, RentalOrderBillingMeta> = {};
    for (const o of filteredOrders) {
      if (o.billingMeta) metaByOrder[String(o.id)] = o.billingMeta;
    }
    downloadCsvFile(
      exportRentalSettlementCsv(filteredOrders, metaByOrder),
      `${tenant}-rental-settlement-ledger.csv`
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-amber-400">
              <ClipboardList className="h-4 w-4" />
              Outbound Rentals Business
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Rental Orders &amp; Availability Calendar
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              Date-range prop &amp; tech bookings with automatic double-booking
              prevention, daily/weekly rate tiering, and tax-exempt pricing.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/${tenant}/inventory/props`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm font-medium text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800"
            >
              <Package className="h-4 w-4 text-zinc-400" />
              Catalog
            </Link>
            <Link
              href={`/${tenant}/rentals/customers`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm font-medium text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800"
            >
              <Building2 className="h-4 w-4 text-zinc-400" />
              Renter CRM
            </Link>
            <button
              type="button"
              onClick={() => setRateModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm font-medium text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800"
            >
              <Settings2 className="h-4 w-4 text-zinc-400" />
              Rates
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm font-medium text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800"
            >
              <Download className="h-4 w-4 text-zinc-400" />
              Orders CSV
            </button>
            <button
              type="button"
              onClick={handleExportSettlementCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm font-medium text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800"
            >
              <FileText className="h-4 w-4 text-zinc-400" />
              Ledger CSV
            </button>
            <button
              type="button"
              onClick={() => setBuilderOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
            >
              <Plus className="h-4 w-4" />
              New Rental Order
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
              <span>Active Orders</span>
              <ClipboardList className="h-4 w-4 text-sky-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-white">
              {summary.activeOrders}
            </div>
            <div className="mt-1 text-xs text-zinc-400">
              Reserved or checked out
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-4">
            <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-zinc-400">
              <span>Upcoming Pickups</span>
              <Calendar className="h-4 w-4 text-amber-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-amber-300">
              {summary.upcomingPickups}
            </div>
            <div className="mt-1 text-xs text-zinc-400">
              Scheduled from today onward
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-4">
            <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-zinc-400">
              <span>Items Out</span>
              <Truck className="h-4 w-4 text-indigo-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-indigo-300">
              {summary.itemsOut}
            </div>
            <div className="mt-1 text-xs text-zinc-400">
              Units currently checked out
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-4">
            <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-zinc-400">
              <span>Projected Revenue</span>
              <DollarSign className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-emerald-300">
              {formatCentsUsd(summary.projectedRevenueCents)}
            </div>
            <div className="mt-1 text-xs text-zinc-400">
              Across non-cancelled orders
            </div>
          </div>
        </div>

        {/* View Tabs */}
        <div className="mt-6 flex items-center gap-2 border-b border-zinc-800">
          <button
            type="button"
            onClick={() => setActiveTab("orders")}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
              activeTab === "orders"
                ? "border-amber-500 text-amber-400"
                : "border-transparent text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <ClipboardList className="h-4 w-4" />
            Orders &amp; Builder ({orders.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("calendar")}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
              activeTab === "calendar"
                ? "border-amber-500 text-amber-400"
                : "border-transparent text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Calendar className="h-4 w-4" />
            Availability Calendar
          </button>
        </div>

        {activeTab === "orders" && (
          <RentalOrdersTable
            totalOrdersCount={orders.length}
            filteredOrders={filteredOrders}
            query={query}
            onQueryChange={setQuery}
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            isPending={isPending}
            onStatusChange={handleStatusChange}
            onOpenInvoice={setInvoiceOrder}
            onOpenInspect={setInspectOrder}
            onOpenNewOrder={() => setBuilderOpen(true)}
          />
        )}

        {activeTab === "calendar" && (
          <AvailabilityCalendarTab
            rentableProps={rentableProps}
            orders={orders}
          />
        )}
      </div>

      {builderOpen && (
        <RentalOrderBuilderModal
          tenant={tenant}
          customers={customers}
          rentableProps={rentableProps}
          propById={propById}
          rates={rates}
          activeSpans={activeSpans}
          onClose={() => setBuilderOpen(false)}
          onCreated={(createdOrder) => {
            setOrders((prev) => [createdOrder, ...prev]);
            setBuilderOpen(false);
            setBanner({
              type: "success",
              text: `Created rental order ${createdOrder.orderNumber} for ${createdOrder.customerName}.`,
            });
          }}
        />
      )}

      {rateModalOpen && (
        <CategoryRateModal
          tenant={tenant}
          rates={rates}
          onClose={() => setRateModalOpen(false)}
          onRateSaved={(savedRate, category) => {
            setRates((prev) => {
              const idx = prev.findIndex((r) => r.id === savedRate.id);
              if (idx >= 0) {
                const copy = [...prev];
                copy[idx] = savedRate;
                return copy;
              }
              return [savedRate, ...prev];
            });
            setRateModalOpen(false);
            setBanner({
              type: "success",
              text: `Saved category rate for ${category}.`,
            });
          }}
        />
      )}

      {invoiceOrder && (
        <RentalInvoiceDrawer
          tenant={tenant}
          orgName={orgName}
          order={invoiceOrder}
          onClose={() => setInvoiceOrder(null)}
          onOrderUpdated={(updated) => {
            setOrders((prev) =>
              prev.map((o) => (o.id === updated.id ? updated : o))
            );
            setInvoiceOrder(updated);
          }}
          onNotify={(b) => setBanner(b)}
        />
      )}

      {inspectOrder && (
        <RentalReturnInspectionModal
          tenant={tenant}
          order={inspectOrder}
          onClose={() => setInspectOrder(null)}
          onCompleted={(updated, summaryText) => {
            setOrders((prev) =>
              prev.map((o) => (o.id === updated.id ? updated : o))
            );
            setInspectOrder(null);
            setBanner({ type: "success", text: summaryText });
          }}
        />
      )}
    </div>
  );
}
