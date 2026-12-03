// app/api/tickets/apple-pay-intent/route.ts
// Creates a Stripe PaymentIntent for 1-tap Apple Pay / Express Wallet ticket checkout.

import { NextRequest, NextResponse } from "next/server";
import { isPostgresEnabled } from "@/db";
import { getStripeClient } from "@/app/lib/stripe-helpers";
import {
  attachStripeSessionToOrderPg,
  createPendingTicketOrderPg,
  getPerformanceForCheckoutPg,
  getPerformanceSeatingMapPg,
} from "@/app/lib/db/tickets-repo";
import { validatePromoCodePg } from "@/app/lib/db/phase2-repo";
import {
  MAX_TICKETS_PER_ORDER,
  validateTicketOrderRequest,
} from "@/app/lib/ticketing-helpers";
import {
  formatShortSeatTag,
  isSeatUnavailable,
  validateRequestedSeats,
} from "@/app/lib/seat-picker-helpers";
import { ticketingConflictFromError } from "@/app/lib/ticketing-integrity";

export async function POST(req: NextRequest) {
  if (!isPostgresEnabled()) {
    return NextResponse.json({ error: "Ticketing requires PostgreSQL." }, { status: 503 });
  }

  try {
    const body = await req.json();
    const tenant = typeof body.tenant === "string" ? body.tenant.trim().toLowerCase() : "";
    const performanceId = Number(body.performanceId);
    const referredByPersonId = body.referredByPersonId ? Number(body.referredByPersonId) : null;

    if (!tenant || !Number.isInteger(performanceId) || performanceId <= 0) {
      return NextResponse.json(
        { error: "Valid tenant and performanceId are required." },
        { status: 400 }
      );
    }

    const perfContext = await getPerformanceForCheckoutPg(tenant, performanceId);
    if (!perfContext) {
      return NextResponse.json({ error: "Performance not found." }, { status: 404 });
    }

    const validation = validateTicketOrderRequest({
      quantity: body.quantity,
      remainingSeats: perfContext.remainingSeats,
      salesOpen: perfContext.performance.salesOpen,
      unitPriceDollars: perfContext.unitPriceDollars,
      buyerName: body.buyerName,
      buyerEmail: body.buyerEmail,
    });

    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const rawSeatIds: number[] = Array.isArray(body.seatIds)
      ? body.seatIds.map((id: unknown) => Number(id)).filter((id: number) => Number.isInteger(id) && id > 0)
      : [];
    let validatedSeatIds: number[] = [];
    let seatSummaryTags: string[] = [];

    const seatMap = await getPerformanceSeatingMapPg(tenant, perfContext.performance.id);
    if (seatMap?.hasSeatingMap) {
      if (rawSeatIds.length === 0) {
        return NextResponse.json(
          { error: "Please select seats on the seating map first." },
          { status: 400 }
        );
      }
      const venueSeatIds = new Set(seatMap.seats.map((s) => s.id));
      const unavailableSeatIds = new Set(
        seatMap.seats.filter((s) => isSeatUnavailable(s.availability)).map((s) => s.id)
      );
      const seatCheck = validateRequestedSeats({
        requestedSeatIds: rawSeatIds,
        venueSeatIds,
        unavailableSeatIds,
        maxPerOrder: MAX_TICKETS_PER_ORDER,
      });
      if (!seatCheck.ok) {
        return NextResponse.json(
          { error: seatCheck.error, conflictSeatIds: seatCheck.conflictSeatIds },
          { status: seatCheck.conflictSeatIds ? 409 : 400 }
        );
      }
      if (seatCheck.seatIds.length !== validation.quantity) {
        return NextResponse.json(
          { error: "Selected seat count must match ticket quantity." },
          { status: 400 }
        );
      }
      validatedSeatIds = seatCheck.seatIds;
      const seatLookup = new Map(seatMap.seats.map((s) => [s.id, s]));
      seatSummaryTags = validatedSeatIds
        .map((id) => seatLookup.get(id))
        .filter((s): s is NonNullable<typeof s> => Boolean(s))
        .map((s) => formatShortSeatTag(s));
    }

    const rawPromo = typeof body.promoCode === "string" ? body.promoCode.trim() : "";
    let finalUnitCents = validation.unitPriceCents;
    let finalTotalCents = validation.totalCents;
    let appliedPromo: { promoId: number; code: string; discountCents: number } | null = null;

    if (rawPromo) {
      const promoRes = await validatePromoCodePg(
        tenant,
        rawPromo,
        validation.unitPriceCents,
        validation.quantity
      );
      if (!promoRes.ok) {
        return NextResponse.json({ error: promoRes.error }, { status: 400 });
      }
      finalTotalCents = promoRes.totalCents;
      finalUnitCents = promoRes.effectiveUnitCents;
      appliedPromo = {
        promoId: promoRes.promoId,
        code: promoRes.code,
        discountCents: promoRes.discountCents,
      };
    }

    if (finalTotalCents <= 0) {
      return NextResponse.json(
        { error: "Use standard checkout for $0 comp promo orders." },
        { status: 400 }
      );
    }

    const order = await createPendingTicketOrderPg({
      organizationId: perfContext.org.id,
      productionId: perfContext.production.id,
      performanceId: perfContext.performance.id,
      referredByExternalPersonId:
        referredByPersonId && Number.isInteger(referredByPersonId) && referredByPersonId > 0
          ? referredByPersonId
          : null,
      buyerName: validation.buyerName,
      buyerEmail: validation.buyerEmail,
      quantity: validation.quantity,
      unitPriceCents: finalUnitCents,
      totalCents: finalTotalCents,
      promoCodeId: appliedPromo?.promoId ?? null,
      seatIds: validatedSeatIds,
    });

    const stripe = getStripeClient();
    const description = [
      `${perfContext.production.title} — ${perfContext.performance.label || "General Admission"}`,
      seatSummaryTags.length > 0 ? `Seats: ${seatSummaryTags.join(", ")}` : `${validation.quantity} Ticket(s)`,
    ].join(" • ");

    const paymentIntent = await stripe.paymentIntents.create({
      amount: finalTotalCents,
      currency: "usd",
      automatic_payment_methods: { enabled: true },
      receipt_email: validation.buyerEmail,
      description,
      metadata: {
        type: "ticket_order",
        tenant: perfContext.org.slug,
        orderId: String(order.id),
        productionId: String(perfContext.production.id),
        performanceId: String(perfContext.performance.id),
        ...(appliedPromo ? { promoCode: appliedPromo.code } : {}),
      },
    });

    // PaymentIntents stay pending until the webhook fulfills the order. The promo
    // use is recorded once there, so an abandoned Apple Pay sheet cannot exhaust it.
    await attachStripeSessionToOrderPg(order.id, paymentIntent.id);

    return NextResponse.json({
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
      orderId: order.id,
      totalCents: finalTotalCents,
    });
  } catch (err: unknown) {
    const conflict = ticketingConflictFromError(err);
    if (conflict) {
      return NextResponse.json({ error: conflict.error }, { status: 409 });
    }
    console.error("[Tickets Apple Pay Intent] Error:", err);
    const message = err instanceof Error ? err.message : "Unable to initialize Apple Pay checkout.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
