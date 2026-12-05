export interface LiveCaptionState {
  sceneId: string | null;
  lineIndex: number | null;
  speaker: string | null;
  text: string;
  isBlackout: boolean;
  updatedAt: string;
}

export interface CaptionProjectionOptions {
  stripStageDirections?: boolean;
  maxCharsPerLine?: number;
  maxLines?: number;
}

export interface FormattedProjectionCaption {
  isBlackout: boolean;
  speaker: string | null;
  lines: string[];
  rawText: string;
}

export function createBlackoutCaptionState(
  nowIso: string = new Date().toISOString(),
  prev?: Pick<LiveCaptionState, "sceneId" | "lineIndex" | "speaker" | "text"> | null
): LiveCaptionState {
  return {
    sceneId: prev?.sceneId ?? null,
    lineIndex: prev?.lineIndex ?? null,
    speaker: prev?.speaker ?? null,
    text: prev?.text ?? "",
    isBlackout: true,
    updatedAt: nowIso,
  };
}

export function normalizeLiveCaptionState(raw: unknown): LiveCaptionState | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const sceneId =
    typeof obj.sceneId === "string" && obj.sceneId.trim() ? obj.sceneId.trim() : null;
  const lineIndex =
    typeof obj.lineIndex === "number" && Number.isFinite(obj.lineIndex) && obj.lineIndex >= 0
      ? Math.floor(obj.lineIndex)
      : null;
  const speaker =
    typeof obj.speaker === "string" && obj.speaker.trim() ? obj.speaker.trim() : null;
  const text = typeof obj.text === "string" ? obj.text.trim() : "";
  const isBlackout = Boolean(obj.isBlackout);
  const updatedAt =
    typeof obj.updatedAt === "string" && obj.updatedAt.trim()
      ? obj.updatedAt.trim()
      : new Date().toISOString();

  return {
    sceneId,
    lineIndex,
    speaker,
    text,
    isBlackout,
    updatedAt,
  };
}

/**
 * Strips inline stage directions wrapped in parentheses (...) or square brackets [...]
 * and normalizes whitespace and punctuation spacing for clean surtitle projection.
 */
export function stripInlineStageDirections(text: string): string {
  if (!text) return "";
  return text
    .replace(/\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Wraps dialogue text cleanly at word boundaries into at most `maxLines` lines
 * (default 2 lines of ~46 characters) suitable for overhead surtitles or LED walls.
 */
export function wrapCaptionLines(
  text: string,
  maxCharsPerLine: number = 46,
  maxLines: number = 2
): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];

  const safeWidth = Math.max(12, Math.floor(maxCharsPerLine));
  const safeMaxLines = Math.max(1, Math.floor(maxLines));

  const words = cleaned.split(" ");
  const allLines: string[] = [];
  let current = "";

  for (const word of words) {
    if (!current) {
      current = word;
      continue;
    }
    if (current.length + 1 + word.length <= safeWidth) {
      current = `${current} ${word}`;
    } else {
      allLines.push(current);
      current = word;
    }
  }
  if (current) allLines.push(current);

  if (allLines.length <= safeMaxLines) {
    return allLines;
  }

  const kept = allLines.slice(0, safeMaxLines);
  const lastIdx = kept.length - 1;
  const last = kept[lastIdx];
  if (last.length >= safeWidth) {
    kept[lastIdx] = `${last.slice(0, Math.max(1, safeWidth - 1)).trimEnd()}…`;
  } else {
    kept[lastIdx] = `${last.replace(/[.,;:!?-]+$/, "")}…`;
  }
  return kept;
}

export function formatCaptionForProjection(
  caption: LiveCaptionState | null | undefined,
  options: CaptionProjectionOptions = {}
): FormattedProjectionCaption {
  if (!caption || caption.isBlackout) {
    return {
      isBlackout: true,
      speaker: null,
      lines: [],
      rawText: "",
    };
  }

  const stripDirs = options.stripStageDirections ?? true;
  const processed = stripDirs
    ? stripInlineStageDirections(caption.text)
    : caption.text.replace(/\s+/g, " ").trim();

  if (!processed) {
    return {
      isBlackout: true,
      speaker: null,
      lines: [],
      rawText: "",
    };
  }

  const lines = wrapCaptionLines(
    processed,
    options.maxCharsPerLine ?? 46,
    options.maxLines ?? 2
  );

  return {
    isBlackout: false,
    speaker: caption.speaker ? caption.speaker.trim() : null,
    lines,
    rawText: processed,
  };
}
