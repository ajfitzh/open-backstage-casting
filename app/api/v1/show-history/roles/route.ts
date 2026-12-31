import { NextRequest } from "next/server";
import { handleRoleHistory } from "@/app/lib/show-history-handlers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return handleRoleHistory(req);
}
