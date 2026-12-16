"use client";

import { useMemo, useState, useTransition } from "react";
import {
  deleteServicePlanAction,
  deleteWorshipSongAction,
  saveServicePlanAction,
  saveWorshipSongAction,
} from "@/app/actions/worship-presenter";
import type { WorshipPresenterDashboardBundle } from "@/app/lib/db/worship-presenter-repo";
import {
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
  type WorshipSong,
} from "@/app/lib/worship-presenter-helpers";
import {
  createEmptyService,
  createEmptySongDraft,
  getNextSundayIso,
  songToDraft,
  type SongDraft,
  type WorkspaceTab,
} from "./presenterTypes";

export function useWorshipPresenterState(initialDashboard: WorshipPresenterDashboardBundle) {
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

  return {
    state,
    activeTab,
    setActiveTab,
    isPending,
    toast,
    setToast,
    searchQuery,
    setSearchQuery,
    songDraft,
    setSongDraft,
    showImportPanel,
    setShowImportPanel,
    importFormat,
    setImportFormat,
    importText,
    setImportText,
    previewChords,
    setPreviewChords,
    selectedServiceId,
    serviceDraft,
    setServiceDraft,
    newItemKind,
    setNewItemKind,
    newItemTitle,
    setNewItemTitle,
    newItemRef,
    setNewItemRef,
    newItemBody,
    setNewItemBody,
    filteredSongs,
    songsById,
    draftPreviewSlides,
    servicePreviewFrames,
    handleSelectSong,
    handleNewSong,
    handleApplyImport,
    handleAddBlock,
    handleUpdateBlock,
    handleRemoveBlock,
    handleAppendToArrangement,
    handleRemoveFromArrangementAt,
    handleMoveArrangementAt,
    handleSaveSong,
    handleDeleteSong,
    handleSelectService,
    handleNewService,
    handleAddSongToService,
    handleAddCustomQueueItem,
    handleMoveQueueItem,
    handleRemoveQueueItem,
    handleSaveService,
    handleDeleteService,
    handleDownloadServicePack,
    handleImportVideoPsalmSongbook,
    handleUploadSermonSlides,
  };
}
