import { NextRequest } from "next/server";
import { handleActorHistory } from "@/app/lib/show-history-handlers";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ personId: string }> }
) {
  return handleActorHistory(req, context);
}
