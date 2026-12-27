// app/[tenant]/tickets/order/[sessionId]/page.tsx
import QRCode from "qrcode";
import Link from "next/link";
import { isPostgresEnabled } from "@/db";
import {
  fulfillTicketOrderPg,
  getTicketOrderBySessionIdPg,
} from "@/app/lib/db/tickets-repo";
import { getOrganizationBrandingPg } from "@/app/lib/db/phase4-repo";
import {
  getDonationByPaymentIntentPg,
  recordPaidDonationPg,
} from "@/app/lib/db/donors-repo";
import {
  parseTicketDonationMetadata,
  subtractDonationFromPaidTotal,
} from "@/app/lib/donations-helpers";
import { getStripeClient } from "@/app/lib/stripe-helpers";
import { sendTicketConfirmationEmail } from "@/app/lib/ticket-email";
import { formatPerformanceCalendarDate } from "@/app/lib/performance-date";
import OrderTicketsClient from "@/app/components/tickets/OrderTicketsClient";

export const dynamic = "force-dynamic";

export default async function TicketOrderConfirmationPage({
  params,
}: {
  params: Promise<{ tenant: string; sessionId: string }>;
}) {
  const { tenant, sessionId } = await params;

  if (!isPostgresEnabled() || !sessionId) {
    return (
      <div
        data-theme-surface="parent"
        className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-600 dark:text-zinc-400 flex items-center justify-center p-8"
      >
        Unable to load ticket order.
      </div>
    );
  }

  const [initialData, branding] = await Promise.all([
    getTicketOrderBySessionIdPg(tenant, sessionId),
    getOrganizationBrandingPg(tenant),
  ]);
  let data = initialData;
  let conflictMessage: string | null = null;
  if (!data) {
    return (
      <div
        data-theme-surface="parent"
        className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-white flex flex-col items-center justify-center p-8 text-center space-y-4"
      >
        <h1 className="text-2xl font-black">Order Not Found</h1>
        <p className="text-sm text-slate-600 dark:text-zinc-400 max-w-md">
          We couldn&apos;t find a ticket order matching this confirmation link.
        </p>
        <Link
          href="/tickets"
          className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-black uppercase tracking-widest"
        >
          Back to Box Office
        </Link>
      </div>
    );
  }

  // Fallback fulfillment if buyer lands here before Stripe webhook finishes
  if (data.order.status === "pending" && process.env.STRIPE_SECRET_KEY) {
    try {
      const { isDemoLiveStripeBlocked } = await import("@/app/lib/demo-mode");
      if (isDemoLiveStripeBlocked()) {
        throw new Error("Payments are simulated in the demo. No card is charged.");
      }
      const stripe = getStripeClient();
      let isPaid = false;
      let paymentIntentId: string | null = null;
      let paidAmountCents: number | null = null;
      let currency = "usd";
      let metadata: Record<string, string | null | undefined> | null | undefined = null;

      if (sessionId.startsWith("pi_")) {
        const pi = await stripe.paymentIntents.retrieve(sessionId);
        isPaid = pi.status === "succeeded";
        paymentIntentId = pi.id;
        paidAmountCents = pi.amount;
        currency = pi.currency || "usd";
        metadata = pi.metadata;
      } else {
        const session = await stripe.checkout.sessions.retrieve(sessionId);
        isPaid = session.payment_status === "paid";
        paymentIntentId =
          typeof session.payment_intent === "string"
            ? session.payment_intent
            : session.payment_intent?.id || null;
        paidAmountCents = session.amount_total;
        currency = session.currency || "usd";
        metadata = session.metadata;
      }

      if (isPaid) {
        const donationMeta = parseTicketDonationMetadata(metadata);
        const fulfilled = await fulfillTicketOrderPg(tenant, data.order.id, paymentIntentId, {
          paidAmountCents: subtractDonationFromPaidTotal(paidAmountCents, donationMeta),
          productionId: data.order.productionId,
          performanceId: data.order.performanceId,
        });
        if (fulfilled.success) {
          if (donationMeta) {
            await recordPaidDonationPg({
              organizationId: fulfilled.order.organizationId,
              productionId: fulfilled.order.productionId,
              donorName: donationMeta.donorName || fulfilled.order.buyerName,
              email: donationMeta.donorEmail || fulfilled.order.buyerEmail,
              amountCents: donationMeta.donationCents,
              currency,
              type: "ticket_addon",
              stripePaymentIntentId: paymentIntentId,
              isAnonymous: donationMeta.isAnonymous,
              message: donationMeta.message,
            });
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
              timeZone: branding?.timezone,
              buyerName: fulfilled.order.buyerName,
              buyerEmail: fulfilled.order.buyerEmail,
              totalCents: fulfilled.order.totalCents,
              stripeSessionId: fulfilled.order.stripeSessionId,
              tickets: fulfilled.tickets.map((t) => ({ code: t.code, holderName: t.holderName })),
            });
          }
          data = (await getTicketOrderBySessionIdPg(tenant, sessionId)) || data;
        } else if ("conflict" in fulfilled && fulfilled.conflict) {
          conflictMessage = fulfilled.error;
        }
      }
    } catch (err) {
      console.error("[TicketOrderPage] Fallback Stripe check failed:", err);
    }
  }

  const donation = data.order.stripePaymentIntentId
    ? await getDonationByPaymentIntentPg(tenant, data.order.stripePaymentIntentId)
    : null;

  const ticketsWithQr = await Promise.all(
    data.tickets.map(async (t) => ({
      id: t.id,
      code: t.code,
      holderName: t.holderName || data!.order.buyerName,
      status: t.status,
      checkedInAt: t.checkedInAt ? t.checkedInAt.toISOString() : null,
      qrDataUrl: await QRCode.toDataURL(t.qrCodeValue, {
        width: 260,
        margin: 1,
        color: { dark: "#09090b", light: "#ffffff" },
      }),
    }))
  );

  return (
    <main id="main-content" tabIndex={-1} data-theme-surface="parent" className="focus:outline-none">
      <OrderTicketsClient
        orgName={data.orgName}
        orderId={data.order.id}
        status={data.order.status}
        buyerName={data.order.buyerName}
        buyerEmail={data.order.buyerEmail}
        totalCents={data.order.totalCents}
        donationCents={donation?.amountCents ?? 0}
        productionTitle={data.productionTitle}
        productionLocation={data.productionLocation}
        performanceLabel={data.performanceLabel}
        performanceDate={formatPerformanceCalendarDate(data.performanceDate, branding?.timezone)}
        tickets={ticketsWithQr}
        conflictMessage={conflictMessage}
        logoUrl={branding?.logoUrl || ""}
        primaryColor={branding?.primaryColor || ""}
      />
    </main>
  );
}
