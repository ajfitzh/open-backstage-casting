import type { WorshipPresenterDashboardBundle } from "@/app/lib/db/worship-presenter-repo";
import {
  generateWorshipId,
  type SongBlock,
  type SongSourceFormat,
  type WorshipSong,
  type ServicePlan,
} from "@/app/lib/worship-presenter-helpers";

export interface Props {
  initialDashboard: WorshipPresenterDashboardBundle;
}

export type WorkspaceTab = "library" | "service";

export interface SongDraft {
  id?: string;
  title: string;
  author: string;
  copyright: string;
  ccliNumber: string;
  songKey: string;
  tempoBpm: string;
  timeSignature: string;
  tagsText: string;
  blocks: SongBlock[];
  defaultArrangement: string[];
  sourceFormat: SongSourceFormat;
}

export function createEmptySongDraft(): SongDraft {
  const firstBlock: SongBlock = {
    id: generateWorshipId("blk"),
    type: "Verse 1",
    label: "Verse 1",
    lines: [""],
  };
  return {
    title: "",
    author: "",
    copyright: "",
    ccliNumber: "",
    songKey: "G",
    tempoBpm: "72",
    timeSignature: "4/4",
    tagsText: "",
    blocks: [firstBlock],
    defaultArrangement: [firstBlock.id],
    sourceFormat: "manual",
  };
}

export function songToDraft(song: WorshipSong): SongDraft {
  return {
    id: song.id,
    title: song.title,
    author: song.author,
    copyright: song.copyright,
    ccliNumber: song.ccliNumber,
    songKey: song.songKey,
    tempoBpm: song.tempoBpm ? String(song.tempoBpm) : "",
    timeSignature: song.timeSignature || "4/4",
    tagsText: song.tags.join(", "),
    blocks: song.blocks.map((b) => ({
      ...b,
      lines: [...b.lines],
      ...(b.chordLines ? { chordLines: [...b.chordLines] } : {}),
    })),
    defaultArrangement: [...song.defaultArrangement],
    sourceFormat: song.sourceFormat || "manual",
  };
}

export function getNextSundayIso(): string {
  const now = new Date();
  const daysUntilSunday = (7 - now.getDay()) % 7;
  now.setDate(now.getDate() + daysUntilSunday);
  return now.toISOString().slice(0, 10);
}

export function createEmptyService(title = "Sunday Morning Worship"): ServicePlan {
  const now = new Date().toISOString();
  return {
    id: generateWorshipId("svc"),
    title,
    serviceDate: getNextSundayIso(),
    campusOrRoom: "Main Sanctuary",
    items: [],
    createdAt: now,
    updatedAt: now,
  };
}
