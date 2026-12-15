import { NextResponse } from "next/server";

/**
 * Serves Apple Pay domain verification file for Stripe Express Checkout across
 * open-backstage.org and all tenant subdomains (*.open-backstage.org).
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const association = (process.env.STRIPE_APPLE_PAY_DOMAIN_ASSOCIATION || "").trim();
  if (!association) {
    return new NextResponse("Apple Pay domain association not configured.", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  return new NextResponse(association, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
