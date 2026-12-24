// Deletes expired throwaway scenario tenants (slug prefix scn-, TTL stored in org settings).
// Usage: npx tsx scripts/cleanup-test-scenarios.ts
// Requires DATABASE_URL. Does not print connection strings.

import { config } from "dotenv";
config({ path: ".env.local" });

import { cleanupExpiredScenarioTenants } from "../lib/test-scenarios/builders.ts";

async function main() {
  const result = await cleanupExpiredScenarioTenants();
  console.log(`Deleted ${result.deleted.length} expired scenario tenant(s).`);
  for (const slug of result.deleted) {
    console.log(` - ${slug}`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "cleanup failed");
  process.exit(1);
});
