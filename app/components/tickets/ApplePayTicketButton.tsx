"use client";

import React, { useEffect, useRef, useState } from "react";
import { loadStripe, type PaymentRequest, type Stripe } from "@stripe/stripe-js";
import { Loader2 } from "lucide-react";
import { isNativeCapacitor } from "@/app/lib/capacitor-native";

interface ApplePayTicketButtonProps {
  tenant: string;
  performanceId: number;
  label: string;
  quantity: number;
  totalCents: number;
  seatIds?: number[];
  buyerName: string;
  buyerEmail: string;
  referredByPersonId?: number | null;
  promoCode?: string;
  donationCents?: number;
  donationIsAnonymous?: boolean;
  donationMessage?: string;
  disabled?: boolean;
  onError: (msg: string) => void;
  onSeatConflict?: () => void;
}

const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || "";
let stripePromise: Promise<Stripe | null> | null = null;
function getBrowserStripe(): Promise<Stripe | null> {
  if (!publishableKey) return Promise.resolve(null);
  if (!stripePromise) {
    stripePromise = loadStripe(publishableKey);
  }
  return stripePromise;
}

export default function ApplePayTicketButton(props: ApplePayTicketButtonProps) {
  const {
    label,
    totalCents,
    disabled,
  } = props;

  const [walletKind, setWalletKind] = useState<"applePay" | "wallet" | null>(null);
  const [processing, setProcessing] = useState(false);
  const stripeRef = useRef<Stripe | null>(null);
  const prRef = useRef<PaymentRequest | null>(null);
  const latestPropsRef = useRef(props);

  useEffect(() => {
    latestPropsRef.current = props;
  });

  useEffect(() => {
    // Inside native Capacitor WKWebView, Apple Pay is handled via SFSafariViewController Stripe Checkout.
    if (!publishableKey || isNativeCapacitor() || totalCents <= 0) {
      return;
    }

    let cancelled = false;

    void getBrowserStripe().then(async (stripe) => {
      if (!stripe || cancelled) return;
      stripeRef.current = stripe;

      const pr = stripe.paymentRequest({
        country: "US",
        currency: "usd",
        total: {
          label,
          amount: totalCents,
        },
        requestPayerName: true,
        requestPayerEmail: true,
      });

      const canPay = await pr.canMakePayment();
      if (cancelled || !canPay) {
        if (!cancelled) setWalletKind(null);
        return;
      }

      pr.on("paymentmethod", async (ev) => {
        const current = latestPropsRef.current;
        setProcessing(true);
        try {
          const finalName = (current.buyerName || ev.payerName || "").trim();
          const finalEmail = (current.buyerEmail || ev.payerEmail || "").trim();

          const res = await fetch("/api/tickets/apple-pay-intent", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              tenant: current.tenant,
              performanceId: current.performanceId,
              quantity: current.quantity,
              seatIds: current.seatIds,
              buyerName: finalName,
              buyerEmail: finalEmail,
              referredByPersonId: current.referredByPersonId ?? null,
              promoCode: current.promoCode?.trim() || undefined,
              donationCents: current.donationCents && current.donationCents > 0 ? current.donationCents : undefined,
              donationIsAnonymous: current.donationIsAnonymous || undefined,
              donationMessage: current.donationMessage?.trim() || undefined,
            }),
          });

          const data = (await res.json().catch(() => ({}))) as {
            clientSecret?: string;
            paymentIntentId?: string;
            error?: string;
          };

          if (!res.ok || !data.clientSecret || !data.paymentIntentId) {
            if (res.status === 409) {
              current.onSeatConflict?.();
            }
            ev.complete("fail");
            current.onError(data.error || "Unable to complete Apple Pay checkout.");
            setProcessing(false);
            return;
          }

          const { error: confirmError, paymentIntent } = await stripe.confirmCardPayment(
            data.clientSecret,
            { payment_method: ev.paymentMethod.id },
            { handleActions: false }
          );

          if (confirmError) {
            ev.complete("fail");
            current.onError(confirmError.message || "Apple Pay payment failed.");
            setProcessing(false);
            return;
          }

          ev.complete("success");

          if (paymentIntent?.status === "requires_action") {
            const { error: actionErr } = await stripe.confirmCardPayment(data.clientSecret);
            if (actionErr) {
              current.onError(actionErr.message || "Payment authentication failed.");
              setProcessing(false);
              return;
            }
          }

          window.location.assign(`/tickets/order/${encodeURIComponent(data.paymentIntentId)}`);
        } catch (err: unknown) {
          ev.complete("fail");
          current.onError(err instanceof Error && err.message ? err.message : "Apple Pay checkout failed.");
          setProcessing(false);
        }
      });

      prRef.current = pr;
      setWalletKind(canPay.applePay ? "applePay" : "wallet");
    });

    return () => {
      cancelled = true;
    };
  }, [label, totalCents]);

  if (!walletKind || totalCents <= 0) return null;

  const handleClick = () => {
    if (!prRef.current || disabled || processing) return;
    prRef.current.show();
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled || processing}
      className="w-full py-3.5 rounded-2xl bg-black hover:bg-zinc-950 disabled:opacity-50 text-white border border-white/25 font-bold text-sm flex items-center justify-center gap-2 shadow-lg transition-all active:scale-[0.99]"
      aria-label={walletKind === "applePay" ? "Pay with Apple Pay" : "Express Wallet Checkout"}
    >
      {processing ? (
        <Loader2 size={16} className="animate-spin" />
      ) : walletKind === "applePay" ? (
        <>
          <span>Pay with</span>
          <svg className="w-4 h-4 fill-current -mr-1" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
          </svg>
          <span className="font-semibold tracking-tight">Pay</span>
        </>
      ) : (
        <span>Express Wallet Pay</span>
      )}
    </button>
  );
}
