import type { RentalOrderDto } from "./rental-order-helpers.ts";

export const RETURN_INSPECTION_CONDITIONS = [
  { value: "returned_good", label: "Returned Good" },
  { value: "damaged", label: "Damaged (Needs Repair)" },
  { value: "missing", label: "Missing / Lost" },
] as const;

export type ReturnInspectionCondition =
  (typeof RETURN_INSPECTION_CONDITIONS)[number]["value"];

export const RENTAL_PAYMENT_METHODS = [
  { value: "stripe", label: "Stripe / Card" },
  { value: "check", label: "Check" },
  { value: "ach", label: "ACH / Wire" },
  { value: "po", label: "School / District PO" },
  { value: "cash", label: "Cash" },
] as const;

export type RentalPaymentMethod =
  (typeof RENTAL_PAYMENT_METHODS)[number]["value"];

export interface RentalOrderBillingMeta {
  paidCents?: number;
  paidAt?: string | null;
  paymentMethod?: RentalPaymentMethod | null;
  paymentReference?: string;
  lateFeeCents?: number;
  depositRefundCents?: number;
  depositForfeitedCents?: number;
  additionalBalanceDueCents?: number;
  inspectedAt?: string | null;
  inspectionNotes?: string;
  invoiceSentAt?: string | null;
}

export interface ReturnInspectionLineInput {
  orderItemId: number;
  propId?: number | null;
  condition: ReturnInspectionCondition;
  quantityAffected?: number;
  damageFeeCents: number;
  notes?: string;
}

export interface ReturnSettlementResult {
  lateDays: number;
  lateFeeCents: number;
  totalDamageFeeCents: number;
  totalDeductionsCents: number;
  depositHeldCents: number;
  depositRefundCents: number;
  depositForfeitedCents: number;
  additionalBalanceDueCents: number;
  resultingDepositStatus: "none" | "refunded" | "applied" | "forfeited";
  damagedPropIds: number[];
}

const MS_PER_DAY = 86_400_000;

function parseIsoDateUtc(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y || 1970, (m || 1) - 1, d || 1);
}

export function calculateLateDays(
  dueOn: string | null | undefined,
  returnedOn: string
): number {
  if (!dueOn || !returnedOn) return 0;
  const diff = Math.floor(
    (parseIsoDateUtc(returnedOn) - parseIsoDateUtc(dueOn)) / MS_PER_DAY
  );
  return Math.max(0, diff);
}

export function calculateReturnSettlement(input: {
  depositHeldCents: number;
  dueOn: string | null | undefined;
  returnedOn: string;
  dailyLateRateCents?: number;
  lateFeeOverrideCents?: number | null;
  items: ReturnInspectionLineInput[];
}): ReturnSettlementResult {
  const depositHeldCents = Math.max(0, Math.round(input.depositHeldCents || 0));
  const lateDays = calculateLateDays(input.dueOn, input.returnedOn);

  const lateFeeCents =
    input.lateFeeOverrideCents != null &&
    Number.isFinite(input.lateFeeOverrideCents)
      ? Math.max(0, Math.round(input.lateFeeOverrideCents))
      : lateDays * Math.max(0, Math.round(input.dailyLateRateCents || 0));

  let totalDamageFeeCents = 0;
  const damagedPropIds: number[] = [];

  for (const item of input.items) {
    totalDamageFeeCents += Math.max(0, Math.round(item.damageFeeCents || 0));
    if (
      item.condition === "damaged" &&
      item.propId != null &&
      !damagedPropIds.includes(item.propId)
    ) {
      damagedPropIds.push(item.propId);
    }
  }

  const totalDeductionsCents = totalDamageFeeCents + lateFeeCents;
  const depositForfeitedCents = Math.min(depositHeldCents, totalDeductionsCents);
  const depositRefundCents = Math.max(0, depositHeldCents - depositForfeitedCents);
  const additionalBalanceDueCents = Math.max(
    0,
    totalDeductionsCents - depositHeldCents
  );

  let resultingDepositStatus: "none" | "refunded" | "applied" | "forfeited";
  if (depositHeldCents === 0) {
    resultingDepositStatus = "none";
  } else if (depositForfeitedCents === 0) {
    resultingDepositStatus = "refunded";
  } else if (depositRefundCents === 0) {
    resultingDepositStatus = "forfeited";
  } else {
    resultingDepositStatus = "applied";
  }

  return {
    lateDays,
    lateFeeCents,
    totalDamageFeeCents,
    totalDeductionsCents,
    depositHeldCents,
    depositRefundCents,
    depositForfeitedCents,
    additionalBalanceDueCents,
    resultingDepositStatus,
    damagedPropIds,
  };
}

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtUsd(cents: number): string {
  const safe = Number.isFinite(cents) ? cents : 0;
  return `$${(safe / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function computeOrderBalanceDueCents(
  order: Pick<RentalOrderDto, "totalCents" | "depositStatus">,
  meta?: RentalOrderBillingMeta
): number {
  const paidCents = Math.max(0, meta?.paidCents || 0);
  const rentalBalance = Math.max(0, order.totalCents - paidCents);
  const extraBalance = Math.max(0, meta?.additionalBalanceDueCents || 0);
  return rentalBalance + extraBalance;
}

export function buildRentalInvoiceHtml(input: {
  orgName: string;
  order: RentalOrderDto;
  customerEmail?: string;
  customerBillingAddress?: string;
  taxExemptCert?: string;
  billingMeta?: RentalOrderBillingMeta;
}): string {
  const { order, billingMeta } = input;
  const paidCents = Math.max(0, billingMeta?.paidCents || 0);
  const lateFeeCents = Math.max(0, billingMeta?.lateFeeCents || 0);
  const depositRefundCents = Math.max(0, billingMeta?.depositRefundCents || 0);
  const depositForfeitedCents = Math.max(
    0,
    billingMeta?.depositForfeitedCents || 0
  );
  const balanceDueCents = computeOrderBalanceDueCents(order, billingMeta);

  const itemRowsHtml = order.items
    .map(
      (item) => `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;font-size:13px;color:#111827;">
          <strong>${escapeHtml(item.propName)}</strong>
          ${item.propSku ? `<div style="font-size:11px;color:#6b7280;font-family:monospace;">${escapeHtml(item.propSku)}</div>` : ""}
        </td>
        <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;font-size:13px;text-align:center;color:#374151;">${escapeHtml(item.quantity)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;font-size:13px;text-transform:capitalize;color:#374151;">${escapeHtml(item.rateBasis)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;font-size:13px;text-align:right;color:#374151;">${escapeHtml(fmtUsd(item.unitRateCents))}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;font-size:13px;text-align:right;font-weight:600;color:#111827;">${escapeHtml(fmtUsd(item.lineTotalCents))}</td>
      </tr>`
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Rental Invoice ${escapeHtml(order.orderNumber)}</title>
</head>
<body style="margin:0;padding:24px;background:#f9fafb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111827;">
  <div style="max-width:760px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;">
    <div style="padding:24px 28px;background:#18181b;color:#ffffff;display:flex;justify-content:space-between;align-items:flex-start;">
      <div>
        <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#f59e0b;font-weight:700;">Rental Invoice &amp; Receipt</div>
        <h1 style="margin:6px 0 0;font-size:22px;font-weight:700;">${escapeHtml(input.orgName)}</h1>
      </div>
      <div style="text-align:right;">
        <div style="font-family:monospace;font-size:18px;font-weight:700;">${escapeHtml(order.orderNumber)}</div>
        <div style="margin-top:4px;font-size:12px;color:#d4d4d8;text-transform:uppercase;">Status: ${escapeHtml(order.status.replace("_", " "))}</div>
      </div>
    </div>

    <div style="padding:24px 28px;">
      <table style="width:100%;border-collapse:collapse;margin-bottom:20px;">
        <tr>
          <td style="vertical-align:top;width:55%;font-size:13px;color:#374151;">
            <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#6b7280;margin-bottom:4px;">Bill To</div>
            <div style="font-size:15px;font-weight:700;color:#111827;">${escapeHtml(order.customerName)}</div>
            ${input.customerEmail ? `<div>${escapeHtml(input.customerEmail)}</div>` : ""}
            ${input.customerBillingAddress ? `<div>${escapeHtml(input.customerBillingAddress)}</div>` : ""}
            ${
              order.customerTaxExempt
                ? `<div style="margin-top:4px;color:#047857;font-weight:600;">Tax-Exempt Certificate: ${escapeHtml(input.taxExemptCert || "On File")}</div>`
                : ""
            }
          </td>
          <td style="vertical-align:top;width:45%;text-align:right;font-size:13px;color:#374151;">
            <div><strong>Pickup Date:</strong> ${escapeHtml(order.pickupOn || "TBD")}</div>
            <div><strong>Return Due:</strong> ${escapeHtml(order.dueOn || "TBD")}</div>
            ${order.returnedOn ? `<div><strong>Returned On:</strong> ${escapeHtml(order.returnedOn)}</div>` : ""}
            <div style="margin-top:6px;"><strong>Deposit Status:</strong> <span style="text-transform:uppercase;">${escapeHtml(order.depositStatus)}</span></div>
          </td>
        </tr>
      </table>

      <table style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;">
        <thead>
          <tr style="background:#f3f4f6;text-align:left;font-size:11px;text-transform:uppercase;color:#6b7280;">
            <th style="padding:10px 12px;">Item</th>
            <th style="padding:10px 12px;text-align:center;">Qty</th>
            <th style="padding:10px 12px;">Basis</th>
            <th style="padding:10px 12px;text-align:right;">Rate</th>
            <th style="padding:10px 12px;text-align:right;">Line Total</th>
          </tr>
        </thead>
        <tbody>
          ${itemRowsHtml}
        </tbody>
      </table>

      <table style="width:100%;max-width:340px;margin:20px 0 0 auto;border-collapse:collapse;font-size:13px;">
        <tr>
          <td style="padding:5px 0;color:#6b7280;">Subtotal</td>
          <td style="padding:5px 0;text-align:right;font-weight:600;">${escapeHtml(fmtUsd(order.subtotalCents))}</td>
        </tr>
        ${
          order.discountCents > 0
            ? `<tr><td style="padding:5px 0;color:#047857;">Discount</td><td style="padding:5px 0;text-align:right;color:#047857;">-${escapeHtml(fmtUsd(order.discountCents))}</td></tr>`
            : ""
        }
        <tr>
          <td style="padding:5px 0;color:#6b7280;">Tax ${order.customerTaxExempt ? "(Exempt)" : ""}</td>
          <td style="padding:5px 0;text-align:right;">${escapeHtml(fmtUsd(order.taxCents))}</td>
        </tr>
        ${
          order.damageFeeCents > 0
            ? `<tr><td style="padding:5px 0;color:#b91c1c;">Damage / Missing Fees</td><td style="padding:5px 0;text-align:right;color:#b91c1c;">${escapeHtml(fmtUsd(order.damageFeeCents))}</td></tr>`
            : ""
        }
        ${
          lateFeeCents > 0
            ? `<tr><td style="padding:5px 0;color:#b91c1c;">Late Return Fees</td><td style="padding:5px 0;text-align:right;color:#b91c1c;">${escapeHtml(fmtUsd(lateFeeCents))}</td></tr>`
            : ""
        }
        <tr style="border-top:2px solid #e5e7eb;">
          <td style="padding:8px 0;font-weight:700;font-size:15px;">Order Total</td>
          <td style="padding:8px 0;text-align:right;font-weight:700;font-size:15px;">${escapeHtml(fmtUsd(order.totalCents))}</td>
        </tr>
        <tr>
          <td style="padding:4px 0;color:#047857;">Payments Recorded</td>
          <td style="padding:4px 0;text-align:right;color:#047857;">-${escapeHtml(fmtUsd(paidCents))}</td>
        </tr>
        <tr>
          <td style="padding:4px 0;color:#0369a1;">Security Deposit (${escapeHtml(order.depositStatus)})</td>
          <td style="padding:4px 0;text-align:right;color:#0369a1;">${escapeHtml(fmtUsd(order.depositCents))}</td>
        </tr>
        ${
          depositRefundCents > 0
            ? `<tr><td style="padding:4px 0;color:#047857;">Deposit Refunded</td><td style="padding:4px 0;text-align:right;color:#047857;">${escapeHtml(fmtUsd(depositRefundCents))}</td></tr>`
            : ""
        }
        ${
          depositForfeitedCents > 0
            ? `<tr><td style="padding:4px 0;color:#b91c1c;">Deposit Applied / Forfeited</td><td style="padding:4px 0;text-align:right;color:#b91c1c;">${escapeHtml(fmtUsd(depositForfeitedCents))}</td></tr>`
            : ""
        }
        <tr style="border-top:2px solid #18181b;">
          <td style="padding:10px 0;font-weight:800;font-size:16px;">Balance Due</td>
          <td style="padding:10px 0;text-align:right;font-weight:800;font-size:16px;">${escapeHtml(fmtUsd(balanceDueCents))}</td>
        </tr>
      </table>

      ${
        billingMeta?.inspectionNotes
          ? `<div style="margin-top:20px;padding:12px 14px;background:#fef3c7;border:1px solid #fcd34d;border-radius:8px;font-size:12px;color:#92400e;"><strong>Return Inspection Notes:</strong> ${escapeHtml(billingMeta.inspectionNotes)}</div>`
          : ""
      }
      ${
        order.notes
          ? `<div style="margin-top:14px;font-size:12px;color:#6b7280;"><strong>Order Notes:</strong> ${escapeHtml(order.notes)}</div>`
          : ""
      }
    </div>
  </div>
</body>
</html>`;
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

export function exportRentalSettlementCsv(
  orders: RentalOrderDto[],
  billingMetaByOrder: Record<string, RentalOrderBillingMeta> = {}
): string {
  const header = [
    "Order Number",
    "Customer",
    "Status",
    "Rental Total",
    "Paid",
    "Deposit",
    "Deposit Status",
    "Damage Fees",
    "Late Fees",
    "Deposit Refunded",
    "Deposit Forfeited",
    "Balance Due",
  ];

  const rows = orders.map((order) => {
    const meta = billingMetaByOrder[String(order.id)];
    const paid = Math.max(0, meta?.paidCents || 0);
    const lateFee = Math.max(0, meta?.lateFeeCents || 0);
    const refunded = Math.max(0, meta?.depositRefundCents || 0);
    const forfeited = Math.max(0, meta?.depositForfeitedCents || 0);
    const balance = computeOrderBalanceDueCents(order, meta);
    return [
      csvCell(order.orderNumber),
      csvCell(order.customerName),
      csvCell(order.status),
      csvCell((order.totalCents / 100).toFixed(2)),
      csvCell((paid / 100).toFixed(2)),
      csvCell((order.depositCents / 100).toFixed(2)),
      csvCell(order.depositStatus),
      csvCell((order.damageFeeCents / 100).toFixed(2)),
      csvCell((lateFee / 100).toFixed(2)),
      csvCell((refunded / 100).toFixed(2)),
      csvCell((forfeited / 100).toFixed(2)),
      csvCell((balance / 100).toFixed(2)),
    ];
  });

  return [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
}
