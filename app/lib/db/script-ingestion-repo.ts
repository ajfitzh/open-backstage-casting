import { promises as fs } from "node:fs";
import path from "node:path";
import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb, schema, type OpenBackstageDb } from "../../../db/index.ts";
import type { SceneBlockingData } from "../../../db/schema/operations.ts";
import type { ShowScriptDocument } from "../../../src/types/script.ts";
import { slugifyShowTitle } from "../script-helpers.ts";
import { validateAndNormalizeScriptDocument } from "../script-document-validation.ts";
import {
  buildBlockingSyncPlanFromScript,
  showScriptDocumentZodSchema,
} from "../script-pdf-ingestion.ts";
import { getOrganizationBySlugPg } from "./core-repo.ts";
import { resolveOrgRowByPkThenBaserowId } from "./id-resolution.ts";

export interface PersistIngestedScriptOptions {
  tenantSlug: string;
  productionId: number;
  document: ShowScriptDocument;
  syncScenes?: boolean;
  overwriteExtraneousScenes?: boolean;
  populateRoles?: boolean;
  /** Saves a fallback JSON fixture under `scripts/fixtures/ingested-scripts/<slug>.json` when writable */
  saveFallbackJson?: boolean;
  /** Optional custom directory for fallback JSON export (used by tests & CLI seeders) */
  fallbackJsonDir?: string;
  dbClient?: OpenBackstageDb;
}

export interface PersistIngestedScriptResult {
  productionPk: number;
  organizationId: number;
  document: ShowScriptDocument;
  scenesSyncedCount: number;
  linesSyncedCount: number;
  rolesCreatedCount: number;
  rolesMatchedCount: number;
  fallbackJsonPath: string | null;
}

function hasAuthoredBlockingPositions(
  data: SceneBlockingData | null | undefined
): boolean {
  if (!data || typeof data !== "object") return false;
  if (Array.isArray(data.setPieces) && data.setPieces.length > 0) return true;
  if (Array.isArray(data.beats)) {
    return data.beats.some(
      (b) => b && b.positions && Object.keys(b.positions).length > 0
    );
  }
  return false;
}

const LINE_INSERT_CHUNK_SIZE = 400;

/**
 * Persists a validated `ShowScriptDocument` inside a single PostgreSQL Drizzle transaction:
 * 1. Auto-populates missing `blueprint_roles` (linking `blueprintRoleId` onto `document.characters`).
 * 2. Upserts `production_script_documents` (`licenseStatus: "licensed"`).
 * 3. Syncs `scenes` and `scene_script_lines` so the 3D Blocking Board is immediately populated.
 */
export async function persistIngestedScriptPg(
  options: PersistIngestedScriptOptions
): Promise<PersistIngestedScriptResult> {
  const {
    tenantSlug,
    productionId,
    syncScenes = true,
    overwriteExtraneousScenes = true,
    populateRoles = true,
    saveFallbackJson = true,
  } = options;

  // Validate payload with both Zod and canonical script document validator before touching DB
  showScriptDocumentZodSchema.parse(options.document);
  const validation = validateAndNormalizeScriptDocument(options.document);
  if (!validation.ok) {
    throw new Error(
      `Invalid ShowScriptDocument: ${validation.errors.join("; ")}`
    );
  }

  const db = options.dbClient ?? getDb();
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) {
    throw new Error(`Organization not found for tenant "${tenantSlug}".`);
  }

  const prod = await resolveOrgRowByPkThenBaserowId(
    db,
    schema.productions,
    org.id,
    productionId
  );
  if (!prod) {
    throw new Error(
      `Production #${productionId} not found in tenant "${tenantSlug}".`
    );
  }

  const syncPlan = buildBlockingSyncPlanFromScript(validation.document);

  const txResult = await db.transaction(async (tx) => {
    const roleIdByCharId = new Map<string, number>();
    let rolesCreatedCount = 0;
    let rolesMatchedCount = 0;

    // 1. Optional auto-population of missing blueprint_roles for casting & blocking
    if (populateRoles && syncPlan.roles.length > 0) {
      let masterShowId = prod.masterShowId ?? null;

      if (!masterShowId) {
        const targetTitle = (
          prod.title ||
          validation.document.showTitle ||
          "Untitled Show"
        ).trim();
        const existingMasterShows = await tx
          .select()
          .from(schema.masterShows)
          .where(eq(schema.masterShows.organizationId, org.id));

        const matchedMaster = existingMasterShows.find(
          (ms) => ms.title.trim().toLowerCase() === targetTitle.toLowerCase()
        );

        if (matchedMaster) {
          masterShowId = matchedMaster.id;
        } else {
          const [insertedMaster] = await tx
            .insert(schema.masterShows)
            .values({
              organizationId: org.id,
              title: targetTitle,
            })
            .returning({ id: schema.masterShows.id });
          masterShowId = insertedMaster.id;
        }

        await tx
          .update(schema.productions)
          .set({
            masterShowId,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(schema.productions.organizationId, org.id),
              eq(schema.productions.id, prod.id)
            )
          );
      }

      const existingRoles = await tx
        .select()
        .from(schema.blueprintRoles)
        .where(
          and(
            eq(schema.blueprintRoles.organizationId, org.id),
            eq(schema.blueprintRoles.masterShowId, masterShowId)
          )
        );

      const roleByLowerName = new Map<
        string,
        typeof schema.blueprintRoles.$inferSelect
      >();
      for (const r of existingRoles) {
        roleByLowerName.set(r.roleName.trim().toLowerCase(), r);
      }

      for (const plannedRole of syncPlan.roles) {
        const key = plannedRole.roleName.trim().toLowerCase();
        const existing = roleByLowerName.get(key);
        if (existing) {
          roleIdByCharId.set(plannedRole.characterId, existing.id);
          rolesMatchedCount += 1;
        } else {
          const [createdRole] = await tx
            .insert(schema.blueprintRoles)
            .values({
              organizationId: org.id,
              masterShowId,
              roleName: plannedRole.roleName,
              roleType: plannedRole.roleType,
            })
            .returning();
          roleByLowerName.set(key, createdRole);
          roleIdByCharId.set(plannedRole.characterId, createdRole.id);
          rolesCreatedCount += 1;
        }
      }
    }

    // Attach resolved blueprintRoleIds onto document.characters
    const enrichedDocument: ShowScriptDocument = {
      ...validation.document,
      productionId: String(prod.id),
      characters: validation.document.characters.map((ch) => {
        const linkedRoleId = roleIdByCharId.get(ch.id);
        return linkedRoleId !== undefined
          ? { ...ch, blueprintRoleId: linkedRoleId }
          : ch;
      }),
    };

    // 2. Upsert production_script_documents
    await tx
      .insert(schema.productionScriptDocuments)
      .values({
        organizationId: org.id,
        productionId: prod.id,
        document: enrichedDocument,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [
          schema.productionScriptDocuments.organizationId,
          schema.productionScriptDocuments.productionId,
        ],
        set: {
          document: enrichedDocument,
          updatedAt: new Date(),
        },
      });

    // 3. Sync scenes & scene_script_lines for the 3D Blocking Board
    let scenesSyncedCount = 0;
    let linesSyncedCount = 0;

    if (syncScenes) {
      const existingScenes = await tx
        .select()
        .from(schema.scenes)
        .where(
          and(
            eq(schema.scenes.organizationId, org.id),
            eq(schema.scenes.productionId, prod.id)
          )
        )
        .orderBy(asc(schema.scenes.sortOrder), asc(schema.scenes.id));

      const usedExistingSceneIds = new Set<number>();
      const syncedSceneIds: number[] = [];
      const allLineInserts: Array<typeof schema.sceneScriptLines.$inferInsert> =
        [];

      for (const plannedScene of syncPlan.scenes) {
        // Prefer exact (act, sceneName) match first, then same sortOrder slot if unmatched
        let matchedExisting = existingScenes.find(
          (s) =>
            !usedExistingSceneIds.has(s.id) &&
            (s.act || "").trim().toLowerCase() ===
              plannedScene.actLabel.toLowerCase() &&
            s.sceneName.trim().toLowerCase() ===
              plannedScene.sceneName.toLowerCase()
        );

        if (!matchedExisting) {
          matchedExisting = existingScenes.find(
            (s) =>
              !usedExistingSceneIds.has(s.id) &&
              s.sortOrder === plannedScene.sortOrder
          );
        }

        const blueprintRoleIds = Array.from(
          new Set(
            plannedScene.characterIds
              .map((cid) => roleIdByCharId.get(cid))
              .filter((id): id is number => typeof id === "number" && id > 0)
          )
        );

        let targetSceneId: number;

        if (matchedExisting) {
          usedExistingSceneIds.add(matchedExisting.id);
          targetSceneId = matchedExisting.id;
          const nextBlockingData = hasAuthoredBlockingPositions(
            matchedExisting.blockingData
          )
            ? matchedExisting.blockingData
            : plannedScene.defaultBlockingData;

          await tx
            .update(schema.scenes)
            .set({
              sceneName: plannedScene.sceneName,
              act: plannedScene.actLabel,
              location: plannedScene.location,
              sceneType: plannedScene.sceneType,
              sortOrder: plannedScene.sortOrder,
              pages: plannedScene.pages,
              ...(blueprintRoleIds.length > 0 ? { blueprintRoleIds } : {}),
              blockingData: nextBlockingData,
            })
            .where(
              and(
                eq(schema.scenes.organizationId, org.id),
                eq(schema.scenes.id, matchedExisting.id)
              )
            );
        } else {
          const [insertedScene] = await tx
            .insert(schema.scenes)
            .values({
              organizationId: org.id,
              productionId: prod.id,
              sceneName: plannedScene.sceneName,
              act: plannedScene.actLabel,
              location: plannedScene.location,
              sceneType: plannedScene.sceneType,
              sortOrder: plannedScene.sortOrder,
              pages: plannedScene.pages,
              blueprintRoleIds,
              blockingData: plannedScene.defaultBlockingData,
            })
            .returning({ id: schema.scenes.id });
          targetSceneId = insertedScene.id;
        }

        syncedSceneIds.push(targetSceneId);
        scenesSyncedCount += 1;

        for (const line of plannedScene.lines) {
          allLineInserts.push({
            organizationId: org.id,
            sceneId: targetSceneId,
            sortOrder: line.sortOrder,
            lineType: line.lineType,
            characterName: line.characterName,
            lineText: line.lineText,
            blockingState: null,
            updatedAt: new Date(),
          });
        }
      }

      // Remove stale/unmatched scenes on overwrite if they have no authored 3D blocking positions
      if (overwriteExtraneousScenes) {
        const staleSceneIds = existingScenes
          .filter(
            (s) =>
              !usedExistingSceneIds.has(s.id) &&
              !hasAuthoredBlockingPositions(s.blockingData)
          )
          .map((s) => s.id);

        if (staleSceneIds.length > 0) {
          await tx
            .delete(schema.scenes)
            .where(
              and(
                eq(schema.scenes.organizationId, org.id),
                inArray(schema.scenes.id, staleSceneIds)
              )
            );
        }
      }

      if (syncedSceneIds.length > 0) {
        await tx
          .delete(schema.sceneScriptLines)
          .where(
            and(
              eq(schema.sceneScriptLines.organizationId, org.id),
              inArray(schema.sceneScriptLines.sceneId, syncedSceneIds)
            )
          );
      }

      for (
        let offset = 0;
        offset < allLineInserts.length;
        offset += LINE_INSERT_CHUNK_SIZE
      ) {
        const chunk = allLineInserts.slice(
          offset,
          offset + LINE_INSERT_CHUNK_SIZE
        );
        await tx.insert(schema.sceneScriptLines).values(chunk);
      }
      linesSyncedCount = allLineInserts.length;
    }

    return {
      document: enrichedDocument,
      scenesSyncedCount,
      linesSyncedCount,
      rolesCreatedCount,
      rolesMatchedCount,
    };
  });

  // 4. Best-effort fallback JSON export (useful for local backups & seeding QA fixtures like Newsies)
  let fallbackJsonPath: string | null = null;
  if (saveFallbackJson) {
    const slug =
      slugifyShowTitle(prod.title || txResult.document.showTitle) ||
      `production-${prod.id}`;
    const targetDir =
      options.fallbackJsonDir ||
      path.join(process.cwd(), "scripts", "fixtures", "ingested-scripts");
    const candidatePath = path.join(targetDir, `${slug}.json`);
    try {
      await fs.mkdir(targetDir, { recursive: true });
      await fs.writeFile(
        candidatePath,
        `${JSON.stringify(txResult.document, null, 2)}\n`,
        "utf-8"
      );
      fallbackJsonPath = candidatePath;
    } catch {
      // Ignore read-only filesystem errors on serverless deployments (e.g. Vercel /var/task)
      fallbackJsonPath = null;
    }
  }

  return {
    productionPk: prod.id,
    organizationId: org.id,
    document: txResult.document,
    scenesSyncedCount: txResult.scenesSyncedCount,
    linesSyncedCount: txResult.linesSyncedCount,
    rolesCreatedCount: txResult.rolesCreatedCount,
    rolesMatchedCount: txResult.rolesMatchedCount,
    fallbackJsonPath,
  };
}
