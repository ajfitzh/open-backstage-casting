import { NextRequest } from "next/server";
import { handleStationPairStart } from "@/app/lib/station-pairing";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  return handleStationPairStart(req);
}
