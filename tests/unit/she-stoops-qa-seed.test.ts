import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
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
  assert.match(src, /org\.slug !== QA_SLUG/);
});
