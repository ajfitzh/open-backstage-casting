import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateAndNormalizeScriptDocument } from "../../app/lib/script-document-validation.ts";
import {
  buildSheStoopsLicensedScriptDocument,
  buildSheStoopsSeedData,
  getSpotsylvaniaStageProfile,
  SHE_STOOPS_CAST_SPECS,
} from "../../scripts/she-stoops-qa-seed.ts";

const ids = new Map(SHE_STOOPS_CAST_SPECS.map((spec, i) => [spec.key, i + 1]));
const data = buildSheStoopsSeedData(ids);
const lines = data.scenes.flatMap((scene) => scene.scriptLines);

test("parses all five acts into 8 scenes and 551 script lines", () => {
  assert.equal(SHE_STOOPS_CAST_SPECS.length, 19);
  assert.equal(data.scenes.length, 8);
  assert.equal(lines.length, 551);
  assert.equal(lines.filter((l) => l.lineType === "lyric").length, 27);
  assert.equal(lines.filter((l) => l.blockingState).length, 52);
});

test("includes explicit empty-stage keyframes", () => {
  const first = data.scenes[0].scriptLines;
  assert.equal(first.length, 79);
  assert.equal(first[78].lineText, "[EXEUNT]");
  assert.deepEqual(first[78].blockingState?.tokens, []);
});

test("cast heights vary for 3D mannequins", () => {
  const heights = SHE_STOOPS_CAST_SPECS.map((s) => s.heightInches);
  assert.ok(Math.max(...heights) - Math.min(...heights) >= 8);
});

test("uses the Spotsylvania HS stage profile", () => {
  const profile = getSpotsylvaniaStageProfile();
  assert.ok(profile);
});

test("QA seed is guarded to the qa tenant", () => {
  const src = readFileSync("scripts/seed-qa-tenant.ts", "utf8");
  const slugGuard = src.indexOf("org.slug !== QA_SLUG");
  const scriptWrite = src.indexOf(
    "upsertQaLicensedScript(db, orgId, activeProd.id, licensedScript)"
  );
  assert.ok(slugGuard >= 0);
  assert.ok(scriptWrite > slugGuard);
  assert.match(src, /activeProd\.title !== QA_ACTIVE_SHOW_TITLE/);
  assert.match(src, /buildSheStoopsLicensedScriptDocument/);
  assert.match(src, /upsertQaLicensedScript\(db, orgId, activeProd\.id, licensedScript\)/);
});

test("builds a licensed interactive script from the parsed 8 scenes and 551 lines", () => {
  const roleIds = new Map(SHE_STOOPS_CAST_SPECS.map((spec, index) => [spec.key, 200 + index]));
  const document = buildSheStoopsLicensedScriptDocument(data, {
    productionId: "42",
    blueprintRoleIdByKey: roleIds,
  });
  const elements = document.scenes.flatMap((scene) => scene.elements);
  const validation = validateAndNormalizeScriptDocument(document);

  assert.equal(validation.ok, true);
  assert.equal(document.licenseStatus, "licensed");
  assert.equal(document.schemaVersion, "1.0.0");
  assert.equal(document.productionId, "42");
  assert.equal(document.showTitle, "She Stoops to Conquer");
  assert.equal(document.scenes.length, 8);
  assert.equal(elements.length, 551);
  assert.equal(elements.filter((element) => element.type === "lyric").length, 27);
  assert.equal(elements.filter((element) => element.type === "stage_direction").length, 72);
  assert.equal(elements.filter((element) => element.type === "dialogue").length, 452);

  const kate = document.characters.find((character) => character.id === "kate");
  assert.equal(kate?.scriptName, "MISS HARDCASTLE");
  assert.equal(kate?.blueprintRoleId, roleIds.get("KATE"));
  assert.equal(elements.filter((element) => element.characterIds?.includes("kate")).length, 90);

  const tony = document.characters.find((character) => character.id === "tony");
  assert.equal(tony?.blueprintRoleId, roleIds.get("TONY"));

  const omnes = document.characters.find((character) => character.id === "omnes");
  assert.equal(omnes?.scriptName, "OMNES");
  assert.equal(omnes?.blueprintRoleId, undefined);

  assert.equal(document.scenes[0].id, "act1-sc1");
  assert.equal(document.scenes[0].act, 1);
  assert.equal(document.scenes[0].sceneNumber, 1);
  assert.equal(document.scenes[1].sceneNumber, 2);
  assert.equal(document.scenes[7].id, "act5-epilogue");
  assert.equal(document.scenes[7].act, 5);
  assert.equal(document.scenes[7].sceneNumber, 3);
  assert.ok(document.scenes[0].castCharacterIds?.includes("kate"));
  assert.equal(elements.some((element) => !element.text.trim()), false);
});

test("script page loader reads the stored production script when Spaces is absent", () => {
  const src = readFileSync("app/lib/script-page-loader.ts", "utf8");
  assert.match(src, /getProductionScriptDocumentPg/);
  assert.match(src, /readDatabaseScript/);
  assert.match(src, /createDatabaseScriptReader/);
});
