import crypto from "node:crypto";
import { z } from "zod";

export const blockingImportSceneSchema = z.object({
  sceneId: z.number().int().positive().optional(),
  sceneName: z.string().trim().min(1).max(200).optional(),
  blockingData: z.record(z.string(), z.unknown()),
}).refine(
  (s) => s.sceneId !== undefined || s.sceneName !== undefined,
  { message: "Each scene requires either sceneId or sceneName." }
);

export const blockingImportPayloadSchema = z.object({
  tenant: z.string().trim().min(1).max(80).optional(),
  productionId: z.number().int().positive().optional(),
  productionTitle: z.string().trim().min(1).max(200).optional(),
  scenes: z.array(blockingImportSceneSchema).min(1).max(100),
}).refine(
  (p) => p.productionId !== undefined || p.productionTitle !== undefined,
  { message: "Provide either productionId or productionTitle." }
);

export type BlockingImportPayload = z.infer<typeof blockingImportPayloadSchema>;

/**
 * Constant-time Bearer token check against `BLOCKING_IMPORT_TOKEN`.
 * Fails closed whenever the env var is missing or shorter than 16 chars.
 */
export function hasValidImportBearerToken(
  authHeader: string | null | undefined,
  configuredToken: string | null | undefined
): boolean {
  const expected = typeof configuredToken === "string" ? configuredToken.trim() : "";
  if (expected.length < 16) return false;
  if (!authHeader || !authHeader.startsWith("Bearer ")) return false;
  const provided = authHeader.slice("Bearer ".length).trim();
  if (!provided) return false;

  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}
