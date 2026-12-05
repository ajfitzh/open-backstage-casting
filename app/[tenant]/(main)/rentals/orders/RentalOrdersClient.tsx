"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  DollarSign,
  Download,
  FileText,
  Package,
  Plus,
  Search,
  Settings2,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import {
  createRentalOrderAction,
  saveRentalItemRateAction,
  updateRentalOrderStatusAction,
} from "@/app/actions/rentals";
import {
  PROP_CATEGORY_META,
  PROP_INVENTORY_CATEGORIES,
  type PropInventoryItemDto,
} from "@/app/lib/prop-inventory-helpers";
import {
  formatCentsUsd,
  getDepositTierLabel,
  type RentalCustomerDto,
} from "@/app/lib/rental-crm-helpers";
import {
  addDaysIso,
  buildAvailabilityCalendarRange,
  calculateOrderPricing,
  checkItemAvailability,
  computeRentalOrdersSummary,
  exportRentalOrdersCsv,
  extractActiveBookingSpans,
  RENTAL_ORDER_STATUSES,
  type RentalItemRateDto,
  type RentalOrderDto,
  type RentalOrderStatus,
  type RentalRateBasis,
} from "@/app/lib/rental-order-helpers";
import {
  computeOrderBalanceDueCents,
  exportRentalSettlementCsv,
  type RentalOrderBillingMeta,
} from "@/app/lib/rental-billing-helpers";
import {
  RentalInvoiceDrawer,
  RentalReturnInspectionModal,
} from "./RentalBillingModals";

interface Props {
  tenant: string;
  orgName: string;
  initialOrders: RentalOrderDto[];
  customers: RentalCustomerDto[];
  propsInventory: PropInventoryItemDto[];
  initialRates: RentalItemRateDto[];
}

interface DraftLine {
  propId: number;
  quantity: number;
  rateBasis?: RentalRateBasis;
  unitRateOverrideDollars: string;
}

const STATUS_BADGE_CLASS: Record<RentalOrderStatus, string> = {
  draft: "bg-zinc-800 text-zinc-300 border-zinc-700",
  reserved: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  checked_out: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  returned: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  closed: "bg-emerald-900/30 text-emerald-400 border-emerald-700/40",
  cancelled: "bg-rose-500/15 text-rose-300 border-rose-500/30",
};

function todayIsoUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function RentalOrdersClient({
  tenant,
  orgName,
  initialOrders,
  customers,
  propsInventory,
  initialRates,
}: Props) {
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
  const [isPending, startTransition] = useTransition();

  // Order Builder Modal state
  const [builderOpen, setBuilderOpen] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(
    customers[0] ? String(customers[0].id) : ""
  );
  const [orderStatus, setOrderStatus] = useState<"draft" | "reserved">(
    "reserved"
  );
  const [pickupOn, setPickupOn] = useState(todayIsoUtc());
  const [dueOn, setDueOn] = useState(addDaysIso(todayIsoUtc(), 6));
  const [discountDollars, setDiscountDollars] = useState("0");
  const [orderNotes, setOrderNotes] = useState("");
  const [draftLines, setDraftLines] = useState<DraftLine[]>([]);
  const [itemSearch, setItemSearch] = useState("");
  const [builderError, setBuilderError] = useState<string | null>(null);

  // Category Rate Modal state
  const [rateModalOpen, setRateModalOpen] = useState(false);
  const [rateCategory, setRateCategory] = useState<string>("prop");
  const [rateDailyDollars, setRateDailyDollars] = useState("15");
  const [rateWeeklyDollars, setRateWeeklyDollars] = useState("50");
  const [rateDepositDollars, setRateDepositDollars] = useState("25");
  const [rateBufferDays, setRateBufferDays] = useState("1");
  const [rateError, setRateError] = useState<string | null>(null);

  // Calendar tab state
  const [calendarStart, setCalendarStart] = useState(todayIsoUtc());
  const [calendarDays, setCalendarDays] = useState<14 | 30>(14);
  const [onlyBookedItems, setOnlyBookedItems] = useState(false);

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

  const selectedCustomer = useMemo(
    () => customers.find((c) => String(c.id) === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const draftAvailabilityByProp = useMemo(() => {
    const map = new Map<number, ReturnType<typeof checkItemAvailability>>();
    const requestedMap = new Map<number, number>();
    for (const l of draftLines) {
      requestedMap.set(l.propId, (requestedMap.get(l.propId) || 0) + l.quantity);
    }
    for (const prop of rentableProps) {
      const req = requestedMap.get(prop.id) || 0;
      map.set(
        prop.id,
        checkItemAvailability({
          propId: prop.id,
          totalQty: prop.quantityTotal,
          requestedQty: req > 0 ? req : 1,
          startOn: pickupOn,
          endOn: dueOn >= pickupOn ? dueOn : pickupOn,
          existingBookings: activeSpans,
        })
      );
    }
    return map;
  }, [rentableProps, draftLines, pickupOn, dueOn, activeSpans]);

  const hasAnyDraftConflict = useMemo(() => {
    const requestedMap = new Map<number, number>();
    for (const l of draftLines) {
      requestedMap.set(l.propId, (requestedMap.get(l.propId) || 0) + l.quantity);
    }
    for (const [propId, qty] of requestedMap.entries()) {
      const avail = draftAvailabilityByProp.get(propId);
      if (avail && qty > avail.availableQty) return true;
    }
    return false;
  }, [draftLines, draftAvailabilityByProp]);

  const livePricing = useMemo(() => {
    const discountCents = Math.max(
      0,
      Math.round((Number.parseFloat(discountDollars) || 0) * 100)
    );
    return calculateOrderPricing({
      items: draftLines
        .map((line) => {
          const prop = propById.get(line.propId);
          if (!prop) return null;
          const overrideParsed = Number.parseFloat(
            line.unitRateOverrideDollars
          );
          const unitRateOverrideCents =
            line.unitRateOverrideDollars.trim() !== "" &&
            Number.isFinite(overrideParsed) &&
            overrideParsed >= 0
              ? Math.round(overrideParsed * 100)
              : null;
          return {
            propId: line.propId,
            propCategory: prop.category,
            replacementValueCents: prop.replacementValueCents,
            quantity: line.quantity,
            preferredBasis: line.rateBasis,
            unitRateOverrideCents,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null),
      pickupOn,
      dueOn: dueOn >= pickupOn ? dueOn : pickupOn,
      taxExempt: Boolean(selectedCustomer?.taxExempt),
      taxRateBps: 825,
      discountCents,
      depositTier: selectedCustomer?.depositTier || "standard",
      rates,
    });
  }, [draftLines, propById, pickupOn, dueOn, selectedCustomer, discountDollars, rates]);

  const calendarData = useMemo(() => {
    const built = buildAvailabilityCalendarRange({
      startDateIso: calendarStart,
      dayCount: calendarDays,
      props: rentableProps,
      orders,
    });
    if (!onlyBookedItems) return built;
    return {
      dates: built.dates,
      rows: built.rows.filter((r) => r.hasAnyBookingInRange),
    };
  }, [calendarStart, calendarDays, rentableProps, orders, onlyBookedItems]);

  const pickerProps = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return rentableProps.filter((p) => {
      if (!q) return true;
      return `${p.name} ${p.sku} ${p.category}`.toLowerCase().includes(q);
    });
  }, [rentableProps, itemSearch]);

  function openNewOrderModal() {
    setBuilderError(null);
    setDraftLines([]);
    setDiscountDollars("0");
    setOrderNotes("");
    setOrderStatus("reserved");
    if (!selectedCustomerId && customers[0]) {
      setSelectedCustomerId(String(customers[0].id));
    }
    setBuilderOpen(true);
  }

  function addPropToDraft(propId: number) {
    setDraftLines((prev) => {
      const existing = prev.find((l) => l.propId === propId);
      if (existing) {
        return prev.map((l) =>
          l.propId === propId ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      return [
        ...prev,
        { propId, quantity: 1, unitRateOverrideDollars: "" },
      ];
    });
  }

  function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault();
    setBuilderError(null);

    if (!selectedCustomer) {
      setBuilderError("Please select an external renter.");
      return;
    }
    if (selectedCustomer.doNotRent) {
      setBuilderError(
        `Cannot book: ${selectedCustomer.name} is flagged as "Do Not Rent".`
      );
      return;
    }
    if (draftLines.length === 0) {
      setBuilderError("Add at least one prop or tech item to this order.");
      return;
    }
    if (hasAnyDraftConflict) {
      setBuilderError(
        "Resolve double-booking conflicts before creating this order."
      );
      return;
    }

    const discountCents = Math.max(
      0,
      Math.round((Number.parseFloat(discountDollars) || 0) * 100)
    );

    startTransition(async () => {
      const res = await createRentalOrderAction({
        tenant,
        customerId: selectedCustomer.id,
        status: orderStatus,
        pickupOn,
        dueOn,
        discountCents,
        taxRateBps: 825,
        notes: orderNotes,
        items: draftLines.map((l) => {
          const parsed = Number.parseFloat(l.unitRateOverrideDollars);
          return {
            propId: l.propId,
            quantity: l.quantity,
            rateBasis: l.rateBasis,
            unitRateOverrideCents:
              l.unitRateOverrideDollars.trim() !== "" &&
              Number.isFinite(parsed) &&
              parsed >= 0
                ? Math.round(parsed * 100)
                : null,
          };
        }),
      });

      if (!res.success || !res.order) {
        setBuilderError(res.error || "Could not create rental order.");
        return;
      }

      setOrders((prev) => [res.order!, ...prev]);
      setBuilderOpen(false);
      setBanner({
        type: "success",
        text: `Created rental order ${res.order.orderNumber} for ${res.order.customerName}.`,
      });
    });
  }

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

  function handleSaveRate(e: React.FormEvent) {
    e.preventDefault();
    setRateError(null);
    const dailyCents = rateDailyDollars.trim()
      ? Math.round(Number.parseFloat(rateDailyDollars) * 100)
      : null;
    const weeklyCents = rateWeeklyDollars.trim()
      ? Math.round(Number.parseFloat(rateWeeklyDollars) * 100)
      : null;
    const depositCents = Math.max(
      0,
      Math.round((Number.parseFloat(rateDepositDollars) || 0) * 100)
    );
    const bufferDays = Math.max(0, Number.parseInt(rateBufferDays, 10) || 0);

    const existing = rates.find(
      (r) => r.itemType === "prop" && r.category === rateCategory
    );

    startTransition(async () => {
      const res = await saveRentalItemRateAction({
        tenant,
        rateId: existing?.id,
        itemType: "prop",
        category: rateCategory,
        dailyCents,
        weeklyCents,
        flatCents: null,
        depositCents,
        bufferDays,
        active: true,
      });
      if (!res.success || !res.rate) {
        setRateError(res.error || "Failed to save rate.");
        return;
      }
      setRates((prev) => {
        const idx = prev.findIndex((r) => r.id === res.rate!.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = res.rate!;
          return copy;
        }
        return [res.rate!, ...prev];
      });
      setRateModalOpen(false);
      setBanner({
        type: "success",
        text: `Saved category rate for ${rateCategory}.`,
      });
    });
  }

  function handleExportCsv() {
    const csv = exportRentalOrdersCsv(filteredOrders);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${tenant}-rental-orders.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function handleExportSettlementCsv() {
    const metaByOrder: Record<string, RentalOrderBillingMeta> = {};
    for (const o of filteredOrders) {
      if (o.billingMeta) metaByOrder[String(o.id)] = o.billingMeta;
    }
    const csv = exportRentalSettlementCsv(filteredOrders, metaByOrder);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${tenant}-rental-settlement-ledger.csv`;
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
              onClick={openNewOrderModal}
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

        {/* TAB 1: ORDERS LIST */}
        {activeTab === "orders" && (
          <div className="mt-5 space-y-4">
            <div className="flex flex-col gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 md:flex-row md:items-center md:justify-between">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search order #, customer, prop name, or SKU..."
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 py-2 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setStatusFilter("all")}
                  className={`rounded-full px-3 py-1 text-xs font-medium ${
                    statusFilter === "all"
                      ? "bg-amber-500 text-zinc-950"
                      : "bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  All ({orders.length})
                </button>
                {RENTAL_ORDER_STATUSES.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    onClick={() => setStatusFilter(s.value)}
                    className={`rounded-full px-3 py-1 text-xs font-medium ${
                      statusFilter === s.value
                        ? "bg-amber-500 text-zinc-950"
                        : "bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/60">
              {filteredOrders.length === 0 ? (
                <div className="p-12 text-center">
                  <ClipboardList className="mx-auto h-10 w-10 text-zinc-600" />
                  <h3 className="mt-3 text-base font-semibold text-zinc-200">
                    {orders.length === 0
                      ? "No rental orders yet"
                      : "No orders match your filters"}
                  </h3>
                  <p className="mt-1 text-sm text-zinc-400">
                    {orders.length === 0
                      ? "Create your first outbound rental order to reserve props and prevent double-bookings."
                      : "Try clearing your search or selecting All statuses."}
                  </p>
                  {orders.length === 0 && (
                    <button
                      type="button"
                      onClick={openNewOrderModal}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
                    >
                      <Plus className="h-4 w-4" />
                      New Rental Order
                    </button>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-zinc-800 text-left text-sm">
                    <thead className="bg-zinc-900 text-xs uppercase tracking-wider text-zinc-400">
                      <tr>
                        <th className="px-4 py-3 font-medium">Order</th>
                        <th className="px-4 py-3 font-medium">Renter</th>
                        <th className="px-4 py-3 font-medium">Dates</th>
                        <th className="px-4 py-3 font-medium">Items</th>
                        <th className="px-4 py-3 font-medium">Totals</th>
                        <th className="px-4 py-3 text-right font-medium">
                          Status
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/80">
                      {filteredOrders.map((order) => (
                        <tr key={order.id} className="hover:bg-zinc-800/40">
                          <td className="px-4 py-3.5 align-top">
                            <div className="font-mono font-semibold text-white">
                              {order.orderNumber}
                            </div>
                            <div className="mt-0.5 text-[11px] text-zinc-500">
                              {order.createdAt.slice(0, 10)}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 align-top">
                            <div className="font-medium text-zinc-100">
                              {order.customerName}
                            </div>
                            <div className="mt-1 flex items-center gap-1.5 text-[11px]">
                              {order.customerTaxExempt && (
                                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
                                  Tax-Exempt
                                </span>
                              )}
                              <span className="text-zinc-500">
                                {getDepositTierLabel(order.customerDepositTier)}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 align-top text-xs text-zinc-300">
                            <div>Pickup: {order.pickupOn || "TBD"}</div>
                            <div>Return: {order.dueOn || "TBD"}</div>
                            {order.returnedOn && (
                              <div className="text-emerald-400">
                                Returned: {order.returnedOn}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 align-top text-xs text-zinc-300">
                            {order.items.slice(0, 3).map((item) => (
                              <div key={item.id}>
                                <span className="font-medium text-white">
                                  {item.propName}
                                </span>{" "}
                                ×{item.quantity}{" "}
                                <span className="text-zinc-500">
                                  ({item.rateBasis})
                                </span>
                              </div>
                            ))}
                            {order.items.length > 3 && (
                              <div className="text-zinc-500">
                                +{order.items.length - 3} more
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 align-top text-xs">
                            <div className="font-semibold text-white">
                              {formatCentsUsd(order.totalCents)}
                            </div>
                            <div className="text-zinc-400">
                              Deposit: {formatCentsUsd(order.depositCents)} (
                              {order.depositStatus})
                            </div>
                            {computeOrderBalanceDueCents(
                              order,
                              order.billingMeta
                            ) === 0 ? (
                              <div className="mt-0.5 text-[11px] font-medium text-emerald-400">
                                Paid in full
                              </div>
                            ) : (
                              <div className="mt-0.5 text-[11px] text-amber-300">
                                Bal:{" "}
                                {formatCentsUsd(
                                  computeOrderBalanceDueCents(
                                    order,
                                    order.billingMeta
                                  )
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right align-top">
                            <div className="flex flex-col items-end gap-1.5">
                              <select
                                value={order.status}
                                disabled={isPending}
                                onChange={(e) =>
                                  handleStatusChange(
                                    order.id,
                                    e.target.value as RentalOrderStatus
                                  )
                                }
                                className={`rounded-lg border px-2.5 py-1 text-xs font-medium focus:outline-none ${
                                  STATUS_BADGE_CLASS[order.status]
                                }`}
                              >
                                {RENTAL_ORDER_STATUSES.map((s) => (
                                  <option
                                    key={s.value}
                                    value={s.value}
                                    className="bg-zinc-900 text-zinc-100"
                                  >
                                    {s.label}
                                  </option>
                                ))}
                              </select>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setInvoiceOrder(order)}
                                  className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800"
                                >
                                  <FileText className="h-3 w-3 text-amber-400" />
                                  Invoice
                                </button>
                                {order.status === "checked_out" && (
                                  <button
                                    type="button"
                                    onClick={() => setInspectOrder(order)}
                                    className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
                                  >
                                    <ClipboardCheck className="h-3 w-3" />
                                    Inspect Return
                                  </button>
                                )}
                              </div>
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
        )}

        {/* TAB 2: AVAILABILITY CALENDAR */}
        {activeTab === "calendar" && (
          <div className="mt-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setCalendarStart((d) => addDaysIso(d, -calendarDays))
                  }
                  className="rounded-lg border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-300 hover:bg-zinc-800"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setCalendarStart(todayIsoUtc())}
                  className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCalendarStart((d) => addDaysIso(d, calendarDays))
                  }
                  className="rounded-lg border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-300 hover:bg-zinc-800"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <span className="ml-2 text-xs font-medium text-zinc-300">
                  {calendarData.dates[0]} →{" "}
                  {calendarData.dates[calendarData.dates.length - 1]}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="flex items-center gap-1.5 text-zinc-300">
                  <input
                    type="checkbox"
                    checked={onlyBookedItems}
                    onChange={(e) => setOnlyBookedItems(e.target.checked)}
                    className="h-3.5 w-3.5 accent-amber-500"
                  />
                  Only booked items
                </label>
                <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5">
                  <button
                    type="button"
                    onClick={() => setCalendarDays(14)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                      calendarDays === 14
                        ? "bg-amber-500 text-zinc-950"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    14 Days
                  </button>
                  <button
                    type="button"
                    onClick={() => setCalendarDays(30)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                      calendarDays === 30
                        ? "bg-amber-500 text-zinc-950"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    30 Days
                  </button>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/60">
              {calendarData.rows.length === 0 ? (
                <div className="p-10 text-center text-sm text-zinc-400">
                  No rentable items to display for this window.
                </div>
              ) : (
                <table className="min-w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-zinc-800 bg-zinc-900 text-zinc-400">
                      <th className="sticky left-0 z-10 min-w-[200px] bg-zinc-900 px-3 py-2.5 text-left font-medium">
                        Item / Stock
                      </th>
                      {calendarData.dates.map((d) => (
                        <th
                          key={d}
                          className="min-w-[42px] px-1 py-2 text-center font-mono text-[10px]"
                        >
                          <div>{d.slice(5, 7)}/{d.slice(8, 10)}</div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    {calendarData.rows.map((row) => (
                      <tr key={row.propId} className="hover:bg-zinc-800/30">
                        <td className="sticky left-0 z-10 bg-zinc-950/95 px-3 py-2.5">
                          <div className="font-medium text-zinc-100">
                            {row.name}
                          </div>
                          <div className="font-mono text-[10px] text-zinc-500">
                            {row.sku} · Qty {row.totalQty}
                          </div>
                        </td>
                        {row.days.map((cell) => {
                          const isFull =
                            cell.bookedQty > 0 && cell.availableQty === 0;
                          const isPartial =
                            cell.bookedQty > 0 && cell.availableQty > 0;
                          const bg = isFull
                            ? "bg-rose-500/30 text-rose-200 border-rose-500/40"
                            : isPartial
                              ? "bg-amber-500/25 text-amber-200 border-amber-500/40"
                              : "bg-emerald-500/5 text-emerald-500/60 border-zinc-800/40";
                          return (
                            <td
                              key={cell.dateIso}
                              title={
                                cell.bookedQty > 0
                                  ? `${cell.dateIso}: ${cell.bookedQty}/${row.totalQty} booked (${cell.orderNumbers.join(", ")})`
                                  : `${cell.dateIso}: ${row.totalQty} available`
                              }
                              className="p-0.5 text-center"
                            >
                              <div
                                className={`flex h-7 items-center justify-center rounded border font-mono text-[10px] font-semibold ${bg}`}
                              >
                                {cell.bookedQty > 0
                                  ? `${cell.bookedQty}/${row.totalQty}`
                                  : "·"}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}
      </div>

      {/* NEW RENTAL ORDER BUILDER MODAL */}
      {builderOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
              <h2 className="text-lg font-bold text-white">
                New Outbound Rental Order
              </h2>
              <button
                type="button"
                onClick={() => setBuilderOpen(false)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {builderError && (
              <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
                {builderError}
              </div>
            )}

            <form onSubmit={handleCreateOrder} className="mt-4 space-y-5">
              {/* Customer & Dates */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-300">
                    External Renter / Sister Theater *
                  </label>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => setSelectedCustomerId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                  >
                    {customers.length === 0 && (
                      <option value="">No renters in CRM yet</option>
                    )}
                    {customers.map((c) => (
                      <option key={c.id} value={String(c.id)}>
                        {c.name} {c.doNotRent ? " [DO NOT RENT]" : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Pickup Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={pickupOn}
                    onChange={(e) => {
                      setPickupOn(e.target.value);
                      if (dueOn < e.target.value) setDueOn(e.target.value);
                    }}
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Return Date *
                  </label>
                  <input
                    type="date"
                    required
                    min={pickupOn}
                    value={dueOn}
                    onChange={(e) => setDueOn(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Customer Standing Notices */}
              {selectedCustomer && (
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                    selectedCustomer.doNotRent
                      ? "border-rose-500/50 bg-rose-500/15 text-rose-200"
                      : "border-zinc-800 bg-zinc-950/70 text-zinc-300"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {selectedCustomer.doNotRent ? (
                      <AlertTriangle className="h-4 w-4 text-rose-400" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    )}
                    <span>
                      {selectedCustomer.doNotRent
                        ? `BLOCKED: ${selectedCustomer.name} is flagged "Do Not Rent"${selectedCustomer.standingReason ? ` — ${selectedCustomer.standingReason}` : ""}.`
                        : `${selectedCustomer.name} · ${selectedCustomer.taxExempt ? `Tax-Exempt (${selectedCustomer.taxExemptCert})` : "Standard 8.25% Tax"} · ${getDepositTierLabel(selectedCustomer.depositTier)}`}
                    </span>
                  </div>
                  <span className="font-mono text-zinc-400">
                    {livePricing.rentalDays} day
                    {livePricing.rentalDays === 1 ? "" : "s"}
                  </span>
                </div>
              )}

              {/* Two-column Item Picker + Selected Lines */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {/* Catalog Picker */}
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                      Available Prop &amp; Tech Catalog
                    </h3>
                    <span className="text-[11px] text-zinc-500">
                      {pickerProps.length} rentable
                    </span>
                  </div>
                  <input
                    type="text"
                    value={itemSearch}
                    onChange={(e) => setItemSearch(e.target.value)}
                    placeholder="Filter props by name, SKU, category..."
                    className="mt-2 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
                  />
                  <div className="mt-2 max-h-60 space-y-1.5 overflow-y-auto pr-1">
                    {pickerProps.map((prop) => {
                      const avail = draftAvailabilityByProp.get(prop.id);
                      const availQty = avail?.availableQty ?? prop.quantityTotal;
                      const soldOut = availQty <= 0;
                      return (
                        <div
                          key={prop.id}
                          className="flex items-center justify-between rounded-lg border border-zinc-800/80 bg-zinc-900/70 px-2.5 py-2 text-xs"
                        >
                          <div className="min-w-0 pr-2">
                            <div className="truncate font-medium text-zinc-100">
                              {prop.name}
                            </div>
                            <div className="flex items-center gap-2 text-[11px]">
                              <span className="font-mono text-zinc-500">
                                {prop.sku}
                              </span>
                              <span
                                className={
                                  soldOut
                                    ? "font-semibold text-rose-400"
                                    : "text-emerald-400"
                                }
                              >
                                {availQty}/{prop.quantityTotal} avail
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={soldOut}
                            onClick={() => addPropToDraft(prop.id)}
                            className="shrink-0 rounded-md bg-zinc-800 px-2.5 py-1 text-xs font-semibold text-zinc-100 hover:bg-amber-500 hover:text-zinc-950 disabled:opacity-40"
                          >
                            + Add
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Selected Line Items */}
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Order Line Items ({draftLines.length})
                  </h3>
                  {draftLines.length === 0 ? (
                    <div className="mt-6 text-center text-xs text-zinc-500">
                      Click &ldquo;+ Add&rdquo; on any available item on the
                      left to build this rental order.
                    </div>
                  ) : (
                    <div className="mt-2 max-h-60 space-y-2 overflow-y-auto pr-1">
                      {draftLines.map((line, idx) => {
                        const prop = propById.get(line.propId);
                        const priced = livePricing.lines[idx];
                        const avail = draftAvailabilityByProp.get(line.propId);
                        const conflict =
                          avail != null && line.quantity > avail.availableQty;
                        return (
                          <div
                            key={`${line.propId}-${idx}`}
                            className={`rounded-lg border p-2.5 text-xs ${
                              conflict
                                ? "border-rose-500/60 bg-rose-500/10"
                                : "border-zinc-800 bg-zinc-900/70"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-white">
                                {prop?.name || `Prop #${line.propId}`}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftLines((prev) =>
                                    prev.filter((_, i) => i !== idx)
                                  )
                                }
                                className="text-zinc-500 hover:text-rose-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <div className="mt-2 grid grid-cols-3 gap-2">
                              <div>
                                <label className="text-[10px] text-zinc-500">
                                  Qty
                                </label>
                                <input
                                  type="number"
                                  min={1}
                                  value={line.quantity}
                                  onChange={(e) => {
                                    const qty = Math.max(
                                      1,
                                      Number.parseInt(e.target.value, 10) || 1
                                    );
                                    setDraftLines((prev) =>
                                      prev.map((l, i) =>
                                        i === idx ? { ...l, quantity: qty } : l
                                      )
                                    );
                                  }}
                                  className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-white"
                                />
                              </div>
                              <div>
                                <label className="text-[10px] text-zinc-500">
                                  Basis
                                </label>
                                <select
                                  value={
                                    line.rateBasis ||
                                    priced?.rateBasis ||
                                    "daily"
                                  }
                                  onChange={(e) =>
                                    setDraftLines((prev) =>
                                      prev.map((l, i) =>
                                        i === idx
                                          ? {
                                              ...l,
                                              rateBasis: e.target
                                                .value as RentalRateBasis,
                                            }
                                          : l
                                      )
                                    )
                                  }
                                  className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-xs text-white"
                                >
                                  <option value="daily">Daily</option>
                                  <option value="weekly">Weekly</option>
                                  <option value="flat">Flat</option>
                                </select>
                              </div>
                              <div>
                                <label className="text-[10px] text-zinc-500">
                                  Unit ($)
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  placeholder={
                                    priced
                                      ? (priced.unitRateCents / 100).toFixed(2)
                                      : "0.00"
                                  }
                                  value={line.unitRateOverrideDollars}
                                  onChange={(e) =>
                                    setDraftLines((prev) =>
                                      prev.map((l, i) =>
                                        i === idx
                                          ? {
                                              ...l,
                                              unitRateOverrideDollars:
                                                e.target.value,
                                            }
                                          : l
                                      )
                                    )
                                  }
                                  className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-white"
                                />
                              </div>
                            </div>
                            <div className="mt-1.5 flex items-center justify-between text-[11px]">
                              {conflict ? (
                                <span className="font-semibold text-rose-300">
                                  Conflict: only {avail?.availableQty} available
                                  {avail?.overlappingBookings.length
                                    ? ` (${avail.overlappingBookings.map((b) => b.orderNumber).join(", ")})`
                                    : ""}
                                </span>
                              ) : (
                                <span className="text-zinc-400">
                                  Line Total
                                </span>
                              )}
                              <span className="font-semibold text-white">
                                {formatCentsUsd(priced?.lineTotalCents || 0)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Pricing Summary + Status + Notes */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300">
                        Order Status
                      </label>
                      <select
                        value={orderStatus}
                        onChange={(e) =>
                          setOrderStatus(e.target.value as "draft" | "reserved")
                        }
                        className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                      >
                        <option value="reserved">Reserved</option>
                        <option value="draft">Draft Quote</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-300">
                        Discount ($)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={discountDollars}
                        onChange={(e) => setDiscountDollars(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-300">
                      Order Notes
                    </label>
                    <textarea
                      rows={2}
                      value={orderNotes}
                      onChange={(e) => setOrderNotes(e.target.value)}
                      placeholder="Pickup window, truck access, special packing..."
                      className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-4 text-sm">
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-zinc-400">
                      <span>Subtotal</span>
                      <span>{formatCentsUsd(livePricing.subtotalCents)}</span>
                    </div>
                    {livePricing.discountCents > 0 && (
                      <div className="flex justify-between text-emerald-400">
                        <span>Discount</span>
                        <span>
                          -{formatCentsUsd(livePricing.discountCents)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-zinc-400">
                      <span>
                        Tax{" "}
                        {selectedCustomer?.taxExempt ? "(Exempt)" : "(8.25%)"}
                      </span>
                      <span>{formatCentsUsd(livePricing.taxCents)}</span>
                    </div>
                    <div className="flex justify-between border-t border-zinc-800 pt-2 text-base font-bold text-white">
                      <span>Rental Total</span>
                      <span>{formatCentsUsd(livePricing.grandTotalCents)}</span>
                    </div>
                    <div className="flex justify-between text-xs text-sky-300">
                      <span>Security Deposit (refundable)</span>
                      <span>{formatCentsUsd(livePricing.depositCents)}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-zinc-800 pt-4">
                <button
                  type="button"
                  onClick={() => setBuilderOpen(false)}
                  className="rounded-lg border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-300 hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    isPending ||
                    hasAnyDraftConflict ||
                    Boolean(selectedCustomer?.doNotRent) ||
                    draftLines.length === 0
                  }
                  className="rounded-lg bg-amber-500 px-5 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-40"
                >
                  {isPending ? "Booking..." : "Create Rental Order"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CATEGORY RATE EDITOR MODAL */}
      {rateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h2 className="text-base font-bold text-white">
                Category Rental Rates
              </h2>
              <button
                type="button"
                onClick={() => setRateModalOpen(false)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {rateError && (
              <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {rateError}
              </div>
            )}

            <form onSubmit={handleSaveRate} className="mt-4 space-y-3 text-sm">
              <div>
                <label className="block text-xs font-medium text-zinc-300">
                  Prop / Tech Category
                </label>
                <select
                  value={rateCategory}
                  onChange={(e) => setRateCategory(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                >
                  {PROP_INVENTORY_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {PROP_CATEGORY_META[c].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Daily Rate ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={rateDailyDollars}
                    onChange={(e) => setRateDailyDollars(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Weekly Rate ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={rateWeeklyDollars}
                    onChange={(e) => setRateWeeklyDollars(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Deposit / Unit ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={rateDepositDollars}
                    onChange={(e) => setRateDepositDollars(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Turnaround Buffer (days)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="30"
                    value={rateBufferDays}
                    onChange={(e) => setRateBufferDays(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setRateModalOpen(false)}
                  className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-lg bg-amber-500 px-4 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
                >
                  {isPending ? "Saving..." : "Save Rate"}
                </button>
              </div>
            </form>
          </div>
        </div>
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
