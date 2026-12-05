import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildPresetDeckSheet,
  exportPresetDeckSheetCsv,
  mapStageCoordsToDeckLocation,
  parsePersonalPropsList,
} from "../../app/lib/preset-deck-helpers.ts";
import {
  addManualPresetDeckItemSchema,
  deleteManualPresetDeckItemSchema,
  resetPresetDeckChecksSchema,
  togglePresetDeckItemSchema,
} from "../../app/lib/action-schemas.ts";

describe("B2: Scene-by-Scene Prop & Furniture Preset Deck Sheets", () => {
  it("maps 2D/3D Blocking Board coordinates into SL, SR, USC, and Onstage deck locations", () => {
    assert.deepEqual(mapStageCoordsToDeckLocation(15, 50), {
      deckSide: "SL",
      locationLabel: "Stage Left (SL) Prop Table",
    });
    assert.deepEqual(mapStageCoordsToDeckLocation(85, 60), {
      deckSide: "SR",
      locationLabel: "Stage Right (SR) Prop Table",
    });
    assert.deepEqual(mapStageCoordsToDeckLocation(50, 15), {
      deckSide: "ONSTAGE",
      locationLabel: "Upstage Center (USC)",
    });
    assert.deepEqual(mapStageCoordsToDeckLocation(50, 55), {
      deckSide: "ONSTAGE",
      locationLabel: "Onstage Preset",
    });
  });

  it("derives blocking + personal prop + manual items and flags cross-stage moves between consecutive scenes", () => {
    const sheet = buildPresetDeckSheet({
      scenes: [
        {
          id: 10,
          sceneName: "Tavern",
          act: "Act I",
          sortOrder: 1,
          setPieces: [
            { id: "p1", label: "Oak Table", shape: "rect", x: 80, y: 50, w: 12, h: 8 },
          ],
          castPersonIds: [201],
        },
        {
          id: 11,
          sceneName: "Cottage",
          act: "Act I",
          sortOrder: 2,
          setPieces: [
            { id: "p2", label: "Oak Table", shape: "rect", x: 20, y: 50, w: 12, h: 8 },
          ],
          castPersonIds: [],
        },
      ],
      studentPlots: [
        {
          personId: 201,
          actorName: "Maya Lin",
          personalProps: "Basket, Book; Lantern",
        },
      ],
      manualItems: [
        {
          id: "manual_1",
          sceneId: 11,
          label: "Tea Tray",
          deckSide: "SR",
          locationLabel: "Stage Right (SR) Prop Table",
          notes: "Fill with cold water",
        },
      ],
      checkedItemIds: ["set:10:p1", "manual_1"],
    });

    assert.deepEqual(parsePersonalPropsList("Basket, Book; Lantern"), [
      "Basket",
      "Book",
      "Lantern",
    ]);

    // Scene 10: Oak Table (SR) + 3 hand props = 4 items
    // Scene 11: Oak Table (SL, cross-stage move from SR!) + Tea Tray (SR) = 2 items
    assert.equal(sheet.summary.totalItems, 6);
    assert.equal(sheet.summary.checkedCount, 2);
    assert.equal(sheet.summary.crossStageMoveCount, 1);

    const movedTable = sheet.items.find((i) => i.id === "set:11:p2");
    assert.ok(movedTable);
    assert.equal(movedTable.deckSide, "SL");
    assert.equal(movedTable.crossStageMove, "Strike from SR → Reset to SL");

    const csv = exportPresetDeckSheetCsv(sheet);
    const lines = csv.split("\n");
    assert.equal(lines.length, 7);
    assert.equal(
      lines[0],
      "Act / Scene,Item,Deck Side,Preset Location,Source,Assigned To,Cross-Stage Move,Status,Notes"
    );
    assert.match(csv, /Strike from SR → Reset to SL/);
    assert.match(csv, /PRESET COMPLETE/);
  });

  it("validates preset deck Zod schemas", () => {
    assert.equal(
      togglePresetDeckItemSchema.safeParse({
        tenant: "cyt-dallas",
        productionId: 5,
        itemId: "set:10:p1",
        checked: true,
      }).success,
      true
    );

    assert.equal(
      addManualPresetDeckItemSchema.safeParse({
        tenant: "cyt-dallas",
        productionId: 5,
        sceneId: 10,
        label: "Candle",
        deckSide: "SL",
      }).success,
      true
    );

    assert.equal(
      addManualPresetDeckItemSchema.safeParse({
        tenant: "cyt-dallas",
        productionId: 5,
        sceneId: 10,
        label: "Candle",
        deckSide: "BALCONY",
      }).success,
      false
    );

    assert.equal(
      deleteManualPresetDeckItemSchema.safeParse({
        tenant: "cyt-dallas",
        productionId: 5,
        itemId: "manual_1",
      }).success,
      true
    );

    assert.equal(
      resetPresetDeckChecksSchema.safeParse({
        tenant: "cyt-dallas",
        productionId: 5,
      }).success,
      true
    );
  });
});
