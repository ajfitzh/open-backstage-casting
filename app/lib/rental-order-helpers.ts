import type { PropInventoryItemDto } from "./prop-inventory-helpers.ts";
import type { RentalDepositTier } from "./rental-crm-helpers.ts";
import type { RentalOrderBillingMeta } from "./rental-billing-helpers.ts";

export const RENTAL_ORDER_STATUSES = [
  { value: "draft", label: "Draft" },
  { value: "reserved", label: "Reserved" },
  { value: "checked_out", label: "Checked Out" },
  { value: "returned", label: "Returned" },
  { value: "closed", label: "Closed" },
  { value: "cancelled", label: "Cancelled" },
] as const;

export type RentalOrderStatus = (typeof RENTAL_ORDER_STATUSES)[number]["value"];

export const RENTAL_RATE_BASES = ["daily", "weekly", "flat"] as const;
export type RentalRateBasis = (typeof RENTAL_RATE_BASES)[number];

export interface RentalItemRateDto {
  id: number;
  itemType: "garment" | "tech" | "prop";
  category: string | null;
  dailyCents: number | null;
  weeklyCents: number | null;
  flatCents: number | null;
  depositCents: number;
  bufferDays: number;
  active: boolean;
}

export interface RentalOrderItemDto {
  id: number;
  orderId: number;
  propId: number | null;
  propName: string;
  propSku: string;
  propCategory: string;
  quantity: number;
  rateBasis: RentalRateBasis | "internal";
  unitRateCents: number;
  lineTotalCents: number;
  startOn: string;
  endOn: string;
  bufferDays: number;
  active: boolean;
}

export interface RentalOrderDto {
  id: number;
  orderNumber: string;
  orderKind: "external" | "internal";
  customerId: number | null;
  customerName: string;
  customerEmail?: string;
  customerBillingAddress?: string;
  customerTaxExempt: boolean;
  customerTaxExemptCert?: string;
  customerDepositTier: RentalDepositTier;
  status: RentalOrderStatus;
  pickupOn: string | null;
  dueOn: string | null;
  returnedOn: string | null;
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  damageFeeCents: number;
  depositCents: number;
  depositStatus: string;
  totalCents: number;
  notes: string;
  items: RentalOrderItemDto[];
  billingMeta?: RentalOrderBillingMeta;
  createdAt: string;
  updatedAt: string;
}

export interface BookingSpan {
  orderId: number;
  orderNumber: string;
  customerName: string;
  status: string;
  propId: number;
  quantity: number;
  startOn: string;
  endOn: string;
  bufferDays: number;
}

export interface AvailabilityResult {
  propId: number;
  totalQty: number;
  reservedQty: number;
  availableQty: number;
  requestedQty: number;
  hasConflict: boolean;
  overlappingBookings: BookingSpan[];
}

export interface OrderPricingLineInput {
  propId: number;
  propCategory: string;
  replacementValueCents: number | null;
  quantity: number;
  preferredBasis?: RentalRateBasis;
  unitRateOverrideCents?: number | null;
}

export interface OrderPricingLineResult {
  propId: number;
  quantity: number;
  rateBasis: RentalRateBasis;
  unitRateCents: number;
  lineTotalCents: number;
  suggestedDepositCents: number;
  bufferDays: number;
}

export interface OrderPricingResult {
  rentalDays: number;
  lines: OrderPricingLineResult[];
  subtotalCents: number;
  discountCents: number;
  taxRateBps: number;
  taxCents: number;
  depositCents: number;
  grandTotalCents: number;
}

export interface RentalOrdersSummary {
  activeOrders: number;
  upcomingPickups: number;
  itemsOut: number;
  projectedRevenueCents: number;
}

export interface CalendarDayCell {
  dateIso: string;
  bookedQty: number;
  availableQty: number;
  orderNumbers: string[];
}

export interface CalendarItemRow {
  propId: number;
  name: string;
  sku: string;
  category: string;
  totalQty: number;
  days: CalendarDayCell[];
  hasAnyBookingInRange: boolean;
}

const MS_PER_DAY = 86_400_000;

function parseIsoDateUtc(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y || 1970, (m || 1) - 1, d || 1);
}

export function addDaysIso(isoDate: string, days: number): string {
  const utcMs = parseIsoDateUtc(isoDate) + days * MS_PER_DAY;
  return new Date(utcMs).toISOString().slice(0, 10);
}

export function countInclusiveDays(startOn: string, endOn: string): number {
  if (!startOn || !endOn) return 1;
  const diff = Math.floor(
    (parseIsoDateUtc(endOn) - parseIsoDateUtc(startOn)) / MS_PER_DAY
  );
  return Math.max(1, diff + 1);
}

export function dateRangesOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string
): boolean {
  if (!startA || !endA || !startB || !endB) return false;
  return startA <= endB && startB <= endA;
}

export function isOrderHoldingInventory(status: string): boolean {
  return (
    status === "draft" ||
    status === "reserved" ||
    status === "checked_out"
  );
}

export function extractActiveBookingSpans(
  orders: RentalOrderDto[]
): BookingSpan[] {
  const spans: BookingSpan[] = [];
  for (const order of orders) {
    if (!isOrderHoldingInventory(order.status)) continue;
    for (const item of order.items) {
      if (!item.active || item.propId == null) continue;
      spans.push({
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerName: order.customerName,
        status: order.status,
        propId: item.propId,
        quantity: item.quantity,
        startOn: item.startOn,
        endOn: item.endOn,
        bufferDays: item.bufferDays || 0,
      });
    }
  }
  return spans;
}

export function checkItemAvailability(input: {
  propId: number;
  totalQty: number;
  requestedQty: number;
  startOn: string;
  endOn: string;
  existingBookings: BookingSpan[];
  bufferDays?: number;
  excludeOrderId?: number;
}): AvailabilityResult {
  const totalQty = Math.max(0, Math.floor(input.totalQty));
  const requestedQty = Math.max(0, Math.floor(input.requestedQty));
  const reqEndWithBuffer = addDaysIso(input.endOn, Math.max(0, input.bufferDays || 0));

  const overlappingBookings: BookingSpan[] = [];
  let reservedQty = 0;

  for (const booking of input.existingBookings) {
    if (booking.propId !== input.propId) continue;
    if (!isOrderHoldingInventory(booking.status)) continue;
    if (
      input.excludeOrderId != null &&
      booking.orderId === input.excludeOrderId
    ) {
      continue;
    }

    const bookingEndWithBuffer = addDaysIso(
      booking.endOn,
      Math.max(0, booking.bufferDays || 0)
    );
    if (
      dateRangesOverlap(
        input.startOn,
        reqEndWithBuffer,
        booking.startOn,
        bookingEndWithBuffer
      )
    ) {
      overlappingBookings.push(booking);
      reservedQty += Math.max(0, booking.quantity);
    }
  }

  const availableQty = Math.max(0, totalQty - reservedQty);
  return {
    propId: input.propId,
    totalQty,
    reservedQty,
    availableQty,
    requestedQty,
    hasConflict: requestedQty > availableQty,
    overlappingBookings,
  };
}

export function resolveItemRate(input: {
  propCategory: string;
  replacementValueCents: number | null;
  rates: RentalItemRateDto[];
}): {
  dailyCents: number;
  weeklyCents: number;
  flatCents: number | null;
  depositCents: number;
  bufferDays: number;
} {
  const activeRates = input.rates.filter(
    (r) => r.active && r.itemType === "prop"
  );
  const exact = activeRates.find(
    (r) => (r.category || "").toLowerCase() === input.propCategory.toLowerCase()
  );
  const fallbackRate = activeRates.find((r) => !r.category);
  const matched = exact || fallbackRate;

  if (matched) {
    const daily =
      matched.dailyCents ??
      (matched.weeklyCents != null
        ? Math.max(100, Math.round(matched.weeklyCents / 4))
        : matched.flatCents ?? 1500);
    const weekly = matched.weeklyCents ?? daily * 4;
    return {
      dailyCents: daily,
      weeklyCents: weekly,
      flatCents: matched.flatCents,
      depositCents: matched.depositCents,
      bufferDays: matched.bufferDays,
    };
  }

  const replacement = Math.max(0, input.replacementValueCents || 0);
  const dailyCents =
    replacement > 0 ? Math.max(500, Math.round(replacement * 0.05)) : 1500;
  const weeklyCents = dailyCents * 4;
  const depositCents =
    replacement > 0 ? Math.max(1000, Math.round(replacement * 0.25)) : 2500;

  return {
    dailyCents,
    weeklyCents,
    flatCents: null,
    depositCents,
    bufferDays: 0,
  };
}

export function calculateLineItemPricing(input: {
  quantity: number;
  rentalDays: number;
  dailyCents: number;
  weeklyCents: number;
  flatCents: number | null;
  preferredBasis?: RentalRateBasis;
  unitRateOverrideCents?: number | null;
}): {
  rateBasis: RentalRateBasis;
  unitRateCents: number;
  lineTotalCents: number;
} {
  const qty = Math.max(1, Math.floor(input.quantity));
  const days = Math.max(1, Math.floor(input.rentalDays));

  let basis: RentalRateBasis;
  if (input.preferredBasis) {
    basis = input.preferredBasis;
  } else {
    const dailyTotal = input.dailyCents * days;
    const weeks = Math.ceil(days / 7);
    const weeklyTotal = input.weeklyCents * weeks;
    basis = days >= 4 && weeklyTotal <= dailyTotal ? "weekly" : "daily";
  }

  let unitRateCents: number;
  if (
    input.unitRateOverrideCents != null &&
    Number.isFinite(input.unitRateOverrideCents) &&
    input.unitRateOverrideCents >= 0
  ) {
    unitRateCents = Math.round(input.unitRateOverrideCents);
  } else if (basis === "weekly") {
    unitRateCents = input.weeklyCents;
  } else if (basis === "flat") {
    unitRateCents = input.flatCents ?? input.weeklyCents;
  } else {
    unitRateCents = input.dailyCents;
  }

  const multiplier =
    basis === "weekly"
      ? Math.ceil(days / 7)
      : basis === "flat"
        ? 1
        : days;

  return {
    rateBasis: basis,
    unitRateCents,
    lineTotalCents: unitRateCents * multiplier * qty,
  };
}

export function calculateDepositCents(input: {
  rawDepositCents: number;
  subtotalCents: number;
  depositTier: RentalDepositTier;
}): number {
  if (input.depositTier === "waived") return 0;
  const base =
    input.rawDepositCents > 0
      ? input.rawDepositCents
      : Math.round(input.subtotalCents * 0.25);

  if (input.depositTier === "reduced") {
    return Math.round(base * 0.5);
  }
  if (input.depositTier === "high_value") {
    return Math.max(base * 2, input.subtotalCents);
  }
  return base;
}

export function calculateOrderPricing(input: {
  items: OrderPricingLineInput[];
  pickupOn: string;
  dueOn: string;
  taxExempt: boolean;
  taxRateBps?: number;
  discountCents?: number;
  depositTier?: RentalDepositTier;
  rates: RentalItemRateDto[];
}): OrderPricingResult {
  const rentalDays = countInclusiveDays(input.pickupOn, input.dueOn);
  const taxRateBps = input.taxExempt ? 0 : Math.max(0, input.taxRateBps ?? 825);
  const depositTier = input.depositTier || "standard";

  const lines: OrderPricingLineResult[] = [];
  let subtotalCents = 0;
  let rawDepositCents = 0;

  for (const item of input.items) {
    const rate = resolveItemRate({
      propCategory: item.propCategory,
      replacementValueCents: item.replacementValueCents,
      rates: input.rates,
    });
    const priced = calculateLineItemPricing({
      quantity: item.quantity,
      rentalDays,
      dailyCents: rate.dailyCents,
      weeklyCents: rate.weeklyCents,
      flatCents: rate.flatCents,
      preferredBasis: item.preferredBasis,
      unitRateOverrideCents: item.unitRateOverrideCents,
    });

    const suggestedDepositCents = rate.depositCents * Math.max(1, item.quantity);
    subtotalCents += priced.lineTotalCents;
    rawDepositCents += suggestedDepositCents;

    lines.push({
      propId: item.propId,
      quantity: Math.max(1, item.quantity),
      rateBasis: priced.rateBasis,
      unitRateCents: priced.unitRateCents,
      lineTotalCents: priced.lineTotalCents,
      suggestedDepositCents,
      bufferDays: rate.bufferDays,
    });
  }

  const discountCents = Math.min(
    subtotalCents,
    Math.max(0, Math.round(input.discountCents || 0))
  );
  const taxableCents = Math.max(0, subtotalCents - discountCents);
  const taxCents = input.taxExempt
    ? 0
    : Math.round((taxableCents * taxRateBps) / 10000);
  const depositCents = calculateDepositCents({
    rawDepositCents,
    subtotalCents: taxableCents,
    depositTier,
  });

  return {
    rentalDays,
    lines,
    subtotalCents,
    discountCents,
    taxRateBps,
    taxCents,
    depositCents,
    grandTotalCents: taxableCents + taxCents,
  };
}

export function generateNextOrderNumber(
  existingOrderNumbers: string[],
  year: number = new Date().getUTCFullYear()
): string {
  const prefix = `RO-${year}-`;
  let maxSeq = 0;
  for (const num of existingOrderNumbers) {
    if (num.startsWith(prefix)) {
      const parsed = Number.parseInt(num.slice(prefix.length), 10);
      if (Number.isFinite(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, "0")}`;
}

export function computeRentalOrdersSummary(
  orders: RentalOrderDto[],
  todayIso: string = new Date().toISOString().slice(0, 10)
): RentalOrdersSummary {
  let activeOrders = 0;
  let upcomingPickups = 0;
  let itemsOut = 0;
  let projectedRevenueCents = 0;

  for (const order of orders) {
    if (order.status === "reserved" || order.status === "checked_out") {
      activeOrders += 1;
    }
    if (
      order.status === "reserved" &&
      order.pickupOn &&
      order.pickupOn >= todayIso
    ) {
      upcomingPickups += 1;
    }
    if (order.status === "checked_out") {
      for (const item of order.items) {
        itemsOut += item.quantity;
      }
    }
    if (order.status !== "cancelled") {
      projectedRevenueCents += order.totalCents;
    }
  }

  return {
    activeOrders,
    upcomingPickups,
    itemsOut,
    projectedRevenueCents,
  };
}

export function buildAvailabilityCalendarRange(input: {
  startDateIso: string;
  dayCount: number;
  props: Pick<
    PropInventoryItemDto,
    "id" | "name" | "sku" | "category" | "quantityTotal"
  >[];
  orders: RentalOrderDto[];
}): { dates: string[]; rows: CalendarItemRow[] } {
  const dayCount = Math.max(1, Math.min(31, Math.floor(input.dayCount)));
  const dates: string[] = [];
  for (let i = 0; i < dayCount; i++) {
    dates.push(addDaysIso(input.startDateIso, i));
  }

  const spans = extractActiveBookingSpans(input.orders);

  const rows: CalendarItemRow[] = input.props.map((prop) => {
    const propSpans = spans.filter((s) => s.propId === prop.id);
    let hasAnyBookingInRange = false;

    const days: CalendarDayCell[] = dates.map((dateIso) => {
      let bookedQty = 0;
      const orderNumbers: string[] = [];

      for (const span of propSpans) {
        const spanEndWithBuffer = addDaysIso(span.endOn, span.bufferDays);
        if (dateIso >= span.startOn && dateIso <= spanEndWithBuffer) {
          bookedQty += span.quantity;
          if (!orderNumbers.includes(span.orderNumber)) {
            orderNumbers.push(span.orderNumber);
          }
        }
      }

      if (bookedQty > 0) hasAnyBookingInRange = true;
      return {
        dateIso,
        bookedQty,
        availableQty: Math.max(0, prop.quantityTotal - bookedQty),
        orderNumbers,
      };
    });

    return {
      propId: prop.id,
      name: prop.name,
      sku: prop.sku,
      category: prop.category,
      totalQty: prop.quantityTotal,
      days,
      hasAnyBookingInRange,
    };
  });

  return { dates, rows };
}

function csvCell(value: string | number | null | undefined): string {
  const str = String(value ?? "");
  if (
    str.includes(",") ||
    str.includes('"') ||
    str.includes("\n") ||
    str.includes("\r")
  ) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportRentalOrdersCsv(orders: RentalOrderDto[]): string {
  const header = [
    "Order Number",
    "Customer",
    "Status",
    "Pickup Date",
    "Return Date",
    "Items",
    "Subtotal",
    "Tax",
    "Deposit",
    "Total",
  ];
  const rows = orders.map((o) => [
    csvCell(o.orderNumber),
    csvCell(o.customerName),
    csvCell(o.status),
    csvCell(o.pickupOn || ""),
    csvCell(o.dueOn || ""),
    csvCell(o.items.map((i) => `${i.propName} x${i.quantity}`).join("; ")),
    csvCell((o.subtotalCents / 100).toFixed(2)),
    csvCell((o.taxCents / 100).toFixed(2)),
    csvCell((o.depositCents / 100).toFixed(2)),
    csvCell((o.totalCents / 100).toFixed(2)),
  ]);
  return [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
}
