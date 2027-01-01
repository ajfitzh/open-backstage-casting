import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getOrganizationBySlugPg, getTenantAccessProfilePg } from "@/app/lib/db/core-repo";
import { resolveOrgRowByPkThenBaserowId } from "@/app/lib/db/id-resolution";
import {
  getProductionScriptDocumentPg,
  getUserProductionRolePg,
} from "@/app/lib/db/productions-repo";
import { canAccessShowScript } from "@/app/lib/permissions";
import type {
  ScriptElement,
  ScriptLicenseStatus,
  ScriptScene,
} from "@/src/types/script";

export interface MobileScriptCharacter {
  id: string;
  scriptName: string;
}

export interface MobileScriptElement {
  id: string;
  type: ScriptElement["type"];
  text: string;
  characterIds: string[];
}

export interface MobileScriptScene {
  id: string;
  act: number;
  sceneNumber: number;
  title: string;
  elements: MobileScriptElement[];
}

export interface MobileScriptDocument {
  productionId: number;
  showTitle: string;
  licenseStatus: ScriptLicenseStatus;
  characters: MobileScriptCharacter[];
  scenes: MobileScriptScene[];
  backupPdfUrl?: string | null;
  backupPdfFileName?: string | null;
}

export type MobileScriptResult =
  | { ok: true; script: MobileScriptDocument }
  | { ok: false; status: 403 | 404; error: string };

function mapElement(element: ScriptElement): MobileScriptElement {
  return {
    id: element.id,
    type: element.type,
    text: element.text,
    characterIds: Array.isArray(element.characterIds) ? element.characterIds : [],
  };
}

function mapScene(scene: ScriptScene): MobileScriptScene {
  return {
    id: scene.id,
    act: scene.act,
    sceneNumber: scene.sceneNumber,
    title: scene.title,
    elements: Array.isArray(scene.elements) ? scene.elements.map(mapElement) : [],
  };
}

async function isCastForProduction(
  organizationId: number,
  personExternalId: number,
  productionExternalId: number
): Promise<boolean> {
  const db = getDb();
  const [person, production] = await Promise.all([
    resolveOrgRowByPkThenBaserowId(db, schema.people, organizationId, personExternalId),
    resolveOrgRowByPkThenBaserowId(db, schema.productions, organizationId, productionExternalId),
  ]);
  if (!person || !production) return false;

  const candidatePersonIds: number[] = [person.id];
  if (person.familyId != null) {
    const familyRows = await db
      .select({ id: schema.people.id })
      .from(schema.people)
      .where(
        and(
          eq(schema.people.organizationId, organizationId),
          eq(schema.people.familyId, person.familyId)
        )
      );
    for (const row of familyRows) {
      if (!candidatePersonIds.includes(row.id)) {
        candidatePersonIds.push(row.id);
      }
    }
  }

  const [assignment] = await db
    .select({ id: schema.assignments.id })
    .from(schema.assignments)
    .where(
      and(
        eq(schema.assignments.organizationId, organizationId),
        inArray(schema.assignments.personId, candidatePersonIds),
        eq(schema.assignments.productionId, production.id)
      )
    )
    .limit(1);

  return Boolean(assignment);
}

export async function loadMobileScript(
  tenant: string,
  email: string,
  productionId: number
): Promise<MobileScriptResult> {
  const profile = await getTenantAccessProfilePg(tenant, email);
  const personId = Number(profile?.id);
  const hasPerson = Boolean(profile) && Number.isInteger(personId) && personId > 0;
  const org = await getOrganizationBySlugPg(tenant);

  const [productionRole, castMember] = await Promise.all([
    hasPerson ? getUserProductionRolePg(tenant, personId, productionId) : Promise.resolve(null),
    hasPerson && org
      ? isCastForProduction(org.id, personId, productionId)
      : Promise.resolve(false),
  ]);

  const allowed = canAccessShowScript({
    isAuthenticated: Boolean(profile),
    globalRole: profile?.roles ?? null,
    productionRole,
    isOnShowTeam: Boolean(productionRole),
    isCastForProduction: castMember,
  });

  if (!allowed) {
    return {
      ok: false,
      status: 403,
      error: "You do not have access to this script.",
    };
  }

  const document = await getProductionScriptDocumentPg(tenant, productionId);
  const backupMap = org?.settings?.backupScriptPdfByShow ?? {};
  const prodRow = org
    ? await resolveOrgRowByPkThenBaserowId(getDb(), schema.productions, org.id, productionId)
    : null;
  const backupPdf =
    (prodRow ? backupMap[String(prodRow.id)] : undefined) ??
    backupMap[String(productionId)] ??
    null;

  if (!document) {
    if (backupPdf?.url) {
      return {
        ok: true,
        script: {
          productionId,
          showTitle: prodRow?.title || `Production ${productionId}`,
          licenseStatus: "licensed",
          characters: [],
          scenes: [],
          backupPdfUrl: backupPdf.url,
          backupPdfFileName: backupPdf.fileName,
        },
      };
    }
    return { ok: false, status: 404, error: "Script not found." };
  }

  return {
    ok: true,
    script: {
      productionId,
      showTitle: document.showTitle,
      licenseStatus: document.licenseStatus,
      characters: (document.characters ?? []).map((character) => ({
        id: character.id,
        scriptName: character.scriptName,
      })),
      scenes: (document.scenes ?? []).map(mapScene),
      backupPdfUrl: backupPdf?.url ?? null,
      backupPdfFileName: backupPdf?.fileName ?? null,
    },
  };
}
