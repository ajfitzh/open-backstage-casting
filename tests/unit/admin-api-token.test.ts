import test from "node:test";
import assert from "node:assert/strict";
import { hasValidAdminApiToken } from "../../app/lib/admin-api-token.ts";

test("hasValidAdminApiToken accepts unified OPEN_BACKSTAGE_API_TOKEN and legacy BLOCKING_IMPORT_TOKEN", () => {
  const pat = "ob_pat_1234567890abcdef1234567890";
  const legacy = "legacy_blocking_token_9876543210";

  assert.equal(hasValidAdminApiToken(`Bearer ${pat}`, { OPEN_BACKSTAGE_API_TOKEN: pat }), true);
  assert.equal(hasValidAdminApiToken(`Bearer ${legacy}`, { BLOCKING_IMPORT_TOKEN: legacy }), true);
  assert.equal(
    hasValidAdminApiToken(`Bearer ${pat}`, { OPEN_BACKSTAGE_API_TOKEN: pat, BLOCKING_IMPORT_TOKEN: legacy }),
    true
  );
  assert.equal(
    hasValidAdminApiToken(`Bearer ${legacy}`, { OPEN_BACKSTAGE_API_TOKEN: pat, BLOCKING_IMPORT_TOKEN: legacy }),
    true
  );
  assert.equal(hasValidAdminApiToken(`Bearer wrong-token-1234567890123`, { OPEN_BACKSTAGE_API_TOKEN: pat }), false);
  assert.equal(hasValidAdminApiToken(`Bearer short`, { OPEN_BACKSTAGE_API_TOKEN: "short" }), false);
  assert.equal(hasValidAdminApiToken(`Bearer ${pat}`, {}), false);
  assert.equal(hasValidAdminApiToken(null, { OPEN_BACKSTAGE_API_TOKEN: pat }), false);
});
