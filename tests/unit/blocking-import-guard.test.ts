import test from "node:test";
import assert from "node:assert/strict";
import {
  blockingImportPayloadSchema,
  hasValidImportBearerToken,
} from "../../app/lib/blocking-import-guard.ts";

test("hasValidImportBearerToken fails closed and compares constant-time", () => {
  const token = "super-secret-import-token-123456";
  assert.equal(hasValidImportBearerToken(`Bearer ${token}`, token), true);
  assert.equal(hasValidImportBearerToken(`Bearer wrong-token-1234567890123`, token), false);
  assert.equal(hasValidImportBearerToken(`Bearer ${token}`, undefined), false);
  assert.equal(hasValidImportBearerToken(`Bearer short-token`, "short-token"), false);
  assert.equal(hasValidImportBearerToken(token, token), false);
  assert.equal(hasValidImportBearerToken(null, token), false);
});

test("blockingImportPayloadSchema accepts she-stoops-blocking.json shape and rejects missing identifiers", () => {
  const ok = blockingImportPayloadSchema.safeParse({
    productionTitle: "She Stoops to Conquer",
    scenes: [
      {
        sceneName: "Act I, Scene 1: Hardcastle's Chamber",
        blockingData: { setPieces: [], beats: [] },
      },
    ],
  });
  assert.equal(ok.success, true);

  const missingProd = blockingImportPayloadSchema.safeParse({
    scenes: [{ sceneName: "Scene 1", blockingData: {} }],
  });
  assert.equal(missingProd.success, false);

  const missingSceneKey = blockingImportPayloadSchema.safeParse({
    productionTitle: "She Stoops to Conquer",
    scenes: [{ blockingData: {} }],
  });
  assert.equal(missingSceneKey.success, false);
});
