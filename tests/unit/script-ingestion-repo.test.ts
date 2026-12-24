import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { persistIngestedScriptPg } from "../../app/lib/db/script-ingestion-repo.ts";
import { installDbCache } from "./helpers/db-cache-mock.ts";
import type { ShowScriptDocument } from "../../src/types/script.ts";

const document: ShowScriptDocument = {
  schemaVersion: "1.0.0",
  productionId: "12",
  showTitle: "Demo Show",
  licenseStatus: "licensed",
  characters: [{ id: "actor", scriptName: "ACTOR", badgeColor: "#ffffff" }],
  scenes: [
    {
      id: "scene-1",
      act: 1,
      sceneNumber: 1,
      title: "Opening",
      elements: [
        {
          id: "line-1",
          type: "dialogue",
          characterIds: ["actor"],
          text: "Hello there.",
        },
      ],
    },
  ],
};

describe("script ingestion persist repo", () => {
  let restoreDb: (() => void) | undefined;
  const originalUrl = process.env.DATABASE_URL;

  afterEach(() => {
    restoreDb?.();
    restoreDb = undefined;
    if (originalUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalUrl;
  });

  it("rejects unknown tenants and productions", async () => {
    restoreDb = installDbCache({ organizations: [], productions: [] });
    await assert.rejects(
      () =>
        persistIngestedScriptPg({
          tenantSlug: "missing",
          productionId: 12,
          document,
          saveFallbackJson: false,
        }),
      /Organization not found/
    );

    restoreDb();
    restoreDb = installDbCache({
      organizations: [{ id: 1, slug: "demo", name: "Demo" }],
      productions: [],
    });
    await assert.rejects(
      () =>
        persistIngestedScriptPg({
          tenantSlug: "demo",
          productionId: 12,
          document,
          saveFallbackJson: false,
        }),
      /Production #12 not found/
    );
  });

  it("persists roles, scenes, lines, and fallback JSON", async () => {
    restoreDb = installDbCache({
      organizations: [{ id: 1, slug: "demo", name: "Demo" }],
      productions: [
        {
          id: 12,
          organizationId: 1,
          baserowId: null,
          title: "Demo Show",
          masterShowId: null,
        },
      ],
      master_shows: [],
      blueprint_roles: [],
      scenes: [
        {
          id: 44,
          organizationId: 1,
          productionId: 12,
          sceneName: "Old Scene",
          act: "Act I",
          sortOrder: 99,
          blockingData: null,
        },
      ],
    });
    const dir = await mkdtemp(path.join(tmpdir(), "ingest-"));
    const result = await persistIngestedScriptPg({
      tenantSlug: "demo",
      productionId: 12,
      document,
      fallbackJsonDir: dir,
    });
    assert.equal(result.productionPk, 12);
    assert.equal(result.rolesCreatedCount, 1);
    assert.equal(result.scenesSyncedCount, 1);
    assert.equal(result.linesSyncedCount, 1);
    assert.ok(result.fallbackJsonPath);
    const saved = JSON.parse(await readFile(result.fallbackJsonPath!, "utf8")) as ShowScriptDocument;
    assert.equal(saved.showTitle, "Demo Show");
  });
});
