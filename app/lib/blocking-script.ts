import type {
  ScriptBlockingToken,
  ScriptLineBlockingState,
  ScriptLineType,
} from "../../db/schema/operations.ts";

export type { ScriptBlockingToken, ScriptLineBlockingState, ScriptLineType };

export interface SceneScriptLineDto {
  id: number;
  sceneId: number;
  sortOrder: number;
  lineType: ScriptLineType;
  characterName: string | null;
  lineText: string;
  blockingState: ScriptLineBlockingState | null;
  updatedAt?: string;
}

export interface ParsedScriptLineInput {
  sortOrder: number;
  lineType: ScriptLineType;
  characterName: string | null;
  lineText: string;
  blockingState: ScriptLineBlockingState | null;
}

export interface ResolvedBlockingAtLine {
  blockingState: ScriptLineBlockingState | null;
  isKeyframeOnThisLine: boolean;
  keyframeLineIndex: number | null;
  previousBlockingState: ScriptLineBlockingState | null;
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export function normalizeScriptLineType(raw: unknown): ScriptLineType {
  if (typeof raw !== "string") return "dialogue";
  const lower = raw.trim().toLowerCase();
  if (
    lower === "stage_direction" ||
    lower === "direction" ||
    lower === "action" ||
    lower === "stage-direction" ||
    lower === "stage direction"
  ) {
    return "stage_direction";
  }
  if (lower === "lyric" || lower === "lyrics" || lower === "song" || lower === "music") {
    return "lyric";
  }
  return "dialogue";
}

export function normalizeScriptLineBlockingState(
  raw: unknown
): ScriptLineBlockingState | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "object") return null;

  const obj = raw as Record<string, unknown>;
  const rawTokens = Array.isArray(obj.tokens) ? obj.tokens : [];
  const tokens: ScriptBlockingToken[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < rawTokens.length; i += 1) {
    const item = rawTokens[i];
    if (!item || typeof item !== "object") continue;
    const t = item as Record<string, unknown>;
    const x = Number(t.x);
    const y = Number(t.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;

    const personIdNum =
      t.personId !== undefined && t.personId !== null && t.personId !== ""
        ? Number(t.personId)
        : undefined;
    const personId =
      personIdNum !== undefined && Number.isFinite(personIdNum) && personIdNum > 0
        ? Math.round(personIdNum)
        : undefined;

    const rawId =
      typeof t.id === "string" && t.id.trim()
        ? t.id.trim().slice(0, 80)
        : personId !== undefined
        ? String(personId)
        : `tok-${i + 1}`;
    if (seenIds.has(rawId)) continue;
    seenIds.add(rawId);

    const label =
      typeof t.label === "string" && t.label.trim()
        ? t.label.trim().slice(0, 80)
        : `Actor ${i + 1}`;

    const color =
      typeof t.color === "string" && t.color.trim()
        ? t.color.trim().slice(0, 32)
        : undefined;

    const rawFacing =
      typeof t.facingDeg === "number"
        ? t.facingDeg
        : typeof t.facingDeg === "string" && t.facingDeg.trim() !== ""
        ? Number(t.facingDeg)
        : undefined;
    let facingDeg: number | undefined;
    if (rawFacing !== undefined && Number.isFinite(rawFacing)) {
      const mod = rawFacing % 360;
      const norm = mod < 0 ? mod + 360 : mod;
      const rounded = Math.round(norm * 10) / 10;
      facingDeg = rounded === 0 || rounded === 360 ? 0 : rounded;
    }

    tokens.push({
      id: rawId,
      ...(personId !== undefined ? { personId } : {}),
      label,
      x: Math.round(clamp(x, 0, 100) * 10) / 10,
      y: Math.round(clamp(y, 0, 100) * 10) / 10,
      ...(facingDeg !== undefined ? { facingDeg } : {}),
      ...(color ? { color } : {}),
    });
  }

  const notes =
    typeof obj.notes === "string" && obj.notes.trim()
      ? obj.notes.trim().slice(0, 800)
      : undefined;

  return {
    tokens,
    ...(notes ? { notes } : {}),
  };
}

/**
 * Resolves the effective stage blocking state at a given script line index using sparse keyframes.
 * Walks backward from `activeLineIndex` to `0` to find the most recent non-null `blockingState`,
 * falling back to `defaultBlockingState` if none precedes it.
 * Also returns `isKeyframeOnThisLine` and `previousBlockingState` (the prior keyframe or default)
 * so the stage can display movement arrows and origin ghost markers when a move occurs.
 */
export function resolveBlockingAtLine(
  lines: ReadonlyArray<{ blockingState: ScriptLineBlockingState | null }>,
  activeLineIndex: number,
  defaultBlockingState: ScriptLineBlockingState | null = null
): ResolvedBlockingAtLine {
  if (!Array.isArray(lines) || lines.length === 0) {
    return {
      blockingState: defaultBlockingState,
      isKeyframeOnThisLine: false,
      keyframeLineIndex: null,
      previousBlockingState: null,
    };
  }

  const clampedIndex = Math.max(0, Math.min(Math.floor(activeLineIndex), lines.length - 1));
  const isKeyframeOnThisLine = lines[clampedIndex]?.blockingState != null;

  let keyframeLineIndex: number | null = null;
  let blockingState: ScriptLineBlockingState | null = null;

  for (let i = clampedIndex; i >= 0; i -= 1) {
    const candidate = lines[i]?.blockingState ?? null;
    if (candidate !== null) {
      keyframeLineIndex = i;
      blockingState = candidate;
      break;
    }
  }

  if (blockingState === null) {
    return {
      blockingState: defaultBlockingState,
      isKeyframeOnThisLine: false,
      keyframeLineIndex: null,
      previousBlockingState: null,
    };
  }

  // Find the most recent keyframe strictly before keyframeLineIndex
  let previousBlockingState: ScriptLineBlockingState | null = null;
  for (let i = keyframeLineIndex! - 1; i >= 0; i -= 1) {
    const prevCandidate = lines[i]?.blockingState ?? null;
    if (prevCandidate !== null) {
      previousBlockingState = prevCandidate;
      break;
    }
  }
  if (previousBlockingState === null && defaultBlockingState !== null) {
    previousBlockingState = defaultBlockingState;
  }

  return {
    blockingState,
    isKeyframeOnThisLine,
    keyframeLineIndex,
    previousBlockingState,
  };
}

export function findNextKeyframeIndex(
  lines: ReadonlyArray<{ blockingState: ScriptLineBlockingState | null }>,
  activeLineIndex: number
): number | null {
  if (!lines.length) return null;
  const start = Math.max(0, Math.floor(activeLineIndex) + 1);
  for (let i = start; i < lines.length; i += 1) {
    if (lines[i]?.blockingState != null) return i;
  }
  return null;
}

export function findPrevKeyframeIndex(
  lines: ReadonlyArray<{ blockingState: ScriptLineBlockingState | null }>,
  activeLineIndex: number
): number | null {
  if (!lines.length) return null;
  const start = Math.min(lines.length - 1, Math.floor(activeLineIndex) - 1);
  for (let i = start; i >= 0; i -= 1) {
    if (lines[i]?.blockingState != null) return i;
  }
  return null;
}

function stripJsonCodeFences(input: string): string {
  const trimmed = input.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

function cleanCharacterName(raw: string): string {
  return raw
    .replace(/[:\s]+$/, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

function isParentheticalStageDirection(line: string): boolean {
  const t = line.trim();
  return (
    (t.startsWith("(") && t.endsWith(")") && t.length >= 3) ||
    (t.startsWith("[") && t.endsWith("]") && t.length >= 3)
  );
}

function unwrapOuterMarkdownEmphasis(line: string): { text: string; wasItalic: boolean; wasBold: boolean } {
  const t = line.trim();
  if (t.startsWith("**") && t.endsWith("**") && t.length > 4 && !t.slice(2, -2).includes("**")) {
    return { text: t.slice(2, -2).trim(), wasItalic: false, wasBold: true };
  }
  if (
    t.startsWith("*") &&
    t.endsWith("*") &&
    !t.startsWith("**") &&
    !t.endsWith("**") &&
    t.length > 2 &&
    !t.slice(1, -1).includes("*")
  ) {
    return { text: t.slice(1, -1).trim(), wasItalic: true, wasBold: false };
  }
  return { text: t, wasItalic: false, wasBold: false };
}

function cleanInlineMarkdown(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function isSingingCue(text: string): boolean {
  const inner = text.trim().replace(/^[\[(]\s*/, "").replace(/\s*[\])]$/, "").trim();
  return /^(?:sings?|singing)$/i.test(inner);
}

function isMarkdownDivider(line: string): boolean {
  return /^(?:---+|\*\*\*+|___+)$/.test(line.trim());
}

function isMarkdownHeading(line: string): boolean {
  return /^#{1,6}\s+/.test(line.trim());
}

function isLyricText(text: string): boolean {
  const t = text.trim();
  return t.startsWith("♪") || t.startsWith("♫") || /^\[?singing\]?[:\s]/i.test(t);
}

function isStandaloneCharacterCue(line: string): boolean {
  const t = line.trim();
  if (!t || t.length > 42) return false;
  if (isParentheticalStageDirection(t)) return false;
  if (/[.!?;,]$/.test(t)) return false;
  if (t.includes(":")) return false;
  // Allow uppercase character names with optional parenthetical like "CHARLIE BROWN (V.O.)" or "LINUS #2"
  const withoutParen = t.replace(/\s*\([^)]*\)\s*$/, "").trim();
  if (!withoutParen || withoutParen.length < 2) return false;
  // Must contain at least one uppercase letter and no lowercase letters
  const hasUpper = /[A-Z]/.test(withoutParen);
  const hasLower = /[a-z]/.test(withoutParen);
  return hasUpper && !hasLower && /^[A-Z0-9 .'\-&#/]+$/.test(withoutParen);
}

function tryParseJsonScript(rawText: string): ParsedScriptLineInput[] | null {
  const cleaned = stripJsonCodeFences(rawText);
  if (!cleaned.startsWith("[") && !cleaned.startsWith("{")) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return null;
  }

  let items: unknown[] | null = null;
  if (Array.isArray(parsed)) {
    items = parsed;
  } else if (parsed && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.lines)) items = obj.lines;
    else if (Array.isArray(obj.scriptLines)) items = obj.scriptLines;
    else if (Array.isArray(obj.script)) items = obj.script;
  }

  if (!items) return null;

  const result: ParsedScriptLineInput[] = [];
  for (const item of items) {
    if (typeof item === "string") {
      const text = item.trim();
      if (!text) continue;
      const isDir = isParentheticalStageDirection(text);
      result.push({
        sortOrder: result.length + 1,
        lineType: isDir ? "stage_direction" : isLyricText(text) ? "lyric" : "dialogue",
        characterName: null,
        lineText: text.slice(0, 1200),
        blockingState: null,
      });
      continue;
    }

    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const rawTextField =
      rec.lineText ?? rec.text ?? rec.line ?? rec.dialogue ?? rec.content;
    if (typeof rawTextField !== "string" || !rawTextField.trim()) continue;

    const lineText = rawTextField.trim().slice(0, 1200);
    const rawCharField =
      rec.characterName ?? rec.character ?? rec.speaker ?? rec.role ?? null;
    const characterName =
      typeof rawCharField === "string" && rawCharField.trim()
        ? cleanCharacterName(rawCharField)
        : null;

    let lineType: ScriptLineType;
    if (rec.lineType !== undefined || rec.type !== undefined) {
      lineType = normalizeScriptLineType(rec.lineType ?? rec.type);
    } else if (!characterName && isParentheticalStageDirection(lineText)) {
      lineType = "stage_direction";
    } else if (isLyricText(lineText)) {
      lineType = "lyric";
    } else {
      lineType = "dialogue";
    }

    const blockingState = normalizeScriptLineBlockingState(rec.blockingState);

    result.push({
      sortOrder: result.length + 1,
      lineType,
      characterName: lineType === "stage_direction" ? null : characterName,
      lineText,
      blockingState,
    });
  }

  return result;
}

/**
 * Parses pasted script text into ordered `scene_script_lines` rows.
 * Supports:
 * 1. JSON arrays / `{ lines: [...] }` (including markdown code fences from LLM exports)
 * 2. `"CHARACTER: Line"` and Markdown `"**CHARACTER:** Line"` dialogue formats
 * 3. `"CHARACTER\nLine"` screenplay / stage-play cue blocks
 * 4. Parenthetical `(stage directions)`, bracketed `[stage directions]`, and Markdown `**[... ]**` / `*Stage: ...*`
 * 5. Lyrics prefixed with `♪` / `♫` or following a `*(Sings)*` cue
 */
export function parseScriptText(rawText: string): ParsedScriptLineInput[] {
  if (typeof rawText !== "string" || !rawText.trim()) return [];

  const fromJson = tryParseJsonScript(rawText);
  if (fromJson !== null) {
    return fromJson;
  }

  const rawLines = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const parsed: ParsedScriptLineInput[] = [];

  let pendingCharacter: string | null = null;
  let lastSpeaker: string | null = null;
  let singingCharacter: string | null = null;
  let spokenByCharacter: string | null = null;

  for (let i = 0; i < rawLines.length; i += 1) {
    const trimmed = rawLines[i].trim();
    if (!trimmed) {
      pendingCharacter = null;
      continue;
    }

    if (isMarkdownDivider(trimmed) || isMarkdownHeading(trimmed)) {
      pendingCharacter = null;
      singingCharacter = null;
      spokenByCharacter = null;
      continue;
    }

    const unwrapped = unwrapOuterMarkdownEmphasis(trimmed);

    // 0. Markdown "Spoken by CHARACTER" epilogue/monologue attribution
    const spokenByMatch = unwrapped.text.match(
      /^Spoken by\s+([A-Za-z][A-Za-z0-9 .'\-&#/()]{0,39})$/i
    );
    if (unwrapped.wasBold && spokenByMatch) {
      const speaker = cleanCharacterName(spokenByMatch[1]).toUpperCase();
      parsed.push({
        sortOrder: parsed.length + 1,
        lineType: "stage_direction",
        characterName: null,
        lineText: `(${unwrapped.text})`.slice(0, 1200),
        blockingState: null,
      });
      pendingCharacter = null;
      singingCharacter = null;
      spokenByCharacter = speaker;
      lastSpeaker = speaker;
      continue;
    }

    // 1. Standalone parenthetical or bracketed stage direction (including **...** / *...* Markdown wrappers)
    if (isParentheticalStageDirection(unwrapped.text)) {
      const cleanedDir = cleanInlineMarkdown(unwrapped.text);
      parsed.push({
        sortOrder: parsed.length + 1,
        lineType: "stage_direction",
        characterName: null,
        lineText: cleanedDir.slice(0, 1200),
        blockingState: null,
      });
      if (isSingingCue(cleanedDir) && lastSpeaker) {
        singingCharacter = lastSpeaker;
        spokenByCharacter = null;
      } else if (cleanedDir.startsWith("[")) {
        singingCharacter = null;
        spokenByCharacter = null;
      }
      continue;
    }

    // 1b. Italic stage-setting note like `*Stage: A chamber in Mr. Hardcastle's house.*`
    if (unwrapped.wasItalic && /^stage\s*:/i.test(unwrapped.text)) {
      parsed.push({
        sortOrder: parsed.length + 1,
        lineType: "stage_direction",
        characterName: null,
        lineText: cleanInlineMarkdown(unwrapped.text).slice(0, 1200),
        blockingState: null,
      });
      pendingCharacter = null;
      singingCharacter = null;
      spokenByCharacter = null;
      continue;
    }

    // 2. Markdown "**CHARACTER:** Line" / "**CHARACTER**: Line" or plain "CHARACTER: Line" format
    const mdColonMatch =
      trimmed.match(/^\*\*([A-Za-z][A-Za-z0-9 .'\-&#/()]{0,39}):\*\*\s+(.+)$/) ??
      trimmed.match(/^\*\*([A-Za-z][A-Za-z0-9 .'\-&#/()]{0,39})\*\*:\s+(.+)$/);
    const colonMatch =
      mdColonMatch ?? trimmed.match(/^([A-Za-z][A-Za-z0-9 .'\-&#/()]{0,39}):\s+(.+)$/);
    if (colonMatch) {
      const candidateName = cleanCharacterName(colonMatch[1]);
      const lineBody = mdColonMatch ? cleanInlineMarkdown(colonMatch[2]) : colonMatch[2].trim();
      // Guard against timestamps or stage notes like "Stage: ..." or "Lights: ..."
      const lowerName = candidateName.toLowerCase();
      if (
        lowerName === "stage" ||
        lowerName === "stage direction" ||
        lowerName === "direction" ||
        lowerName === "action" ||
        lowerName === "sfx" ||
        lowerName === "lights" ||
        lowerName === "lx" ||
        lowerName === "sq"
      ) {
        parsed.push({
          sortOrder: parsed.length + 1,
          lineType: "stage_direction",
          characterName: null,
          lineText: (mdColonMatch ? cleanInlineMarkdown(trimmed) : trimmed).slice(0, 1200),
          blockingState: null,
        });
        pendingCharacter = null;
        singingCharacter = null;
        spokenByCharacter = null;
        continue;
      }

      if (lineBody) {
        const speakerUpper = candidateName.toUpperCase();
        parsed.push({
          sortOrder: parsed.length + 1,
          lineType: isLyricText(lineBody) ? "lyric" : "dialogue",
          characterName: speakerUpper,
          lineText: lineBody.slice(0, 1200),
          blockingState: null,
        });
        pendingCharacter = null;
        singingCharacter = null;
        spokenByCharacter = null;
        lastSpeaker = speakerUpper;
        continue;
      }
    }

    // 3. Standalone ALL-CAPS CHARACTER cue followed by dialogue on subsequent line(s)
    if (isStandaloneCharacterCue(trimmed)) {
      // Peek ahead to verify there is a non-empty line following
      const nextLine = rawLines[i + 1]?.trim() || "";
      if (nextLine && !isStandaloneCharacterCue(nextLine)) {
        pendingCharacter = cleanCharacterName(trimmed);
        lastSpeaker = pendingCharacter;
        singingCharacter = null;
        spokenByCharacter = null;
        continue;
      }
    }

    // 4. Dialogue continuation under pendingCharacter
    if (pendingCharacter) {
      parsed.push({
        sortOrder: parsed.length + 1,
        lineType: isLyricText(trimmed) ? "lyric" : "dialogue",
        characterName: pendingCharacter,
        lineText: trimmed.slice(0, 1200),
        blockingState: null,
      });
      continue;
    }

    // 4b. Lyric lines following a *(Sings)* stage direction
    if (singingCharacter) {
      parsed.push({
        sortOrder: parsed.length + 1,
        lineType: "lyric",
        characterName: singingCharacter,
        lineText: cleanInlineMarkdown(trimmed).slice(0, 1200),
        blockingState: null,
      });
      continue;
    }

    // 4c. Verse / monologue lines following a **Spoken by CHARACTER** header
    if (spokenByCharacter) {
      parsed.push({
        sortOrder: parsed.length + 1,
        lineType: "dialogue",
        characterName: spokenByCharacter,
        lineText: cleanInlineMarkdown(trimmed).slice(0, 1200),
        blockingState: null,
      });
      continue;
    }

    // 5. Fallback plain line (lyric if musical note, otherwise dialogue/direction)
    parsed.push({
      sortOrder: parsed.length + 1,
      lineType: isLyricText(trimmed) ? "lyric" : "dialogue",
      characterName: null,
      lineText: trimmed.slice(0, 1200),
      blockingState: null,
    });
  }

  return parsed;
}

export function positionsToBlockingState(
  positions: Record<string, { x: number; y: number; facingDeg?: number }>,
  castLookup: Map<string, { personId: number; name: string; roleName: string }>,
  getColor?: (personId: number) => string,
  notes?: string
): ScriptLineBlockingState {
  const tokens: ScriptBlockingToken[] = Object.entries(positions).map(
    ([key, pos]) => {
      const actor = castLookup.get(key);
      const numericId = actor?.personId ?? (Number.isFinite(Number(key)) ? Number(key) : undefined);
      const label =
        actor?.roleName?.split("/")[0]?.trim() || actor?.name || `Actor #${key}`;
      return {
        id: key,
        ...(numericId !== undefined && numericId > 0 ? { personId: numericId } : {}),
        label,
        x: Math.round(clamp(pos.x, 0, 100) * 10) / 10,
        y: Math.round(clamp(pos.y, 0, 100) * 10) / 10,
        ...(pos.facingDeg !== undefined && Number.isFinite(pos.facingDeg)
          ? { facingDeg: pos.facingDeg }
          : {}),
        ...(getColor && numericId !== undefined ? { color: getColor(numericId) } : {}),
      };
    }
  );
  return {
    tokens,
    ...(notes && notes.trim() ? { notes: notes.trim() } : {}),
  };
}

export function blockingStateToPositions(
  state: ScriptLineBlockingState | null
): Record<string, { x: number; y: number; facingDeg?: number }> {
  const result: Record<string, { x: number; y: number; facingDeg?: number }> = {};
  if (!state || !Array.isArray(state.tokens)) return result;
  for (const token of state.tokens) {
    const key =
      token.personId !== undefined && Number.isFinite(token.personId)
        ? String(token.personId)
        : token.id;
    result[key] = {
      x: token.x,
      y: token.y,
      ...(token.facingDeg !== undefined && Number.isFinite(token.facingDeg)
        ? { facingDeg: token.facingDeg }
        : {}),
    };
  }
  return result;
}
