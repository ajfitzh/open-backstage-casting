import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateAndNormalizeScriptDocument } from "../../app/lib/script-document-validation.ts";
import {
  extractShowMusicalCues,
  isResolvedScriptUnlocked,
  resolveMusicXmlAsset,
} from "../../app/lib/script-loader.ts";
import {
  parseMusicXml,
  resolveMusicXmlAssetIdFromSync,
  resolveMusicXmlPlaybackOffsetSec,
} from "../../app/lib/musicxml-sync.ts";
import {
  parseMidiBase64,
  parseMusicXmlToMidiScore,
} from "../../app/lib/midi-player.ts";
import {
  buildSheStoopsLicensedScriptDocument,
  buildSheStoopsSeedData,
  getSpotsylvaniaStageProfile,
  mergeThreeJollyPigeonsBeats,
  SHE_STOOPS_CAST_SPECS,
  THREE_JOLLY_PIGEONS_ASSET_ID,
  THREE_JOLLY_PIGEONS_BEAT_IDS,
} from "../../scripts/she-stoops-qa-seed.ts";
import { createSheStoopsDemoFixture } from "../../app/[tenant]/(main)/production/[id]/blocking/demo-she-stoops.ts";
import {
  buildSceneTimeline,
  resolveInitialBlockingSelection,
} from "../../app/[tenant]/(main)/production/[id]/blocking/blocking-math.ts";

const ids = new Map(SHE_STOOPS_CAST_SPECS.map((spec, i) => [spec.key, i + 1]));
const data = buildSheStoopsSeedData(ids);
const lines = data.scenes.flatMap((scene) => scene.scriptLines);

test("parses all five acts into 8 scenes and 551 script lines", () => {
  assert.equal(SHE_STOOPS_CAST_SPECS.length, 19);
  assert.equal(data.scenes.length, 8);
  assert.equal(lines.length, 551);
  assert.equal(lines.filter((l) => l.lineType === "lyric").length, 27);
  assert.equal(lines.filter((l) => l.blockingState).length, 59);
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

test("builds a public-domain interactive script with Three Jolly Pigeons MusicXML cue in Act I Scene 2", () => {
  const roleIds = new Map(SHE_STOOPS_CAST_SPECS.map((spec, index) => [spec.key, 200 + index]));
  const document = buildSheStoopsLicensedScriptDocument(data, {
    productionId: "42",
    blueprintRoleIdByKey: roleIds,
  });
  const elements = document.scenes.flatMap((scene) => scene.elements);
  const validation = validateAndNormalizeScriptDocument(document);

  assert.equal(validation.ok, true);
  assert.equal(document.licenseStatus, "public_domain");
  assert.equal(document.schemaVersion, "1.0.0");
  assert.equal(document.productionId, "42");
  assert.equal(document.showTitle, "She Stoops to Conquer");
  assert.equal(document.scenes.length, 8);
  assert.equal(elements.length, 552);
  assert.equal(elements.filter((element) => element.type === "musical_cue").length, 1);
  assert.equal(elements.filter((element) => element.type === "lyric").length, 27);
  assert.equal(elements.filter((element) => element.type === "stage_direction").length, 72);
  assert.equal(elements.filter((element) => element.type === "dialogue").length, 452);

  const act1Sc2 = document.scenes[1];
  assert.equal(act1Sc2.id, "act1-sc2");
  const musicalCue = act1Sc2.elements.find((el) => el.type === "musical_cue");
  assert.ok(musicalCue);
  assert.equal(musicalCue.musicAttachment?.assetId, THREE_JOLLY_PIGEONS_ASSET_ID);
  assert.equal(musicalCue.musicAttachment?.defaultBpm, 120);
  assert.equal(musicalCue.musicAttachment?.originalKey, "G Major");
  assert.equal(musicalCue.musicAttachment?.parts?.[0]?.label, "Tony Lumpkin");

  const extractedCues = extractShowMusicalCues(document);
  assert.equal(extractedCues.length, 1);
  assert.equal(extractedCues[0].assetId, THREE_JOLLY_PIGEONS_ASSET_ID);
  assert.equal(extractedCues[0].defaultBpm, 120);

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

test("seeds 8-measure 120 BPM 3D choreography sequence & MusicXML sync in Act I Scene 2", () => {
  const act1Sc2 = data.scenes.find((scene) => scene.key === "act1-sc2");
  assert.ok(act1Sc2);

  const tonyId = String(ids.get("TONY"));
  const f1Id = String(ids.get("FIRST_FELLOW"));
  const f2Id = String(ids.get("SECOND_FELLOW"));
  const f3Id = String(ids.get("THIRD_FELLOW"));
  const f4Id = String(ids.get("FOURTH_FELLOW"));
  const ensembleIds = [tonyId, f1Id, f2Id, f3Id, f4Id];

  const songBeats = THREE_JOLLY_PIGEONS_BEAT_IDS.map((beatId) => {
    const found = act1Sc2.blockingData.beats.find((b) => b.id === beatId);
    assert.ok(found, `Missing choreography beat ${beatId}`);
    return found;
  });

  assert.equal(songBeats.length, 8);
  for (const beat of songBeats) {
    assert.equal(beat.bpm, 120);
    assert.equal(beat.durationSec, 2.0);
    for (const pid of ensembleIds) {
      assert.ok(beat.positions[pid], `Beat ${beat.id} missing actor ${pid}`);
    }
  }

  // Verify exact procedural moves across M1..M8
  assert.equal(songBeats[0].positions[tonyId].choreoMove, "step_touch");
  assert.equal(songBeats[0].positions[f1Id].choreoMove, "step_touch");
  assert.equal(songBeats[1].positions[tonyId].choreoMove, "step_touch");
  assert.equal(songBeats[1].positions[f3Id].choreoMove, "step_touch");
  assert.equal(songBeats[2].positions[tonyId].choreoMove, "jazz_square");
  assert.equal(songBeats[2].positions[f4Id].choreoMove, "jazz_square");
  assert.equal(songBeats[3].positions[tonyId].choreoMove, "sway_clap");
  assert.equal(songBeats[3].positions[f1Id].choreoMove, "idle");
  assert.equal(songBeats[4].positions[tonyId].choreoMove, "pivot_turn");
  assert.equal(songBeats[4].positions[f1Id].choreoMove, "grapevine");
  assert.equal(songBeats[4].positions[f2Id].choreoMove, "grapevine");
  assert.equal(songBeats[5].positions[tonyId].choreoMove, "jump");
  assert.equal(songBeats[5].positions[f4Id].choreoMove, "jump");
  assert.equal(songBeats[6].positions[tonyId].choreoMove, "jazz_square");
  assert.equal(songBeats[6].positions[f2Id].choreoMove, "jazz_square");
  assert.equal(songBeats[7].positions[tonyId].choreoMove, "jump");
  assert.equal(songBeats[7].positions[f3Id].choreoMove, "jump");

  // Verify M7 & M8 Chorus Line order left-to-right: F3 - F1 - Tony - F2 - F4
  for (const lineBeat of [songBeats[6], songBeats[7]]) {
    assert.ok(lineBeat.positions[f3Id].x < lineBeat.positions[f1Id].x);
    assert.ok(lineBeat.positions[f1Id].x < lineBeat.positions[tonyId].x);
    assert.ok(lineBeat.positions[tonyId].x < lineBeat.positions[f2Id].x);
    assert.ok(lineBeat.positions[f2Id].x < lineBeat.positions[f4Id].x);
  }

  // Verify MusicXML sync maps all 8 measures 1-to-1
  const sync = act1Sc2.blockingData.musicXmlSync;
  assert.ok(sync);
  assert.equal(sync.fileName, "three-jolly-pigeons.musicxml");
  assert.equal(sync.defaultTempoBpm, 120);
  assert.equal(sync.measures.length, 8);
  assert.deepEqual(sync.measures[0].timeSignature, { beats: 4, beatType: 4 });
  assert.equal(sync.totalDurationSec, 16);
  assert.equal(sync.mappings.length, 8);
  THREE_JOLLY_PIGEONS_BEAT_IDS.forEach((beatId, idx) => {
    assert.equal(sync.mappings[idx]?.beatId, beatId);
    assert.equal(sync.mappings[idx]?.measureNumber, idx + 1);
  });

  // Verify idempotency: merging twice produces identical beat list with zero duplicates
  const mergedOnce = mergeThreeJollyPigeonsBeats(act1Sc2.blockingData.beats, songBeats);
  const mergedTwice = mergeThreeJollyPigeonsBeats(mergedOnce, songBeats);
  assert.equal(mergedOnce.length, act1Sc2.blockingData.beats.length);
  assert.equal(mergedTwice.length, mergedOnce.length);
  assert.deepEqual(
    mergedTwice.map((b) => b.id),
    mergedOnce.map((b) => b.id)
  );
});

test("in-browser She Stoops demo fixture includes 8-measure choreography and deep-link resolver works", () => {
  const fixture = createSheStoopsDemoFixture();
  const alehouse = fixture.scenes.find((s) => s.id === 9102);
  assert.ok(alehouse);
  assert.equal(alehouse.blockingData?.musicXmlSync?.mappings.length, 8);
  assert.deepEqual(
    alehouse.blockingData?.beats.slice(0, 8).map((b) => b.id),
    [...THREE_JOLLY_PIGEONS_BEAT_IDS]
  );

  // Slug + 3D + beat deep-link resolution
  const bySlug = resolveInitialBlockingSelection(fixture.scenes, {
    scene: "three-pigeons",
    view: "3d",
    beat: "a1s2-m1",
  });
  assert.equal(bySlug.sceneId, 9102);
  assert.equal(bySlug.viewMode, "3d");
  assert.equal(bySlug.beatIndex, 0);
  assert.equal(bySlug.beatId, "a1s2-m1");
  assert.equal(bySlug.activeLineIndex, 0);

  // Numeric scene ID + beat deep-link resolution
  const byNumeric = resolveInitialBlockingSelection(fixture.scenes, {
    scene: "9102",
    view: "3d",
    beat: "a1s2-m5",
  });
  assert.equal(byNumeric.sceneId, 9102);
  assert.equal(byNumeric.viewMode, "3d");
  assert.equal(byNumeric.beatIndex, 4);
  assert.equal(byNumeric.beatId, "a1s2-m5");
  assert.equal(byNumeric.playheadSec, 8);

  // Compact act/scene key ("act1-sc2") resolution on seeded scene names
  const seededLikeScenes = data.scenes.map((s, idx) => ({
    id: 500 + idx,
    name: s.sceneName,
    act: s.act,
    order: s.sortOrder,
    blockingData: s.blockingData,
    scriptLines: s.scriptLines,
  }));
  const byCompactKey = resolveInitialBlockingSelection(seededLikeScenes, {
    scene: "act1-sc2",
    view: "3d",
    beat: "a1s2-m1",
  });
  assert.equal(byCompactKey.sceneId, 501);
  assert.equal(byCompactKey.viewMode, "3d");
  assert.equal(byCompactKey.beatId, "a1s2-m1");
  assert.equal(byCompactKey.beatIndex, 1);
  assert.equal(byCompactKey.playheadSec, 5);
});

test("three-jolly-pigeons MusicXML resolves and loads cleanly in MusicXML sync & Verovio playback engines", async () => {
  const resolved = await resolveMusicXmlAsset(THREE_JOLLY_PIGEONS_ASSET_ID, {
    readSpacesFile: async () => null,
  });
  assert.ok(resolved);
  assert.ok(resolved.source === "local" || resolved.source === "template");

  // Also verify standalone/Docker bundled fallback when neither disk nor Spaces has the file
  const bundledFallback = await resolveMusicXmlAsset(THREE_JOLLY_PIGEONS_ASSET_ID, {
    readLocalFile: async () => null,
    readSpacesFile: async () => null,
  });
  assert.ok(bundledFallback);
  assert.equal(bundledFallback.source, "template");
  assert.ok(bundledFallback.xml.includes("The Three Jolly Pigeons"));

  const parsed = parseMusicXml(resolved.xml);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.score.title, "The Three Jolly Pigeons (Toroddle, Toroddle, Toroll!)");
  assert.equal(parsed.score.partName, "Tony Lumpkin");
  assert.equal(parsed.score.defaultTempoBpm, 120);
  assert.equal(parsed.score.measures.length, 8);
  assert.deepEqual(parsed.score.measures[0].timeSignature, { beats: 4, beatType: 4 });
  assert.equal(parsed.score.totalDurationSec, 16);
  assert.deepEqual(parsed.score.warnings, []);

  // Verify Verovio WASM engraving & MIDI playback decoding
  const [{ default: createVerovioModule }, { VerovioToolkit }] = await Promise.all([
    import("verovio/wasm"),
    import("verovio/esm"),
  ]);
  const mod = await createVerovioModule();
  const toolkit = new VerovioToolkit(mod);
  assert.ok(toolkit.loadData(resolved.xml));
  assert.equal(toolkit.getPageCount(), 1);
  assert.ok(toolkit.renderToSVG(1).includes("<svg"));
  const midi = parseMidiBase64(toolkit.renderToMIDI());
  assert.equal(midi.notes.length, 30);
  assert.equal(Math.round(midi.durationSec), 16);

  // Verify zero-WASM direct MusicXML -> WebAudioMidiPlayer parser matches Verovio note count & duration
  const directScore = parseMusicXmlToMidiScore(resolved.xml);
  assert.equal(directScore.notes.length, 30);
  assert.equal(directScore.durationSec, 16);
  assert.equal(directScore.notes[0]?.note, 67); // G4 ("Let")
  assert.equal(directScore.notes[0]?.startSec, 0);
  assert.equal(directScore.notes[28]?.note, 66); // F#4 ("to-" in M8)
  assert.equal(directScore.notes[28]?.startSec, 14);
  assert.equal(directScore.notes[29]?.note, 67); // G4 ("roll!" in M8)
  assert.equal(directScore.notes[29]?.startSec, 14.5);

  // Verify scene playhead -> MusicXML score offset mapping on Act I Scene 2
  const act1Sc2 = data.scenes.find((s) => s.key === "act1-sc2");
  assert.ok(act1Sc2);
  const timeline = buildSceneTimeline(act1Sc2.blockingData.beats);
  const sync = act1Sc2.blockingData.musicXmlSync;
  assert.equal(resolveMusicXmlAssetIdFromSync(sync), THREE_JOLLY_PIGEONS_ASSET_ID);
  assert.equal(resolveMusicXmlPlaybackOffsetSec(timeline.beats, sync, 2.0), null); // dialogue beat a1s2-b1 (0..5s)
  assert.equal(resolveMusicXmlPlaybackOffsetSec(timeline.beats, sync, 5.0), 0); // M1 start -> 0.0s
  assert.equal(resolveMusicXmlPlaybackOffsetSec(timeline.beats, sync, 13.0), 8); // M5 start -> 8.0s
  assert.equal(resolveMusicXmlPlaybackOffsetSec(timeline.beats, sync, 20.5), 15.5); // M8 tail -> 15.5s
  assert.equal(resolveMusicXmlPlaybackOffsetSec(timeline.beats, sync, 22.0), null); // post-song beat a1s2-b3
});

test("Show Hub, Family Hub, and Script page loader agree on unlocked DB-backed scripts", () => {
  const roleIds = new Map(SHE_STOOPS_CAST_SPECS.map((spec, index) => [spec.key, 200 + index]));
  const doc = buildSheStoopsLicensedScriptDocument(data, {
    productionId: "42",
    blueprintRoleIdByKey: roleIds,
  });

  assert.equal(isResolvedScriptUnlocked({ script: doc, fallbackDriveUrl: "" }), true);
  assert.equal(
    isResolvedScriptUnlocked({ script: { ...doc, licenseStatus: "licensed" }, fallbackDriveUrl: "" }),
    true
  );
  assert.equal(
    isResolvedScriptUnlocked({ script: { ...doc, licenseStatus: "pending" }, fallbackDriveUrl: "" }),
    false
  );
  assert.equal(
    isResolvedScriptUnlocked({
      script: { ...doc, licenseStatus: "pending" },
      fallbackDriveUrl: "https://drive.google.com/file/d/abc/view",
    }),
    true
  );
  assert.equal(isResolvedScriptUnlocked({ script: null, fallbackDriveUrl: "" }), false);

  const pageLoaderSrc = readFileSync("app/lib/script-page-loader.ts", "utf8");
  assert.match(pageLoaderSrc, /getProductionScriptDocumentPg/);
  assert.match(pageLoaderSrc, /readDatabaseScript/);
  assert.match(pageLoaderSrc, /createDatabaseScriptReader/);
  assert.match(pageLoaderSrc, /export async function resolveProductionScriptWithDb/);

  const mainHubSrc = readFileSync("app/[tenant]/(main)/page.tsx", "utf8");
  assert.match(mainHubSrc, /resolveProductionScriptWithDb/);
  assert.match(mainHubSrc, /isResolvedScriptUnlocked/);

  const showHubSrc = readFileSync("app/[tenant]/(main)/(creative)/production/page.tsx", "utf8");
  assert.match(showHubSrc, /resolveProductionScriptWithDb/);
  assert.match(showHubSrc, /isResolvedScriptUnlocked/);
});
