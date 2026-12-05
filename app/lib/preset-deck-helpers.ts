import type { BlockingSetPiece } from "../../db/schema/operations.ts";

export const PRESET_DECK_SIDES = ["SL", "SR", "ONSTAGE", "HAND_PROP"] as const;
export type PresetDeckSide = (typeof PRESET_DECK_SIDES)[number];

export interface ManualPresetDeckItem {
  id: string;
  sceneId: number;
  label: string;
  deckSide: PresetDeckSide;
  locationLabel: string;
  assignedTo?: string;
  notes?: string;
}

export interface ProductionPresetDeckState {
  checkedItemIds: string[];
  manualItems: ManualPresetDeckItem[];
}

export interface PresetDeckSceneInput {
  id: number;
  sceneName: string;
  act: string;
  sortOrder: number;
  setPieces: readonly BlockingSetPiece[];
  castPersonIds: readonly number[];
}

export interface PresetDeckStudentPlotInput {
  personId: number;
  actorName: string;
  personalProps: string | null;
}

export interface PresetDeckItem {
  id: string;
  sceneId: number;
  sceneLabel: string;
  label: string;
  deckSide: PresetDeckSide;
  locationLabel: string;
  source: "blocking" | "personal_prop" | "manual";
  assignedTo: string | null;
  notes: string | null;
  checked: boolean;
  crossStageMove: string | null;
}

export interface PresetDeckSceneGroup {
  sceneId: number;
  sceneLabel: string;
  act: string;
  items: PresetDeckItem[];
  checkedCount: number;
  totalCount: number;
}

export interface PresetDeckSheetResult {
  scenes: PresetDeckSceneGroup[];
  items: PresetDeckItem[];
  summary: {
    totalItems: number;
    checkedCount: number;
    crossStageMoveCount: number;
  };
}

export const EMPTY_PRESET_DECK_STATE: ProductionPresetDeckState = {
  checkedItemIds: [],
  manualItems: [],
};

function csvCell(value: unknown): string {
  const raw = value == null ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function isPresetDeckSide(value: unknown): value is PresetDeckSide {
  return (
    typeof value === "string" &&
    (PRESET_DECK_SIDES as readonly string[]).includes(value)
  );
}

export function normalizePresetDeckState(raw: unknown): ProductionPresetDeckState {
  if (!raw || typeof raw !== "object") {
    return { checkedItemIds: [], manualItems: [] };
  }
  const obj = raw as Record<string, unknown>;
  const checkedItemIds = Array.isArray(obj.checkedItemIds)
    ? Array.from(
        new Set(
          obj.checkedItemIds.filter(
            (id): id is string => typeof id === "string" && Boolean(id.trim())
          )
        )
      )
    : [];

  const manualItems: ManualPresetDeckItem[] = [];
  if (Array.isArray(obj.manualItems)) {
    const seen = new Set<string>();
    for (const item of obj.manualItems) {
      if (!item || typeof item !== "object") continue;
      const m = item as Record<string, unknown>;
      const id = typeof m.id === "string" ? m.id.trim() : "";
      const sceneId = Number(m.sceneId);
      const label = typeof m.label === "string" ? m.label.trim() : "";
      if (!id || seen.has(id) || !Number.isInteger(sceneId) || sceneId <= 0 || !label) {
        continue;
      }
      const deckSide: PresetDeckSide = isPresetDeckSide(m.deckSide) ? m.deckSide : "SL";
      const locationLabel =
        typeof m.locationLabel === "string" && m.locationLabel.trim()
          ? m.locationLabel.trim()
          : defaultLocationForDeckSide(deckSide);
      seen.add(id);
      manualItems.push({
        id,
        sceneId,
        label,
        deckSide,
        locationLabel,
        assignedTo:
          typeof m.assignedTo === "string" && m.assignedTo.trim()
            ? m.assignedTo.trim()
            : undefined,
        notes:
          typeof m.notes === "string" && m.notes.trim() ? m.notes.trim() : undefined,
      });
    }
  }

  return { checkedItemIds, manualItems };
}

export function defaultLocationForDeckSide(side: PresetDeckSide): string {
  switch (side) {
    case "SL":
      return "Stage Left (SL) Prop Table";
    case "SR":
      return "Stage Right (SR) Prop Table";
    case "ONSTAGE":
      return "Onstage Preset";
    case "HAND_PROP":
      return "Backstage Hand Prop";
  }
}

/**
 * Maps normalized 2D/3D Blocking Board coordinates (x: 0..100, y: 0..100)
 * into backstage deck locations matching BlockingStage3D (-X = Stage Left, +X = Stage Right).
 */
export function mapStageCoordsToDeckLocation(
  x: number,
  y: number
): { deckSide: PresetDeckSide; locationLabel: string } {
  const safeX = Number.isFinite(x) ? x : 50;
  const safeY = Number.isFinite(y) ? y : 50;

  if (safeX < 35) {
    return { deckSide: "SL", locationLabel: "Stage Left (SL) Prop Table" };
  }
  if (safeX > 65) {
    return { deckSide: "SR", locationLabel: "Stage Right (SR) Prop Table" };
  }
  if (safeY < 30) {
    return { deckSide: "ONSTAGE", locationLabel: "Upstage Center (USC)" };
  }
  return { deckSide: "ONSTAGE", locationLabel: "Onstage Preset" };
}

export function parsePersonalPropsList(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/[,;\n]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function normalizePropKey(label: string): string {
  return label.trim().toLowerCase().replace(/\s+/g, " ");
}

function formatDeckSideShort(side: PresetDeckSide): string {
  switch (side) {
    case "SL":
      return "SL";
    case "SR":
      return "SR";
    case "ONSTAGE":
      return "Onstage";
    case "HAND_PROP":
      return "Hand Prop";
  }
}

export function buildPresetDeckSheet(input: {
  scenes: readonly PresetDeckSceneInput[];
  studentPlots: readonly PresetDeckStudentPlotInput[];
  manualItems: readonly ManualPresetDeckItem[];
  checkedItemIds: readonly string[];
}): PresetDeckSheetResult {
  const checkedSet = new Set(input.checkedItemIds);
  const sortedScenes = [...input.scenes].sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.id - b.id;
  });

  const plotsByPerson = new Map<number, PresetDeckStudentPlotInput>();
  for (const plot of input.studentPlots) {
    plotsByPerson.set(plot.personId, plot);
  }

  const manualByScene = new Map<number, ManualPresetDeckItem[]>();
  for (const item of input.manualItems) {
    const list = manualByScene.get(item.sceneId);
    if (list) list.push(item);
    else manualByScene.set(item.sceneId, [item]);
  }

  // Track previous scene's deck side for each normalized prop label to flag cross-stage moves
  let prevScenePropSide = new Map<string, PresetDeckSide>();

  const sceneGroups: PresetDeckSceneGroup[] = [];
  const allItems: PresetDeckItem[] = [];
  let totalChecked = 0;
  let crossStageMoveCount = 0;

  for (const scene of sortedScenes) {
    const sceneLabel = scene.act ? `${scene.act} — ${scene.sceneName}` : scene.sceneName;
    const currentScenePropSide = new Map<string, PresetDeckSide>();
    const sceneItems: PresetDeckItem[] = [];

    const resolveCrossStageMove = (label: string, side: PresetDeckSide): string | null => {
      const key = normalizePropKey(label);
      if (!key) return null;
      currentScenePropSide.set(key, side);
      const prevSide = prevScenePropSide.get(key);
      if (
        prevSide &&
        prevSide !== side &&
        prevSide !== "HAND_PROP" &&
        side !== "HAND_PROP"
      ) {
        crossStageMoveCount += 1;
        return `Strike from ${formatDeckSideShort(prevSide)} → Reset to ${formatDeckSideShort(
          side
        )}`;
      }
      return null;
    };

    // 1. Furniture & set pieces from 2D/3D Blocking Board
    for (const piece of scene.setPieces) {
      const label = piece.label?.trim();
      if (!label) continue;
      const loc = mapStageCoordsToDeckLocation(piece.x, piece.y);
      const id = `set:${scene.id}:${piece.id}`;
      const checked = checkedSet.has(id);
      if (checked) totalChecked += 1;

      sceneItems.push({
        id,
        sceneId: scene.id,
        sceneLabel,
        label,
        deckSide: loc.deckSide,
        locationLabel: loc.locationLabel,
        source: "blocking",
        assignedTo: null,
        notes: null,
        checked,
        crossStageMove: resolveCrossStageMove(label, loc.deckSide),
      });
    }

    // 2. Personal hand props from student_show_plots for cast in this scene
    for (const personId of scene.castPersonIds) {
      const plot = plotsByPerson.get(personId);
      if (!plot?.personalProps) continue;
      const props = parsePersonalPropsList(plot.personalProps);
      props.forEach((propLabel, idx) => {
        const slug = normalizePropKey(propLabel).replace(/[^a-z0-9]+/g, "-").slice(0, 32);
        const id = `hand:${scene.id}:${personId}:${slug || idx}`;
        const checked = checkedSet.has(id);
        if (checked) totalChecked += 1;

        sceneItems.push({
          id,
          sceneId: scene.id,
          sceneLabel,
          label: propLabel,
          deckSide: "HAND_PROP",
          locationLabel: `Hand Prop — ${plot.actorName}`,
          source: "personal_prop",
          assignedTo: plot.actorName,
          notes: null,
          checked,
          crossStageMove: null,
        });
      });
    }

    // 3. Manual deck crew items for this scene
    const manualList = manualByScene.get(scene.id) ?? [];
    for (const manual of manualList) {
      const checked = checkedSet.has(manual.id);
      if (checked) totalChecked += 1;

      sceneItems.push({
        id: manual.id,
        sceneId: scene.id,
        sceneLabel,
        label: manual.label,
        deckSide: manual.deckSide,
        locationLabel: manual.locationLabel,
        source: "manual",
        assignedTo: manual.assignedTo ?? null,
        notes: manual.notes ?? null,
        checked,
        crossStageMove: resolveCrossStageMove(manual.label, manual.deckSide),
      });
    }

    prevScenePropSide = currentScenePropSide;

    sceneGroups.push({
      sceneId: scene.id,
      sceneLabel,
      act: scene.act,
      items: sceneItems,
      checkedCount: sceneItems.filter((i) => i.checked).length,
      totalCount: sceneItems.length,
    });
    allItems.push(...sceneItems);
  }

  return {
    scenes: sceneGroups,
    items: allItems,
    summary: {
      totalItems: allItems.length,
      checkedCount: totalChecked,
      crossStageMoveCount,
    },
  };
}

export function exportPresetDeckSheetCsv(sheet: PresetDeckSheetResult): string {
  const headers = [
    "Act / Scene",
    "Item",
    "Deck Side",
    "Preset Location",
    "Source",
    "Assigned To",
    "Cross-Stage Move",
    "Status",
    "Notes",
  ];
  const rows: string[] = [headers.map(csvCell).join(",")];

  for (const item of sheet.items) {
    rows.push(
      [
        item.sceneLabel,
        item.label,
        formatDeckSideShort(item.deckSide),
        item.locationLabel,
        item.source,
        item.assignedTo || "",
        item.crossStageMove || "",
        item.checked ? "PRESET COMPLETE" : "PENDING",
        item.notes || "",
      ]
        .map(csvCell)
        .join(",")
    );
  }

  return rows.join("\n");
}
