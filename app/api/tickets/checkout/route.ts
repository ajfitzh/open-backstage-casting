// app/api/tickets/checkout/route.ts
// Public general-admission ticket Stripe Checkout endpoint.

import { NextRequest, NextResponse } from "next/server";
import { isPostgresEnabled } from "@/db";
import { demoLivePaymentsBlockedResponse, getStripeClient } from "@/app/lib/stripe-helpers";
import {
  attachStripeSessionToOrderPg,
  createPendingTicketOrderPg,
  getPerformanceForCheckoutPg,
  getPerformanceSeatingMapPg,
} from "@/app/lib/db/tickets-repo";
import { sellDoorTicketsPg, validatePromoCodePg } from "@/app/lib/db/phase2-repo";
import {
  MAX_TICKETS_PER_ORDER,
  validateTicketOrderRequest,
} from "@/app/lib/ticketing-helpers";
import { promoUsesToRecord } from "@/app/lib/phase2-helpers";
import {
  formatShortSeatTag,
  isSeatUnavailable,
  validateRequestedSeats,
} from "@/app/lib/seat-picker-helpers";
import { ticketingConflictFromError } from "@/app/lib/ticketing-integrity";
import {
  formatPerformanceCalendarDate,
  orgTimezoneFromSettings,
} from "@/app/lib/performance-date";
import {
  MAX_DONATION_MESSAGE_LENGTH,
  validateOptionalDonationCents,
} from "@/app/lib/donations-helpers";

const MAX_CHECKOUT_BODY_BYTES = 64 * 1024;

export async function POST(req: NextRequest) {
  const blocked = demoLivePaymentsBlockedResponse();
  if (blocked) {
    return NextResponse.json(blocked, { status: 409 });
  }
  if (!isPostgresEnabled()) {
    return NextResponse.json({ error: "Ticketing requires PostgreSQL." }, { status: 503 });
  }

  const contentLengthHeader = req.headers.get("content-length");
  if (contentLengthHeader) {
    const parsedLength = Number(contentLengthHeader);
    if (Number.isFinite(parsedLength) && parsedLength > MAX_CHECKOUT_BODY_BYTES) {
      return NextResponse.json({ error: "Request payload too large." }, { status: 400 });
    }
  }

  let body: Record<string, unknown>;
  try {
    const rawText = await req.text();
    if (rawText.length > MAX_CHECKOUT_BODY_BYTES) {
      return NextResponse.json({ error: "Request payload too large." }, { status: 400 });
    }
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }
    body = parsed;
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  try {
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

    // Optional Reserved Seat Validation (when venue has a seating map configured)
    const rawSeatIds: number[] = Array.isArray(body.seatIds)
      ? body.seatIds.map((id: unknown) => Number(id)).filter((id: number) => Number.isInteger(id) && id > 0)
      : [];
    let validatedSeatIds: number[] = [];
    let seatSummaryTags: string[] = [];

    const seatMap = await getPerformanceSeatingMapPg(tenant, perfContext.performance.id);
    if (seatMap?.hasSeatingMap && rawSeatIds.length > 0) {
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

    const donationCheck = validateOptionalDonationCents(body.donationCents);
    if (!donationCheck.valid) {
      return NextResponse.json({ error: donationCheck.error }, { status: 400 });
    }
    const donationCents = donationCheck.amountCents;
    const donationIsAnonymous = Boolean(body.donationIsAnonymous);
    const donationMessage =
      typeof body.donationMessage === "string"
        ? body.donationMessage.trim().slice(0, MAX_DONATION_MESSAGE_LENGTH)
        : "";

    // 100% Comp / Free Promo Code -> issue QR tickets immediately without Stripe (only when no donation add-on)
    if (finalTotalCents === 0 && donationCents === 0 && appliedPromo) {
      const compUses = promoUsesToRecord({ stage: "free_comp", hasPromo: true });
      const compOrder = await sellDoorTicketsPg(tenant, perfContext.performance.id, {
        quantity: validation.quantity,
        buyerName: validation.buyerName,
        buyerEmail: validation.buyerEmail,
        paymentMethod: "comp",
        seatIds: validatedSeatIds,
        promoCodeId: appliedPromo.promoId,
        promoUses: compUses,
      });
      if (!compOrder.success) {
        return NextResponse.json(
          { error: compOrder.error },
          { status: compOrder.conflict ? 409 : 400 }
        );
      }

      return NextResponse.json({
        compOrder: true,
        orderId: compOrder.orderId,
        tickets: compOrder.tickets,
        code: appliedPromo.code,
      });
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

    const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "localhost:3000";
    const proto = req.headers.get("x-forwarded-proto") || (host.includes("localhost") ? "http" : "https");
    const origin = `${proto}://${host}`;

    const lineItems: Array<{
      price_data: {
        currency: string;
        product_data: { name: string; description?: string };
        unit_amount: number;
      };
      quantity: number;
    }> = [
      {
        price_data: {
          currency: "usd",
          product_data: {
            name: `${perfContext.production.title} — ${perfContext.performance.label || "General Admission"}`,
            description: [
              perfContext.performance.performanceDate?.trim()
                ? formatPerformanceCalendarDate(
                    perfContext.performance.performanceDate,
                    orgTimezoneFromSettings(perfContext.org.settings)
                  )
                : null,
              perfContext.production.location || perfContext.org.name,
              seatSummaryTags.length > 0 ? `Reserved Seats: ${seatSummaryTags.join(", ")}` : null,
              appliedPromo ? `Promo ${appliedPromo.code} applied` : seatSummaryTags.length > 0 ? "Reserved QR Ticket" : "General Admission QR Ticket",
            ]
              .filter(Boolean)
              .join(" • "),
          },
          unit_amount: finalUnitCents,
        },
        quantity: validation.quantity,
      },
    ];

    if (donationCents > 0) {
      lineItems.push({
        price_data: {
          currency: "usd",
          product_data: {
            name: `Support the Show — ${perfContext.production.title}`,
            description: `Optional donation to ${perfContext.org.name}`,
          },
          unit_amount: donationCents,
        },
        quantity: 1,
      });
    }

    const stripe = getStripeClient();
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: validation.buyerEmail,
      line_items: lineItems,
      metadata: {
        type: "ticket_order",
        tenant: perfContext.org.slug,
        orderId: String(order.id),
        productionId: String(perfContext.production.id),
        performanceId: String(perfContext.performance.id),
        ...(appliedPromo ? { promoCode: appliedPromo.code } : {}),
        ...(donationCents > 0
          ? {
              donationCents: String(donationCents),
              donationDonorName: validation.buyerName.slice(0, 120),
              donationDonorEmail: validation.buyerEmail.slice(0, 120),
              donationIsAnonymous: donationIsAnonymous ? "1" : "0",
              ...(donationMessage ? { donationMessage } : {}),
            }
          : {}),
      },
      success_url: `${origin}/tickets/order/{CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/tickets?canceled=1`,
    });

    // A pending Checkout Session must not consume a limited promo. The use is
    // recorded once inside fulfillTicketOrderPg after payment succeeds.
    await attachStripeSessionToOrderPg(order.id, session.id);

    return NextResponse.json({ url: session.url, sessionId: session.id, orderId: order.id });
  } catch (err: unknown) {
    const conflict = ticketingConflictFromError(err);
    if (conflict) {
      return NextResponse.json({ error: conflict.error }, { status: 409 });
    }
    console.error("[Tickets Checkout] Error:", err);
    return NextResponse.json(
      { error: "Unable to start ticket checkout. Please try again." },
      { status: 500 }
    );
  }
}
