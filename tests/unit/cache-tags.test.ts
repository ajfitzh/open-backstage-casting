import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  TENANT_CONFIG_REVALIDATE_SECONDS,
  VENUE_PROFILE_REVALIDATE_SECONDS,
  revalidateCacheTag,
  runWithTaggedCache,
  tenantConfigCacheTag,
  venueProfileCacheTag,
} from "../../app/lib/cache-tags.ts";

const REPO_ROOT = process.cwd();

function readRepo(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
}

describe("tagged cache helpers & CI operability gate", () => {
  it("formats canonical tenant-config and venue-profile cache tags", () => {
    assert.equal(tenantConfigCacheTag("  CYT-Fred "), "tenant-config:cyt-fred");
    assert.equal(venueProfileCacheTag(42), "venue-profile:42");
    assert.equal(TENANT_CONFIG_REVALIDATE_SECONDS, 300);
    assert.equal(VENUE_PROFILE_REVALIDATE_SECONDS, 300);
  });

  it("falls back cleanly to loader outside Next.js runtime and no-ops revalidateCacheTag", async () => {
    let calls = 0;
    const result = await runWithTaggedCache(
      ["tenant-config", "demo"],
      [tenantConfigCacheTag("demo")],
      300,
      async () => {
        calls += 1;
        return { name: "Demo Theater" };
      }
    );
    assert.deepEqual(result, { name: "Demo Theater" });
    assert.equal(calls, 1);

    await assert.doesNotReject(() => revalidateCacheTag(tenantConfigCacheTag("demo")));
  });

  it("wires tagged caching into tenant-config, blocking-repo, and revalidateTag on mutations", () => {
    const tenantConfigSrc = readRepo("app/lib/tenant-config.ts");
    assert.match(tenantConfigSrc, /runWithTaggedCache/);
    assert.match(tenantConfigSrc, /tenantConfigCacheTag/);

    const blockingRepoSrc = readRepo("app/lib/db/blocking-repo.ts");
    assert.match(blockingRepoSrc, /runWithTaggedCache/);
    assert.match(blockingRepoSrc, /venueProfileCacheTag/);

    const blockingActionsSrc = readRepo("app/actions/blocking.ts");
    assert.match(blockingActionsSrc, /revalidateTag\(venueProfileCacheTag\(parsed\.data\.venueId\)\)/);
  });

  it("enforces fast typecheck and unit test gate in .github/workflows/ci.yml", () => {
    const ciSrc = readRepo(".github/workflows/ci.yml");
    assert.match(ciSrc, /typecheck-and-unit-tests:/);
    assert.match(ciSrc, /npx tsc --noEmit && npm test/);
  });
});
