import { NextRequest } from "next/server";
import { handleStationPairPoll } from "@/app/lib/station-pairing";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return handleStationPairPoll(req);
}

export async function POST(req: NextRequest) {
  return handleStationPairPoll(req);
}
