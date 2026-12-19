import { NextRequest } from "next/server";
import { handleStationHeartbeat } from "@/app/lib/station-lifecycle";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  return handleStationHeartbeat(req);
}
