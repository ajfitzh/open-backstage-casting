"use client";

import React, { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Download,
  FileCode2,
  Image as ImageIcon,
  Layers,
  ListMusic,
  Megaphone,
  Music2,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import {
  deleteServicePlanAction,
  deleteWorshipSongAction,
  saveServicePlanAction,
  saveWorshipSongAction,
} from "@/app/actions/worship-presenter";
import type { WorshipPresenterDashboardBundle } from "@/app/lib/db/worship-presenter-repo";
import {
  SONG_BLOCK_TYPES,
  buildPortableServicePack,
  detectAndParseSongImport,
  expandServicePlanToFrames,
  expandSongArrangementToSlides,
  filterWorshipSongs,
  generateWorshipId,
  moveServiceItemById,
  parseVideoPsalmSongbookJson,
  serializePortableServicePackJson,
  type OrganizationWorshipPresenterState,
  type ServiceItemKind,
  type ServicePlan,
  type ServiceQueueItem,
  type SlideDeckFrameInput,
  type SongBlock,
  type SongBlockType,
  type SongSourceFormat,
  type WorshipSong,
} from "@/app/lib/worship-presenter-helpers";

interface Props {
  initialDashboard: WorshipPresenterDashboardBundle;
}

type WorkspaceTab = "library" | "service";

interface SongDraft {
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

function createEmptySongDraft(): SongDraft {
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

function songToDraft(song: WorshipSong): SongDraft {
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

function getNextSundayIso(): string {
  const now = new Date();
  const daysUntilSunday = (7 - now.getDay()) % 7;
  now.setDate(now.getDate() + daysUntilSunday);
  return now.toISOString().slice(0, 10);
}

function createEmptyService(title = "Sunday Morning Worship"): ServicePlan {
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

export default function WorshipPresenterClient({ initialDashboard }: Props) {
  const [state, setState] = useState<OrganizationWorshipPresenterState>(initialDashboard.state);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("library");
  const [isPending, startTransition] = useTransition();
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  // Song Library state
  const [searchQuery, setSearchQuery] = useState("");
  const [songDraft, setSongDraft] = useState<SongDraft>(() =>
    initialDashboard.state.songs[0]
      ? songToDraft(initialDashboard.state.songs[0])
      : createEmptySongDraft()
  );
  const [showImportPanel, setShowImportPanel] = useState(false);
  const [importFormat, setImportFormat] = useState<"auto" | "chordpro" | "openlyrics" | "plain">("auto");
  const [importText, setImportText] = useState("");
  const [previewChords, setPreviewChords] = useState(false);

  // Service Builder state
  const [selectedServiceId, setSelectedServiceId] = useState<string>(
    initialDashboard.state.services[0]?.id || ""
  );
  const [serviceDraft, setServiceDraft] = useState<ServicePlan>(
    () => initialDashboard.state.services[0] || createEmptyService()
  );
  const [newItemKind, setNewItemKind] = useState<ServiceItemKind>("announcement");
  const [newItemTitle, setNewItemTitle] = useState("");
  const [newItemRef, setNewItemRef] = useState("");
  const [newItemBody, setNewItemBody] = useState("");

  const notify = (kind: "ok" | "err", text: string) => {
    setToast({ kind, text });
  };

  const filteredSongs = useMemo(
    () => filterWorshipSongs(state.songs, searchQuery),
    [state.songs, searchQuery]
  );

  const songsById = useMemo(() => {
    const map: Record<string, WorshipSong> = {};
    for (const song of state.songs) map[song.id] = song;
    return map;
  }, [state.songs]);

  const draftPreviewSlides = useMemo(() => {
    if (!songDraft.title.trim() && songDraft.blocks.every((b) => b.lines.every((l) => !l.trim()))) {
      return [];
    }
    const syntheticSong: WorshipSong = {
      id: songDraft.id || "draft",
      title: songDraft.title.trim() || "Untitled Song",
      author: songDraft.author.trim(),
      copyright: songDraft.copyright.trim(),
      ccliNumber: songDraft.ccliNumber.trim(),
      songKey: songDraft.songKey.trim(),
      tempoBpm: songDraft.tempoBpm ? Number.parseInt(songDraft.tempoBpm, 10) || null : null,
      timeSignature: songDraft.timeSignature.trim() || "4/4",
      tags: [],
      blocks: songDraft.blocks,
      defaultArrangement: songDraft.defaultArrangement,
      createdAt: "",
      updatedAt: "",
    };
    return expandSongArrangementToSlides(syntheticSong, {
      includeChords: previewChords,
      showCopyrightFooter: state.defaultTheme.showCopyrightFooter,
    });
  }, [songDraft, previewChords, state.defaultTheme.showCopyrightFooter]);

  const servicePreviewFrames = useMemo(
    () =>
      expandServicePlanToFrames(serviceDraft, songsById, {
        includeChords: false,
        showCopyrightFooter: state.defaultTheme.showCopyrightFooter,
      }),
    [serviceDraft, songsById, state.defaultTheme.showCopyrightFooter]
  );

  // --- Song Library Handlers ---

  const handleSelectSong = (song: WorshipSong) => {
    setSongDraft(songToDraft(song));
    setShowImportPanel(false);
  };

  const handleNewSong = () => {
    setSongDraft(createEmptySongDraft());
    setShowImportPanel(false);
  };

  const handleApplyImport = () => {
    if (!importText.trim()) {
      notify("err", "Paste ChordPro, OpenLyrics XML, or plain-text lyrics first.");
      return;
    }
    const parsed = detectAndParseSongImport(
      importText,
      importFormat,
      songDraft.title.trim() || "Imported Song"
    );
    if (parsed.blocks.length === 0) {
      notify("err", "No lyric blocks could be parsed from the pasted text.");
      return;
    }
    setSongDraft((prev) => ({
      ...prev,
      title: parsed.title || prev.title,
      author: parsed.author || prev.author,
      copyright: parsed.copyright || prev.copyright,
      ccliNumber: parsed.ccliNumber || prev.ccliNumber,
      songKey: parsed.songKey || prev.songKey,
      tempoBpm: parsed.tempoBpm ? String(parsed.tempoBpm) : prev.tempoBpm,
      timeSignature: parsed.timeSignature || prev.timeSignature,
      blocks: parsed.blocks,
      defaultArrangement: parsed.defaultArrangement,
      sourceFormat: parsed.sourceFormat,
    }));
    setShowImportPanel(false);
    setImportText("");
    notify("ok", `Parsed ${parsed.blocks.length} block(s) from ${parsed.sourceFormat.toUpperCase()}.`);
  };

  const handleAddBlock = (type: SongBlockType = "Chorus") => {
    const newBlock: SongBlock = {
      id: generateWorshipId("blk"),
      type,
      label: type,
      lines: [""],
    };
    setSongDraft((prev) => ({
      ...prev,
      blocks: [...prev.blocks, newBlock],
      defaultArrangement: [...prev.defaultArrangement, newBlock.id],
    }));
  };

  const handleUpdateBlock = (blockId: string, patch: Partial<SongBlock>) => {
    setSongDraft((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) => (b.id === blockId ? { ...b, ...patch } : b)),
    }));
  };

  const handleRemoveBlock = (blockId: string) => {
    setSongDraft((prev) => ({
      ...prev,
      blocks: prev.blocks.filter((b) => b.id !== blockId),
      defaultArrangement: prev.defaultArrangement.filter((id) => id !== blockId),
    }));
  };

  const handleAppendToArrangement = (blockId: string) => {
    setSongDraft((prev) => ({
      ...prev,
      defaultArrangement: [...prev.defaultArrangement, blockId],
    }));
  };

  const handleRemoveFromArrangementAt = (index: number) => {
    setSongDraft((prev) => ({
      ...prev,
      defaultArrangement: prev.defaultArrangement.filter((_, idx) => idx !== index),
    }));
  };

  const handleMoveArrangementAt = (index: number, direction: "up" | "down") => {
    setSongDraft((prev) => {
      const target = direction === "up" ? index - 1 : index + 1;
      if (target < 0 || target >= prev.defaultArrangement.length) return prev;
      const next = [...prev.defaultArrangement];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return { ...prev, defaultArrangement: next };
    });
  };

  const handleSaveSong = () => {
    if (!songDraft.title.trim()) {
      notify("err", "Song title is required.");
      return;
    }
    const cleanedBlocks = songDraft.blocks
      .map((b) => ({
        ...b,
        label: b.label.trim() || b.type,
        lines: b.lines.map((l) => l.trim()).filter(Boolean),
      }))
      .filter((b) => b.lines.length > 0);

    if (cleanedBlocks.length === 0) {
      notify("err", "Add at least one lyric block with text before saving.");
      return;
    }

    const tempo = songDraft.tempoBpm.trim()
      ? Number.parseInt(songDraft.tempoBpm.trim(), 10)
      : null;

    startTransition(async () => {
      const res = await saveWorshipSongAction({
        tenant: initialDashboard.tenantSlug,
        id: songDraft.id,
        title: songDraft.title.trim(),
        author: songDraft.author.trim(),
        copyright: songDraft.copyright.trim(),
        ccliNumber: songDraft.ccliNumber.trim(),
        songKey: songDraft.songKey.trim(),
        tempoBpm: Number.isFinite(tempo) ? tempo : null,
        timeSignature: songDraft.timeSignature.trim() || "4/4",
        tags: songDraft.tagsText
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        blocks: cleanedBlocks,
        defaultArrangement: songDraft.defaultArrangement,
        sourceFormat: songDraft.sourceFormat,
      });

      if (!res.success) {
        notify("err", res.error);
        return;
      }
      setState(res.state);
      setSongDraft(songToDraft(res.song));
      notify("ok", `Saved "${res.song.title}" to the Worship Song Library.`);
    });
  };

  const handleDeleteSong = (songId: string, title: string) => {
    startTransition(async () => {
      const res = await deleteWorshipSongAction({
        tenant: initialDashboard.tenantSlug,
        songId,
      });
      if (!res.success) {
        notify("err", res.error);
        return;
      }
      setState(res.state);
      if (songDraft.id === songId) {
        setSongDraft(
          res.state.songs[0] ? songToDraft(res.state.songs[0]) : createEmptySongDraft()
        );
      }
      notify("ok", `Deleted "${title}".`);
    });
  };

  // --- Service Builder Handlers ---

  const handleSelectService = (service: ServicePlan) => {
    setSelectedServiceId(service.id);
    setServiceDraft({ ...service, items: [...service.items] });
  };

  const handleNewService = () => {
    const fresh = createEmptyService();
    setSelectedServiceId("");
    setServiceDraft(fresh);
  };

  const handleAddSongToService = (song: WorshipSong) => {
    const item: ServiceQueueItem = {
      id: generateWorshipId("item"),
      kind: "song",
      title: song.title,
      songId: song.id,
    };
    setServiceDraft((prev) => ({ ...prev, items: [...prev.items, item] }));
    notify("ok", `Added "${song.title}" to ${serviceDraft.title}.`);
  };

  const handleAddCustomQueueItem = () => {
    const title =
      newItemTitle.trim() ||
      (newItemKind === "blank_logo"
        ? "Logo Hold"
        : newItemKind === "scripture"
          ? newItemRef.trim() || "Scripture Reading"
          : newItemKind === "slide_deck"
            ? "Custom Slide Deck"
            : "Announcement");

    const lines = newItemBody
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    const item: ServiceQueueItem = {
      id: generateWorshipId("item"),
      kind: newItemKind,
      title,
      ...(newItemKind === "scripture" ? { scriptureRef: newItemRef.trim() } : {}),
      ...(newItemKind === "blank_logo" ? { logoLabel: newItemRef.trim() || "Welcome Logo" } : {}),
      ...(newItemKind === "announcement" || newItemKind === "scripture"
        ? { bodyLines: lines.length > 0 ? lines : [title] }
        : {}),
      ...(newItemKind === "slide_deck"
        ? {
            slides: [
              {
                id: generateWorshipId("sld"),
                title,
                bodyLines: lines.length > 0 ? lines : [title],
              },
            ],
          }
        : {}),
    };

    setServiceDraft((prev) => ({ ...prev, items: [...prev.items, item] }));
    setNewItemTitle("");
    setNewItemRef("");
    setNewItemBody("");
  };

  const handleMoveQueueItem = (itemId: string, direction: "up" | "down") => {
    setServiceDraft((prev) => ({
      ...prev,
      items: moveServiceItemById(prev.items, itemId, direction),
    }));
  };

  const handleRemoveQueueItem = (itemId: string) => {
    setServiceDraft((prev) => ({
      ...prev,
      items: prev.items.filter((i) => i.id !== itemId),
    }));
  };

  const handleSaveService = () => {
    if (!serviceDraft.title.trim()) {
      notify("err", "Service title is required.");
      return;
    }
    startTransition(async () => {
      const res = await saveServicePlanAction({
        tenant: initialDashboard.tenantSlug,
        id: selectedServiceId || undefined,
        title: serviceDraft.title.trim(),
        serviceDate: serviceDraft.serviceDate || getNextSundayIso(),
        campusOrRoom: serviceDraft.campusOrRoom,
        items: serviceDraft.items,
      });
      if (!res.success) {
        notify("err", res.error);
        return;
      }
      setState(res.state);
      setSelectedServiceId(res.service.id);
      setServiceDraft(res.service);
      notify("ok", `Saved "${res.service.title}" (${res.service.items.length} queue items).`);
    });
  };

  const handleDeleteService = (serviceId: string) => {
    startTransition(async () => {
      const res = await deleteServicePlanAction({
        tenant: initialDashboard.tenantSlug,
        serviceId,
      });
      if (!res.success) {
        notify("err", res.error);
        return;
      }
      setState(res.state);
      const nextSvc = res.state.services[0];
      if (nextSvc) {
        setSelectedServiceId(nextSvc.id);
        setServiceDraft(nextSvc);
      } else {
        handleNewService();
      }
      notify("ok", "Deleted service plan.");
    });
  };

  const handleDownloadServicePack = () => {
    const pack = buildPortableServicePack({
      tenantSlug: initialDashboard.tenantSlug,
      organizationName: initialDashboard.organizationName,
      service: serviceDraft,
      songs: state.songs,
      theme: state.defaultTheme,
      includeChords: true,
    });
    const blob = new Blob([serializePortableServicePackJson(pack)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug =
      serviceDraft.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "service";
    a.href = url;
    a.download = `${slug}-service-pack.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify("ok", `Exported offline Service Pack (${pack.frames.length} slides).`);
  };

  const handleImportVideoPsalmSongbook = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const raw = await file.text();
      const result = parseVideoPsalmSongbookJson(raw);
      if (result.songs.length === 0) {
        notify("err", "No songs found in VideoPsalm JSON file.");
        return;
      }
      startTransition(async () => {
        let latestState = state;
        let savedCount = 0;
        for (const song of result.songs) {
          const res = await saveWorshipSongAction({
            tenant: initialDashboard.tenantSlug,
            title: song.title,
            author: song.author,
            copyright: song.copyright,
            ccliNumber: song.ccliNumber,
            songKey: song.songKey,
            tempoBpm: song.tempoBpm,
            timeSignature: song.timeSignature,
            tags: song.tags,
            blocks: song.blocks,
            defaultArrangement: song.defaultArrangement,
            sourceFormat: song.sourceFormat,
          });
          if (res.success) {
            latestState = res.state;
            savedCount += 1;
          }
        }
        setState(latestState);
        notify("ok", `Imported ${savedCount} song(s) from VideoPsalm songbook "${result.songbookName}".`);
      });
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Failed to parse VideoPsalm songbook JSON.");
    } finally {
      e.target.value = "";
    }
  };

  const handleUploadSermonSlides = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const uploadedSlides: SlideDeckFrameInput[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const presignResp = await fetch("/api/worship-presenter/slides/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenant: initialDashboard.tenantSlug,
          filename: file.name,
          fileType: file.type,
          sizeBytes: file.size,
        }),
      });
      const presignData = await presignResp.json().catch(() => null);
      if (!presignResp.ok || !presignData?.uploadUrl || !presignData?.url) {
        notify("err", presignData?.error || `Failed to prepare upload for ${file.name}`);
        e.target.value = "";
        return;
      }

      const putResp = await fetch(presignData.uploadUrl, {
        method: "PUT",
        headers: presignData.headers || {
          "Content-Type": presignData.contentType || file.type,
          "x-amz-acl": presignData.acl || "private",
        },
        body: file,
      });
      if (!putResp.ok) {
        notify("err", `Failed to upload ${file.name} to storage.`);
        e.target.value = "";
        return;
      }

      uploadedSlides.push({
        id: generateWorshipId("sld"),
        title: file.name.replace(/\.[^.]+$/, ""),
        bodyLines: [],
        imageUrl: presignData.url,
      });
    }

    const deckItem: ServiceQueueItem = {
      id: generateWorshipId("item"),
      kind: "slide_deck",
      title: newItemTitle.trim() || `Sermon Slides (${uploadedSlides.length})`,
      slides: uploadedSlides,
    };

    setServiceDraft((prev) => ({
      ...prev,
      items: [...prev.items, deckItem],
    }));
    setNewItemTitle("");
    notify("ok", `Uploaded ${uploadedSlides.length} sermon slide(s) to DigitalOcean Spaces.`);
    e.target.value = "";
  };

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 p-4 md:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Header */}
        <header className="flex flex-col gap-4 border-b border-zinc-800 pb-6 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-400">
              <Sparkles className="h-3.5 w-3.5" />
              Staged Worship Presenter • Milestone H1
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-white md:text-3xl">
              Worship Song Library &amp; Order of Service
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              {initialDashboard.organizationName} • {state.songs.length} song
              {state.songs.length === 1 ? "" : "s"} • {state.services.length} service plan
              {state.services.length === 1 ? "" : "s"}
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/70 p-1">
            <button
              type="button"
              onClick={() => setActiveTab("library")}
              className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
                activeTab === "library"
                  ? "bg-indigo-600 text-white shadow"
                  : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              <Music2 className="h-4 w-4" />
              Song Library
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("service")}
              className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
                activeTab === "service"
                  ? "bg-indigo-600 text-white shadow"
                  : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              <ListMusic className="h-4 w-4" />
              Order of Service
            </button>
            <Link
              href="/present/operator"
              className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-sm font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
            >
              Live Operator
            </Link>
          </div>
        </header>

        {toast && (
          <div
            className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm ${
              toast.kind === "ok"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                : "border-rose-500/30 bg-rose-500/10 text-rose-200"
            }`}
          >
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-xs opacity-70 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* ============================================================ */}
        {/* TAB 1: SONG LIBRARY                                          */}
        {/* ============================================================ */}
        {activeTab === "library" && (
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
        )}

        {/* ============================================================ */}
        {/* TAB 2: ORDER OF SERVICE BUILDER                              */}
        {/* ============================================================ */}
        {activeTab === "service" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left Sidebar: Service Plans + Quick Add Song */}
            <aside className="space-y-4 lg:col-span-4">
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-zinc-200">Services</h2>
                  <button
                    type="button"
                    onClick={handleNewService}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New Service
                  </button>
                </div>

                <div className="space-y-2">
                  {state.services.length === 0 ? (
                    <p className="py-4 text-center text-xs text-zinc-500">
                      No saved services yet. Configure one on the right and click Save Service.
                    </p>
                  ) : (
                    state.services.map((svc) => {
                      const active = selectedServiceId === svc.id;
                      return (
                        <div
                          key={svc.id}
                          className={`flex items-center justify-between rounded-xl border p-3 ${
                            active
                              ? "border-indigo-500 bg-indigo-500/10"
                              : "border-zinc-800 bg-zinc-950/60 hover:border-zinc-700"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectService(svc)}
                            className="flex-1 text-left"
                          >
                            <div className="text-sm font-medium text-white">{svc.title}</div>
                            <div className="text-xs text-zinc-400">
                              {svc.serviceDate} • {svc.items.length} item
                              {svc.items.length === 1 ? "" : "s"}
                            </div>
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleDeleteService(svc.id)}
                            className="ml-2 rounded p-1 text-zinc-500 hover:text-rose-400"
                            title="Delete service"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Quick Add from Song Library */}
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
                <h2 className="text-sm font-semibold text-zinc-200">Add Song to Queue</h2>
                <div className="max-h-[300px] space-y-1.5 overflow-y-auto pr-1">
                  {state.songs.length === 0 ? (
                    <p className="text-xs text-zinc-500">
                      Add songs in the Song Library tab first.
                    </p>
                  ) : (
                    state.songs.map((song) => (
                      <button
                        key={song.id}
                        type="button"
                        onClick={() => handleAddSongToService(song)}
                        className="flex w-full items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-left text-xs hover:border-indigo-500"
                      >
                        <div>
                          <div className="font-medium text-zinc-100">{song.title}</div>
                          <div className="text-[11px] text-zinc-500">
                            {song.songKey ? `Key ${song.songKey} • ` : ""}
                            {song.defaultArrangement.length} sections
                          </div>
                        </div>
                        <Plus className="h-3.5 w-3.5 text-indigo-400" />
                      </button>
                    ))
                  )}
                </div>
              </div>
            </aside>

            {/* Right Workspace: Order of Service Queue */}
            <section className="space-y-5 lg:col-span-8">
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-base font-semibold text-white">Order of Service</h2>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadServicePack}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-indigo-500"
                    >
                      <Download className="h-3.5 w-3.5 text-indigo-400" />
                      Offline Service Pack (.json)
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={handleSaveService}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {isPending ? "Saving..." : "Save Service"}
                    </button>
                  </div>
                </div>

                {/* Service Details */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="space-y-1">
                    <span className="text-xs font-medium text-zinc-400">Service Title</span>
                    <input
                      type="text"
                      value={serviceDraft.title}
                      onChange={(e) =>
                        setServiceDraft((p) => ({ ...p, title: e.target.value }))
                      }
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs font-medium text-zinc-400">Date</span>
                    <input
                      type="date"
                      value={serviceDraft.serviceDate}
                      onChange={(e) =>
                        setServiceDraft((p) => ({ ...p, serviceDate: e.target.value }))
                      }
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs font-medium text-zinc-400">Room / Campus</span>
                    <input
                      type="text"
                      value={serviceDraft.campusOrRoom || ""}
                      onChange={(e) =>
                        setServiceDraft((p) => ({ ...p, campusOrRoom: e.target.value }))
                      }
                      placeholder="Main Sanctuary"
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white"
                    />
                  </label>
                </div>

                {/* Add Non-Song Queue Item */}
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4 space-y-3">
                  <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Add Announcement, Scripture, Slide Deck, or Logo Hold
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <select
                      value={newItemKind}
                      onChange={(e) => setNewItemKind(e.target.value as ServiceItemKind)}
                      className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"
                    >
                      <option value="announcement">Announcement</option>
                      <option value="scripture">Scripture Reading</option>
                      <option value="slide_deck">Slide Deck</option>
                      <option value="video">Video Clip (MP4/WebM)</option>
                      <option value="blank_logo">Blank / Logo Hold</option>
                    </select>
                    <input
                      type="text"
                      value={newItemTitle}
                      onChange={(e) => setNewItemTitle(e.target.value)}
                      placeholder="Item title (e.g. Welcome & Offering)"
                      className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="text"
                      value={newItemRef}
                      onChange={(e) => setNewItemRef(e.target.value)}
                      placeholder={
                        newItemKind === "scripture"
                          ? "Reference (e.g. Psalm 23:1-3 ESV)"
                          : newItemKind === "blank_logo"
                            ? "Logo label (e.g. Pre-Service Hold)"
                            : "Optional note"
                      }
                      className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  {newItemKind !== "blank_logo" && (
                    <textarea
                      rows={2}
                      value={newItemBody}
                      onChange={(e) => setNewItemBody(e.target.value)}
                      placeholder="Slide body lines (one line per row)..."
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-900 p-2.5 text-xs text-white"
                    />
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-indigo-500">
                      <Upload className="h-3.5 w-3.5 text-indigo-400" />
                      Upload Sermon Slides (PNG/JPG/WebP/PDF)
                      <input
                        type="file"
                        multiple
                        accept="image/png,image/jpeg,image/webp,application/pdf"
                        onChange={handleUploadSermonSlides}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={handleAddCustomQueueItem}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add to Queue
                    </button>
                  </div>
                </div>

                {/* Service Queue List */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span className="font-semibold uppercase tracking-wider">
                      Service Queue ({serviceDraft.items.length} items •{" "}
                      {servicePreviewFrames.length} total slides)
                    </span>
                  </div>

                  {serviceDraft.items.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-zinc-800 py-10 text-center text-xs text-zinc-500">
                      Queue is empty. Add songs from the left or add announcements/logo holds above.
                    </div>
                  ) : (
                    serviceDraft.items.map((item, index) => {
                      const linkedSong = item.songId ? songsById[item.songId] : undefined;
                      const Icon =
                        item.kind === "song"
                          ? Music2
                          : item.kind === "scripture"
                            ? BookOpen
                            : item.kind === "slide_deck"
                              ? Layers
                              : item.kind === "blank_logo"
                                ? ImageIcon
                                : Megaphone;

                      return (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 px-4 py-3"
                        >
                          <div className="flex items-center gap-3">
                            <span className="w-5 text-center font-mono text-xs text-zinc-500">
                              {index + 1}
                            </span>
                            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-300">
                              <Icon className="h-4 w-4" />
                            </div>
                            <div>
                              <div className="text-sm font-medium text-white">{item.title}</div>
                              <div className="text-xs text-zinc-400">
                                {item.kind === "song" && linkedSong
                                  ? `Song • Key ${linkedSong.songKey || "—"} • ${
                                      (item.arrangementOverride || linkedSong.defaultArrangement)
                                        .length
                                    } slides`
                                  : item.kind === "scripture"
                                    ? `Scripture • ${item.scriptureRef || "Reading"}`
                                    : item.kind === "blank_logo"
                                      ? `Logo Hold • ${item.logoLabel || "Blank"}`
                                      : item.kind === "slide_deck"
                                        ? `Slide Deck • ${item.slides?.length || 0} slide(s)`
                                        : "Announcement"}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={index === 0}
                              onClick={() => handleMoveQueueItem(item.id, "up")}
                              className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white disabled:opacity-30"
                              title="Move up"
                            >
                              <ArrowUp className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              disabled={index === serviceDraft.items.length - 1}
                              onClick={() => handleMoveQueueItem(item.id, "down")}
                              className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white disabled:opacity-30"
                              title="Move down"
                            >
                              <ArrowDown className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveQueueItem(item.id)}
                              className="rounded-md p-1.5 text-zinc-500 hover:bg-rose-500/15 hover:text-rose-400"
                              title="Remove item"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
