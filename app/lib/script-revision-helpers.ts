import type { ShowScriptDocument } from "../../src/types/script.ts";

export const SCRIPT_REVISION_COLORS = [
  "White",
  "Blue",
  "Pink",
  "Yellow",
  "Green",
] as const;

export type ScriptRevisionColor = (typeof SCRIPT_REVISION_COLORS)[number];
export type ScriptLineChangeType = "added" | "modified" | "cut";

export interface ScriptRevisionLineDiff {
  sceneId: string;
  sceneLabel: string;
  elementId: string;
  lineIndex: number;
  changeType: ScriptLineChangeType;
  characterIds: string[];
  previousText?: string;
  currentText?: string;
}

export interface ScriptRevisionSnapshot {
  id: string;
  versionNumber: number;
  versionLabel: string;
  colorCode: ScriptRevisionColor;
  notes: string;
  createdAt: string;
  createdBy: string;
  lineDiffs: ScriptRevisionLineDiff[];
  affectedCharacterIds: string[];
}

export interface ScriptDiffComputationResult {
  lineDiffs: ScriptRevisionLineDiff[];
  affectedCharacterIds: string[];
  summary: {
    addedCount: number;
    modifiedCount: number;
    cutCount: number;
    affectedSceneCount: number;
  };
}

export const REVISION_COLOR_STYLES: Record<
  ScriptRevisionColor,
  {
    badgeClass: string;
    borderClass: string;
    tintClass: string;
    hex: string;
  }
> = {
  White: {
    badgeClass: "bg-zinc-100/15 border-zinc-300/40 text-zinc-100",
    borderClass: "border-l-zinc-300",
    tintClass: "bg-zinc-200/5",
    hex: "#f4f4f5",
  },
  Blue: {
    badgeClass: "bg-sky-500/15 border-sky-400/45 text-sky-200",
    borderClass: "border-l-sky-400",
    tintClass: "bg-sky-500/10",
    hex: "#38bdf8",
  },
  Pink: {
    badgeClass: "bg-pink-500/15 border-pink-400/45 text-pink-200",
    borderClass: "border-l-pink-400",
    tintClass: "bg-pink-500/10",
    hex: "#f472b6",
  },
  Yellow: {
    badgeClass: "bg-amber-400/15 border-amber-300/50 text-amber-200",
    borderClass: "border-l-amber-400",
    tintClass: "bg-amber-400/10",
    hex: "#fbbf24",
  },
  Green: {
    badgeClass: "bg-emerald-500/15 border-emerald-400/45 text-emerald-200",
    borderClass: "border-l-emerald-400",
    tintClass: "bg-emerald-500/10",
    hex: "#34d399",
  },
};

export function escapeRevisionHtml(value: unknown): string {
  const s = value == null ? "" : String(value);
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function isScriptRevisionColor(value: unknown): value is ScriptRevisionColor {
  return (
    typeof value === "string" &&
    (SCRIPT_REVISION_COLORS as readonly string[]).includes(value)
  );
}

/**
 * Standard theater revision page color progression:
 * Rev 1 = White, Rev 2 = Blue, Rev 3 = Pink, Rev 4 = Yellow, Rev 5 = Green, cycling thereafter.
 */
export function getRevisionColorForVersion(versionNumber: number): ScriptRevisionColor {
  const safe = Math.max(1, Math.floor(Number.isFinite(versionNumber) ? versionNumber : 1));
  return SCRIPT_REVISION_COLORS[(safe - 1) % SCRIPT_REVISION_COLORS.length];
}

export function normalizeScriptRevisions(raw: unknown): ScriptRevisionSnapshot[] {
  if (!Array.isArray(raw)) return [];
  const results: ScriptRevisionSnapshot[] = [];
  const seen = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const id = typeof r.id === "string" ? r.id.trim() : "";
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const versionNumber =
      typeof r.versionNumber === "number" && Number.isFinite(r.versionNumber)
        ? Math.max(1, Math.floor(r.versionNumber))
        : results.length + 1;
    const colorCode: ScriptRevisionColor = isScriptRevisionColor(r.colorCode)
      ? r.colorCode
      : getRevisionColorForVersion(versionNumber);
    const versionLabel =
      typeof r.versionLabel === "string" && r.versionLabel.trim()
        ? r.versionLabel.trim()
        : `Rev ${versionNumber} — ${colorCode} Pages`;

    const lineDiffs: ScriptRevisionLineDiff[] = Array.isArray(r.lineDiffs)
      ? r.lineDiffs
          .filter((d): d is ScriptRevisionLineDiff => {
            if (!d || typeof d !== "object") return false;
            const x = d as Record<string, unknown>;
            return (
              typeof x.sceneId === "string" &&
              typeof x.elementId === "string" &&
              (x.changeType === "added" ||
                x.changeType === "modified" ||
                x.changeType === "cut")
            );
          })
          .map((d) => ({
            sceneId: d.sceneId,
            sceneLabel: d.sceneLabel || d.sceneId,
            elementId: d.elementId,
            lineIndex:
              typeof d.lineIndex === "number" && Number.isFinite(d.lineIndex)
                ? Math.max(0, Math.floor(d.lineIndex))
                : 0,
            changeType: d.changeType,
            characterIds: Array.isArray(d.characterIds)
              ? d.characterIds.filter((c): c is string => typeof c === "string")
              : [],
            ...(typeof d.previousText === "string" ? { previousText: d.previousText } : {}),
            ...(typeof d.currentText === "string" ? { currentText: d.currentText } : {}),
          }))
      : [];

    const affectedCharacterIds = Array.isArray(r.affectedCharacterIds)
      ? Array.from(
          new Set(
            r.affectedCharacterIds.filter(
              (c): c is string => typeof c === "string" && Boolean(c.trim())
            )
          )
        )
      : [];

    results.push({
      id,
      versionNumber,
      versionLabel,
      colorCode,
      notes: typeof r.notes === "string" ? r.notes.trim() : "",
      createdAt:
        typeof r.createdAt === "string" && r.createdAt.trim()
          ? r.createdAt.trim()
          : new Date().toISOString(),
      createdBy:
        typeof r.createdBy === "string" && r.createdBy.trim()
          ? r.createdBy.trim()
          : "Stage Management",
      lineDiffs,
      affectedCharacterIds,
    });
  }

  return results.sort((a, b) => b.versionNumber - a.versionNumber);
}

function sameCharacterIds(a?: readonly string[], b?: readonly string[]): boolean {
  const listA = (a ?? []).map((x) => x.trim()).filter(Boolean);
  const listB = (b ?? []).map((x) => x.trim()).filter(Boolean);
  if (listA.length !== listB.length) return false;
  return listA.every((val, idx) => val === listB[idx]);
}

/**
 * Diffs two ShowScriptDocuments scene-by-scene by element ID, flagging added, modified,
 * and cut lines, and collecting affected characters (the changed line's speakers plus the
 * immediately preceding and following cue-line speakers).
 */
export function diffScriptDocuments(
  previousScript: ShowScriptDocument,
  currentScript: ShowScriptDocument
): ScriptDiffComputationResult {
  const prevSceneMap = new Map(previousScript.scenes.map((s) => [s.id, s]));
  const currSceneMap = new Map(currentScript.scenes.map((s) => [s.id, s]));
  const allSceneIds = Array.from(
    new Set([
      ...currentScript.scenes.map((s) => s.id),
      ...previousScript.scenes.map((s) => s.id),
    ])
  );

  const lineDiffs: ScriptRevisionLineDiff[] = [];
  const affectedCharacters = new Set<string>();
  const affectedScenes = new Set<string>();
  let addedCount = 0;
  let modifiedCount = 0;
  let cutCount = 0;

  const addCharacters = (ids?: readonly string[]) => {
    for (const id of ids ?? []) {
      const clean = id.trim();
      if (clean) affectedCharacters.add(clean);
    }
  };

  for (const sceneId of allSceneIds) {
    const prevScene = prevSceneMap.get(sceneId);
    const currScene = currSceneMap.get(sceneId);
    const refScene = currScene || prevScene!;
    const sceneLabel = `Act ${refScene.act}, Sc ${refScene.sceneNumber}: ${refScene.title}`;

    const prevElements = prevScene?.elements ?? [];
    const currElements = currScene?.elements ?? [];
    const prevById = new Map(prevElements.map((el, idx) => [el.id, { el, idx }]));
    const currById = new Map(currElements.map((el, idx) => [el.id, { el, idx }]));

    // Check added & modified in current scene
    currElements.forEach((el, idx) => {
      const prevEntry = prevById.get(el.id);
      if (!prevEntry) {
        addedCount += 1;
        affectedScenes.add(sceneId);
        lineDiffs.push({
          sceneId,
          sceneLabel,
          elementId: el.id,
          lineIndex: idx,
          changeType: "added",
          characterIds: [...(el.characterIds ?? [])],
          currentText: el.text,
        });
        addCharacters(el.characterIds);
        // Preceding & following cue-line speakers
        addCharacters(currElements[idx - 1]?.characterIds);
        addCharacters(currElements[idx + 1]?.characterIds);
        return;
      }

      const prevEl = prevEntry.el;
      const textChanged = (prevEl.text || "") !== (el.text || "");
      const parenChanged = (prevEl.parenthetical || "") !== (el.parenthetical || "");
      const charsChanged = !sameCharacterIds(prevEl.characterIds, el.characterIds);

      if (textChanged || parenChanged || charsChanged) {
        modifiedCount += 1;
        affectedScenes.add(sceneId);
        lineDiffs.push({
          sceneId,
          sceneLabel,
          elementId: el.id,
          lineIndex: idx,
          changeType: "modified",
          characterIds: [...(el.characterIds ?? prevEl.characterIds ?? [])],
          previousText: prevEl.text,
          currentText: el.text,
        });
        addCharacters(el.characterIds);
        addCharacters(prevEl.characterIds);
        addCharacters(currElements[idx - 1]?.characterIds);
        addCharacters(currElements[idx + 1]?.characterIds);
      }
    });

    // Check cut lines (in previous but missing in current)
    prevElements.forEach((el, idx) => {
      if (currById.has(el.id)) return;
      cutCount += 1;
      affectedScenes.add(sceneId);
      lineDiffs.push({
        sceneId,
        sceneLabel,
        elementId: el.id,
        lineIndex: idx,
        changeType: "cut",
        characterIds: [...(el.characterIds ?? [])],
        previousText: el.text,
      });
      addCharacters(el.characterIds);
      addCharacters(prevElements[idx - 1]?.characterIds);
      addCharacters(prevElements[idx + 1]?.characterIds);
    });
  }

  return {
    lineDiffs,
    affectedCharacterIds: Array.from(affectedCharacters).sort((a, b) =>
      a.localeCompare(b)
    ),
    summary: {
      addedCount,
      modifiedCount,
      cutCount,
      affectedSceneCount: affectedScenes.size,
    },
  };
}

export function formatCutPagesSummaryText(
  revision: Pick<
    ScriptRevisionSnapshot,
    "versionLabel" | "colorCode" | "notes" | "lineDiffs" | "affectedCharacterIds"
  >,
  characterNameMap: Readonly<Record<string, string>> = {}
): string {
  const lines: string[] = [];
  lines.push(`SCRIPT REVISION — ${revision.versionLabel} (${revision.colorCode} Pages)`);
  if (revision.notes) {
    lines.push(`Notes: ${revision.notes}`);
  }
  if (revision.affectedCharacterIds.length > 0) {
    const names = revision.affectedCharacterIds.map(
      (id) => characterNameMap[id] || id
    );
    lines.push(`Affected Characters: ${names.join(", ")}`);
  }
  lines.push("");

  const byScene = new Map<string, ScriptRevisionLineDiff[]>();
  for (const diff of revision.lineDiffs) {
    const list = byScene.get(diff.sceneLabel) ?? [];
    list.push(diff);
    byScene.set(diff.sceneLabel, list);
  }

  for (const [sceneLabel, diffs] of byScene.entries()) {
    lines.push(`=== ${sceneLabel} ===`);
    for (const d of diffs) {
      const speaker =
        d.characterIds.length > 0
          ? d.characterIds.map((id) => characterNameMap[id] || id).join("/") + ": "
          : "";
      if (d.changeType === "cut") {
        lines.push(`  [CUT L${d.lineIndex + 1}] ~~${speaker}${d.previousText || ""}~~`);
      } else if (d.changeType === "added") {
        lines.push(`  [ADDED L${d.lineIndex + 1}] + ${speaker}${d.currentText || ""}`);
      } else {
        lines.push(
          `  [EDITED L${d.lineIndex + 1}] ${speaker}"${d.previousText || ""}" -> "${
            d.currentText || ""
          }"`
        );
      }
    }
    lines.push("");
  }

  return lines.join("\n").trim();
}

export function formatCutPagesEmailHtml(input: {
  orgName: string;
  productionTitle: string;
  revision: ScriptRevisionSnapshot;
  characterNameMap?: Readonly<Record<string, string>>;
}): string {
  const { orgName, productionTitle, revision, characterNameMap = {} } = input;
  const accent = REVISION_COLOR_STYLES[revision.colorCode]?.hex || "#38bdf8";

  const byScene = new Map<string, ScriptRevisionLineDiff[]>();
  for (const diff of revision.lineDiffs) {
    const list = byScene.get(diff.sceneLabel) ?? [];
    list.push(diff);
    byScene.set(diff.sceneLabel, list);
  }

  const scenesHtml = Array.from(byScene.entries())
    .map(([sceneLabel, diffs]) => {
      const rows = diffs
        .map((d) => {
          const speaker =
            d.characterIds.length > 0
              ? `<strong>${escapeRevisionHtml(
                  d.characterIds.map((id) => characterNameMap[id] || id).join(" / ")
                )}:</strong> `
              : "";
          if (d.changeType === "cut") {
            return `<li style="margin-bottom: 8px; color: #991b1b;">
              <span style="font-weight:700; font-size:11px; text-transform:uppercase;">[CUT]</span>
              <span style="text-decoration: line-through;">${speaker}${escapeRevisionHtml(
                d.previousText || ""
              )}</span>
            </li>`;
          }
          if (d.changeType === "added") {
            return `<li style="margin-bottom: 8px; color: #065f46; background: #ecfdf5; padding: 6px 8px; border-radius: 6px;">
              <span style="font-weight:700; font-size:11px; text-transform:uppercase;">[ADDED]</span>
              ${speaker}${escapeRevisionHtml(d.currentText || "")}
            </li>`;
          }
          return `<li style="margin-bottom: 8px; color: #1e3a8a; background: #eff6ff; padding: 6px 8px; border-radius: 6px;">
            <span style="font-weight:700; font-size:11px; text-transform:uppercase;">[EDITED]</span>
            ${speaker}<span style="text-decoration: line-through; color: #6b7280;">${escapeRevisionHtml(
              d.previousText || ""
            )}</span>
            &rarr; ${escapeRevisionHtml(d.currentText || "")}
          </li>`;
        })
        .join("");

      return `<div style="margin: 14px 0;">
        <h3 style="margin: 0 0 6px; font-size: 13px; color: #111827;">${escapeRevisionHtml(
          sceneLabel
        )}</h3>
        <ul style="margin: 0; padding-left: 18px; font-size: 13px; line-height: 1.5;">${rows}</ul>
      </div>`;
    })
    .join("");

  return `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 640px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-top: 6px solid ${accent}; border-radius: 14px; color: #111827;">
    <p style="margin: 0; font-size: 11px; font-weight: 800; letter-spacing: 0.14em; text-transform: uppercase; color: #4b5563;">
      ${escapeRevisionHtml(orgName)} • Script Cut Pages
    </p>
    <h1 style="margin: 6px 0 4px; font-size: 22px; color: #111827;">
      ${escapeRevisionHtml(productionTitle)} — ${escapeRevisionHtml(revision.versionLabel)}
    </h1>
    <p style="margin: 0 0 12px; font-size: 13px; color: #4b5563;">
      <strong>Revision Color:</strong> ${escapeRevisionHtml(revision.colorCode)} Pages
      ${
        revision.notes
          ? `<br/><strong>Notes:</strong> ${escapeRevisionHtml(revision.notes)}`
          : ""
      }
    </p>
    ${scenesHtml}
  </div>`;
}
