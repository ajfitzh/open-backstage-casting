import { and, desc, eq } from "drizzle-orm";
import { getDb, schema, type OpenBackstageDb } from "../../../db/index.ts";
import type { ShowScriptDocument } from "../../../src/types/script.ts";
import {
  normalizeScriptLibraryTags,
  summarizeScriptDocument,
  type ScriptLibraryStatus,
} from "../script-library-validation.ts";
import { resolveOrgRowByPkThenBaserowId } from "./id-resolution.ts";
import { persistIngestedScriptPg } from "./script-ingestion-repo.ts";

export interface ScriptLibrarySummary {
  id: number;
  title: string;
  author: string | null;
  status: ScriptLibraryStatus;
  tags: string[];
  notes: string | null;
  sourceProductionId: number | null;
  uploadedByEmail: string | null;
  editionLabel: string | null;
  contentHash: string | null;
  hasScript: boolean;
  sceneCount: number;
  characterCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ScriptLibraryDetail extends ScriptLibrarySummary {
  document: ShowScriptDocument | null;
}

function toSummary(row: typeof schema.orgScriptLibrary.$inferSelect): ScriptLibrarySummary {
  const counts = summarizeScriptDocument(row.document);
  const status: ScriptLibraryStatus =
    row.status === "active" || row.status === "archived" ? row.status : "idea";
  return {
    id: row.id,
    title: row.title,
    author: row.author ?? null,
    status,
    tags: Array.isArray(row.tags) ? row.tags : [],
    notes: row.notes ?? null,
    sourceProductionId: row.sourceProductionId ?? null,
    uploadedByEmail: row.uploadedByEmail ?? null,
    editionLabel: row.editionLabel ?? row.document?.editionLabel ?? null,
    contentHash: row.contentHash ?? row.document?.contentHash ?? null,
    hasScript: counts.hasScript,
    sceneCount: counts.sceneCount,
    characterCount: counts.characterCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listOrgScriptLibraryPg(
  organizationId: number,
  options?: {
    status?: ScriptLibraryStatus;
    query?: string;
    contentHash?: string;
    dbClient?: OpenBackstageDb;
  }
): Promise<ScriptLibrarySummary[]> {
  const db = options?.dbClient ?? getDb();
  const conditions = [eq(schema.orgScriptLibrary.organizationId, organizationId)];
  if (options?.status) {
    conditions.push(eq(schema.orgScriptLibrary.status, options.status));
  }
  const normalizedHash = (options?.contentHash || "").trim().toLowerCase();
  if (normalizedHash) {
    conditions.push(eq(schema.orgScriptLibrary.contentHash, normalizedHash));
  }
  const whereClause = conditions.length === 1 ? conditions[0] : and(...conditions);

  const rows = await db
    .select()
    .from(schema.orgScriptLibrary)
    .where(whereClause)
    .orderBy(desc(schema.orgScriptLibrary.updatedAt), desc(schema.orgScriptLibrary.id));

  const query = (options?.query || "").trim().toLowerCase();
  const summaries = rows.map(toSummary);
  if (!query) return summaries;

  return summaries.filter((item) => {
    if (item.title.toLowerCase().includes(query)) return true;
    if (item.editionLabel && item.editionLabel.toLowerCase().includes(query)) return true;
    if (item.author && item.author.toLowerCase().includes(query)) return true;
    if (item.notes && item.notes.toLowerCase().includes(query)) return true;
    return item.tags.some((tag) => tag.toLowerCase().includes(query));
  });
}

export async function getOrgScriptLibraryItemPg(
  organizationId: number,
  itemId: number,
  dbClient?: OpenBackstageDb
): Promise<ScriptLibraryDetail | null> {
  const db = dbClient ?? getDb();
  const [row] = await db
    .select()
    .from(schema.orgScriptLibrary)
    .where(
      and(
        eq(schema.orgScriptLibrary.organizationId, organizationId),
        eq(schema.orgScriptLibrary.id, itemId)
      )
    )
    .limit(1);
  if (!row) return null;
  return {
    ...toSummary(row),
    document: row.document ?? null,
  };
}

export async function createOrgScriptLibraryItemPg(input: {
  organizationId: number;
  title: string;
  author?: string | null;
  status?: ScriptLibraryStatus;
  tags?: string[] | string;
  notes?: string | null;
  sourceProductionId?: number | null;
  uploadedByEmail?: string | null;
  document?: ShowScriptDocument | null;
  dbClient?: OpenBackstageDb;
}): Promise<ScriptLibraryDetail> {
  const db = input.dbClient ?? getDb();
  let resolvedSourceProductionId: number | null = null;
  let initialDocument = input.document ?? null;

  if (input.sourceProductionId) {
    const prod = await resolveOrgRowByPkThenBaserowId(
      db,
      schema.productions,
      input.organizationId,
      input.sourceProductionId
    );
    if (!prod) {
      throw new Error(`Production #${input.sourceProductionId} not found in this organization.`);
    }
    resolvedSourceProductionId = prod.id;
    if (!initialDocument) {
      const [docRow] = await db
        .select({ document: schema.productionScriptDocuments.document })
        .from(schema.productionScriptDocuments)
        .where(
          and(
            eq(schema.productionScriptDocuments.organizationId, input.organizationId),
            eq(schema.productionScriptDocuments.productionId, prod.id)
          )
        )
        .limit(1);
      initialDocument = docRow?.document ?? null;
    }
  }

  const [inserted] = await db
    .insert(schema.orgScriptLibrary)
    .values({
      organizationId: input.organizationId,
      title: input.title.trim(),
      author: input.author?.trim() || null,
      status: input.status ?? "idea",
      tags: normalizeScriptLibraryTags(input.tags),
      notes: input.notes?.trim() || null,
      sourceProductionId: resolvedSourceProductionId,
      uploadedByEmail: input.uploadedByEmail?.trim().toLowerCase() || null,
      editionLabel: initialDocument?.editionLabel?.trim() || null,
      contentHash: initialDocument?.contentHash?.trim().toLowerCase() || null,
      document: initialDocument,
    })
    .returning();

  return {
    ...toSummary(inserted),
    document: inserted.document ?? null,
  };
}

export async function updateOrgScriptLibraryItemPg(
  organizationId: number,
  itemId: number,
  patch: {
    title?: string;
    author?: string | null;
    status?: ScriptLibraryStatus;
    tags?: string[] | string;
    notes?: string | null;
    document?: ShowScriptDocument | null;
  },
  dbClient?: OpenBackstageDb
): Promise<ScriptLibraryDetail | null> {
  const db = dbClient ?? getDb();
  const values: Partial<typeof schema.orgScriptLibrary.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (patch.title !== undefined) values.title = patch.title.trim();
  if (patch.author !== undefined) values.author = patch.author?.trim() || null;
  if (patch.status !== undefined) values.status = patch.status;
  if (patch.tags !== undefined) values.tags = normalizeScriptLibraryTags(patch.tags);
  if (patch.notes !== undefined) values.notes = patch.notes?.trim() || null;
  if (patch.document !== undefined) {
    values.document = patch.document;
    values.editionLabel = patch.document?.editionLabel?.trim() || null;
    values.contentHash = patch.document?.contentHash?.trim().toLowerCase() || null;
  }

  const [updated] = await db
    .update(schema.orgScriptLibrary)
    .set(values)
    .where(
      and(
        eq(schema.orgScriptLibrary.organizationId, organizationId),
        eq(schema.orgScriptLibrary.id, itemId)
      )
    )
    .returning();

  if (!updated) return null;
  return {
    ...toSummary(updated),
    document: updated.document ?? null,
  };
}

export async function deleteOrgScriptLibraryItemPg(
  organizationId: number,
  itemId: number,
  dbClient?: OpenBackstageDb
): Promise<boolean> {
  const db = dbClient ?? getDb();
  const deleted = await db
    .delete(schema.orgScriptLibrary)
    .where(
      and(
        eq(schema.orgScriptLibrary.organizationId, organizationId),
        eq(schema.orgScriptLibrary.id, itemId)
      )
    )
    .returning({ id: schema.orgScriptLibrary.id });
  return deleted.length > 0;
}

export async function attachLibraryScriptToProductionPg(input: {
  tenantSlug: string;
  organizationId: number;
  libraryItemId: number;
  productionId: number;
  dbClient?: OpenBackstageDb;
}): Promise<{ productionPk: number; scenesSyncedCount: number; linesSyncedCount: number }> {
  const db = input.dbClient ?? getDb();
  const item = await getOrgScriptLibraryItemPg(input.organizationId, input.libraryItemId, db);
  if (!item) {
    throw new Error("Library script not found in this organization.");
  }
  if (!item.document) {
    throw new Error("This library entry does not have an uploaded script document yet.");
  }

  const persisted = await persistIngestedScriptPg({
    tenantSlug: input.tenantSlug,
    productionId: input.productionId,
    document: item.document,
    syncScenes: true,
    overwriteExtraneousScenes: false,
    populateRoles: true,
    saveFallbackJson: false,
    dbClient: db,
  });

  await db
    .update(schema.orgScriptLibrary)
    .set({
      sourceProductionId: persisted.productionPk,
      status: "active",
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.orgScriptLibrary.organizationId, input.organizationId),
        eq(schema.orgScriptLibrary.id, input.libraryItemId)
      )
    );

  return {
    productionPk: persisted.productionPk,
    scenesSyncedCount: persisted.scenesSyncedCount,
    linesSyncedCount: persisted.linesSyncedCount,
  };
}
