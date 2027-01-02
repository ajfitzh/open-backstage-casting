import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSceneAssignmentNote,
  castImportPayloadSchema,
  classifySceneSlotType,
  findMatchingRoleKey,
  formatVocalRange,
  inferCastTrack,
  isOrgOwnedRow,
  isTentativeTrackLabel,
  resolveTargetSceneId,
  type SceneLookupCandidate,
} from "../../app/lib/admin-cast-import.ts";

const NEWSIES_SCENES: SceneLookupCandidate[] = [
  { id: 818, act: "Act 1", sceneName: "Rooftop, Dawn", sortOrder: 1 },
  { id: 819, act: "Act 1", sceneName: "Newsboys' Lodging House & Newsie Square", sortOrder: 2 },
  { id: 820, act: "Act 1", sceneName: "Pulitzer's Office, Afternoon", sortOrder: 3 },
  { id: 821, act: "Act 1", sceneName: "A Street Corner", sortOrder: 4 },
  { id: 822, act: "Act 1", sceneName: "Medda's Theater", sortOrder: 5 },
  { id: 823, act: "Act 1", sceneName: "Newsie Square, Next Morning", sortOrder: 6 },
  { id: 828, act: "Act 2", sceneName: "Jacobi's Deli, Next Morning", sortOrder: 11 },
  { id: 829, act: "Act 2", sceneName: "The Refuge", sortOrder: 12 },
  { id: 830, act: "Act 2", sceneName: "Medda's Theater", sortOrder: 13 },
];

test("castImportPayloadSchema validates email/personId, vocalRanges, and tracks", () => {
  const valid = castImportPayloadSchema.safeParse({
    tenant: "qa",
    productionId: 157,
    vocalRanges: [{ character: "Jack Kelly", topRange: "A4", bottomRange: "Bb2" }],
    tracks: [
      {
        email: "qa-newsies-01@example.test",
        actorName: "Trey",
        primaryCharacter: "Jack Kelly",
        tracks: { "act1-sc1": "Jack Kelly", "act1-sc2": "Jack Kelly (G2)" },
      },
      {
        personId: 5990,
        primaryCharacter: "Medda Larkin / Nun",
        tracks: { "act2-sc3": "Medda Larkin" },
      },
    ],
  });
  assert.equal(valid.success, true);

  const missingIdentity = castImportPayloadSchema.safeParse({
    tenant: "qa",
    productionId: 157,
    tracks: [{ primaryCharacter: "Jack Kelly" }],
  });
  assert.equal(missingIdentity.success, false);

  const emptyTracks = castImportPayloadSchema.safeParse({
    tenant: "qa",
    productionId: 157,
    tracks: [],
  });
  assert.equal(emptyTracks.success, false);

  const badProdId = castImportPayloadSchema.safeParse({
    tenant: "qa",
    productionId: -1,
    tracks: [{ personId: 1, primaryCharacter: "Jack Kelly" }],
  });
  assert.equal(badProdId.success, false);
});

test("formatVocalRange and inferCastTrack handle full, partial, and group tags", () => {
  assert.equal(formatVocalRange("Bb2", "A4"), "Bb2–A4");
  assert.equal(formatVocalRange("C3", ""), "C3");
  assert.equal(formatVocalRange("", "F5"), "F5");
  assert.equal(formatVocalRange(" ", null), null);

  assert.equal(inferCastTrack("Custom", { "act1-sc2": "Jack (G2)" }), "Custom");
  assert.equal(inferCastTrack(undefined, { "act1-sc2": "Davey (G1)" }), "G1");
  assert.equal(inferCastTrack(undefined, { "act1-sc2": "Jack Kelly (G2)" }), "G2");
  assert.equal(
    inferCastTrack(undefined, { "act1-sc2": "Newsie (G1)", "act1-sc3": "Other (G2)" }),
    "G1/G2"
  );
  assert.equal(inferCastTrack(undefined, { "act1-sc1": "Crutchie" }), "All");
  assert.equal(inferCastTrack(undefined, undefined), "All");
});

test("tentative markers, slot types, and notes classify cleanly", () => {
  assert.equal(isTentativeTrackLabel("TBD (?)"), true);
  assert.equal(isTentativeTrackLabel("X?"), true);
  assert.equal(isTentativeTrackLabel("Brooklyn?"), true);
  assert.equal(isTentativeTrackLabel("Wiesel (G2)"), false);
  assert.equal(isTentativeTrackLabel(" "), false);

  assert.equal(classifySceneSlotType("TBD (?)"), "Tentative");
  assert.equal(classifySceneSlotType("Offstage"), "Offstage");
  assert.equal(classifySceneSlotType("Mr. Jacobi"), "Assigned");

  assert.equal(buildSceneAssignmentNote("TBD (?)"), "TBD (?) [Tentative X?]");
  assert.equal(
    buildSceneAssignmentNote("TBD (?) [Tentative]"),
    "TBD (?) [Tentative]"
  );
  assert.equal(
    buildSceneAssignmentNote("Mayor", "Double-cast"),
    "Mayor — Double-cast"
  );
  assert.equal(buildSceneAssignmentNote("Refuge Kid"), "Refuge Kid");
});

test("resolveTargetSceneId resolves duplicate scene names unambiguously by actN-scM", () => {
  assert.equal(resolveTargetSceneId("act1-sc5", NEWSIES_SCENES), 822);
  assert.equal(resolveTargetSceneId("act2-sc3", NEWSIES_SCENES), 830);
  assert.equal(resolveTargetSceneId("act1-sc6", NEWSIES_SCENES), 823);
  assert.equal(resolveTargetSceneId("act2-sc9", NEWSIES_SCENES), null);

  assert.equal(resolveTargetSceneId("820", NEWSIES_SCENES), 820);
  assert.equal(resolveTargetSceneId("9999", NEWSIES_SCENES), null);
  assert.equal(resolveTargetSceneId("The Refuge", NEWSIES_SCENES), 829);
  assert.equal(resolveTargetSceneId("Unknown", NEWSIES_SCENES), null);
  assert.equal(resolveTargetSceneId(" ", NEWSIES_SCENES), null);

  // Explicit sceneKeyMap override honors org/production membership check
  assert.equal(resolveTargetSceneId("custom", NEWSIES_SCENES, { custom: 829 }), 829);
  assert.equal(resolveTargetSceneId("custom", NEWSIES_SCENES, { custom: 9999 }), null);
});

test("findMatchingRoleKey and isOrgOwnedRow enforce exact role matching and org scoping", () => {
  const roles = new Map<string, number>([
    ["jack kelly", 10],
    ["wiesel", 11],
  ]);
  assert.equal(findMatchingRoleKey("Jack Kelly", roles), 10);
  assert.equal(findMatchingRoleKey("  WIESEL  ", roles), 11);
  assert.equal(findMatchingRoleKey("Roosevelt", roles), null);
  assert.equal(findMatchingRoleKey(" ", roles), null);

  assert.equal(isOrgOwnedRow({ organizationId: 2 }, 2), true);
  assert.equal(isOrgOwnedRow({ organizationId: 1 }, 2), false);
  assert.equal(isOrgOwnedRow(null, 2), false);
});
