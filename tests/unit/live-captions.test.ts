import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  createBlackoutCaptionState,
  formatCaptionForProjection,
  normalizeLiveCaptionState,
  stripInlineStageDirections,
  wrapCaptionLines,
} from "../../app/lib/captions-helpers.ts";
import { updateLiveCaptionSchema } from "../../app/lib/action-schemas.ts";

describe("A5: Projector Surtitles & Audience Captions", () => {
  it("validates updateLiveCaptionSchema with Zod", () => {
    const validLine = updateLiveCaptionSchema.safeParse({
      tenant: "cyt-dallas",
      productionId: 12,
      caption: {
        sceneId: "act1-sc2",
        lineIndex: 14,
        speaker: "BELLE",
        text: "There must be more than this provincial life!",
        isBlackout: false,
      },
    });
    assert.equal(validLine.success, true);

    const validBlackout = updateLiveCaptionSchema.safeParse({
      tenant: "cyt-dallas",
      productionId: 12,
      caption: {
        isBlackout: true,
      },
    });
    assert.equal(validBlackout.success, true);
    if (validBlackout.success) {
      assert.equal(validBlackout.data.caption.isBlackout, true);
      assert.equal(validBlackout.data.caption.text, "");
    }

    const badLineIndex = updateLiveCaptionSchema.safeParse({
      tenant: "cyt-dallas",
      productionId: 12,
      caption: {
        lineIndex: -5,
        text: "Hello",
      },
    });
    assert.equal(badLineIndex.success, false);

    const badProd = updateLiveCaptionSchema.safeParse({
      tenant: "cyt-dallas",
      productionId: 0,
      caption: { text: "Hello" },
    });
    assert.equal(badProd.success, false);
  });

  it("strips inline stage directions cleanly and wraps long dialogue into 2-line surtitle chunks", () => {
    const stripped = stripInlineStageDirections(
      "(whispers softly) Look over there [points upstage left] , it's the castle!"
    );
    assert.equal(stripped, "Look over there, it's the castle!");

    const wrapped = wrapCaptionLines(
      "We are going to need a much bigger stage before opening night arrives tomorrow evening.",
      38,
      2
    );
    assert.equal(wrapped.length, 2);
    assert.ok(wrapped[0].length <= 38);
    assert.ok(wrapped[1].endsWith("…"));

    const shortWrapped = wrapCaptionLines("Good morning, everyone!", 40, 2);
    assert.deepEqual(shortWrapped, ["Good morning, everyone!"]);
  });

  it("handles blackout transitions and empty/stripped text as blackout", () => {
    const live = normalizeLiveCaptionState({
      sceneId: "sc1",
      lineIndex: 4,
      speaker: "GASTON",
      text: "(flexes) Nobody shoots like Gaston!",
      isBlackout: false,
      updatedAt: "2026-12-04T18:00:00.000Z",
    });
    assert.ok(live);

    const projected = formatCaptionForProjection(live, {
      stripStageDirections: true,
      maxCharsPerLine: 46,
      maxLines: 2,
    });
    assert.equal(projected.isBlackout, false);
    assert.equal(projected.speaker, "GASTON");
    assert.deepEqual(projected.lines, ["Nobody shoots like Gaston!"]);

    const rawProjected = formatCaptionForProjection(live, {
      stripStageDirections: false,
    });
    assert.equal(rawProjected.rawText, "(flexes) Nobody shoots like Gaston!");

    const blackedOut = createBlackoutCaptionState("2026-12-04T18:01:00.000Z", live);
    assert.equal(blackedOut.isBlackout, true);
    const projectedBlackout = formatCaptionForProjection(blackedOut);
    assert.equal(projectedBlackout.isBlackout, true);
    assert.deepEqual(projectedBlackout.lines, []);

    const onlyStageDir = formatCaptionForProjection({
      sceneId: "sc1",
      lineIndex: 5,
      speaker: null,
      text: "(Lights fade to black)",
      isBlackout: false,
      updatedAt: "2026-12-04T18:02:00.000Z",
    });
    assert.equal(onlyStageDir.isBlackout, true);
  });

  it("includes valid Drizzle migration 0012_production_live_captions.sql", () => {
    const sqlPath = path.join(
      process.cwd(),
      "drizzle",
      "0012_production_live_captions.sql"
    );
    const sql = fs.readFileSync(sqlPath, "utf8");
    assert.match(sql, /ALTER TABLE "production_live_state"/i);
    assert.match(sql, /ADD COLUMN "live_caption" jsonb/i);

    const snapshot = JSON.parse(
      fs.readFileSync(
        path.join(process.cwd(), "drizzle", "meta", "0012_snapshot.json"),
        "utf8"
      )
    ) as {
      prevId: string;
      tables: Record<string, { columns: Record<string, { type: string; default?: string }> }>;
    };
    const previous = JSON.parse(
      fs.readFileSync(
        path.join(process.cwd(), "drizzle", "meta", "0011_snapshot.json"),
        "utf8"
      )
    ) as { id: string };
    assert.equal(snapshot.prevId, previous.id);
    const column = snapshot.tables["public.production_live_state"].columns.live_caption;
    assert.equal(column.type, "jsonb");
    assert.equal(column.default, "'null'::jsonb");
  });
});
