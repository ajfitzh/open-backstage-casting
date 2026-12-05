"use client";

import { useMemo, useState, useTransition } from "react";
import {
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  Mail,
  Printer,
  ShieldAlert,
  Wallet,
  X,
} from "lucide-react";
import {
  completeRentalReturnInspectionAction,
  recordRentalPaymentAction,
  sendRentalInvoiceEmailAction,
  updateRentalDepositAction,
} from "@/app/actions/rentals";
import { formatCentsUsd } from "@/app/lib/rental-crm-helpers";
import type { RentalOrderDto } from "@/app/lib/rental-order-helpers";
import {
  buildRentalInvoiceHtml,
  calculateReturnSettlement,
  computeOrderBalanceDueCents,
  RENTAL_PAYMENT_METHODS,
  RETURN_INSPECTION_CONDITIONS,
  type RentalPaymentMethod,
  type ReturnInspectionCondition,
} from "@/app/lib/rental-billing-helpers";

export function RentalInvoiceDrawer({
  tenant,
  orgName,
  order,
  onClose,
  onOrderUpdated,
  onNotify,
}: {
  tenant: string;
  orgName: string;
  order: RentalOrderDto;
  onClose: () => void;
  onOrderUpdated: (updated: RentalOrderDto) => void;
  onNotify: (banner: { type: "success" | "error"; text: string }) => void;
}) {
  const balanceDueCents = computeOrderBalanceDueCents(order, order.billingMeta);
  const [payAmountDollars, setPayAmountDollars] = useState(
    balanceDueCents > 0 ? (balanceDueCents / 100).toFixed(2) : ""
  );
  const [payMethod, setPayMethod] = useState<RentalPaymentMethod>("stripe");
  const [payRef, setPayRef] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handlePrintInvoice() {
    const html = buildRentalInvoiceHtml({
      orgName,
      order,
      customerEmail: order.customerEmail,
      customerBillingAddress: order.customerBillingAddress,
      taxExemptCert: order.customerTaxExemptCert,
      billingMeta: order.billingMeta,
    });
    const win = window.open("", "_blank", "width=860,height=900");
    if (!win) {
      setLocalError("Popup blocked — allow popups to print the invoice.");
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 250);
  }

  function handleEmailInvoice() {
    setLocalError(null);
    startTransition(async () => {
      const res = await sendRentalInvoiceEmailAction({
        tenant,
        orderId: order.id,
      });
      if (!res.success) {
        setLocalError(res.error || "Could not send invoice email.");
        return;
      }
      onNotify({
        type: "success",
        text: `Sent rental invoice ${order.orderNumber} to ${res.sentTo}.`,
      });
    });
  }

  function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);
    const cents = Math.round((Number.parseFloat(payAmountDollars) || 0) * 100);
    if (cents <= 0) {
      setLocalError("Enter a valid payment amount greater than $0.00.");
      return;
    }
    startTransition(async () => {
      const res = await recordRentalPaymentAction({
        tenant,
        orderId: order.id,
        amountCents: cents,
        paymentMethod: payMethod,
        paymentReference: payRef,
      });
      if (!res.success || !res.order) {
        setLocalError(res.error || "Could not record payment.");
        return;
      }
      onOrderUpdated(res.order);
      setPayRef("");
      const nextBal = computeOrderBalanceDueCents(
        res.order,
        res.order.billingMeta
      );
      setPayAmountDollars(nextBal > 0 ? (nextBal / 100).toFixed(2) : "");
      onNotify({
        type: "success",
        text: `Recorded ${formatCentsUsd(cents)} payment on ${order.orderNumber}.`,
      });
    });
  }

  function handleDepositAction(action: "hold" | "refund" | "forfeit") {
    setLocalError(null);
    startTransition(async () => {
      const res = await updateRentalDepositAction({
        tenant,
        orderId: order.id,
        action,
      });
      if (!res.success || !res.order) {
        setLocalError(res.error || "Could not update deposit status.");
        return;
      }
      onOrderUpdated(res.order);
      onNotify({
        type: "success",
        text: `Updated deposit on ${order.orderNumber} to ${res.order.depositStatus}.`,
      });
    });
  }

  const paidCents = order.billingMeta?.paidCents || 0;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70">
      <div className="flex h-full w-full max-w-lg flex-col border-l border-zinc-800 bg-zinc-900 shadow-2xl">
        <div className="flex items-start justify-between border-b border-zinc-800 p-5">
          <div>
            <div className="font-mono text-lg font-bold text-white">
              {order.orderNumber}
            </div>
            <div className="text-xs text-zinc-400">
              {order.customerName}
              {order.customerEmail ? ` · ${order.customerEmail}` : ""}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {localError && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {localError}
            </div>
          )}

          {/* Print & Email Actions */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handlePrintInvoice}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-semibold text-zinc-100 hover:bg-zinc-800"
            >
              <Printer className="h-4 w-4 text-amber-400" />
              Print / PDF Invoice
            </button>
            <button
              type="button"
              disabled={isPending || !order.customerEmail}
              onClick={handleEmailInvoice}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-40"
            >
              <Mail className="h-4 w-4" />
              Email Invoice
            </button>
          </div>

          {/* Financial Breakdown */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-4 text-xs">
            <div className="font-semibold uppercase tracking-wider text-zinc-400">
              Invoice &amp; Payment Summary
            </div>
            <div className="mt-3 space-y-1.5">
              <div className="flex justify-between text-zinc-300">
                <span>Subtotal</span>
                <span>{formatCentsUsd(order.subtotalCents)}</span>
              </div>
              {order.discountCents > 0 && (
                <div className="flex justify-between text-emerald-400">
                  <span>Discount</span>
                  <span>-{formatCentsUsd(order.discountCents)}</span>
                </div>
              )}
              <div className="flex justify-between text-zinc-300">
                <span>Tax {order.customerTaxExempt ? "(Exempt)" : ""}</span>
                <span>{formatCentsUsd(order.taxCents)}</span>
              </div>
              {order.damageFeeCents > 0 && (
                <div className="flex justify-between text-rose-300">
                  <span>Damage / Missing Fees</span>
                  <span>{formatCentsUsd(order.damageFeeCents)}</span>
                </div>
              )}
              {(order.billingMeta?.lateFeeCents || 0) > 0 && (
                <div className="flex justify-between text-rose-300">
                  <span>Late Return Fees</span>
                  <span>
                    {formatCentsUsd(order.billingMeta?.lateFeeCents || 0)}
                  </span>
                </div>
              )}
              <div className="flex justify-between border-t border-zinc-800 pt-2 text-sm font-bold text-white">
                <span>Order Total</span>
                <span>{formatCentsUsd(order.totalCents)}</span>
              </div>
              <div className="flex justify-between text-emerald-300">
                <span>Payments Recorded</span>
                <span>-{formatCentsUsd(paidCents)}</span>
              </div>
              <div className="flex justify-between border-t border-zinc-800 pt-2 text-sm font-bold text-amber-300">
                <span>Balance Due</span>
                <span>{formatCentsUsd(balanceDueCents)}</span>
              </div>
            </div>
          </div>

          {/* Record Payment Form */}
          <form
            onSubmit={handleRecordPayment}
            className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4"
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <CreditCard className="h-3.5 w-3.5 text-emerald-400" />
              Record Payment
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-zinc-400">
                  Amount ($)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={payAmountDollars}
                  onChange={(e) => setPayAmountDollars(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400">
                  Method
                </label>
                <select
                  value={payMethod}
                  onChange={(e) =>
                    setPayMethod(e.target.value as RentalPaymentMethod)
                  }
                  className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                >
                  {RENTAL_PAYMENT_METHODS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-[11px] text-zinc-400">
                  Reference / Check # / PO # (optional)
                </label>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="pi_... or Check #1042"
                  className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={isPending}
              className="mt-3 w-full rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-40"
            >
              {isPending ? "Saving..." : "Record Payment"}
            </button>
          </form>

          {/* Security Deposit Controls */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                <Wallet className="h-3.5 w-3.5 text-sky-400" />
                Security Deposit
              </div>
              <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] font-semibold uppercase text-sky-300">
                {order.depositStatus}
              </span>
            </div>
            <div className="mt-2 text-lg font-bold text-white">
              {formatCentsUsd(order.depositCents)}
            </div>
            {(order.billingMeta?.depositRefundCents || 0) > 0 && (
              <div className="mt-1 text-xs text-emerald-300">
                Refunded:{" "}
                {formatCentsUsd(order.billingMeta?.depositRefundCents || 0)}
              </div>
            )}
            {(order.billingMeta?.depositForfeitedCents || 0) > 0 && (
              <div className="mt-1 text-xs text-rose-300">
                Applied / Forfeited:{" "}
                {formatCentsUsd(order.billingMeta?.depositForfeitedCents || 0)}
              </div>
            )}

            {order.depositCents > 0 && (
              <div className="mt-3 grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={isPending || order.depositStatus === "held"}
                  onClick={() => handleDepositAction("hold")}
                  className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-40"
                >
                  Hold
                </button>
                <button
                  type="button"
                  disabled={isPending || order.depositStatus === "refunded"}
                  onClick={() => handleDepositAction("refund")}
                  className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-40"
                >
                  Release
                </button>
                <button
                  type="button"
                  disabled={isPending || order.depositStatus === "forfeited"}
                  onClick={() => handleDepositAction("forfeit")}
                  className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-40"
                >
                  Forfeit
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface InspectionRowState {
  orderItemId: number;
  propId: number | null;
  propName: string;
  quantity: number;
  condition: ReturnInspectionCondition;
  quantityAffected: number;
  damageFeeDollars: string;
  notes: string;
}

export function RentalReturnInspectionModal({
  tenant,
  order,
  onClose,
  onCompleted,
}: {
  tenant: string;
  order: RentalOrderDto;
  onClose: () => void;
  onCompleted: (updated: RentalOrderDto, summaryText: string) => void;
}) {
  const [returnedOn, setReturnedOn] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [dailyLateRateDollars, setDailyLateRateDollars] = useState("25");
  const [lateFeeOverrideDollars, setLateFeeOverrideDollars] = useState("");
  const [inspectionNotes, setInspectionNotes] = useState("");
  const [closeOrder, setCloseOrder] = useState(true);
  const [rows, setRows] = useState<InspectionRowState[]>(() =>
    order.items.map((item) => ({
      orderItemId: item.id,
      propId: item.propId,
      propName: item.propName,
      quantity: item.quantity,
      condition: "returned_good",
      quantityAffected: 1,
      damageFeeDollars: "0",
      notes: "",
    }))
  );
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const depositHeldCents =
    order.depositStatus === "held" ? order.depositCents : 0;

  const liveSettlement = useMemo(() => {
    const dailyLateRateCents = Math.max(
      0,
      Math.round((Number.parseFloat(dailyLateRateDollars) || 0) * 100)
    );
    const overrideVal = Number.parseFloat(lateFeeOverrideDollars);
    const lateFeeOverrideCents =
      lateFeeOverrideDollars.trim() !== "" && Number.isFinite(overrideVal)
        ? Math.max(0, Math.round(overrideVal * 100))
        : null;

    return calculateReturnSettlement({
      depositHeldCents,
      dueOn: order.dueOn,
      returnedOn,
      dailyLateRateCents,
      lateFeeOverrideCents,
      items: rows.map((r) => ({
        orderItemId: r.orderItemId,
        propId: r.propId,
        condition: r.condition,
        quantityAffected: r.quantityAffected,
        damageFeeCents: Math.max(
          0,
          Math.round((Number.parseFloat(r.damageFeeDollars) || 0) * 100)
        ),
        notes: r.notes,
      })),
    });
  }, [
    depositHeldCents,
    order.dueOn,
    returnedOn,
    dailyLateRateDollars,
    lateFeeOverrideDollars,
    rows,
  ]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const dailyLateRateCents = Math.max(
      0,
      Math.round((Number.parseFloat(dailyLateRateDollars) || 0) * 100)
    );
    const overrideVal = Number.parseFloat(lateFeeOverrideDollars);
    const lateFeeOverrideCents =
      lateFeeOverrideDollars.trim() !== "" && Number.isFinite(overrideVal)
        ? Math.max(0, Math.round(overrideVal * 100))
        : null;

    startTransition(async () => {
      const res = await completeRentalReturnInspectionAction({
        tenant,
        orderId: order.id,
        returnedOn,
        dailyLateRateCents,
        lateFeeOverrideCents,
        inspectionNotes,
        closeOrder,
        items: rows.map((r) => ({
          orderItemId: r.orderItemId,
          condition: r.condition,
          quantityAffected: r.quantityAffected,
          damageFeeCents: Math.max(
            0,
            Math.round((Number.parseFloat(r.damageFeeDollars) || 0) * 100)
          ),
          notes: r.notes,
        })),
      });

      if (!res.success || !res.order) {
        setError(res.error || "Could not complete return inspection.");
        return;
      }

      const refundStr = formatCentsUsd(
        res.settlement?.depositRefundCents || 0
      );
      const forfeitStr = formatCentsUsd(
        res.settlement?.depositForfeitedCents || 0
      );
      onCompleted(
        res.order,
        `Return inspected for ${order.orderNumber}: refund ${refundStr}, retained ${forfeitStr}.`
      );
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-lg font-bold text-white">
                Return Inspection &amp; Deposit Settlement — {order.orderNumber}
              </h2>
              <p className="text-xs text-zinc-400">
                {order.customerName} · Due {order.dueOn || "TBD"} · Held
                Deposit: {formatCentsUsd(depositHeldCents)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-5">
          {/* Return Date & Late Fee Controls */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Actual Return Date *
              </label>
              <input
                type="date"
                required
                value={returnedOn}
                onChange={(e) => setReturnedOn(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Late Fee Rate ($/day)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={dailyLateRateDollars}
                onChange={(e) => setDailyLateRateDollars(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Late Fee Override ($)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder={
                  liveSettlement.lateDays > 0
                    ? `Auto: ${formatCentsUsd(liveSettlement.lateFeeCents)}`
                    : "0.00"
                }
                value={lateFeeOverrideDollars}
                onChange={(e) => setLateFeeOverrideDollars(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          {/* Per-item inspection list */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Item Condition Check-In ({rows.length})
            </h3>
            {rows.map((row, idx) => (
              <div
                key={row.orderItemId}
                className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-white">
                    {row.propName}{" "}
                    <span className="text-zinc-400">(Qty {row.quantity})</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {RETURN_INSPECTION_CONDITIONS.map((cond) => (
                      <button
                        key={cond.value}
                        type="button"
                        onClick={() =>
                          setRows((prev) =>
                            prev.map((r, i) =>
                              i === idx
                                ? {
                                    ...r,
                                    condition: cond.value,
                                    damageFeeDollars:
                                      cond.value === "returned_good"
                                        ? "0"
                                        : r.damageFeeDollars,
                                  }
                                : r
                            )
                          )
                        }
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                          row.condition === cond.value
                            ? cond.value === "returned_good"
                              ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-200"
                              : "border-rose-500/50 bg-rose-500/20 text-rose-200"
                            : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {cond.label}
                      </button>
                    ))}
                  </div>
                </div>

                {row.condition !== "returned_good" && (
                  <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <div>
                      <label className="text-[11px] text-zinc-400">
                        Qty Affected
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={row.quantity}
                        value={row.quantityAffected}
                        onChange={(e) => {
                          const v = Math.min(
                            row.quantity,
                            Math.max(1, Number.parseInt(e.target.value, 10) || 1)
                          );
                          setRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, quantityAffected: v } : r
                            )
                          );
                        }}
                        className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-zinc-400">
                        Damage / Replacement Fee ($)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={row.damageFeeDollars}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((r, i) =>
                              i === idx
                                ? { ...r, damageFeeDollars: e.target.value }
                                : r
                            )
                          )
                        }
                        className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-zinc-400">
                        Condition Note
                      </label>
                      <input
                        type="text"
                        value={row.notes}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, notes: e.target.value } : r
                            )
                          )
                        }
                        placeholder="Cracked frame, missing cable..."
                        className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Live Settlement Preview */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/90 p-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold uppercase tracking-wider text-zinc-400">
                Live Deposit Settlement Preview
              </span>
              {liveSettlement.damagedPropIds.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-300">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  {liveSettlement.damagedPropIds.length} item(s) will be flagged
                  Needs Repair
                </span>
              )}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-2.5">
                <div className="text-[10px] uppercase text-zinc-500">
                  Late ({liveSettlement.lateDays}d) + Damage
                </div>
                <div className="mt-1 text-sm font-bold text-rose-300">
                  {formatCentsUsd(liveSettlement.totalDeductionsCents)}
                </div>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-2.5">
                <div className="text-[10px] uppercase text-zinc-500">
                  Deposit Refunded
                </div>
                <div className="mt-1 text-sm font-bold text-emerald-300">
                  {formatCentsUsd(liveSettlement.depositRefundCents)}
                </div>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-2.5">
                <div className="text-[10px] uppercase text-zinc-500">
                  Deposit Retained
                </div>
                <div className="mt-1 text-sm font-bold text-amber-300">
                  {formatCentsUsd(liveSettlement.depositForfeitedCents)}
                </div>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 p-2.5">
                <div className="text-[10px] uppercase text-zinc-500">
                  Extra Balance Due
                </div>
                <div className="mt-1 text-sm font-bold text-white">
                  {formatCentsUsd(liveSettlement.additionalBalanceDueCents)}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Overall Inspection Notes
              </label>
              <input
                type="text"
                value={inspectionNotes}
                onChange={(e) => setInspectionNotes(e.target.value)}
                placeholder="Checked in by TD, all cases accounted for..."
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={closeOrder}
                  onChange={(e) => setCloseOrder(e.target.checked)}
                  className="h-4 w-4 accent-emerald-500"
                />
                Mark order as Closed after settlement
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-zinc-800 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-300 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-5 py-2 text-sm font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-40"
            >
              <CheckCircle2 className="h-4 w-4" />
              {isPending ? "Settling..." : "Complete Return & Settle Deposit"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
