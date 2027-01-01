import crypto from "node:crypto";

/**
 * Constant-time Bearer token check against the single site-wide CLI/admin PAT
 * (`OPEN_BACKSTAGE_API_TOKEN`), with backward-compatible fallback to `BLOCKING_IMPORT_TOKEN`.
 * Fails closed whenever no configured token has length >= 16.
 */
export function hasValidAdminApiToken(
  authHeader: string | null | undefined,
  env: Record<string, string | undefined> = process.env
): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return false;
  const provided = authHeader.slice("Bearer ".length).trim();
  if (!provided) return false;
  const providedBuf = Buffer.from(provided, "utf8");

  const candidates = [env.OPEN_BACKSTAGE_API_TOKEN, env.BLOCKING_IMPORT_TOKEN]
    .map((val) => (typeof val === "string" ? val.trim() : ""))
    .filter((val) => val.length >= 16);

  for (const expected of candidates) {
    const expectedBuf = Buffer.from(expected, "utf8");
    if (
      expectedBuf.length === providedBuf.length &&
      crypto.timingSafeEqual(expectedBuf, providedBuf)
    ) {
      return true;
    }
  }
  return false;
}
