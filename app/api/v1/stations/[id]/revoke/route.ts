import { NextRequest } from "next/server";
import { handleStationRevoke } from "@/app/lib/station-lifecycle";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return handleStationRevoke(req, context);
}
