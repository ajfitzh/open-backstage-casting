export interface MusicXmlTimeSignature {
  beats: number;
  beatType: number;
}

export interface MusicXmlMeasureInfo {
  index: number;
  number: number;
  label: string;
  isPickup: boolean;
  timeSignature: MusicXmlTimeSignature;
  tempoBpm: number;
  beatUnit: string;
  rehearsalMarks: string[];
  startSec: number;
  durationSec: number;
  endSec: number;
}

export interface MusicXmlRehearsalMark {
  label: string;
  measureNumber: number;
  measureIndex: number;
  startSec: number;
}

export interface MusicXmlParsedScore {
  title: string;
  partName: string;
  defaultTempoBpm: number;
  measures: MusicXmlMeasureInfo[];
  rehearsalMarks: MusicXmlRehearsalMark[];
  totalDurationSec: number;
  warnings: string[];
}

export type MusicXmlParseErrorCode =
  | "EMPTY_INPUT"
  | "MALFORMED_XML"
  | "NO_MEASURES";

export type MusicXmlParseResult =
  | { ok: true; score: MusicXmlParsedScore }
  | { ok: false; error: string; code: MusicXmlParseErrorCode };

export interface MusicXmlCueMapping {
  beatId: string;
  measureNumber: number;
  beat: number;
  rehearsalMark?: string;
}

export interface MusicXmlSyncState {
  title: string;
  fileName?: string;
  defaultTempoBpm: number;
  measures: MusicXmlMeasureInfo[];
  rehearsalMarks: MusicXmlRehearsalMark[];
  totalDurationSec: number;
  mappings: MusicXmlCueMapping[];
}

export interface MusicXmlPlayheadPosition {
  measureNumber: number;
  measureLabel: string;
  beat: number;
  beatFraction: number;
  timeSignature: MusicXmlTimeSignature;
  tempoBpm: number;
  activeRehearsalMark: string | null;
  clampedSec: number;
}

export interface ResolvedCueMusicTiming {
  beatId: string;
  measureNumber: number;
  beat: number;
  timestampSec: number;
  durationSec: number;
  rehearsalMark: string | null;
}

export interface ParseMusicXmlOptions {
  fallbackTempoBpm?: number;
}

export const DEFAULT_MUSICXML_TEMPO_BPM = 120;
export const MIN_TEMPO_BPM = 20;
export const MAX_TEMPO_BPM = 400;
export const DEFAULT_TIME_SIGNATURE: MusicXmlTimeSignature = {
  beats: 4,
  beatType: 4,
};

const VALID_BEAT_TYPES = new Set<number>([1, 2, 4, 8, 16, 32]);

const BEAT_UNIT_TO_QUARTERS: Readonly<Record<string, number>> = {
  whole: 4,
  half: 2,
  quarter: 1,
  eighth: 0.5,
  "16th": 0.25,
  "32nd": 0.125,
};

function roundMs(sec: number): number {
  return Math.round(sec * 1000) / 1000;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number(dec);
      return Number.isFinite(code) ? String.fromCharCode(code) : "";
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCharCode(code) : "";
    });
}

function stripXmlCommentsAndCdata(xml: string): string {
  return xml
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, inner: string) =>
      inner.replace(/</g, "&lt;").replace(/>/g, "&gt;")
    );
}

function extractTagText(block: string, tagName: string): string | null {
  const regex = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const match = regex.exec(block);
  if (!match) return null;
  const cleaned = decodeXmlEntities(match[1].replace(/<[^>]+>/g, "")).trim();
  return cleaned.length > 0 ? cleaned : null;
}

function extractAttr(attrString: string, attrName: string): string | null {
  const regex = new RegExp(`${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i");
  const match = regex.exec(attrString);
  if (!match) return null;
  return decodeXmlEntities((match[1] ?? match[2] ?? "").trim());
}

/**
 * Converts a metronome beat-unit + per-minute marking into quarter-note BPM.
 */
export function metronomeToQuarterBpm(
  beatUnit: string,
  perMinute: number,
  dotted = false
): number {
  const unitKey = beatUnit.trim().toLowerCase();
  const baseQuarters = BEAT_UNIT_TO_QUARTERS[unitKey] ?? 1;
  const effectiveQuarters = dotted ? baseQuarters * 1.5 : baseQuarters;
  return perMinute * effectiveQuarters;
}

/**
 * Computes the duration in seconds of one standard measure given time signature and quarter-note BPM.
 */
export function computeMeasureDurationSec(
  timeSignature: MusicXmlTimeSignature,
  tempoBpm: number
): number {
  const safeTempo = clamp(
    Number.isFinite(tempoBpm) && tempoBpm > 0 ? tempoBpm : DEFAULT_MUSICXML_TEMPO_BPM,
    MIN_TEMPO_BPM,
    MAX_TEMPO_BPM
  );
  const safeBeats =
    Number.isFinite(timeSignature.beats) && timeSignature.beats > 0
      ? timeSignature.beats
      : DEFAULT_TIME_SIGNATURE.beats;
  const safeBeatType = VALID_BEAT_TYPES.has(timeSignature.beatType)
    ? timeSignature.beatType
    : DEFAULT_TIME_SIGNATURE.beatType;

  const quarterNotesInMeasure = safeBeats * (4 / safeBeatType);
  return roundMs((quarterNotesInMeasure * 60) / safeTempo);
}

function computePickupQuartersFromNotes(
  measureBody: string,
  divisions: number
): number | null {
  if (!Number.isFinite(divisions) || divisions <= 0) return null;
  const tokenRegex = /<(note|backup|forward)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi;
  let cursor = 0;
  let maxCursor = 0;
  let sawNote = false;
  let match: RegExpExecArray | null = null;

  while ((match = tokenRegex.exec(measureBody)) !== null) {
    const kind = match[1].toLowerCase();
    const inner = match[2];
    const durText = extractTagText(inner, "duration");
    const dur = durText !== null ? Number(durText) : Number.NaN;
    if (!Number.isFinite(dur) || dur <= 0) continue;

    if (kind === "note") {
      // Chord notes sound simultaneously with the previous note
      if (/<chord(?:\s[^>]*)?\/?>/i.test(inner)) continue;
      if (/<grace(?:\s[^>]*)?\/?>/i.test(inner)) continue;
      sawNote = true;
      cursor += dur;
      if (cursor > maxCursor) maxCursor = cursor;
    } else if (kind === "backup") {
      cursor = Math.max(0, cursor - dur);
    } else if (kind === "forward") {
      cursor += dur;
      if (cursor > maxCursor) maxCursor = cursor;
    }
  }

  if (!sawNote || maxCursor <= 0) return null;
  return maxCursor / divisions;
}

function validateXmlStructure(cleaned: string): { ok: true; root: "score-partwise" | "score-timewise" } | { ok: false; error: string } {
  const hasPartwiseOpen = /<score-partwise(?:\s[^>]*)?>/i.test(cleaned);
  const hasPartwiseClose = /<\/score-partwise\s*>/i.test(cleaned);
  const hasTimewiseOpen = /<score-timewise(?:\s[^>]*)?>/i.test(cleaned);
  const hasTimewiseClose = /<\/score-timewise\s*>/i.test(cleaned);

  if (hasPartwiseOpen && hasPartwiseClose) {
    // Check that measure open/close tags are balanced
    const openMeasures = (cleaned.match(/<measure(?:\s[^>]*)?>/gi) ?? []).length;
    const closeMeasures = (cleaned.match(/<\/measure\s*>/gi) ?? []).length;
    if (openMeasures !== closeMeasures) {
      return {
        ok: false,
        error: `Malformed MusicXML: mismatched <measure> tags (${openMeasures} open vs ${closeMeasures} closed).`,
      };
    }
    return { ok: true, root: "score-partwise" };
  }

  if (hasTimewiseOpen && hasTimewiseClose) {
    const openMeasures = (cleaned.match(/<measure(?:\s[^>]*)?>/gi) ?? []).length;
    const closeMeasures = (cleaned.match(/<\/measure\s*>/gi) ?? []).length;
    if (openMeasures !== closeMeasures) {
      return {
        ok: false,
        error: `Malformed MusicXML: mismatched <measure> tags (${openMeasures} open vs ${closeMeasures} closed).`,
      };
    }
    return { ok: true, root: "score-timewise" };
  }

  if (hasPartwiseOpen || hasTimewiseOpen) {
    return {
      ok: false,
      error: "Malformed MusicXML: root score element is not properly closed.",
    };
  }

  return {
    ok: false,
    error: "Invalid MusicXML: expected a <score-partwise> or <score-timewise> root element.",
  };
}

/**
 * Pure, framework-free MusicXML parser that extracts measures, time signatures,
 * tempo changes, rehearsal marks, and cumulative timestamps.
 */
export function parseMusicXml(
  rawXml: string,
  options: ParseMusicXmlOptions = {}
): MusicXmlParseResult {
  if (typeof rawXml !== "string" || rawXml.trim().length === 0) {
    return {
      ok: false,
      code: "EMPTY_INPUT",
      error: "MusicXML input is empty.",
    };
  }

  const fallbackTempo = clamp(
    Number.isFinite(options.fallbackTempoBpm) && (options.fallbackTempoBpm as number) > 0
      ? (options.fallbackTempoBpm as number)
      : DEFAULT_MUSICXML_TEMPO_BPM,
    MIN_TEMPO_BPM,
    MAX_TEMPO_BPM
  );

  const cleaned = stripXmlCommentsAndCdata(rawXml);
  const structure = validateXmlStructure(cleaned);
  if (!structure.ok) {
    return {
      ok: false,
      code: "MALFORMED_XML",
      error: structure.error,
    };
  }

  const title =
    extractTagText(cleaned, "work-title") ??
    extractTagText(cleaned, "movement-title") ??
    "Untitled Score";
  const partName = extractTagText(cleaned, "part-name") ?? "Part 1";

  // For score-partwise, parse the first <part> so multi-instrument scores don't duplicate measures
  let measureSource = cleaned;
  if (structure.root === "score-partwise") {
    const firstPartMatch = /<part(?:\s[^>]*)?>([\s\S]*?)<\/part>/i.exec(cleaned);
    if (!firstPartMatch) {
      return {
        ok: false,
        code: "NO_MEASURES",
        error: "MusicXML contains no <part> elements.",
      };
    }
    measureSource = firstPartMatch[1];
  }

  const measureRegex = /<measure([^>]*)>([\s\S]*?)<\/measure>/gi;
  const rawMeasures: Array<{ attrs: string; body: string }> = [];
  let mMatch: RegExpExecArray | null = null;
  while ((mMatch = measureRegex.exec(measureSource)) !== null) {
    rawMeasures.push({ attrs: mMatch[1] ?? "", body: mMatch[2] ?? "" });
  }

  if (rawMeasures.length === 0) {
    return {
      ok: false,
      code: "NO_MEASURES",
      error: "MusicXML contains no <measure> elements.",
    };
  }

  const warnings: string[] = [];
  const measures: MusicXmlMeasureInfo[] = [];
  const rehearsalMarks: MusicXmlRehearsalMark[] = [];

  let currentTimeSig: MusicXmlTimeSignature = { ...DEFAULT_TIME_SIGNATURE };
  let currentTempoBpm = fallbackTempo;
  let currentBeatUnit = "quarter";
  let currentDivisions = 1;
  let sawAnyTempo = false;
  let sawAnyTimeSig = false;
  let cumulativeSec = 0;

  for (let idx = 0; idx < rawMeasures.length; idx += 1) {
    const { attrs, body } = rawMeasures[idx];
    const rawNumberAttr = extractAttr(attrs, "number") ?? String(idx + 1);
    const parsedNum = Number.parseInt(rawNumberAttr, 10);
    const measureNumber = Number.isFinite(parsedNum) ? parsedNum : idx + 1;
    const implicitYes = (extractAttr(attrs, "implicit") ?? "").toLowerCase() === "yes";
    const isPickup = implicitYes || (idx === 0 && measureNumber === 0);

    // 1. Divisions (for pickup duration calculation)
    const divisionsText = extractTagText(body, "divisions");
    if (divisionsText !== null) {
      const parsedDiv = Number(divisionsText);
      if (Number.isFinite(parsedDiv) && parsedDiv > 0) {
        currentDivisions = parsedDiv;
      }
    }

    // 2. Time signature changes
    const timeMatch = /<time([^>]*)>([\s\S]*?)<\/time>/i.exec(body);
    if (timeMatch) {
      const timeAttrs = timeMatch[1] ?? "";
      const timeBody = timeMatch[2] ?? "";
      const symbol = (extractAttr(timeAttrs, "symbol") ?? "").toLowerCase();
      const beatsText = extractTagText(timeBody, "beats");
      const beatTypeText = extractTagText(timeBody, "beat-type");

      if (beatsText === null && beatTypeText === null && symbol === "common") {
        currentTimeSig = { beats: 4, beatType: 4 };
        sawAnyTimeSig = true;
      } else if (beatsText === null && beatTypeText === null && symbol === "cut") {
        currentTimeSig = { beats: 2, beatType: 2 };
        sawAnyTimeSig = true;
      } else {
        const parsedBeats = beatsText !== null ? Number(beatsText) : Number.NaN;
        const parsedBeatType =
          beatTypeText !== null ? Number(beatTypeText) : Number.NaN;
        const beatsValid =
          Number.isFinite(parsedBeats) &&
          Number.isInteger(parsedBeats) &&
          parsedBeats >= 1 &&
          parsedBeats <= 32;
        const beatTypeValid =
          Number.isFinite(parsedBeatType) && VALID_BEAT_TYPES.has(parsedBeatType);

        if (beatsValid && beatTypeValid) {
          currentTimeSig = { beats: parsedBeats, beatType: parsedBeatType };
          sawAnyTimeSig = true;
        } else {
          warnings.push(
            `Measure ${rawNumberAttr}: invalid time signature (${beatsText ?? "?"}/${beatTypeText ?? "?"}); kept ${currentTimeSig.beats}/${currentTimeSig.beatType}.`
          );
        }
      }
    }

    // 3. Tempo changes (<sound tempo="..."/> or <metronome>)
    let measureTempoFound = false;
    const soundRegex = /<sound\s+([^>]*?)\/?>/gi;
    let soundMatch: RegExpExecArray | null = null;
    while ((soundMatch = soundRegex.exec(body)) !== null) {
      const tempoAttr = extractAttr(soundMatch[1], "tempo");
      if (tempoAttr !== null) {
        const parsedTempo = Number(tempoAttr);
        if (Number.isFinite(parsedTempo) && parsedTempo > 0) {
          const clamped = clamp(parsedTempo, MIN_TEMPO_BPM, MAX_TEMPO_BPM);
          if (clamped !== parsedTempo) {
            warnings.push(
              `Measure ${rawNumberAttr}: tempo ${parsedTempo} BPM clamped to ${clamped} BPM.`
            );
          }
          currentTempoBpm = Math.round(clamped * 100) / 100;
          sawAnyTempo = true;
          measureTempoFound = true;
        } else {
          warnings.push(
            `Measure ${rawNumberAttr}: ignored invalid <sound tempo="${tempoAttr}">.`
          );
        }
      }
    }

    const metronomeMatch = /<metronome(?:\s[^>]*)?>([\s\S]*?)<\/metronome>/i.exec(body);
    if (metronomeMatch) {
      const metroBody = metronomeMatch[1];
      const beatUnit = extractTagText(metroBody, "beat-unit") ?? "quarter";
      const hasDot = /<beat-unit-dot(?:\s[^>]*)?\/?>/i.test(metroBody);
      const perMinText = extractTagText(metroBody, "per-minute");
      currentBeatUnit = hasDot ? `dotted-${beatUnit}` : beatUnit;

      if (!measureTempoFound && perMinText !== null) {
        const perMin = Number(perMinText);
        if (Number.isFinite(perMin) && perMin > 0) {
          const quarterBpm = metronomeToQuarterBpm(beatUnit, perMin, hasDot);
          const clamped = clamp(quarterBpm, MIN_TEMPO_BPM, MAX_TEMPO_BPM);
          if (clamped !== quarterBpm) {
            warnings.push(
              `Measure ${rawNumberAttr}: metronome tempo ${quarterBpm} BPM clamped to ${clamped} BPM.`
            );
          }
          currentTempoBpm = Math.round(clamped * 100) / 100;
          sawAnyTempo = true;
        } else {
          warnings.push(
            `Measure ${rawNumberAttr}: ignored invalid metronome per-minute "${perMinText}".`
          );
        }
      }
    }

    // 4. Rehearsal marks (<rehearsal>A</rehearsal>)
    const measureMarks: string[] = [];
    const rehearsalRegex = /<rehearsal(?:\s[^>]*)?>([\s\S]*?)<\/rehearsal>/gi;
    let rehMatch: RegExpExecArray | null = null;
    while ((rehMatch = rehearsalRegex.exec(body)) !== null) {
      const label = decodeXmlEntities(rehMatch[1].replace(/<[^>]+>/g, "")).trim();
      if (label) {
        measureMarks.push(label);
        rehearsalMarks.push({
          label,
          measureNumber,
          measureIndex: idx,
          startSec: roundMs(cumulativeSec),
        });
      }
    }

    // 5. Measure duration
    const fullMeasureSec = computeMeasureDurationSec(currentTimeSig, currentTempoBpm);
    let durationSec = fullMeasureSec;
    if (isPickup) {
      const pickupQuarters = computePickupQuartersFromNotes(body, currentDivisions);
      if (pickupQuarters !== null && pickupQuarters > 0) {
        const pickupSec = roundMs((pickupQuarters * 60) / currentTempoBpm);
        if (pickupSec > 0 && pickupSec <= fullMeasureSec) {
          durationSec = pickupSec;
        }
      }
    }

    const startSec = roundMs(cumulativeSec);
    const endSec = roundMs(startSec + durationSec);
    cumulativeSec = endSec;

    measures.push({
      index: idx,
      number: measureNumber,
      label: rawNumberAttr,
      isPickup,
      timeSignature: { ...currentTimeSig },
      tempoBpm: currentTempoBpm,
      beatUnit: currentBeatUnit,
      rehearsalMarks: measureMarks,
      startSec,
      durationSec,
      endSec,
    });
  }

  if (!sawAnyTempo) {
    warnings.push(
      `No tempo marking found; defaulted to ${fallbackTempo} BPM.`
    );
  }
  if (!sawAnyTimeSig) {
    warnings.push(
      `No time signature found; defaulted to ${DEFAULT_TIME_SIGNATURE.beats}/${DEFAULT_TIME_SIGNATURE.beatType}.`
    );
  }

  return {
    ok: true,
    score: {
      title,
      partName,
      defaultTempoBpm: measures[0]?.tempoBpm ?? fallbackTempo,
      measures,
      rehearsalMarks,
      totalDurationSec: roundMs(cumulativeSec),
      warnings,
    },
  };
}

/**
 * Maps a measure number and 1-based beat within that measure to a timestamp in seconds.
 */
export function measureBeatToSeconds(
  score: Pick<MusicXmlParsedScore, "measures">,
  measureNumber: number,
  beat = 1
): number | null {
  if (!Number.isFinite(measureNumber) || score.measures.length === 0) {
    return null;
  }
  const measure = score.measures.find((m) => m.number === measureNumber);
  if (!measure) return null;

  const safeBeat = Number.isFinite(beat) ? Math.max(1, beat) : 1;
  const beatsInMeasure = Math.max(1, measure.timeSignature.beats);
  const clampedBeatOffset = clamp(safeBeat - 1, 0, Math.max(0, beatsInMeasure - 0.001));
  const beatDurationSec = measure.durationSec / beatsInMeasure;
  return roundMs(measure.startSec + clampedBeatOffset * beatDurationSec);
}

/**
 * Maps a playback timestamp in seconds to the active MusicXML measure, beat, tempo, and rehearsal mark.
 */
export function secondsToMeasureBeat(
  score: Pick<MusicXmlParsedScore, "measures" | "rehearsalMarks" | "totalDurationSec">,
  timeSec: number
): MusicXmlPlayheadPosition | null {
  if (score.measures.length === 0) return null;
  const clampedSec = clamp(
    Number.isFinite(timeSec) ? timeSec : 0,
    0,
    Math.max(0, score.totalDurationSec)
  );

  let activeMeasure = score.measures[score.measures.length - 1];
  for (const measure of score.measures) {
    if (clampedSec < measure.endSec || measure === score.measures[score.measures.length - 1]) {
      activeMeasure = measure;
      break;
    }
  }

  const beatsInMeasure = Math.max(1, activeMeasure.timeSignature.beats);
  const elapsedInMeasure = Math.max(0, clampedSec - activeMeasure.startSec);
  const progress =
    activeMeasure.durationSec > 0
      ? clamp(elapsedInMeasure / activeMeasure.durationSec, 0, 0.9999)
      : 0;
  const rawBeatZeroBased = progress * beatsInMeasure;
  const beat = Math.min(beatsInMeasure, Math.floor(rawBeatZeroBased) + 1);
  const beatFraction = roundMs(rawBeatZeroBased - Math.floor(rawBeatZeroBased));

  let activeRehearsalMark: string | null = null;
  for (const mark of score.rehearsalMarks) {
    if (mark.startSec <= clampedSec + 0.001) {
      activeRehearsalMark = mark.label;
    } else {
      break;
    }
  }

  return {
    measureNumber: activeMeasure.number,
    measureLabel: activeMeasure.label,
    beat,
    beatFraction,
    timeSignature: { ...activeMeasure.timeSignature },
    tempoBpm: activeMeasure.tempoBpm,
    activeRehearsalMark,
    clampedSec: roundMs(clampedSec),
  };
}

/**
 * Finds a rehearsal mark by label (case-insensitive).
 */
export function rehearsalMarkToTimestamp(
  score: Pick<MusicXmlParsedScore, "rehearsalMarks">,
  markLabel: string
): MusicXmlRehearsalMark | null {
  const target = markLabel.trim().toLowerCase();
  if (!target) return null;
  return (
    score.rehearsalMarks.find((mark) => mark.label.trim().toLowerCase() === target) ??
    null
  );
}

/**
 * Computes sorted timestamps and durations for mapped blocking cues against a MusicXML score.
 */
export function computeSyncedCueTimings(
  score: Pick<MusicXmlParsedScore, "measures" | "rehearsalMarks" | "totalDurationSec">,
  mappings: readonly MusicXmlCueMapping[]
): ResolvedCueMusicTiming[] {
  const resolved: Array<{
    beatId: string;
    measureNumber: number;
    beat: number;
    timestampSec: number;
    rehearsalMark: string | null;
  }> = [];

  for (const mapping of mappings) {
    const ts = measureBeatToSeconds(score, mapping.measureNumber, mapping.beat);
    if (ts === null) continue;
    const pos = secondsToMeasureBeat(score, ts);
    resolved.push({
      beatId: mapping.beatId,
      measureNumber: mapping.measureNumber,
      beat: Math.max(1, Math.floor(mapping.beat || 1)),
      timestampSec: ts,
      rehearsalMark: mapping.rehearsalMark?.trim() || pos?.activeRehearsalMark || null,
    });
  }

  resolved.sort((a, b) => a.timestampSec - b.timestampSec);

  return resolved.map((entry, idx) => {
    const next = resolved[idx + 1];
    const rawDuration = next
      ? next.timestampSec - entry.timestampSec
      : score.totalDurationSec - entry.timestampSec;
    return {
      ...entry,
      durationSec: roundMs(Math.max(0.5, rawDuration)),
    };
  });
}

/**
 * Returns a copy of blocking beats with `durationSec` aligned to the mapped MusicXML cue timings.
 */
export function applyMusicXmlTimingsToBeats<
  T extends { id: string; durationSec?: number | null }
>(
  beats: readonly T[],
  score: Pick<MusicXmlParsedScore, "measures" | "rehearsalMarks" | "totalDurationSec">,
  mappings: readonly MusicXmlCueMapping[]
): T[] {
  const timings = computeSyncedCueTimings(score, mappings);
  if (timings.length === 0) return [...beats];

  const byBeatId = new Map<string, ResolvedCueMusicTiming>();
  for (const timing of timings) {
    byBeatId.set(timing.beatId, timing);
  }

  return beats.map((beat) => {
    const timing = byBeatId.get(beat.id);
    if (!timing) return beat;
    return {
      ...beat,
      durationSec: Math.round(timing.durationSec * 100) / 100,
    };
  });
}

/**
 * Formats a measure/beat position cleanly for rehearsal HUD badges (e.g. "m. 12 · b. 3").
 */
export function formatMeasureBeatBadge(pos: Pick<MusicXmlPlayheadPosition, "measureLabel" | "beat">): string {
  return `m. ${pos.measureLabel} · b. ${pos.beat}`;
}

/**
 * Sanitizes untrusted MusicXmlSyncState payloads loaded from JSONB or client requests.
 */
export function sanitizeMusicXmlSyncState(raw: unknown): MusicXmlSyncState | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.measures) || obj.measures.length === 0) return undefined;

  const measures: MusicXmlMeasureInfo[] = [];
  for (let idx = 0; idx < obj.measures.length && idx < 2000; idx += 1) {
    const item = obj.measures[idx];
    if (!item || typeof item !== "object") continue;
    const m = item as Record<string, unknown>;
    const tsObj =
      m.timeSignature && typeof m.timeSignature === "object"
        ? (m.timeSignature as Record<string, unknown>)
        : {};
    const beats = Number(tsObj.beats);
    const beatType = Number(tsObj.beatType);
    const tempoBpm = Number(m.tempoBpm);
    const startSec = Number(m.startSec);
    const durationSec = Number(m.durationSec);
    const endSec = Number(m.endSec);
    const num = Number(m.number);

    if (
      !Number.isFinite(startSec) ||
      !Number.isFinite(durationSec) ||
      durationSec <= 0
    ) {
      continue;
    }

    measures.push({
      index: idx,
      number: Number.isFinite(num) ? Math.trunc(num) : idx + 1,
      label:
        typeof m.label === "string" && m.label.trim()
          ? m.label.trim().slice(0, 16)
          : String(Number.isFinite(num) ? Math.trunc(num) : idx + 1),
      isPickup: Boolean(m.isPickup),
      timeSignature: {
        beats:
          Number.isFinite(beats) && beats >= 1 && beats <= 32
            ? Math.trunc(beats)
            : DEFAULT_TIME_SIGNATURE.beats,
        beatType: VALID_BEAT_TYPES.has(beatType)
          ? beatType
          : DEFAULT_TIME_SIGNATURE.beatType,
      },
      tempoBpm: clamp(
        Number.isFinite(tempoBpm) ? tempoBpm : DEFAULT_MUSICXML_TEMPO_BPM,
        MIN_TEMPO_BPM,
        MAX_TEMPO_BPM
      ),
      beatUnit:
        typeof m.beatUnit === "string" && m.beatUnit.trim()
          ? m.beatUnit.trim().slice(0, 32)
          : "quarter",
      rehearsalMarks: Array.isArray(m.rehearsalMarks)
        ? m.rehearsalMarks
            .filter((r): r is string => typeof r === "string" && r.trim().length > 0)
            .map((r) => r.trim().slice(0, 40))
            .slice(0, 8)
        : [],
      startSec: roundMs(Math.max(0, startSec)),
      durationSec: roundMs(durationSec),
      endSec: roundMs(Number.isFinite(endSec) ? Math.max(startSec, endSec) : startSec + durationSec),
    });
  }

  if (measures.length === 0) return undefined;

  const rehearsalMarks: MusicXmlRehearsalMark[] = [];
  if (Array.isArray(obj.rehearsalMarks)) {
    for (const item of obj.rehearsalMarks.slice(0, 300)) {
      if (!item || typeof item !== "object") continue;
      const r = item as Record<string, unknown>;
      const label = typeof r.label === "string" ? r.label.trim().slice(0, 40) : "";
      const measureNumber = Number(r.measureNumber);
      const measureIndex = Number(r.measureIndex);
      const startSec = Number(r.startSec);
      if (!label || !Number.isFinite(measureNumber) || !Number.isFinite(startSec)) continue;
      rehearsalMarks.push({
        label,
        measureNumber: Math.trunc(measureNumber),
        measureIndex: Number.isFinite(measureIndex) ? Math.max(0, Math.trunc(measureIndex)) : 0,
        startSec: roundMs(Math.max(0, startSec)),
      });
    }
  }

  const mappings: MusicXmlCueMapping[] = [];
  if (Array.isArray(obj.mappings)) {
    for (const item of obj.mappings.slice(0, 500)) {
      if (!item || typeof item !== "object") continue;
      const map = item as Record<string, unknown>;
      const beatId = typeof map.beatId === "string" ? map.beatId.trim().slice(0, 80) : "";
      const measureNumber = Number(map.measureNumber);
      const beat = Number(map.beat);
      if (!beatId || !Number.isFinite(measureNumber)) continue;
      const rehearsalMark =
        typeof map.rehearsalMark === "string" && map.rehearsalMark.trim()
          ? map.rehearsalMark.trim().slice(0, 40)
          : undefined;
      mappings.push({
        beatId,
        measureNumber: Math.trunc(measureNumber),
        beat: Number.isFinite(beat) && beat >= 1 ? Math.trunc(beat) : 1,
        ...(rehearsalMark ? { rehearsalMark } : {}),
      });
    }
  }

  const totalDurationSec = roundMs(
    measures[measures.length - 1]?.endSec ?? 0
  );

  return {
    title:
      typeof obj.title === "string" && obj.title.trim()
        ? obj.title.trim().slice(0, 140)
        : "Untitled Score",
    ...(typeof obj.fileName === "string" && obj.fileName.trim()
      ? { fileName: obj.fileName.trim().slice(0, 160) }
      : {}),
    defaultTempoBpm: clamp(
      Number.isFinite(Number(obj.defaultTempoBpm))
        ? Number(obj.defaultTempoBpm)
        : measures[0].tempoBpm,
      MIN_TEMPO_BPM,
      MAX_TEMPO_BPM
    ),
    measures,
    rehearsalMarks,
    totalDurationSec,
    mappings,
  };
}

export interface TimelineBeatWindowLike {
  beatId: string;
  startTimeSec: number;
  endTimeSec: number;
}

/**
 * Maps a scene timeline playhead position (in seconds) onto the synced MusicXML
 * score position (in seconds). Returns `null` when the playhead is outside the
 * song's mapped beat window (e.g. spoken dialogue before M1 or after the finale).
 */
export function resolveMusicXmlPlaybackOffsetSec(
  timelineBeats: readonly TimelineBeatWindowLike[],
  musicXmlSync: MusicXmlSyncState | null | undefined,
  playheadSec: number
): number | null {
  if (!musicXmlSync || musicXmlSync.totalDurationSec <= 0) return null;

  const measureByNumber = new Map<number, MusicXmlMeasureInfo>();
  for (const m of musicXmlSync.measures) {
    measureByNumber.set(m.number, m);
  }

  const timelineByBeatId = new Map<string, TimelineBeatWindowLike>();
  for (const tb of timelineBeats) {
    timelineByBeatId.set(tb.beatId, tb);
  }

  // Find earliest mapped beat to anchor measure 1 -> scene timeline
  let anchorSceneStartSec: number | null = null;
  let anchorScoreStartSec = 0;

  for (const mapping of musicXmlSync.mappings) {
    const tb = timelineByBeatId.get(mapping.beatId);
    if (!tb) continue;
    const measure = measureByNumber.get(mapping.measureNumber);
    const beatFrac =
      measure && measure.timeSignature.beats > 0
        ? (Math.max(1, mapping.beat) - 1) / measure.timeSignature.beats
        : 0;
    const scoreStart = measure
      ? measure.startSec + beatFrac * measure.durationSec
      : 0;

    if (anchorSceneStartSec === null || tb.startTimeSec < anchorSceneStartSec) {
      anchorSceneStartSec = tb.startTimeSec;
      anchorScoreStartSec = scoreStart;
    }
  }

  // If no explicit mappings match yet, align score 0.0s with scene 0.0s
  const songStartSceneSec =
    anchorSceneStartSec !== null
      ? Math.max(0, anchorSceneStartSec - anchorScoreStartSec)
      : 0;
  const scoreOffsetSec = playheadSec - songStartSceneSec;

  if (scoreOffsetSec < -0.02 || scoreOffsetSec >= musicXmlSync.totalDurationSec - 0.02) {
    return null;
  }

  return roundMs(Math.max(0, Math.min(musicXmlSync.totalDurationSec, scoreOffsetSec)));
}

/**
 * Resolves the API music assetId (e.g. `"three-jolly-pigeons"`) from a scene's
 * `musicXmlSync` metadata and/or the show's script musical cues.
 */
export function resolveMusicXmlAssetIdFromSync(
  musicXmlSync: MusicXmlSyncState | null | undefined,
  showMusicalCues: readonly { assetId: string; title: string }[] = []
): string | null {
  if (!musicXmlSync) return null;

  const fileName = (musicXmlSync.fileName ?? "").trim();
  if (fileName) {
    const base = fileName
      .split("/")
      .pop()!
      .replace(/(\.template)?\.(musicxml|xml|mxl)$/i, "")
      .trim()
      .toLowerCase();
    if (/^[a-z0-9][a-z0-9_-]*$/.test(base)) {
      return base;
    }
  }

  const syncTitle = musicXmlSync.title.trim().toLowerCase();
  if (syncTitle && showMusicalCues.length > 0) {
    const match = showMusicalCues.find(
      (cue) =>
        cue.title.trim().toLowerCase() === syncTitle ||
        syncTitle.includes(cue.title.trim().toLowerCase()) ||
        cue.title.trim().toLowerCase().includes(syncTitle)
    );
    if (match) return match.assetId;
  }

  return showMusicalCues[0]?.assetId ?? null;
}
