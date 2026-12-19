import { NextRequest } from "next/server";
import { handleStationPairApprove } from "@/app/lib/station-pairing";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  return handleStationPairApprove(req);
}
