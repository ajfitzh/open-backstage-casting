/**
 * Pure mirrors of the Phase 1 rental CHECK rules, hold-range math, and the
 * prop bulk-quantity trigger. The database remains the source of truth; these
 * helpers let unit tests exercise the same decisions without a live database.
 */

export const RENTAL_CUSTOMER_TYPES = [
  "school",
  "theater",
  "church",
  "individual",
  "other",
] as const;

export const RENTAL_ITEM_TYPES = ["garment", "tech", "prop"] as const;

export const RENTAL_ORDER_KINDS = ["external", "internal"] as const;

export const RENTAL_ORDER_STATUSES = [
  "draft",
  "reserved",
  "checked_out",
  "returned",
  "closed",
  "cancelled",
] as const;

export const RENTAL_DEPOSIT_STATUSES = [
  "none",
  "pending",
  "held",
  "refunded",
  "applied",
  "forfeited",
] as const;

export const RENTAL_RATE_BASES = ["daily", "weekly", "flat", "internal"] as const;

export const RENTAL_CHECKOUT_CONDITIONS = ["new", "good", "fair", "worn"] as const;

export const RENTAL_RETURN_CONDITIONS = [
  "good",
  "fair",
  "worn",
  "damaged",
  "needs_cleaning",
  "lost",
] as const;

export type ConstraintResult =
  | { ok: true }
  | { ok: false; constraint: string; code: "23514" | "23P01" };

const ok: ConstraintResult = { ok: true };

function violation(constraint: string, code: "23514" | "23P01" = "23514"): ConstraintResult {
  return { ok: false, constraint, code };
}

export function addIsoDays(isoDate: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) {
    throw new Error(`Expected an ISO date, received ${isoDate}`);
  }
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Half-open hold produced by daterange(start_on, end_on + buffer_days + 1, '[)'). */
export function rentalHoldRange(
  startOn: string,
  endOn: string,
  bufferDays: number
): { start: string; endExclusive: string } {
  return {
    start: startOn,
    endExclusive: addIsoDays(endOn, bufferDays + 1),
  };
}

export function rangesOverlap(
  left: { start: string; endExclusive: string },
  right: { start: string; endExclusive: string }
): boolean {
  return left.start < right.endExclusive && right.start < left.endExclusive;
}

export function checkReplacementValue(cents: number | null): ConstraintResult {
  if (cents !== null && cents < 0) {
    return violation("replacement_value_chk");
  }
  return ok;
}

export function checkPropQuantity(input: {
  isSerialized: boolean;
  quantityTotal: number;
}): ConstraintResult {
  const valid =
    input.quantityTotal >= 1 && (!input.isSerialized || input.quantityTotal === 1);
  return valid ? ok : violation("prop_qty_chk");
}

export function checkTaxExempt(input: {
  taxExempt: boolean;
  taxExemptCert: string | null;
}): ConstraintResult {
  if (input.taxExempt && input.taxExemptCert === null) {
    return violation("rc_tax_exempt_chk");
  }
  return ok;
}

export function checkCustomerType(customerType: string): ConstraintResult {
  return (RENTAL_CUSTOMER_TYPES as readonly string[]).includes(customerType)
    ? ok
    : violation("rc_customer_type_chk");
}

export function checkItemRate(input: {
  itemType: string;
  dailyCents: number | null;
  weeklyCents: number | null;
  flatCents: number | null;
  depositCents: number;
  bufferDays: number;
}): ConstraintResult {
  if (!(RENTAL_ITEM_TYPES as readonly string[]).includes(input.itemType)) {
    return violation("rir_item_type_chk");
  }
  const present = [input.dailyCents, input.weeklyCents, input.flatCents].filter(
    (value) => value !== null
  );
  if (present.length < 1) {
    return violation("rir_rates_chk");
  }
  const cents = [...present, input.depositCents];
  if (cents.some((value) => value < 0)) {
    return violation("rir_cents_chk");
  }
  if (input.bufferDays < 0) {
    return violation("rir_buffer_chk");
  }
  return ok;
}

export type RentalOrderParty = {
  orderKind: string;
  customerId: number | null;
  productionId: number | null;
  pickupOn: string | null;
  dueOn: string | null;
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  damageFeeCents: number;
  depositCents: number;
  status: string;
  depositStatus: string;
};

export function checkRentalOrder(input: RentalOrderParty): ConstraintResult {
  if (!(RENTAL_ORDER_KINDS as readonly string[]).includes(input.orderKind)) {
    return violation("ro_kind_chk");
  }
  if (!(RENTAL_ORDER_STATUSES as readonly string[]).includes(input.status)) {
    return violation("ro_status_chk");
  }
  if (!(RENTAL_DEPOSIT_STATUSES as readonly string[]).includes(input.depositStatus)) {
    return violation("ro_deposit_status_chk");
  }
  const money = [
    input.subtotalCents,
    input.discountCents,
    input.taxCents,
    input.damageFeeCents,
    input.depositCents,
  ];
  if (money.some((value) => value < 0)) {
    return violation("ro_money_chk");
  }
  if (input.pickupOn !== null && input.dueOn !== null && input.dueOn < input.pickupOn) {
    return violation("ro_dates_chk");
  }
  const external =
    input.orderKind === "external" &&
    input.customerId !== null &&
    input.productionId === null;
  const internal =
    input.orderKind === "internal" &&
    input.productionId !== null &&
    input.customerId === null;
  if (!external && !internal) {
    return violation("ro_party_chk");
  }
  return ok;
}

export type RentalLineInput = {
  garmentId: number | null;
  techId: number | null;
  propId: number | null;
  quantity: number;
  rateBasis: string;
  unitRateCents: number;
  lineTotalCents: number;
  startOn: string;
  endOn: string;
  bufferDays: number;
  checkedOutAt: string | null;
  checkoutCondition: string | null;
  returnedAt: string | null;
  returnCondition: string | null;
  quantityReturned: number | null;
  quantityDamaged: number;
  damageFeeCents: number;
  cleaningFeeCents: number;
};

export function countPresentItemIds(
  garmentId: number | null,
  techId: number | null,
  propId: number | null
): number {
  return [garmentId, techId, propId].filter((value) => value !== null).length;
}

export function checkRentalOrderItem(input: RentalLineInput): ConstraintResult {
  if (input.quantity < 1) return violation("roi_quantity_chk");
  if (!(RENTAL_RATE_BASES as readonly string[]).includes(input.rateBasis)) {
    return violation("roi_rate_basis_chk");
  }
  if (
    input.unitRateCents < 0 ||
    input.lineTotalCents < 0 ||
    input.damageFeeCents < 0 ||
    input.cleaningFeeCents < 0
  ) {
    return violation("roi_money_chk");
  }
  if (
    input.rateBasis === "internal" &&
    (input.unitRateCents !== 0 || input.lineTotalCents !== 0)
  ) {
    return violation("roi_internal_rate_chk");
  }
  if (input.endOn < input.startOn) return violation("roi_dates_chk");
  if (input.bufferDays < 0) return violation("roi_buffer_chk");
  if (countPresentItemIds(input.garmentId, input.techId, input.propId) !== 1) {
    return violation("roi_one_item_chk");
  }
  if (input.propId === null && input.quantity !== 1) {
    return violation("roi_serial_qty_chk");
  }
  if (
    input.checkoutCondition !== null &&
    !(RENTAL_CHECKOUT_CONDITIONS as readonly string[]).includes(input.checkoutCondition)
  ) {
    return violation("roi_checkout_condition_chk");
  }
  if (
    input.returnCondition !== null &&
    !(RENTAL_RETURN_CONDITIONS as readonly string[]).includes(input.returnCondition)
  ) {
    return violation("roi_return_condition_chk");
  }
  const checkoutPaired =
    (input.checkedOutAt === null && input.checkoutCondition === null) ||
    (input.checkedOutAt !== null && input.checkoutCondition !== null);
  if (!checkoutPaired) return violation("roi_checkout_chk");

  const returnedQuantityOk =
    input.quantityReturned === null ||
    (input.quantityReturned >= 0 &&
      input.quantityReturned <= input.quantity &&
      input.quantityDamaged <= input.quantityReturned);
  const damageRequiresReturn =
    input.quantityReturned !== null || input.quantityDamaged === 0;
  const returnTimestampOk =
    input.returnedAt === null ||
    (input.returnCondition !== null && input.quantityReturned !== null);
  const returnConditionOk =
    input.returnCondition === null || input.returnedAt !== null;
  if (
    input.quantityDamaged < 0 ||
    input.quantityDamaged > input.quantity ||
    !returnedQuantityOk ||
    !damageRequiresReturn ||
    !returnTimestampOk ||
    !returnConditionOk
  ) {
    return violation("roi_return_chk");
  }
  return ok;
}

export type HeldLine = {
  id: number;
  garmentId: number | null;
  techId: number | null;
  propId: number | null;
  quantity: number;
  active: boolean;
  startOn: string;
  endOn: string;
  bufferDays: number;
};

function sameItemConflict(lines: HeldLine[], key: "garmentId" | "techId"): boolean {
  const active = lines.filter((line) => line.active && line[key] !== null);
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      if (active[i][key] !== active[j][key]) continue;
      const left = rentalHoldRange(active[i].startOn, active[i].endOn, active[i].bufferDays);
      const right = rentalHoldRange(active[j].startOn, active[j].endOn, active[j].bufferDays);
      if (rangesOverlap(left, right)) return true;
    }
  }
  return false;
}

/** Garment and tech exclusion constraints. Inactive rows never conflict. */
export function hasSerializedHoldConflict(lines: HeldLine[]): boolean {
  return sameItemConflict(lines, "garmentId") || sameItemConflict(lines, "techId");
}

export type BulkPropHoldInput = {
  isSerialized: boolean;
  quantityTotal: number;
  line: HeldLine;
  existing: HeldLine[];
};

/**
 * Mirrors rental_check_bulk_qty(): lock is represented by the caller running
 * one evaluation at a time. Serialized props require quantity = 1. Capacity is
 * the overlapping active quantity sum, which allows many 1-unit loans of a
 * bulk prop up to quantity_total.
 */
export function evaluateBulkPropHold(input: BulkPropHoldInput): ConstraintResult {
  const { line } = input;
  if (line.propId === null || !line.active) return ok;
  if (input.isSerialized && line.quantity !== 1) {
    return violation("rental_check_bulk_qty_serialized", "23514");
  }
  const incoming = rentalHoldRange(line.startOn, line.endOn, line.bufferDays);
  const overlapping = input.existing.reduce((sum, other) => {
    if (other.id === line.id) return sum;
    if (!other.active || other.propId !== line.propId) return sum;
    const held = rentalHoldRange(other.startOn, other.endOn, other.bufferDays);
    return rangesOverlap(incoming, held) ? sum + other.quantity : sum;
  }, 0);
  if (overlapping + line.quantity > input.quantityTotal) {
    return violation("rental_check_bulk_qty", "23P01");
  }
  return ok;
}
