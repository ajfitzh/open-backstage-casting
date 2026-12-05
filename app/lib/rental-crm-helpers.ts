export const RENTAL_CUSTOMER_TYPES = [
  { value: "school", label: "School / K-12" },
  { value: "church", label: "Church / Faith Org" },
  { value: "community_theater", label: "Community Theater" },
  { value: "university", label: "University / College" },
  { value: "commercial", label: "Commercial / Event" },
  { value: "individual", label: "Individual" },
] as const;

export type RentalCustomerType = (typeof RENTAL_CUSTOMER_TYPES)[number]["value"];

export const RENTAL_DEPOSIT_TIERS = [
  { value: "standard", label: "Standard Deposit" },
  { value: "reduced", label: "Reduced (Sister Theater)" },
  { value: "waived", label: "Waived (Trusted Partner)" },
  { value: "high_value", label: "High-Value / Full Replacement" },
] as const;

export type RentalDepositTier = (typeof RENTAL_DEPOSIT_TIERS)[number]["value"];

export const RENTAL_ACCOUNT_STANDINGS = [
  { value: "good_standing", label: "Good Standing" },
  { value: "deposit_held", label: "Deposit Held" },
  { value: "balance_due", label: "Balance Due" },
  { value: "do_not_rent", label: "Do Not Rent" },
] as const;

export type RentalAccountStanding =
  (typeof RENTAL_ACCOUNT_STANDINGS)[number]["value"];

export type DbRentalCustomerType =
  | "school"
  | "theater"
  | "church"
  | "individual"
  | "other";

export interface RentalCustomerMeta {
  crmType?: RentalCustomerType;
  depositTier?: RentalDepositTier;
  doNotRent?: boolean;
  standingReason?: string;
}

export interface RawRentalOrderForCrm {
  id: number;
  orderNumber: string;
  customerId: number | null;
  status: string;
  pickupOn: string | null;
  dueOn: string | null;
  returnedOn: string | null;
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  damageFeeCents: number;
  depositCents: number;
  depositStatus: string;
  createdAt: string;
}

export interface RentalCustomerOrderSummary {
  id: number;
  orderNumber: string;
  status: string;
  pickupOn: string | null;
  dueOn: string | null;
  returnedOn: string | null;
  totalCents: number;
  depositCents: number;
  depositStatus: string;
  damageFeeCents: number;
  createdAt: string;
}

export interface RentalCustomerDto {
  id: number;
  name: string;
  customerType: RentalCustomerType;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  billingAddress: string;
  taxExempt: boolean;
  taxExemptCert: string;
  taxExemptExpires: string | null;
  depositTier: RentalDepositTier;
  doNotRent: boolean;
  standingReason: string;
  notes: string;
  activeOrderCount: number;
  lifetimeOrderCount: number;
  totalBilledCents: number;
  depositsHeldCents: number;
  depositsReturnedCents: number;
  depositsForfeitedCents: number;
  unpaidBalanceCents: number;
  standing: RentalAccountStanding;
  recentOrders: RentalCustomerOrderSummary[];
  createdAt: string;
  updatedAt: string;
}

export interface RentalCustomerFilterState {
  query?: string;
  customerType?: RentalCustomerType | "all";
  taxExemptOnly?: boolean;
  standing?: RentalAccountStanding | "all";
}

export interface RentalCrmSummary {
  totalRenters: number;
  taxExemptCount: number;
  activeDepositsHeldCents: number;
  activeDepositCustomerCount: number;
  flaggedCount: number;
  totalLifetimeBilledCents: number;
}

const VALID_CUSTOMER_TYPES = new Set<string>(
  RENTAL_CUSTOMER_TYPES.map((t) => t.value)
);

const VALID_DEPOSIT_TIERS = new Set<string>(
  RENTAL_DEPOSIT_TIERS.map((t) => t.value)
);

export function mapCrmTypeToDbType(
  crmType: RentalCustomerType
): DbRentalCustomerType {
  switch (crmType) {
    case "school":
    case "university":
      return "school";
    case "community_theater":
      return "theater";
    case "church":
      return "church";
    case "individual":
      return "individual";
    case "commercial":
    default:
      return "other";
  }
}

export function normalizeCrmCustomerType(
  dbType: string | null | undefined,
  metaType?: string | null
): RentalCustomerType {
  if (metaType && VALID_CUSTOMER_TYPES.has(metaType)) {
    return metaType as RentalCustomerType;
  }
  const normalized = (dbType || "").trim().toLowerCase();
  if (VALID_CUSTOMER_TYPES.has(normalized)) {
    return normalized as RentalCustomerType;
  }
  if (normalized === "theater" || normalized === "theatre") {
    return "community_theater";
  }
  if (normalized === "other") {
    return "commercial";
  }
  return "community_theater";
}

export function normalizeDepositTier(
  tier: string | null | undefined
): RentalDepositTier {
  if (tier && VALID_DEPOSIT_TIERS.has(tier)) {
    return tier as RentalDepositTier;
  }
  return "standard";
}

export function getCustomerTypeLabel(type: RentalCustomerType): string {
  return (
    RENTAL_CUSTOMER_TYPES.find((t) => t.value === type)?.label ||
    "Community Theater"
  );
}

export function getDepositTierLabel(tier: RentalDepositTier): string {
  return (
    RENTAL_DEPOSIT_TIERS.find((t) => t.value === tier)?.label ||
    "Standard Deposit"
  );
}

export function getAccountStandingLabel(standing: RentalAccountStanding): string {
  return (
    RENTAL_ACCOUNT_STANDINGS.find((s) => s.value === standing)?.label ||
    "Good Standing"
  );
}

export function computeOrderTotalCents(order: {
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  damageFeeCents: number;
}): number {
  return Math.max(
    0,
    (order.subtotalCents || 0) -
      (order.discountCents || 0) +
      (order.taxCents || 0) +
      (order.damageFeeCents || 0)
  );
}

export function classifyRentalAccountStanding(input: {
  doNotRent?: boolean;
  depositsHeldCents: number;
  unpaidBalanceCents: number;
  hasOverdueOrder?: boolean;
}): RentalAccountStanding {
  if (input.doNotRent) return "do_not_rent";
  if (input.unpaidBalanceCents > 0 || input.hasOverdueOrder) {
    return "balance_due";
  }
  if (input.depositsHeldCents > 0) {
    return "deposit_held";
  }
  return "good_standing";
}

export function summarizeCustomerOrders(
  orders: RawRentalOrderForCrm[],
  todayIso: string = new Date().toISOString().slice(0, 10)
): {
  activeOrderCount: number;
  lifetimeOrderCount: number;
  totalBilledCents: number;
  depositsHeldCents: number;
  depositsReturnedCents: number;
  depositsForfeitedCents: number;
  unpaidBalanceCents: number;
  hasOverdueOrder: boolean;
  recentOrders: RentalCustomerOrderSummary[];
} {
  let activeOrderCount = 0;
  let lifetimeOrderCount = 0;
  let totalBilledCents = 0;
  let depositsHeldCents = 0;
  let depositsReturnedCents = 0;
  let depositsForfeitedCents = 0;
  let unpaidBalanceCents = 0;
  let hasOverdueOrder = false;

  const sorted = [...orders].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );

  const recentOrders: RentalCustomerOrderSummary[] = [];

  for (const order of sorted) {
    const totalCents = computeOrderTotalCents(order);
    const isCancelled = order.status === "cancelled";

    if (!isCancelled) {
      lifetimeOrderCount += 1;
      totalBilledCents += totalCents;
    }

    if (order.status === "reserved" || order.status === "checked_out") {
      activeOrderCount += 1;
    }

    if (
      order.status === "checked_out" &&
      order.dueOn &&
      order.dueOn < todayIso
    ) {
      hasOverdueOrder = true;
    }

    if (order.depositStatus === "held") {
      depositsHeldCents += order.depositCents || 0;
    } else if (order.depositStatus === "refunded") {
      depositsReturnedCents += order.depositCents || 0;
    } else if (
      order.depositStatus === "forfeited" ||
      order.depositStatus === "applied"
    ) {
      depositsForfeitedCents += order.depositCents || 0;
    } else if (
      order.depositStatus === "pending" &&
      !isCancelled &&
      order.status !== "closed"
    ) {
      unpaidBalanceCents += order.depositCents || 0;
    }

    if (
      order.status === "returned" &&
      (order.damageFeeCents || 0) > 0 &&
      order.depositStatus !== "applied" &&
      order.depositStatus !== "forfeited"
    ) {
      unpaidBalanceCents += order.damageFeeCents || 0;
    }

    if (recentOrders.length < 15) {
      recentOrders.push({
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        pickupOn: order.pickupOn,
        dueOn: order.dueOn,
        returnedOn: order.returnedOn,
        totalCents,
        depositCents: order.depositCents || 0,
        depositStatus: order.depositStatus,
        damageFeeCents: order.damageFeeCents || 0,
        createdAt: order.createdAt,
      });
    }
  }

  return {
    activeOrderCount,
    lifetimeOrderCount,
    totalBilledCents,
    depositsHeldCents,
    depositsReturnedCents,
    depositsForfeitedCents,
    unpaidBalanceCents,
    hasOverdueOrder,
    recentOrders,
  };
}

export function filterRentalCustomers(
  customers: RentalCustomerDto[],
  filters: RentalCustomerFilterState
): RentalCustomerDto[] {
  const q = (filters.query || "").trim().toLowerCase();
  const typeFilter = filters.customerType || "all";
  const standingFilter = filters.standing || "all";
  const taxExemptOnly = Boolean(filters.taxExemptOnly);

  return customers.filter((c) => {
    if (typeFilter !== "all" && c.customerType !== typeFilter) return false;
    if (standingFilter !== "all" && c.standing !== standingFilter) return false;
    if (taxExemptOnly && !c.taxExempt) return false;

    if (q) {
      const haystack = [
        c.name,
        c.contactName,
        c.contactEmail,
        c.contactPhone,
        c.taxExemptCert,
        c.billingAddress,
        c.notes,
        getCustomerTypeLabel(c.customerType),
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function computeRentalCrmSummary(
  customers: RentalCustomerDto[]
): RentalCrmSummary {
  let taxExemptCount = 0;
  let activeDepositsHeldCents = 0;
  let activeDepositCustomerCount = 0;
  let flaggedCount = 0;
  let totalLifetimeBilledCents = 0;

  for (const c of customers) {
    if (c.taxExempt) taxExemptCount += 1;
    if (c.depositsHeldCents > 0) {
      activeDepositsHeldCents += c.depositsHeldCents;
      activeDepositCustomerCount += 1;
    }
    if (c.standing === "do_not_rent" || c.standing === "balance_due") {
      flaggedCount += 1;
    }
    totalLifetimeBilledCents += c.totalBilledCents;
  }

  return {
    totalRenters: customers.length,
    taxExemptCount,
    activeDepositsHeldCents,
    activeDepositCustomerCount,
    flaggedCount,
    totalLifetimeBilledCents,
  };
}

export function formatCentsUsd(cents: number): string {
  const safe = Number.isFinite(cents) ? cents : 0;
  return `$${(safe / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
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

export function exportRentalCustomersCsv(
  customers: RentalCustomerDto[]
): string {
  const header = [
    "Organization",
    "Contact",
    "Email",
    "Phone",
    "Type",
    "Tax-Exempt",
    "Tax ID",
    "Active Orders",
    "Total Billed",
    "Standing",
  ];
  const rows = customers.map((c) => [
    csvCell(c.name),
    csvCell(c.contactName),
    csvCell(c.contactEmail),
    csvCell(c.contactPhone),
    csvCell(getCustomerTypeLabel(c.customerType)),
    csvCell(c.taxExempt ? "Yes" : "No"),
    csvCell(c.taxExempt ? c.taxExemptCert : ""),
    csvCell(c.activeOrderCount),
    csvCell((c.totalBilledCents / 100).toFixed(2)),
    csvCell(getAccountStandingLabel(c.standing)),
  ]);
  return [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
}
