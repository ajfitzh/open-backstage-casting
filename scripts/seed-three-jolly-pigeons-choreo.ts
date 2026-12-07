// scripts/seed-three-jolly-pigeons-choreo.ts
// Idempotent PostgreSQL seed script that attaches the full-song 3D choreography
// demo for "The Three Jolly Pigeons" (120 BPM, 4/4, one beat per lyric line) to Act I, Scene 2 of
// "She Stoops to Conquer", ensures Tony Lumpkin + 4 Tavern Fellows are cast,
// syncs the MusicXML cue, and prints the exact clickable 3D Blocking URL.
//
// Usage:
//   npx tsx scripts/seed-three-jolly-pigeons-choreo.ts
//   npx tsx scripts/seed-three-jolly-pigeons-choreo.ts --tenant=qa

import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import { and, eq } from "drizzle-orm";
import { getDb, schema } from "../db/index.ts";
import type { SceneBlockingData } from "../db/schema/operations.ts";
import {
  SHE_STOOPS_CAST_SPECS,
  THREE_JOLLY_PIGEONS_ASSET_ID,
  THREE_JOLLY_PIGEONS_BEAT_IDS,
  THREE_JOLLY_PIGEONS_TITLE,
  buildSheStoopsLicensedScriptDocument,
  buildSheStoopsSeedData,
  buildThreeJollyPigeonsSyncState,
  mergeThreeJollyPigeonsBeats,
  type SheStoopsCharacterKey,
} from "./she-stoops-qa-seed.ts";

const CHOREO_ROLE_KEYS: readonly SheStoopsCharacterKey[] = [
  "TONY",
  "FIRST_FELLOW",
  "SECOND_FELLOW",
  "THIRD_FELLOW",
  "FOURTH_FELLOW",
];

function parseTenantArg(): string {
  const flag = process.argv.find((arg) => arg.startsWith("--tenant="));
  if (flag) {
    const value = flag.slice("--tenant=".length).trim().toLowerCase();
    if (value) return value;
  }
  const idx = process.argv.indexOf("--tenant");
  if (idx >= 0 && process.argv[idx + 1]) {
    return process.argv[idx + 1].trim().toLowerCase();
  }
  return "qa";
}

function resolveTenantOrigin(slug: string, customDomain?: string | null): string {
  if (customDomain && customDomain.trim()) {
    const clean = customDomain.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
    return `https://${clean}`;
  }
  return `https://${slug}.open-backstage.org`;
}

async function main() {
  const tenantSlug = parseTenantArg();
  const db = getDb();

  console.log(`\n🎭 Seeding full-song 3D choreography demo for "The Three Jolly Pigeons" (tenant: "${tenantSlug}")`);

  // 1. Find organization
  const [org] = await db
    .select()
    .from(schema.organizations)
    .where(eq(schema.organizations.slug, tenantSlug))
    .limit(1);

  if (!org) {
    throw new Error(
      `Organization "${tenantSlug}" not found. Run "npm run db:seed-qa" first or pass --tenant=<slug>.`
    );
  }

  // 2. Find She Stoops to Conquer production
  const orgProductions = await db
    .select()
    .from(schema.productions)
    .where(eq(schema.productions.organizationId, org.id));

  const prod = orgProductions.find((p) =>
    p.title.toLowerCase().includes("she stoops")
  );

  if (!prod) {
    throw new Error(
      `No "She Stoops to Conquer" production found in organization "${org.slug}".`
    );
  }

  // 3. Ensure master show blueprint exists so we can ensure the 5 choreography roles exist
  let masterShowId = prod.masterShowId;
  if (!masterShowId) {
    const [existingShow] = await db
      .select()
      .from(schema.masterShows)
      .where(
        and(
          eq(schema.masterShows.organizationId, org.id),
          eq(schema.masterShows.title, prod.title)
        )
      )
      .limit(1);

    if (existingShow) {
      masterShowId = existingShow.id;
    } else {
      const [createdShow] = await db
        .insert(schema.masterShows)
        .values({
          organizationId: org.id,
          title: prod.title,
          staffingTier: "Main Stage",
        })
        .returning();
      masterShowId = createdShow.id;
    }

    await db
      .update(schema.productions)
      .set({ masterShowId, updatedAt: new Date() })
      .where(eq(schema.productions.id, prod.id));
  }

  // 4. Resolve existing cast & ensure Tony Lumpkin + 4 Tavern Fellows are cast
  const existingRoles = await db
    .select()
    .from(schema.blueprintRoles)
    .where(
      and(
        eq(schema.blueprintRoles.organizationId, org.id),
        eq(schema.blueprintRoles.masterShowId, masterShowId)
      )
    );

  const existingAssignments = await db
    .select()
    .from(schema.assignments)
    .where(
      and(
        eq(schema.assignments.organizationId, org.id),
        eq(schema.assignments.productionId, prod.id)
      )
    );

  const personIdByKey = new Map<SheStoopsCharacterKey, number>();
  const roleIdByKey = new Map<SheStoopsCharacterKey, number>();

  for (const spec of SHE_STOOPS_CAST_SPECS) {
    const matchingRole = existingRoles.find(
      (r) => r.roleName.trim().toLowerCase() === spec.roleName.toLowerCase()
    );
    if (matchingRole) {
      roleIdByKey.set(spec.key, matchingRole.id);
      const assignment = existingAssignments.find(
        (a) => a.roleId === matchingRole.id && typeof a.personId === "number"
      );
      if (assignment?.personId) {
        personIdByKey.set(spec.key, assignment.personId);
      }
    }
  }

  // Guarantee Tony + 4 Tavern Fellows exist and are assigned to this production
  for (const key of CHOREO_ROLE_KEYS) {
    if (personIdByKey.has(key) && roleIdByKey.has(key)) continue;

    const spec = SHE_STOOPS_CAST_SPECS.find((s) => s.key === key);
    if (!spec) continue;

    let roleId = roleIdByKey.get(key);
    if (!roleId) {
      const [createdRole] = await db
        .insert(schema.blueprintRoles)
        .values({
          organizationId: org.id,
          masterShowId,
          roleName: spec.roleName,
          roleType: spec.roleType,
          vocalRange: spec.vocalRange,
        })
        .returning();
      roleId = createdRole.id;
      roleIdByKey.set(key, roleId);
    }

    let personId = personIdByKey.get(key);
    if (!personId) {
      const fullName = `${spec.firstName} ${spec.lastName}`;
      const [existingPerson] = await db
        .select()
        .from(schema.people)
        .where(
          and(
            eq(schema.people.organizationId, org.id),
            eq(schema.people.fullName, fullName)
          )
        )
        .limit(1);

      if (existingPerson) {
        personId = existingPerson.id;
      } else {
        const [createdPerson] = await db
          .insert(schema.people)
          .values({
            organizationId: org.id,
            firstName: spec.firstName,
            lastName: spec.lastName,
            fullName,
            familyEmail: `${spec.firstName.toLowerCase()}.${spec.lastName.toLowerCase()}@${org.slug}.test`,
            dateOfBirth: spec.dob,
            heightInches: spec.heightInches,
            tShirtSize: spec.tShirtSize,
            roles: ["Student"],
          })
          .returning();
        personId = createdPerson.id;
      }
      personIdByKey.set(key, personId);
    }

    const hasAssignment = existingAssignments.some(
      (a) => a.roleId === roleId && a.personId === personId
    );
    if (!hasAssignment) {
      await db.insert(schema.assignments).values({
        organizationId: org.id,
        productionId: prod.id,
        personId,
        roleId,
        castTrack: "All",
      });
    }
  }

  // 5. Build canonical She Stoops Act I, Scene 2 choreography beats + MusicXML sync
  const sheStoops = buildSheStoopsSeedData(personIdByKey);
  const canonicalAct1Sc2 = sheStoops.scenes.find((s) => s.key === "act1-sc2");
  if (!canonicalAct1Sc2) {
    throw new Error("Canonical act1-sc2 scene definition missing from she-stoops-qa-seed.ts");
  }

  const songBeatSet = new Set<string>(THREE_JOLLY_PIGEONS_BEAT_IDS);
  const canonicalSongBeats = canonicalAct1Sc2.blockingData.beats.filter((b) =>
    songBeatSet.has(b.id)
  );
  const musicXmlSync = buildThreeJollyPigeonsSyncState(THREE_JOLLY_PIGEONS_BEAT_IDS);

  // 6. Find or create Act I, Scene 2 ("The Three Pigeons") in scenes table
  const existingScenes = await db
    .select()
    .from(schema.scenes)
    .where(
      and(
        eq(schema.scenes.organizationId, org.id),
        eq(schema.scenes.productionId, prod.id)
      )
    );

  let targetScene = existingScenes.find((s) => {
    const lower = s.sceneName.toLowerCase();
    return (
      lower.includes("three pigeons") ||
      lower.includes("alehouse") ||
      (lower.includes("act i") && lower.includes("scene 2")) ||
      (s.act?.toLowerCase() === "act i" && s.sortOrder === 2)
    );
  });

  const choreoBlueprintRoleIds = CHOREO_ROLE_KEYS.map((k) => roleIdByKey.get(k)).filter(
    (id): id is number => typeof id === "number"
  );

  if (!targetScene) {
    [targetScene] = await db
      .insert(schema.scenes)
      .values({
        organizationId: org.id,
        productionId: prod.id,
        sceneName: canonicalAct1Sc2.sceneName,
        act: canonicalAct1Sc2.act,
        location: canonicalAct1Sc2.location,
        sceneType: canonicalAct1Sc2.sceneType,
        sortOrder: canonicalAct1Sc2.sortOrder,
        pages: canonicalAct1Sc2.pages,
        musicLoad: canonicalAct1Sc2.musicLoad,
        danceLoad: canonicalAct1Sc2.danceLoad,
        blockingLoad: canonicalAct1Sc2.blockingLoad,
        blueprintRoleIds: choreoBlueprintRoleIds,
        blockingData: {
          ...canonicalAct1Sc2.blockingData,
          musicXmlSync,
        },
      })
      .returning();
  } else {
    const existingBlocking = (targetScene.blockingData ?? {}) as Partial<SceneBlockingData>;
    const mergedBeats = mergeThreeJollyPigeonsBeats(
      Array.isArray(existingBlocking.beats) ? existingBlocking.beats : [],
      canonicalSongBeats
    );

    const existingRoleIds = Array.isArray(targetScene.blueprintRoleIds)
      ? targetScene.blueprintRoleIds
      : [];
    const mergedRoleIds = Array.from(new Set([...existingRoleIds, ...choreoBlueprintRoleIds]));

    const nextBlockingData: SceneBlockingData = {
      shareWithCast: existingBlocking.shareWithCast ?? true,
      stageConfig: existingBlocking.stageConfig ?? canonicalAct1Sc2.blockingData.stageConfig,
      setPieces:
        Array.isArray(existingBlocking.setPieces) && existingBlocking.setPieces.length > 0
          ? existingBlocking.setPieces
          : canonicalAct1Sc2.blockingData.setPieces,
      beats: mergedBeats,
      micAssignments: {
        ...(canonicalAct1Sc2.blockingData.micAssignments ?? {}),
        ...(existingBlocking.micAssignments ?? {}),
      },
      musicXmlSync,
    };

    [targetScene] = await db
      .update(schema.scenes)
      .set({
        sceneType: targetScene.sceneType || "Musical Number",
        blueprintRoleIds: mergedRoleIds,
        blockingData: nextBlockingData,
      })
      .where(
        and(
          eq(schema.scenes.organizationId, org.id),
          eq(schema.scenes.id, targetScene.id)
        )
      )
      .returning();
  }

  // Idempotently refresh Act I, Scene 2 script lines so lyric keyframes match M1..M8
  await db
    .delete(schema.sceneScriptLines)
    .where(
      and(
        eq(schema.sceneScriptLines.organizationId, org.id),
        eq(schema.sceneScriptLines.sceneId, targetScene.id)
      )
    );

  if (canonicalAct1Sc2.scriptLines.length > 0) {
    await db.insert(schema.sceneScriptLines).values(
      canonicalAct1Sc2.scriptLines.map((line) => ({
        organizationId: org.id,
        sceneId: targetScene.id,
        sortOrder: line.sortOrder,
        lineType: line.lineType,
        characterName: line.characterName,
        lineText: line.lineText,
        blockingState: line.blockingState,
      }))
    );
  }

  // 7. Ensure productionScriptDocuments has licenseStatus: "public_domain" & Three Jolly Pigeons cue
  const [existingScriptDoc] = await db
    .select()
    .from(schema.productionScriptDocuments)
    .where(
      and(
        eq(schema.productionScriptDocuments.organizationId, org.id),
        eq(schema.productionScriptDocuments.productionId, prod.id)
      )
    )
    .limit(1);

  if (!existingScriptDoc) {
    const licensedScript = buildSheStoopsLicensedScriptDocument(sheStoops, {
      productionId: String(prod.id),
      blueprintRoleIdByKey: roleIdByKey,
    });
    await db.insert(schema.productionScriptDocuments).values({
      organizationId: org.id,
      productionId: prod.id,
      document: licensedScript,
    });
  } else {
    const doc = existingScriptDoc.document;
    const hasPigeonsCue = doc.scenes.some((s) =>
      s.elements.some(
        (el) =>
          el.type === "musical_cue" &&
          el.musicAttachment?.assetId === THREE_JOLLY_PIGEONS_ASSET_ID
      )
    );
    const needsUnlock = doc.licenseStatus !== "licensed" && doc.licenseStatus !== "public_domain";
    if (!hasPigeonsCue || needsUnlock) {
      const updatedDoc = buildSheStoopsLicensedScriptDocument(sheStoops, {
        productionId: String(prod.id),
        blueprintRoleIdByKey: roleIdByKey,
      });
      await db
        .update(schema.productionScriptDocuments)
        .set({ document: updatedDoc, updatedAt: new Date() })
        .where(eq(schema.productionScriptDocuments.id, existingScriptDoc.id));
    }
  }

  const origin = resolveTenantOrigin(org.slug);
  const directUrl = `${origin}/production/${prod.id}/blocking?scene=${targetScene.id}&view=3d&beat=a1s2-m1`;
  const activeAliasUrl = `${origin}/production/active/blocking?scene=three-pigeons&view=3d&beat=a1s2-m1`;

  console.log(`✅ Seeded full-song 3D choreography for "${THREE_JOLLY_PIGEONS_TITLE}" (120 BPM, 4/4)`);
  console.log(`   Production: ${prod.title} (id=${prod.id})`);
  console.log(`   Scene:      ${targetScene.sceneName} (id=${targetScene.id})`);
  console.log(`   Cast (5):   Tony=${personIdByKey.get("TONY")}, F1=${personIdByKey.get("FIRST_FELLOW")}, F2=${personIdByKey.get("SECOND_FELLOW")}, F3=${personIdByKey.get("THIRD_FELLOW")}, F4=${personIdByKey.get("FOURTH_FELLOW")}`);
  console.log(`\n🔗 Direct 3D Choreography Demo URL:\n   ${directUrl}`);
  console.log(`🔗 Active Show Alias URL:\n   ${activeAliasUrl}\n`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("❌ Failed to seed Three Jolly Pigeons 3D choreography:", err);
    process.exit(1);
  });
