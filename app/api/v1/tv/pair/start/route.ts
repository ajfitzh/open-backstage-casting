import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { recordFailedAttempt } from "@/app/lib/auth-rate-limit";
import {
  hasUnexpiredPendingTvCode,
  hashTvPollToken,
  insertPendingTvPairing,
} from "@/app/lib/db/tv-pairing-repo";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

const PAIRING_TTL_MS = 5 * 60 * 1000;

function clientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  const hop = forwarded?.split(",")[0]?.trim();
  return hop || "unknown";
}

function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: NO_STORE_HEADERS });
}

export async function POST(req: NextRequest) {
  try {
    const raw = await req.text();
    if (raw.trim()) {
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          return jsonError("Invalid request payload.", 400);
        }
      } catch {
        return jsonError("Invalid JSON body.", 400);
      }
    }

    const limit = await recordFailedAttempt(
      "tv-pair-start:" + clientIp(req),
      10,
      10 * 60 * 1000,
      10 * 60 * 1000
    );
    if (!limit.allowed) {
      return jsonError("Too many pairing attempts. Try again later.", 429);
    }

    const expiresAt = new Date(Date.now() + PAIRING_TTL_MS);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
      if (await hasUnexpiredPendingTvCode(code, new Date())) {
        continue;
      }
      const pollToken = crypto.randomBytes(32).toString("base64url");
      const created = await insertPendingTvPairing({
        code,
        pollTokenHash: hashTvPollToken(pollToken),
        expiresAt,
      });
      return NextResponse.json(
        {
          code: created.code,
          pollToken,
          expiresAt: created.expiresAt.toISOString(),
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    return jsonError("Could not start pairing.", 500);
  } catch {
    return jsonError("Could not start pairing.", 500);
  }
}
