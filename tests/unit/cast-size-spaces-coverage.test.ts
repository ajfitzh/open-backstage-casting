import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  applyHistoricalCastSizeChanges,
  getDistinctCastCountsByProductionPg,
  loadHistoricalCastSizeSources,
  reconcileHistoricalCastSizes,
} from "../../app/lib/db/cast-size-repo";
import { installDbCache } from "./helpers/db-cache-mock";

const originalDatabaseUrl = process.env.DATABASE_URL;
const originalDataBackend = process.env.DATA_BACKEND;
let restoreCache: (() => void) | null = null;

afterEach(() => {
  if (restoreCache) {
    restoreCache();
    restoreCache = null;
  }
  if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalDatabaseUrl;
  if (originalDataBackend === undefined) delete process.env.DATA_BACKEND;
  else process.env.DATA_BACKEND = originalDataBackend;
});

test("cast-size-repo: covers distinct counts, load sources, apply changes, and reconcile", async () => {
  let executedCalls = 0;
  restoreCache = installDbCache(
    {
      assignments: [
        { productionId: 10, count: 12 },
        { productionId: null, count: 5 },
      ],
      productions: [
        { id: 10, title: "Annie", historicalCastSize: 8 },
        { id: 20, title: "Wicked", historicalCastSize: null },
      ],
    },
    {
      execute: async () => {
        executedCalls += 1;
        return { rowCount: 1 };
      },
    }
  );

  const counts = await getDistinctCastCountsByProductionPg(1);
  assert.equal(counts.get(10), 12);
  assert.equal(counts.has(20), false);

  const sources = await loadHistoricalCastSizeSources(1);
  assert.equal(sources.length, 2);
  assert.equal(sources[0].distinctAssignedPeople, 12);
  assert.equal(sources[1].distinctAssignedPeople, 0);

  assert.equal(await applyHistoricalCastSizeChanges(1, []), 0);
  const updated = await applyHistoricalCastSizeChanges(1, [
    { id: 10, title: "Annie", before: 8, after: 12 },
  ]);
  assert.equal(updated, 1);
  assert.equal(executedCalls, 1);

  const reconciled = await reconcileHistoricalCastSizes(1);
  assert.equal(reconciled.sources.length, 2);
  assert.equal(reconciled.changes.length, 1);
  assert.equal(reconciled.updated, 1);
});
