import { NextResponse } from "next/server";
import { listMobileQaTesterAccounts } from "@/app/lib/mobile-quick-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

export async function GET() {
  return NextResponse.json(listMobileQaTesterAccounts(), {
    status: 200,
    headers: NO_STORE_HEADERS,
  });
}
