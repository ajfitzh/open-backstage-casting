// app/api/v1/tickets/my-orders/route.ts
import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import {
  NO_STORE_HEADERS,
  SHIFT_SCOPES,
  shiftErrorResponse,
} from "@/app/lib/shifts-helpers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const bearer = await requireMobileBearer(req, SHIFT_SCOPES);
    const org = await getOrganizationBySlugPg(bearer.tenant);
    if (!org) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const db = getDb();
    const orders = await db
      .select({
        id: schema.ticketOrders.id,
        status: schema.ticketOrders.status,
        createdAt: schema.ticketOrders.createdAt,
      })
      .from(schema.ticketOrders)
      .where(
        and(
          eq(schema.ticketOrders.organizationId, org.id),
          eq(schema.ticketOrders.buyerEmail, bearer.email)
        )
      )
      .orderBy(desc(schema.ticketOrders.createdAt));

    return NextResponse.json(
      {
        tenant: bearer.tenant,
        orders: orders.map((order) => ({
          id: order.id,
          status: order.status,
          createdAt: order.createdAt.toISOString(),
        })),
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to load ticket orders.");
  }
}
