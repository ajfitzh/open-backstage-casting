import { NextRequest, NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { demoLivePaymentsBlockedResponse, getStripeClient, parseCheckoutMetadata } from '@/app/lib/stripe-helpers';
import {
  parseBillingMetadata,
  resolvePlanFromSubscriptionStatus,
} from '@/app/lib/billing-plans';
import { isPostgresEnabled } from '@/db';
import { markAuditionPaidPg } from '@/app/lib/db/casting-repo';
import { updateOrganizationBillingPg } from '@/app/lib/db/core-repo';
import { fulfillTicketOrderPg } from '@/app/lib/db/tickets-repo';
import { parseTicketOrderMetadata } from '@/app/lib/ticketing-helpers';
import { sendTicketConfirmationEmail } from '@/app/lib/ticket-email';
import { parseClassEnrollmentMetadata } from '@/app/lib/phase3-helpers';
import { enrollStudentInClassPg } from '@/app/lib/db/phase3-repo';
import { recordPaidDonationPg } from '@/app/lib/db/donors-repo';
import { parseTicketDonationMetadata } from '@/app/lib/donations-helpers';
import { sendOpsAlert } from '@/app/lib/ops-alerts';

async function issueConflictAutoRefund(params: {
  paymentIntentId: string | null;
  tenant: string;
  orderId: number;
  conflictReason: 'ticket_seat_conflict' | 'promo_usage_cap';
  eventType: string;
}): Promise<{ refunded: boolean; refundId: string | null }> {
  if (!params.paymentIntentId) {
    console.error('[Stripe Webhook] Auto-refund skipped: missing payment_intent', {
      tenant: params.tenant,
      orderId: params.orderId,
      conflictReason: params.conflictReason,
      eventType: params.eventType,
    });
    return { refunded: false, refundId: null };
  }

  try {
    const stripe = getStripeClient();
    const refund = await stripe.refunds.create(
      {
        payment_intent: params.paymentIntentId,
        metadata: {
          tenant: params.tenant,
          orderId: String(params.orderId),
          conflictReason: params.conflictReason,
        },
      },
      {
        idempotencyKey: `conflict-refund-${params.tenant}-${params.orderId}-${params.paymentIntentId}`,
      }
    );
    console.warn('[Stripe Webhook] Issued automatic refund for ticket fulfillment conflict', {
      tenant: params.tenant,
      orderId: params.orderId,
      paymentIntentId: params.paymentIntentId,
      conflictReason: params.conflictReason,
      eventType: params.eventType,
      refundId: refund.id,
      refundStatus: refund.status,
    });
    return { refunded: true, refundId: refund.id };
  } catch (refundErr: unknown) {
    const errMessage = refundErr instanceof Error ? refundErr.message : String(refundErr);
    console.error('[Stripe Webhook] Automatic refund failed for ticket fulfillment conflict', {
      tenant: params.tenant,
      orderId: params.orderId,
      paymentIntentId: params.paymentIntentId,
      conflictReason: params.conflictReason,
      eventType: params.eventType,
      error: errMessage,
    });
    void sendOpsAlert({
      source: 'stripe-webhook',
      severity: 'error',
      title: 'Automatic conflict refund failed',
      message: errMessage,
      fingerprint: `stripe-refund-fail:${params.tenant}:${params.conflictReason}`,
      metadata: {
        tenant: params.tenant,
        orderId: params.orderId,
        eventType: params.eventType,
        conflictReason: params.conflictReason,
      },
    });
    return { refunded: false, refundId: null };
  }
}

const MAX_STRIPE_WEBHOOK_BODY_BYTES = 512 * 1024;

export async function POST(req: NextRequest) {
  const signature = req.headers.get('stripe-signature');
  if (!signature) {
    return NextResponse.json({ error: 'Missing stripe-signature header.' }, { status: 400 });
  }

  const contentLengthHeader = req.headers.get('content-length');
  if (contentLengthHeader) {
    const parsedLength = Number(contentLengthHeader);
    if (Number.isFinite(parsedLength) && parsedLength > MAX_STRIPE_WEBHOOK_BODY_BYTES) {
      return NextResponse.json({ error: 'Webhook payload too large.' }, { status: 400 });
    }
  }

  const blocked = demoLivePaymentsBlockedResponse();
  if (blocked) {
    return NextResponse.json(blocked, { status: 409 });
  }

  const rawBody = await req.text();
  if (rawBody.length > MAX_STRIPE_WEBHOOK_BODY_BYTES) {
    return NextResponse.json({ error: 'Webhook payload too large.' }, { status: 400 });
  }

  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.error('[Stripe Webhook] Missing STRIPE_WEBHOOK_SECRET.');
    void sendOpsAlert({
      source: 'stripe-webhook',
      severity: 'error',
      title: 'Missing STRIPE_WEBHOOK_SECRET configuration',
      message: 'Received Stripe webhook but STRIPE_WEBHOOK_SECRET is unset.',
      fingerprint: 'stripe-webhook:missing-secret',
    });
    return NextResponse.json({ error: 'Invalid Stripe signature.' }, { status: 401 });
  }

  let event: Stripe.Event;
  try {
    const stripe = getStripeClient();
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "unknown error";
    console.error('[Stripe Webhook] Signature verification failed:', message);
    return NextResponse.json({ error: 'Invalid Stripe signature.' }, { status: 400 });
  }

  try {
    // 1. ORGANIZATION SAAS SUBSCRIPTION LIFECYCLE
    if (
      event.type === 'customer.subscription.updated' ||
      event.type === 'customer.subscription.deleted'
    ) {
      const subscription = event.data.object as Stripe.Subscription;
      const billingMeta = parseBillingMetadata(subscription.metadata);
      if (!billingMeta || !isPostgresEnabled()) {
        return NextResponse.json({ received: true, skipped: 'no_org_subscription_metadata' });
      }

      const effectivePlan =
        event.type === 'customer.subscription.deleted'
          ? 'starter'
          : resolvePlanFromSubscriptionStatus(subscription.status, billingMeta.planId);

      const periodEndUnix = (subscription as Stripe.Subscription & { current_period_end?: unknown })
        .current_period_end;
      const currentPeriodEnd =
        typeof periodEndUnix === 'number' ? new Date(periodEndUnix * 1000).toISOString() : null;

      await updateOrganizationBillingPg(billingMeta.tenant, {
        plan: effectivePlan,
        stripeCustomerId:
          typeof subscription.customer === 'string'
            ? subscription.customer
            : subscription.customer?.id || null,
        stripeSubscriptionId: subscription.id,
        subscriptionStatus: subscription.status,
        currentPeriodEnd,
      });

      return NextResponse.json({
        received: true,
        updatedOrg: { tenant: billingMeta.tenant, plan: effectivePlan, status: subscription.status },
      });
    }

    // 1B. EXPRESS APPLE PAY / PAYMENT INTENT FULFILLMENT (Tickets)
    if (event.type === 'payment_intent.succeeded') {
      const paymentIntent = event.data.object as Stripe.PaymentIntent;
      const ticketMeta = parseTicketOrderMetadata(paymentIntent.metadata);
      if (!ticketMeta) {
        return NextResponse.json({ received: true, skipped: 'non_ticket_payment_intent' });
      }
      if (!isPostgresEnabled()) {
        void sendOpsAlert({
          source: 'stripe-webhook',
          severity: 'error',
          title: 'PostgreSQL disabled during ticket fulfillment',
          message: 'Received payment_intent.succeeded for a ticket order while Postgres is disabled.',
          fingerprint: 'stripe-webhook:postgres-disabled',
          metadata: { eventType: event.type, tenant: ticketMeta.tenant, orderId: ticketMeta.orderId },
        });
        return NextResponse.json({ error: 'PostgreSQL required for ticket fulfillment.' }, { status: 500 });
      }

      const donationMeta = parseTicketDonationMetadata(paymentIntent.metadata);
      const fulfilled = await fulfillTicketOrderPg(
        ticketMeta.tenant,
        ticketMeta.orderId,
        paymentIntent.id,
        {
          paidAmountCents: paymentIntent.amount - (donationMeta?.donationCents ?? 0),
          productionId: ticketMeta.productionId,
          performanceId: ticketMeta.performanceId,
        }
      );
      if (!fulfilled.success) {
        console.error('[Stripe Webhook] Apple Pay ticket fulfillment failed:', fulfilled.error);
        if (fulfilled.error.includes('does not match')) {
          return NextResponse.json({ received: true, skipped: 'ticket_payment_mismatch' });
        }
        if ('conflict' in fulfilled && fulfilled.conflict) {
          const conflictReason =
            fulfilled.conflict === 'seat' ? 'ticket_seat_conflict' : 'promo_usage_cap';
          const refund = await issueConflictAutoRefund({
            paymentIntentId: paymentIntent.id,
            tenant: ticketMeta.tenant,
            orderId: ticketMeta.orderId,
            conflictReason,
            eventType: event.type,
          });
          return NextResponse.json({
            received: true,
            skipped: conflictReason,
            refunded: refund.refunded,
            ...(refund.refundId ? { refundId: refund.refundId } : {}),
          });
        }
        void sendOpsAlert({
          source: 'stripe-webhook',
          severity: 'error',
          title: 'Apple Pay ticket fulfillment failed',
          message: fulfilled.error,
          fingerprint: `stripe-ticket-fulfill:${ticketMeta.tenant}:${event.type}`,
          metadata: { eventType: event.type, tenant: ticketMeta.tenant, orderId: ticketMeta.orderId },
        });
        return NextResponse.json({ error: fulfilled.error }, { status: 500 });
      }

      if (donationMeta) {
        const donationRes = await recordPaidDonationPg({
          organizationId: fulfilled.order.organizationId,
          productionId: fulfilled.order.productionId,
          donorName: donationMeta.donorName || fulfilled.order.buyerName,
          email: donationMeta.donorEmail || fulfilled.order.buyerEmail,
          amountCents: donationMeta.donationCents,
          currency: paymentIntent.currency || 'usd',
          type: 'ticket_addon',
          stripePaymentIntentId: paymentIntent.id,
          isAnonymous: donationMeta.isAnonymous,
          message: donationMeta.message,
        });
        if (!donationRes.success) {
          console.error('[Stripe Webhook] Failed to record ticket add-on donation:', donationRes.error);
          void sendOpsAlert({
            source: 'stripe-webhook',
            severity: 'error',
            title: 'Ticket add-on donation record failed',
            message: donationRes.error,
            fingerprint: `stripe-donation-record:${ticketMeta.tenant}`,
            metadata: { eventType: event.type, tenant: ticketMeta.tenant, orderId: ticketMeta.orderId },
          });
        }
      }

      if (!fulfilled.order.emailSentAt) {
        await sendTicketConfirmationEmail({
          orderId: fulfilled.order.id,
          orgName: fulfilled.orgName,
          orgSlug: fulfilled.orgSlug,
          productionTitle: fulfilled.productionTitle,
          productionLocation: fulfilled.productionLocation,
          performanceLabel: fulfilled.performanceLabel,
          performanceDate: fulfilled.performanceDate,
          timeZone: fulfilled.orgTimezone,
          buyerName: fulfilled.order.buyerName,
          buyerEmail: fulfilled.order.buyerEmail,
          totalCents: fulfilled.order.totalCents,
          stripeSessionId: fulfilled.order.stripeSessionId,
          tickets: fulfilled.tickets.map((t) => ({ code: t.code, holderName: t.holderName })),
        });
      }

      return NextResponse.json({
        received: true,
        fulfilledTicketOrder: {
          tenant: ticketMeta.tenant,
          orderId: ticketMeta.orderId,
          ticketCount: fulfilled.tickets.length,
        },
        ...(donationMeta ? { recordedDonationCents: donationMeta.donationCents } : {}),
      });
    }

    // 2. CHECKOUT SESSION COMPLETION (SaaS Subscription OR Cast Production Fee)
    if (
      event.type === 'checkout.session.completed' ||
      event.type === 'checkout.session.async_payment_succeeded'
    ) {
      const session = event.data.object as Stripe.Checkout.Session;

      // 2A. Organization SaaS Subscription Checkout
      const billingMeta = parseBillingMetadata(session.metadata);
      if (billingMeta && session.mode === 'subscription') {
        if (isPostgresEnabled()) {
          await updateOrganizationBillingPg(billingMeta.tenant, {
            plan: billingMeta.planId,
            stripeCustomerId:
              typeof session.customer === 'string'
                ? session.customer
                : session.customer?.id || null,
            stripeSubscriptionId:
              typeof session.subscription === 'string'
                ? session.subscription
                : session.subscription?.id || null,
            subscriptionStatus: 'active',
          });
        }
        return NextResponse.json({
          received: true,
          updatedOrg: { tenant: billingMeta.tenant, plan: billingMeta.planId },
        });
      }

      // 2B. General Admission Ticket Order Checkout
      const ticketMeta = parseTicketOrderMetadata(session.metadata);
      if (ticketMeta) {
        if (event.type === 'checkout.session.completed' && session.payment_status !== 'paid') {
          return NextResponse.json({ received: true, skipped: 'ticket_payment_pending' });
        }
        if (!isPostgresEnabled()) {
          void sendOpsAlert({
            source: 'stripe-webhook',
            severity: 'error',
            title: 'PostgreSQL disabled during ticket checkout fulfillment',
            message: 'Received ticket checkout completion while Postgres is disabled.',
            fingerprint: 'stripe-webhook:postgres-disabled',
            metadata: { eventType: event.type, tenant: ticketMeta.tenant, orderId: ticketMeta.orderId },
          });
          return NextResponse.json({ error: 'PostgreSQL required for ticket fulfillment.' }, { status: 500 });
        }

        const paymentIntentId =
          typeof session.payment_intent === 'string'
            ? session.payment_intent
            : session.payment_intent?.id || null;

        if (typeof session.amount_total !== 'number') {
          console.error('[Stripe Webhook] Ticket checkout is missing amount_total.');
          return NextResponse.json({ received: true, skipped: 'ticket_amount_missing' });
        }

        const donationMeta = parseTicketDonationMetadata(session.metadata);
        const fulfilled = await fulfillTicketOrderPg(
          ticketMeta.tenant,
          ticketMeta.orderId,
          paymentIntentId,
          {
            paidAmountCents: session.amount_total - (donationMeta?.donationCents ?? 0),
            productionId: ticketMeta.productionId,
            performanceId: ticketMeta.performanceId,
          }
        );
        if (!fulfilled.success) {
          console.error('[Stripe Webhook] Ticket fulfillment failed:', fulfilled.error);
          if (fulfilled.error.includes('does not match')) {
            return NextResponse.json({ received: true, skipped: 'ticket_payment_mismatch' });
          }
          if ('conflict' in fulfilled && fulfilled.conflict) {
            const conflictReason =
              fulfilled.conflict === 'seat' ? 'ticket_seat_conflict' : 'promo_usage_cap';
            const refund = await issueConflictAutoRefund({
              paymentIntentId,
              tenant: ticketMeta.tenant,
              orderId: ticketMeta.orderId,
              conflictReason,
              eventType: event.type,
            });
            return NextResponse.json({
              received: true,
              skipped: conflictReason,
              refunded: refund.refunded,
              ...(refund.refundId ? { refundId: refund.refundId } : {}),
            });
          }
          void sendOpsAlert({
            source: 'stripe-webhook',
            severity: 'error',
            title: 'Ticket checkout fulfillment failed',
            message: fulfilled.error,
            fingerprint: `stripe-ticket-fulfill:${ticketMeta.tenant}:${event.type}`,
            metadata: { eventType: event.type, tenant: ticketMeta.tenant, orderId: ticketMeta.orderId },
          });
          return NextResponse.json({ error: fulfilled.error }, { status: 500 });
        }

        if (donationMeta) {
          const donationRes = await recordPaidDonationPg({
            organizationId: fulfilled.order.organizationId,
            productionId: fulfilled.order.productionId,
            donorName: donationMeta.donorName || fulfilled.order.buyerName,
            email: donationMeta.donorEmail || fulfilled.order.buyerEmail,
            amountCents: donationMeta.donationCents,
            currency: session.currency || 'usd',
            type: 'ticket_addon',
            stripePaymentIntentId: paymentIntentId,
            isAnonymous: donationMeta.isAnonymous,
            message: donationMeta.message,
          });
          if (!donationRes.success) {
            console.error('[Stripe Webhook] Failed to record ticket add-on donation:', donationRes.error);
            void sendOpsAlert({
              source: 'stripe-webhook',
              severity: 'error',
              title: 'Ticket add-on donation record failed',
              message: donationRes.error,
              fingerprint: `stripe-donation-record:${ticketMeta.tenant}`,
              metadata: { eventType: event.type, tenant: ticketMeta.tenant, orderId: ticketMeta.orderId },
            });
          }
        }

        if (!fulfilled.order.emailSentAt) {
          await sendTicketConfirmationEmail({
            orderId: fulfilled.order.id,
            orgName: fulfilled.orgName,
            orgSlug: fulfilled.orgSlug,
            productionTitle: fulfilled.productionTitle,
            productionLocation: fulfilled.productionLocation,
            performanceLabel: fulfilled.performanceLabel,
            performanceDate: fulfilled.performanceDate,
            timeZone: fulfilled.orgTimezone,
            buyerName: fulfilled.order.buyerName,
            buyerEmail: fulfilled.order.buyerEmail,
            totalCents: fulfilled.order.totalCents,
            stripeSessionId: fulfilled.order.stripeSessionId,
            tickets: fulfilled.tickets.map((t) => ({ code: t.code, holderName: t.holderName })),
          });
        }

        return NextResponse.json({
          received: true,
          fulfilledTicketOrder: {
            tenant: ticketMeta.tenant,
            orderId: ticketMeta.orderId,
            ticketCount: fulfilled.tickets.length,
          },
          ...(donationMeta ? { recordedDonationCents: donationMeta.donationCents } : {}),
        });
      }

      // 2B-2. Academy Class Tuition Enrollment Checkout
      const classMeta = parseClassEnrollmentMetadata(session.metadata);
      if (classMeta) {
        if (event.type === 'checkout.session.completed' && session.payment_status !== 'paid') {
          return NextResponse.json({ received: true, skipped: 'class_payment_pending' });
        }
        if (isPostgresEnabled()) {
          if (
            typeof session.amount_total === 'number' &&
            session.amount_total !== classMeta.paidCents
          ) {
            console.error('[Stripe Webhook] Class payment amount does not match enrollment metadata.');
            return NextResponse.json({ received: true, skipped: 'class_amount_mismatch' });
          }
          const res = await enrollStudentInClassPg(classMeta.tenant, {
            classId: classMeta.classId,
            studentId: classMeta.studentId,
            status: 'enrolled',
            paidCents: classMeta.paidCents,
            stripeSessionId: session.id,
          });
          if (!res.success) {
            void sendOpsAlert({
              source: 'stripe-webhook',
              severity: 'error',
              title: 'Class tuition enrollment failed',
              message: res.error,
              fingerprint: `stripe-class-enroll:${classMeta.tenant}`,
              metadata: {
                eventType: event.type,
                tenant: classMeta.tenant,
                classId: classMeta.classId,
                studentId: classMeta.studentId,
              },
            });
            return NextResponse.json({ error: res.error }, { status: 500 });
          }
        }
        return NextResponse.json({
          received: true,
          enrolledClass: { tenant: classMeta.tenant, classId: classMeta.classId, studentId: classMeta.studentId },
        });
      }

      // 2C. Cast Production Fee Payment
      if (event.type === 'checkout.session.completed' && session.payment_status !== 'paid') {
        return NextResponse.json({ received: true, skipped: 'payment_pending' });
      }

      const parsed = parseCheckoutMetadata(session.metadata);
      if (!parsed) {
        return NextResponse.json({ received: true, skipped: 'no_audition_metadata' });
      }

      try {
        const pgRes = await markAuditionPaidPg(parsed.tenant, parsed.auditionId);
        if (!pgRes.success) {
          console.error('[Stripe Webhook] Failed to update Postgres audition row:', pgRes.error);
          void sendOpsAlert({
            source: 'stripe-webhook',
            severity: 'error',
            title: 'Audition fee fulfillment failed',
            message: pgRes.error,
            fingerprint: `stripe-audition-fee:${parsed.tenant}`,
            metadata: { eventType: event.type, tenant: parsed.tenant, auditionId: parsed.auditionId },
          });
          return NextResponse.json({ error: pgRes.error }, { status: 500 });
        }
        return NextResponse.json({
          received: true,
          updated: { tenant: parsed.tenant, auditionId: parsed.auditionId },
        });
      } catch (error) {
        console.error('[Stripe Webhook] Payment fulfillment error:', error);
        void sendOpsAlert({
          source: 'stripe-webhook',
          severity: 'error',
          title: 'Audition fee fulfillment threw exception',
          message: error instanceof Error ? error.message : String(error),
          fingerprint: `stripe-audition-exception:${parsed.tenant}`,
          metadata: { eventType: event.type, tenant: parsed.tenant, auditionId: parsed.auditionId },
        });
        return NextResponse.json({ error: 'Failed to process payment fulfillment.' }, { status: 500 });
      }
    }

    return NextResponse.json({ received: true });
  } catch (error: unknown) {
    console.error('[Stripe Webhook] Unhandled webhook processing error:', error);
    void sendOpsAlert({
      source: 'stripe-webhook',
      severity: 'error',
      title: `Unhandled webhook error (${event.type})`,
      message: error instanceof Error ? error.message : String(error),
      fingerprint: `stripe-unhandled:${event.type}`,
      metadata: { eventType: event.type, eventId: event.id },
    });
    return NextResponse.json({ error: 'Webhook processing failed.' }, { status: 500 });
  }
}
