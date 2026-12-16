"use client";

import React from "react";
import {
  ArrowDown,
  ArrowUp,
  FileCode2,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import {
  SONG_BLOCK_TYPES,
  type PresentationSlideFrame,
  type SongBlock,
  type SongBlockType,
  type WorshipSong,
} from "@/app/lib/worship-presenter-helpers";
import type { SongDraft } from "../presenterTypes";

interface SongLibraryTabProps {
  filteredSongs: WorshipSong[];
  songDraft: SongDraft;
  setSongDraft: React.Dispatch<React.SetStateAction<SongDraft>>;
  searchQuery: string;
  setSearchQuery: (val: string) => void;
  showImportPanel: boolean;
  setShowImportPanel: React.Dispatch<React.SetStateAction<boolean>>;
  importFormat: "auto" | "chordpro" | "openlyrics" | "plain";
  setImportFormat: (val: "auto" | "chordpro" | "openlyrics" | "plain") => void;
  importText: string;
  setImportText: (val: string) => void;
  previewChords: boolean;
  setPreviewChords: (val: boolean) => void;
  draftPreviewSlides: PresentationSlideFrame[];
  isPending: boolean;
  handleNewSong: () => void;
  handleSelectSong: (song: WorshipSong) => void;
  handleDeleteSong: (songId: string, title: string) => void;
  handleApplyImport: () => void;
  handleAddBlock: (type?: SongBlockType) => void;
  handleUpdateBlock: (blockId: string, patch: Partial<SongBlock>) => void;
  handleRemoveBlock: (blockId: string) => void;
  handleAppendToArrangement: (blockId: string) => void;
  handleRemoveFromArrangementAt: (index: number) => void;
  handleMoveArrangementAt: (index: number, direction: "up" | "down") => void;
  handleSaveSong: () => void;
  handleImportVideoPsalmSongbook: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export default function SongLibraryTab({
  filteredSongs,
  songDraft,
  setSongDraft,
  searchQuery,
  setSearchQuery,
  showImportPanel,
  setShowImportPanel,
  importFormat,
  setImportFormat,
  importText,
  setImportText,
  previewChords,
  setPreviewChords,
  draftPreviewSlides,
  isPending,
  handleNewSong,
  handleSelectSong,
  handleDeleteSong,
  handleApplyImport,
  handleAddBlock,
  handleUpdateBlock,
  handleRemoveBlock,
  handleAppendToArrangement,
  handleRemoveFromArrangementAt,
  handleMoveArrangementAt,
  handleSaveSong,
  handleImportVideoPsalmSongbook,
}: SongLibraryTabProps) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left Sidebar: Song Search & List */}
      <aside className="space-y-4 lg:col-span-4">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-zinc-200">Songs</h2>
            <div className="flex items-center gap-1.5">
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 hover:border-indigo-500">
                <Upload className="h-3 w-3 text-indigo-400" />
                VideoPsalm .json
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportVideoPsalmSongbook}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={handleNewSong}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                <Plus className="h-3.5 w-3.5" />
                New Song
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, author, CCLI, lyrics..."
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 py-2 pl-9 pr-3 text-sm text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="max-h-[540px] space-y-2 overflow-y-auto pr-1">
            {filteredSongs.length === 0 ? (
              <p className="py-8 text-center text-xs text-zinc-500">
                No songs yet. Create one or import ChordPro / OpenLyrics / plain text.
              </p>
            ) : (
              filteredSongs.map((song) => {
                const active = songDraft.id === song.id;
                return (
                  <div
                    key={song.id}
                    className={`group flex items-start justify-between rounded-xl border p-3 transition ${
                      active
                        ? "border-indigo-500 bg-indigo-500/10"
                        : "border-zinc-800/80 bg-zinc-950/60 hover:border-zinc-700"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectSong(song)}
                      className="flex-1 text-left"
                    >
                      <div className="font-medium text-sm text-white">{song.title}</div>
                      <div className="mt-0.5 text-xs text-zinc-400">
                        {[
                          song.author,
                          song.songKey ? `Key ${song.songKey}` : "",
                          song.ccliNumber ? `CCLI #${song.ccliNumber}` : "",
                        ]
                          .filter(Boolean)
                          .join(" • ") || `${song.blocks.length} blocks`}
                      </div>
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleDeleteSong(song.id, song.title)}
                      title="Delete song"
                      className="ml-2 rounded-md p-1.5 text-zinc-500 opacity-70 hover:bg-rose-500/15 hover:text-rose-400 hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </aside>

      {/* Right Workspace: Song Editor, Importer & Arrangement */}
      <section className="space-y-5 lg:col-span-8">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-white">
              {songDraft.id ? "Edit Song" : "Create Song"}
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowImportPanel((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-indigo-500"
              >
                <Upload className="h-3.5 w-3.5 text-indigo-400" />
                Import ChordPro / OpenLyrics / Text
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleSaveSong}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {isPending ? "Saving..." : "Save Song"}
              </button>
            </div>
          </div>

          {/* Import Drawer */}
          {showImportPanel && (
            <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/20 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-indigo-300">
                  <FileCode2 className="h-4 w-4" />
                  Paste ChordPro, OpenLyrics XML, or Plain-Text Lyrics
                </div>
                <select
                  value={importFormat}
                  onChange={(e) =>
                    setImportFormat(
                      e.target.value as "auto" | "chordpro" | "openlyrics" | "plain"
                    )
                  }
                  className="rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-200"
                >
                  <option value="auto">Auto-Detect</option>
                  <option value="chordpro">ChordPro</option>
                  <option value="openlyrics">OpenLyrics XML</option>
                  <option value="plain">Plain Text</option>
                </select>
              </div>
              <textarea
                rows={7}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder={
                  "{title: Amazing Grace}\n{author: John Newton}\n{ccli: 22025}\n{key: G}\n\n{start_of_verse: Verse 1}\nA[G]mazing [G7]grace how [C]sweet the [G]sound\nThat saved a wretch like [D]me"
                }
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-zinc-100 placeholder-zinc-600 focus:border-indigo-500 focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowImportPanel(false)}
                  className="rounded-lg px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-200"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApplyImport}
                  className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  Parse into Blocks
                </button>
              </div>
            </div>
          )}

          {/* Metadata Grid */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="space-y-1 sm:col-span-2 lg:col-span-2">
              <span className="text-xs font-medium text-zinc-400">Song Title</span>
              <input
                type="text"
                value={songDraft.title}
                onChange={(e) => setSongDraft((p) => ({ ...p, title: e.target.value }))}
                placeholder="e.g. Great Are You Lord"
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-zinc-400">CCLI Number</span>
              <input
                type="text"
                value={songDraft.ccliNumber}
                onChange={(e) => setSongDraft((p) => ({ ...p, ccliNumber: e.target.value }))}
                placeholder="e.g. 6460220"
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-zinc-400">Author(s)</span>
              <input
                type="text"
                value={songDraft.author}
                onChange={(e) => setSongDraft((p) => ({ ...p, author: e.target.value }))}
                placeholder="David Leonard, Jason Ingram"
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-zinc-400">Copyright Footer</span>
              <input
                type="text"
                value={songDraft.copyright}
                onChange={(e) => setSongDraft((p) => ({ ...p, copyright: e.target.value }))}
                placeholder="© 2012 Integrity's Alleluia! Music"
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-xs font-medium text-zinc-400">Key</span>
                <input
                  type="text"
                  value={songDraft.songKey}
                  onChange={(e) => setSongDraft((p) => ({ ...p, songKey: e.target.value }))}
                  placeholder="G"
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-medium text-zinc-400">Tempo (BPM)</span>
                <input
                  type="number"
                  value={songDraft.tempoBpm}
                  onChange={(e) => setSongDraft((p) => ({ ...p, tempoBpm: e.target.value }))}
                  placeholder="72"
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </label>
            </div>
          </div>

          {/* Lyric Blocks Editor */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Lyric Blocks ({songDraft.blocks.length})
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {(["Verse 1", "Chorus", "Verse 2", "Bridge", "Pre-Chorus", "Tag"] as SongBlockType[]).map(
                  (type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => handleAddBlock(type)}
                      className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300 hover:border-indigo-500 hover:text-white"
                    >
                      + {type}
                    </button>
                  )
                )}
              </div>
            </div>

            <div className="space-y-3">
              {songDraft.blocks.map((block) => (
                <div
                  key={block.id}
                  className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <select
                        value={block.type}
                        onChange={(e) => {
                          const nextType = e.target.value as SongBlockType;
                          handleUpdateBlock(block.id, { type: nextType, label: nextType });
                        }}
                        className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs font-semibold text-indigo-300"
                      >
                        {SONG_BLOCK_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={block.label}
                        onChange={(e) => handleUpdateBlock(block.id, { label: e.target.value })}
                        className="w-36 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-200"
                      />
                      {block.chordLines && block.chordLines.length > 0 && (
                        <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300">
                          Chords preserved for Stage View
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleAppendToArrangement(block.id)}
                        className="rounded-md border border-zinc-700 px-2 py-1 text-[11px] text-zinc-300 hover:border-indigo-500"
                      >
                        + Add to Arrangement
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveBlock(block.id)}
                        className="rounded-md p-1 text-zinc-500 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={3}
                    value={block.lines.join("\n")}
                    onChange={(e) =>
                      handleUpdateBlock(block.id, { lines: e.target.value.split("\n") })
                    }
                    placeholder="Enter congregation lyrics (one line per row)..."
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900/60 p-2.5 text-sm text-zinc-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Arrangement Order Editor */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Default Arrangement Order ({songDraft.defaultArrangement.length} sections)
              </h3>
              <label className="flex items-center gap-2 text-xs text-zinc-400">
                <input
                  type="checkbox"
                  checked={previewChords}
                  onChange={(e) => setPreviewChords(e.target.checked)}
                  className="rounded border-zinc-700 bg-zinc-900"
                />
                Show Stage Chords in Preview
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              {songDraft.defaultArrangement.map((blockId, idx) => {
                const block = songDraft.blocks.find((b) => b.id === blockId);
                if (!block) return null;
                return (
                  <div
                    key={`${blockId}-${idx}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-2.5 py-1 text-xs text-indigo-200"
                  >
                    <span className="font-medium">{block.label}</span>
                    <button
                      type="button"
                      onClick={() => handleMoveArrangementAt(idx, "up")}
                      disabled={idx === 0}
                      className="p-0.5 text-indigo-300 hover:text-white disabled:opacity-30"
                      title="Move earlier"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveArrangementAt(idx, "down")}
                      disabled={idx === songDraft.defaultArrangement.length - 1}
                      className="p-0.5 text-indigo-300 hover:text-white disabled:opacity-30"
                      title="Move later"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveFromArrangementAt(idx)}
                      className="p-0.5 text-rose-300 hover:text-rose-200"
                      title="Remove from arrangement"
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Live Slide Preview */}
          {draftPreviewSlides.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Expanded Slides Preview ({draftPreviewSlides.length} frames)
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {draftPreviewSlides.map((frame) => (
                  <div
                    key={frame.frameId}
                    className="flex min-h-[120px] flex-col justify-between rounded-xl border border-zinc-800 bg-black p-4 text-center"
                  >
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-indigo-400">
                      {frame.blockLabel}
                    </div>
                    <div className="my-2 space-y-0.5 text-sm font-medium text-white">
                      {(previewChords && frame.chordLines ? frame.chordLines : frame.lines).map(
                        (line, i) => (
                          <p key={i}>{line}</p>
                        )
                      )}
                    </div>
                    {frame.footer && (
                      <div className="text-[10px] text-zinc-500">{frame.footer}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
