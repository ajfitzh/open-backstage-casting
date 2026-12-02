"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Play,
  Square,
  Save,
  Share2,
  Grid3X3,
  Trash2,
  RotateCw,
  Users,
  FileText,
  PanelRightClose,
  PanelRightOpen,
  Search,
  Sparkles,
  Check,
  AlertCircle,
  Eye,
  Lock,
  Box,
  Layers,
  X,
  Volume2,
  VolumeX,
  Mic,
  Lightbulb,
  Download,
  Upload,
  FileSpreadsheet,
  Terminal,
  Music,
  Copy,
  Code2,
} from "lucide-react";
import type {
  BlockingBeat,
  BlockingSetPiece,
  SceneBlockingData,
  StageZoneKey,
} from "@/db/schema/operations";
import { hapticLight } from "@/app/lib/haptics";
import type {
  BlockingCastMember,
  BlockingSceneItem,
} from "@/app/lib/db/blocking-repo";
import {
  LIGHTING_WASH_PRESETS,
  STAGE_ZONE_KEYS,
  buildAiBlockingPrompt,
  buildQLabAppleScript,
  buildTechCueSheetCsv,
  extractAudioFilename,
  formatLitZonesSummary,
  getActiveMicsForPositions,
  parseAndValidateBlockingJson,
  serializeSceneBlockingJson,
} from "@/app/lib/blocking-export";
import {
  bulkImportSceneScript,
  deleteScriptLine,
  saveLineBlocking,
  saveSceneBlockingAction,
  upsertScriptLine,
} from "@/app/actions/blocking";
import {
  blockingStateToPositions,
  positionsToBlockingState,
  resolveBlockingAtLine,
  type SceneScriptLineDto,
  type ScriptLineBlockingState,
  type ScriptLineType,
} from "@/app/lib/blocking-script";
import ShowCallerDrawer from "@/app/components/show-week/ShowCallerDrawer";
import type { ShowCallerBootstrapDto } from "@/app/lib/show-week-types";
import PasteScriptModal from "./PasteScriptModal";
import ScriptPanel from "./ScriptPanel";
import CueScrubberBar from "./CueScrubberBar";

interface BlockingBoardClientProps {
  tenant: string;
  productionId: number;
  productionTitle: string;
  initialScenes: BlockingSceneItem[];
  cast: BlockingCastMember[];
  canEdit: boolean;
  highlightedPersonIds: number[];
  showCallerData?: ShowCallerBootstrapDto | null;
}

const VIEWBOX_W = 100;
const VIEWBOX_H = 65;
const STAGE_X = 8;
const STAGE_Y = 3.5;
const STAGE_W = 84;
const STAGE_H = 50.5;

const ZONE_GRID: StageZoneKey[][] = [
  ["USL", "USC", "USR"],
  ["CSL", "CS", "CSR"],
  ["DSL", "DSC", "DSR"],
];

const ACTOR_COLORS = [
  "#3b82f6",
  "#10b981",
  "#8b5cf6",
  "#ec4899",
  "#06b6d4",
  "#f97316",
  "#6366f1",
  "#14b8a6",
];

const PIECE_PRESETS: Array<{
  key: string;
  label: string;
  defaultName: string;
  shape: BlockingSetPiece["shape"];
  w: number;
  h: number;
  color: string;
}> = [
  {
    key: "block",
    label: "Acting Block",
    defaultName: "Acting Block",
    shape: "block",
    w: 8,
    h: 8,
    color: "#52525b",
  },
  {
    key: "table",
    label: "Table / Booth",
    defaultName: "Table",
    shape: "rect",
    w: 15,
    h: 8,
    color: "#78350f",
  },
  {
    key: "prop",
    label: "Doghouse / Prop",
    defaultName: "Prop",
    shape: "circle",
    w: 9,
    h: 9,
    color: "#991b1b",
  },
  {
    key: "flat",
    label: "Flat / Drape",
    defaultName: "Flat",
    shape: "rect",
    w: 22,
    h: 3.5,
    color: "#334155",
  },
];

const PIECE_COLORS = [
  "#52525b",
  "#78350f",
  "#991b1b",
  "#334155",
  "#1e3a5f",
  "#14532d",
  "#581c87",
];

const MIC_CHANNELS = Array.from({ length: 16 }, (_, idx) => idx + 1);

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getShortName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return name.slice(0, 10);
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}

function getActorColor(personId: number): string {
  return ACTOR_COLORS[Math.abs(personId) % ACTOR_COLORS.length];
}

function stageToSvg(x: number, y: number): { sx: number; sy: number } {
  return {
    sx: STAGE_X + (x / 100) * STAGE_W,
    sy: STAGE_Y + (y / 100) * STAGE_H,
  };
}

function slugifyFilename(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "production"
  );
}

function triggerTextDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ensureInitialBeat(data: SceneBlockingData): SceneBlockingData {
  if (data.beats && data.beats.length > 0) {
    return {
      ...data,
      micAssignments: data.micAssignments || {},
    };
  }
  return {
    ...data,
    stageConfig: data.stageConfig || {
      widthFt: 36,
      depthFt: 24,
      showGrid: true,
      showApron: true,
    },
    setPieces: data.setPieces || [],
    micAssignments: data.micAssignments || {},
    beats: [
      {
        id: "beat-1",
        order: 1,
        label: "Beat 1: Opening Picture",
        pageRef: "",
        cueLine: "",
        notes: "",
        lightingCue: "",
        soundCueNumber: "",
        soundCueTitle: "",
        audioUrl: "",
        lightingZones: {},
        positions: {},
      },
    ],
  };
}

type DragState =
  | { kind: "actor"; personId: string; offsetX: number; offsetY: number }
  | { kind: "piece"; pieceId: string; offsetX: number; offsetY: number }
  | null;

export default function BlockingBoardClient({
  tenant,
  productionId,
  productionTitle,
  initialScenes,
  cast,
  canEdit,
  highlightedPersonIds,
  showCallerData = null,
}: BlockingBoardClientProps) {
  const highlightedSet = useMemo(
    () => new Set(highlightedPersonIds.map((id) => String(id))),
    [highlightedPersonIds]
  );

  const castById = useMemo(() => {
    const map = new Map<string, BlockingCastMember>();
    for (const member of cast) {
      map.set(String(member.personId), member);
    }
    return map;
  }, [cast]);

  // Merge any existing mic assignments across scenes so the mic plot is shared seamlessly
  const [sharedMicAssignments, setSharedMicAssignments] = useState<
    Record<string, number>
  >(() => {
    const merged: Record<string, number> = {};
    for (const scene of initialScenes) {
      const mics = scene.blockingData?.micAssignments;
      if (mics) {
        Object.assign(merged, mics);
      }
    }
    return merged;
  });

  const [sceneDataMap, setSceneDataMap] = useState<Record<number, SceneBlockingData>>(
    () => {
      const map: Record<number, SceneBlockingData> = {};
      for (const scene of initialScenes) {
        map[scene.id] = ensureInitialBeat(scene.blockingData);
      }
      return map;
    }
  );

  const [scriptLinesMap, setScriptLinesMap] = useState<
    Record<number, SceneScriptLineDto[]>
  >(() => {
    const map: Record<number, SceneScriptLineDto[]> = {};
    for (const scene of initialScenes) {
      map[scene.id] = scene.scriptLines ?? [];
    }
    return map;
  });

  const [selectedSceneId, setSelectedSceneId] = useState<number | null>(
    initialScenes[0]?.id ?? null
  );
  const [beatIndex, setBeatIndex] = useState(0);
  const [activeLineIndex, setActiveLineIndex] = useState(0);
  const [mobileView, setMobileView] = useState<"stage" | "script">("stage");
  const [pasteScriptModalOpen, setPasteScriptModalOpen] = useState(false);
  const [importingScript, setImportingScript] = useState(false);
  const [savingLineKeyframe, setSavingLineKeyframe] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [audioPlayingUrl, setAudioPlayingUrl] = useState<string | null>(null);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [activeWashColor, setActiveWashColor] = useState<string>(
    LIGHTING_WASH_PRESETS[0].color
  );
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiModalTab, setAiModalTab] = useState<"prompt" | "json">("prompt");
  const [jsonImportText, setJsonImportText] = useState("");
  const [copiedKey, setCopiedKey] = useState<"prompt" | "json" | null>(null);
  const [applyingImport, setApplyingImport] = useState(false);

  const [dirtySceneIds, setDirtySceneIds] = useState<Record<number, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [saveToast, setSaveToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [selectedActorId, setSelectedActorId] = useState<string | null>(null);
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);
  const [dragState, setDragState] = useState<DragState>(null);

  const [panelOpen, setPanelOpen] = useState(true);
  const [panelTab, setPanelTab] = useState<"cast" | "notes">(canEdit ? "cast" : "notes");
  const [castSearch, setCastSearch] = useState("");

  const svgRef = useRef<SVGSVGElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);
  const nextIdRef = useRef(1);
  const scriptDragDirtyRef = useRef<ScriptLineBlockingState | null>(null);

  const currentScene = useMemo(
    () => initialScenes.find((s) => s.id === selectedSceneId) ?? null,
    [initialScenes, selectedSceneId]
  );

  const currentData: SceneBlockingData | null = useMemo(() => {
    if (selectedSceneId === null) return null;
    return sceneDataMap[selectedSceneId] ?? null;
  }, [sceneDataMap, selectedSceneId]);

  const beats = useMemo(() => currentData?.beats ?? [], [currentData]);
  const safeBeatIndex = beats.length > 0 ? clamp(beatIndex, 0, beats.length - 1) : 0;
  const currentBeat: BlockingBeat | null = beats[safeBeatIndex] ?? null;
  const prevBeat: BlockingBeat | null =
    safeBeatIndex > 0 ? beats[safeBeatIndex - 1] ?? null : null;

  const currentScriptLines = useMemo(() => {
    if (selectedSceneId === null) return [];
    return scriptLinesMap[selectedSceneId] ?? [];
  }, [scriptLinesMap, selectedSceneId]);

  const hasScriptLines = currentScriptLines.length > 0;
  const safeLineIndex = hasScriptLines
    ? clamp(activeLineIndex, 0, currentScriptLines.length - 1)
    : 0;
  const activeScriptLine = hasScriptLines
    ? currentScriptLines[safeLineIndex] ?? null
    : null;

  const defaultSceneBlockingState = useMemo(() => {
    if (!currentBeat || Object.keys(currentBeat.positions).length === 0) {
      return null;
    }
    return positionsToBlockingState(
      currentBeat.positions,
      castById,
      getActorColor
    );
  }, [currentBeat, castById]);

  const resolvedScriptBlocking = useMemo(() => {
    if (!hasScriptLines) return null;
    return resolveBlockingAtLine(
      currentScriptLines,
      safeLineIndex,
      defaultSceneBlockingState
    );
  }, [hasScriptLines, currentScriptLines, safeLineIndex, defaultSceneBlockingState]);

  const activePositions = useMemo(() => {
    if (hasScriptLines && resolvedScriptBlocking) {
      return blockingStateToPositions(resolvedScriptBlocking.blockingState);
    }
    return currentBeat?.positions ?? {};
  }, [hasScriptLines, resolvedScriptBlocking, currentBeat]);

  const previousPositions = useMemo(() => {
    if (hasScriptLines && resolvedScriptBlocking) {
      if (!resolvedScriptBlocking.isKeyframeOnThisLine) return null;
      return resolvedScriptBlocking.previousBlockingState
        ? blockingStateToPositions(resolvedScriptBlocking.previousBlockingState)
        : null;
    }
    return prevBeat?.positions ?? null;
  }, [hasScriptLines, resolvedScriptBlocking, prevBeat]);

  const stageConfig = currentData?.stageConfig ?? {
    widthFt: 36,
    depthFt: 24,
    showGrid: true,
    showApron: true,
  };

  const effectiveMicAssignments = useMemo(
    () => ({
      ...sharedMicAssignments,
      ...(currentData?.micAssignments || {}),
    }),
    [sharedMicAssignments, currentData]
  );

  const activeMics = useMemo(
    () =>
      getActiveMicsForPositions(
        activePositions,
        effectiveMicAssignments,
        castById
      ),
    [
      activePositions,
      effectiveMicAssignments,
      castById,
    ]
  );

  const isDirty = selectedSceneId !== null && Boolean(dirtySceneIds[selectedSceneId]);

  // Stop audio helper
  const stopAudio = useCallback(() => {
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
    setAudioPlayingUrl(null);
  }, []);

  // Playback timer for Virtual Tech Demo
  useEffect(() => {
    if (!isPlaying || beats.length <= 1) return;
    const timer = window.setInterval(() => {
      setBeatIndex((prev) => (prev + 1) % beats.length);
    }, 2200);
    return () => window.clearInterval(timer);
  }, [isPlaying, beats.length]);

  // Trigger audio cue automatically when stepping beats in Virtual Demo / Play mode
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    const beatAudio = currentBeat?.audioUrl?.trim() || "";

    if (!isPlaying || isMuted) {
      if (!el.paused && isPlaying) {
        el.pause();
      }
      return;
    }

    if (beatAudio) {
      if (el.src !== beatAudio) {
        el.src = beatAudio;
      }
      el.currentTime = 0;
      el.play()
        .then(() => setAudioPlayingUrl(beatAudio))
        .catch(() => {
          // Autoplay may be blocked until user gesture; ignore gracefully
        });
    }
  }, [isPlaying, isMuted, safeBeatIndex, currentBeat?.audioUrl]);

  // Auto-dismiss save toast
  useEffect(() => {
    if (!saveToast) return;
    const timer = window.setTimeout(() => setSaveToast(null), 3000);
    return () => window.clearTimeout(timer);
  }, [saveToast]);

  const updateCurrentData = useCallback(
    (updater: (prev: SceneBlockingData) => SceneBlockingData) => {
      if (!canEdit || selectedSceneId === null) return;
      setSceneDataMap((prevMap) => {
        const existing = prevMap[selectedSceneId];
        if (!existing) return prevMap;
        return {
          ...prevMap,
          [selectedSceneId]: updater(existing),
        };
      });
      setDirtySceneIds((prev) => ({ ...prev, [selectedSceneId]: true }));
    },
    [canEdit, selectedSceneId]
  );

  const handleSave = useCallback(async () => {
    if (!canEdit || selectedSceneId === null || !currentData || saving) return;
    setSaving(true);
    setSaveToast(null);
    const payload: SceneBlockingData = {
      ...currentData,
      micAssignments: effectiveMicAssignments,
    };
    const result = await saveSceneBlockingAction(
      tenant,
      productionId,
      selectedSceneId,
      payload
    );
    setSaving(false);

    if (result.ok) {
      if (result.blockingData) {
        setSceneDataMap((prev) => ({
          ...prev,
          [selectedSceneId]: ensureInitialBeat(result.blockingData!),
        }));
      }
      setDirtySceneIds((prev) => ({ ...prev, [selectedSceneId]: false }));
      setSaveToast({ type: "success", text: "Blocking saved" });
    } else {
      setSaveToast({ type: "error", text: result.error || "Save failed" });
    }
  }, [
    canEdit,
    selectedSceneId,
    currentData,
    effectiveMicAssignments,
    saving,
    tenant,
    productionId,
  ]);

  // Keyboard shortcut Cmd/Ctrl + S
  useEffect(() => {
    if (!canEdit) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSave();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canEdit, handleSave]);

  const clientToStage = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 50, y: 50 };

    let svgX = 50;
    let svgY = 32.5;
    const ctm = svg.getScreenCTM();
    if (ctm) {
      const pt = svg.createSVGPoint();
      pt.x = clientX;
      pt.y = clientY;
      const transformed = pt.matrixTransform(ctm.inverse());
      svgX = transformed.x;
      svgY = transformed.y;
    } else {
      const rect = svg.getBoundingClientRect();
      svgX = ((clientX - rect.left) / Math.max(rect.width, 1)) * VIEWBOX_W;
      svgY = ((clientY - rect.top) / Math.max(rect.height, 1)) * VIEWBOX_H;
    }

    const x = clamp(((svgX - STAGE_X) / STAGE_W) * 100, 0, 100);
    const y = clamp(((svgY - STAGE_Y) / STAGE_H) * 100, 0, 100);
    return {
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
    };
  }, []);

  const handleSceneChange = (nextSceneId: number) => {
    setIsPlaying(false);
    stopAudio();
    setSelectedSceneId(nextSceneId);
    setBeatIndex(0);
    setActiveLineIndex(0);
    setSelectedActorId(null);
    setSelectedPieceId(null);
    setDragState(null);
    scriptDragDirtyRef.current = null;
  };

  // Script line persistence helpers
  const persistActiveLineKeyframe = useCallback(
    async (nextState: ScriptLineBlockingState | null) => {
      if (!canEdit || selectedSceneId === null || !activeScriptLine) return;
      const targetLineId = activeScriptLine.id;
      const targetSceneId = selectedSceneId;

      setScriptLinesMap((prev) => ({
        ...prev,
        [targetSceneId]: (prev[targetSceneId] ?? []).map((l) =>
          l.id === targetLineId ? { ...l, blockingState: nextState } : l
        ),
      }));

      setSavingLineKeyframe(true);
      try {
        const res = await saveLineBlocking(
          tenant,
          productionId,
          targetLineId,
          nextState
        );
        if (!res.ok) {
          setSaveToast({
            type: "error",
            text: res.error || "Failed to save blocking keyframe.",
          });
        } else if (res.line) {
          setScriptLinesMap((prev) => ({
            ...prev,
            [targetSceneId]: (prev[targetSceneId] ?? []).map((l) =>
              l.id === targetLineId ? res.line! : l
            ),
          }));
        }
      } finally {
        setSavingLineKeyframe(false);
      }
    },
    [canEdit, selectedSceneId, activeScriptLine, tenant, productionId]
  );

  const handleImportScript = async (
    rawText: string,
    mode: "replace" | "append"
  ) => {
    if (!canEdit || selectedSceneId === null) return;
    setImportingScript(true);
    try {
      const res = await bulkImportSceneScript(
        tenant,
        productionId,
        selectedSceneId,
        rawText,
        mode
      );
      if (!res.ok || !res.lines) {
        throw new Error(res.error || "Failed to import script lines.");
      }
      setScriptLinesMap((prev) => ({
        ...prev,
        [selectedSceneId]: res.lines!,
      }));
      if (mode === "replace") {
        setActiveLineIndex(0);
      }
      setPasteScriptModalOpen(false);
      setSaveToast({
        type: "success",
        text: `Imported ${res.lines.length} script lines.`,
      });
    } finally {
      setImportingScript(false);
    }
  };

  const handleAddScriptLine = async (input: {
    lineType: ScriptLineType;
    characterName: string | null;
    lineText: string;
  }) => {
    if (!canEdit || selectedSceneId === null) return;
    const res = await upsertScriptLine(tenant, productionId, {
      sceneId: selectedSceneId,
      lineType: input.lineType,
      characterName: input.characterName,
      lineText: input.lineText,
    });
    if (!res.ok || !res.line) {
      setSaveToast({
        type: "error",
        text: res.error || "Failed to add script line.",
      });
      return;
    }
    const newLine = res.line;
    setScriptLinesMap((prev) => {
      const next = [...(prev[selectedSceneId] ?? []), newLine];
      setActiveLineIndex(next.length - 1);
      return { ...prev, [selectedSceneId]: next };
    });
  };

  const handleUpdateScriptLine = async (
    lineId: number,
    input: {
      lineType: ScriptLineType;
      characterName: string | null;
      lineText: string;
    }
  ) => {
    if (!canEdit || selectedSceneId === null) return;
    const res = await upsertScriptLine(tenant, productionId, {
      id: lineId,
      sceneId: selectedSceneId,
      lineType: input.lineType,
      characterName: input.characterName,
      lineText: input.lineText,
    });
    if (!res.ok || !res.line) {
      setSaveToast({
        type: "error",
        text: res.error || "Failed to update script line.",
      });
      return;
    }
    setScriptLinesMap((prev) => ({
      ...prev,
      [selectedSceneId]: (prev[selectedSceneId] ?? []).map((l) =>
        l.id === lineId ? res.line! : l
      ),
    }));
  };

  const handleDeleteScriptLine = async (lineId: number) => {
    if (!canEdit || selectedSceneId === null) return;
    const res = await deleteScriptLine(tenant, productionId, lineId);
    if (!res.ok) {
      setSaveToast({
        type: "error",
        text: res.error || "Failed to delete script line.",
      });
      return;
    }
    setScriptLinesMap((prev) => {
      const next = (prev[selectedSceneId] ?? []).filter((l) => l.id !== lineId);
      setActiveLineIndex((curr) => Math.max(0, Math.min(curr, next.length - 1)));
      return { ...prev, [selectedSceneId]: next };
    });
  };

  // Beat controls
  const handleAddBeat = () => {
    if (!canEdit || !currentData) return;
    setIsPlaying(false);
    stopAudio();
    const basePositions = currentBeat ? { ...currentBeat.positions } : {};
    const baseZones = currentBeat?.lightingZones ? { ...currentBeat.lightingZones } : {};
    const nextOrder = currentData.beats.length + 1;
    const seq = nextIdRef.current++;
    const newBeat: BlockingBeat = {
      id: `beat-${nextOrder}-${seq}`,
      order: nextOrder,
      label: `Beat ${nextOrder}`,
      pageRef: currentBeat?.pageRef || "",
      cueLine: "",
      notes: "",
      lightingCue: currentBeat?.lightingCue || "",
      soundCueNumber: "",
      soundCueTitle: "",
      audioUrl: "",
      lightingZones: baseZones,
      positions: basePositions,
    };
    updateCurrentData((prev) => ({
      ...prev,
      beats: [...prev.beats, newBeat].map((b, idx) => ({ ...b, order: idx + 1 })),
    }));
    setBeatIndex(currentData.beats.length);
  };

  const handleDeleteBeat = () => {
    if (!canEdit || !currentData || currentData.beats.length <= 1) return;
    setIsPlaying(false);
    stopAudio();
    updateCurrentData((prev) => {
      const filtered = prev.beats
        .filter((_, idx) => idx !== safeBeatIndex)
        .map((b, idx) => ({ ...b, order: idx + 1 }));
      return { ...prev, beats: filtered };
    });
    setBeatIndex((prev) => Math.max(0, prev - 1));
  };

  const updateCurrentBeat = (patch: Partial<BlockingBeat>) => {
    updateCurrentData((prev) => ({
      ...prev,
      beats: prev.beats.map((b, idx) =>
        idx === safeBeatIndex ? { ...b, ...patch } : b
      ),
    }));
  };

  // Lighting zone controls
  const toggleLightingZone = (zone: StageZoneKey) => {
    if (!canEdit || !currentBeat) return;
    const currentZones = { ...(currentBeat.lightingZones || {}) };
    if (activeWashColor === "off" || currentZones[zone] === activeWashColor) {
      currentZones[zone] = "off";
    } else {
      currentZones[zone] = activeWashColor;
    }
    updateCurrentBeat({ lightingZones: currentZones });
  };

  const applyWashToAllZones = (color: string) => {
    if (!canEdit || !currentBeat) return;
    const nextZones: Partial<Record<StageZoneKey, string>> = {};
    for (const z of STAGE_ZONE_KEYS) {
      nextZones[z] = color;
    }
    updateCurrentBeat({ lightingZones: nextZones });
  };

  // Mic assignment handler
  const handleMicChange = (personId: string, rawVal: string) => {
    if (!canEdit) return;
    const ch = Number(rawVal);
    setSharedMicAssignments((prev) => {
      const next = { ...prev };
      if (!rawVal || !Number.isFinite(ch) || ch < 1 || ch > 16) {
        delete next[personId];
      } else {
        next[personId] = ch;
      }
      return next;
    });
    updateCurrentData((prev) => {
      const nextMics = { ...(prev.micAssignments || {}), ...sharedMicAssignments };
      if (!rawVal || !Number.isFinite(ch) || ch < 1 || ch > 16) {
        delete nextMics[personId];
      } else {
        nextMics[personId] = ch;
      }
      return {
        ...prev,
        micAssignments: nextMics,
      };
    });
  };

  // Audio upload via /api/upload
  const handleAudioFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !canEdit || !currentBeat) return;

    setUploadingAudio(true);
    setSaveToast(null);
    try {
      const presignRes = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: file.name,
          fileType: file.type,
          tenant,
          folder: "blocking-audio",
          sizeBytes: file.size,
        }),
      });
      const presignData = await presignRes.json();
      if (!presignRes.ok || !presignData?.uploadUrl || !presignData?.publicUrl) {
        throw new Error(presignData?.error || "Could not prepare audio upload.");
      }

      const putRes = await fetch(presignData.uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": presignData.contentType || file.type || "audio/mpeg",
        },
        body: file,
      });
      if (!putRes.ok) {
        throw new Error("Audio upload failed.");
      }

      const defaultTitle = file.name.replace(/\.[^.]+$/, "");
      updateCurrentBeat({
        audioUrl: presignData.publicUrl,
        soundCueTitle: currentBeat.soundCueTitle || defaultTitle,
      });
      setSaveToast({ type: "success", text: `Attached ${file.name}` });
    } catch (err) {
      setSaveToast({
        type: "error",
        text: err instanceof Error ? err.message : "Audio upload failed",
      });
    } finally {
      setUploadingAudio(false);
    }
  };

  // Manual audio cue preview toggle
  const toggleBeatAudioPreview = () => {
    const url = currentBeat?.audioUrl?.trim();
    const el = audioRef.current;
    if (!url || !el) return;

    if (audioPlayingUrl === url && !el.paused) {
      stopAudio();
      return;
    }

    if (el.src !== url) {
      el.src = url;
    }
    el.muted = isMuted;
    el.currentTime = 0;
    el.play()
      .then(() => setAudioPlayingUrl(url))
      .catch(() => {
        setSaveToast({ type: "error", text: "Unable to play audio URL." });
      });
  };

  // Actor placement
  const placeActorOnStage = (
    personId: string,
    customCoords?: { x: number; y: number }
  ) => {
    if (!canEdit || !currentBeat) return;
    const basePositions = hasScriptLines ? activePositions : currentBeat.positions;
    const existingCount = Object.keys(basePositions).length;
    const angle = (existingCount * 137.5 * Math.PI) / 180;
    const radius = existingCount === 0 ? 0 : Math.min(26, 8 + existingCount * 2.4);
    const defaultX = clamp(
      Math.round((50 + Math.cos(angle) * radius) * 10) / 10,
      8,
      92
    );
    const defaultY = clamp(
      Math.round((55 + Math.sin(angle) * (radius * 0.75)) * 10) / 10,
      12,
      90
    );
    const coords = customCoords ?? { x: defaultX, y: defaultY };

    if (hasScriptLines && activeScriptLine) {
      const nextPositions = {
        ...activePositions,
        [personId]: coords,
      };
      const nextBlockingState = positionsToBlockingState(
        nextPositions,
        castById,
        getActorColor,
        activeScriptLine.blockingState?.notes
      );
      void persistActiveLineKeyframe(nextBlockingState);
    } else {
      updateCurrentData((prev) => ({
        ...prev,
        beats: prev.beats.map((b, idx) =>
          idx === safeBeatIndex
            ? {
                ...b,
                positions: {
                  ...b.positions,
                  [personId]: coords,
                },
              }
            : b
        ),
      }));
    }
    setSelectedActorId(personId);
    setSelectedPieceId(null);
  };

  const removeActorFromBeat = (personId: string) => {
    if (!canEdit || !currentBeat) return;
    if (hasScriptLines && activeScriptLine) {
      const nextPositions = { ...activePositions };
      delete nextPositions[personId];
      const nextBlockingState = positionsToBlockingState(
        nextPositions,
        castById,
        getActorColor,
        activeScriptLine.blockingState?.notes
      );
      void persistActiveLineKeyframe(nextBlockingState);
    } else {
      updateCurrentData((prev) => ({
        ...prev,
        beats: prev.beats.map((b, idx) => {
          if (idx !== safeBeatIndex) return b;
          const nextPositions = { ...b.positions };
          delete nextPositions[personId];
          return { ...b, positions: nextPositions };
        }),
      }));
    }
    if (selectedActorId === personId) setSelectedActorId(null);
  };

  // Set pieces
  const addSetPiece = (preset: (typeof PIECE_PRESETS)[number]) => {
    if (!canEdit || !currentData) return;
    const count = currentData.setPieces.length;
    const seq = nextIdRef.current++;
    const newPiece: BlockingSetPiece = {
      id: `piece-${preset.key}-${count + 1}-${seq}`,
      label: preset.defaultName,
      shape: preset.shape,
      x: clamp(50 + ((count % 5) - 2) * 8, 12, 88),
      y: clamp(32 + Math.floor(count / 5) * 12, 12, 85),
      w: preset.w,
      h: preset.h,
      rotation: 0,
      color: preset.color,
    };
    updateCurrentData((prev) => ({
      ...prev,
      setPieces: [...prev.setPieces, newPiece],
    }));
    setSelectedPieceId(newPiece.id);
    setSelectedActorId(null);
  };

  const updateSelectedPiece = (patch: Partial<BlockingSetPiece>) => {
    if (!canEdit || !selectedPieceId) return;
    updateCurrentData((prev) => ({
      ...prev,
      setPieces: prev.setPieces.map((p) =>
        p.id === selectedPieceId ? { ...p, ...patch } : p
      ),
    }));
  };

  const deleteSelectedPiece = () => {
    if (!canEdit || !selectedPieceId) return;
    updateCurrentData((prev) => ({
      ...prev,
      setPieces: prev.setPieces.filter((p) => p.id !== selectedPieceId),
    }));
    setSelectedPieceId(null);
  };

  // Pointer event handlers on SVG
  const handleActorPointerDown = (
    e: React.PointerEvent,
    personId: string,
    pos: { x: number; y: number }
  ) => {
    e.stopPropagation();
    setSelectedActorId(personId);
    setSelectedPieceId(null);
    if (!canEdit || isPlaying) return;

    e.preventDefault();
    const pt = clientToStage(e.clientX, e.clientY);
    svgRef.current?.setPointerCapture?.(e.pointerId);
    setDragState({
      kind: "actor",
      personId,
      offsetX: pos.x - pt.x,
      offsetY: pos.y - pt.y,
    });
  };

  const handlePiecePointerDown = (
    e: React.PointerEvent,
    piece: BlockingSetPiece
  ) => {
    e.stopPropagation();
    setSelectedPieceId(piece.id);
    setSelectedActorId(null);
    if (!canEdit || isPlaying) return;

    e.preventDefault();
    const pt = clientToStage(e.clientX, e.clientY);
    svgRef.current?.setPointerCapture?.(e.pointerId);
    setDragState({
      kind: "piece",
      pieceId: piece.id,
      offsetX: piece.x - pt.x,
      offsetY: piece.y - pt.y,
    });
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragState || !canEdit) return;
    e.preventDefault();
    const pt = clientToStage(e.clientX, e.clientY);
    const nextX = Math.round(clamp(pt.x + dragState.offsetX, 0, 100) * 10) / 10;
    const nextY = Math.round(clamp(pt.y + dragState.offsetY, 0, 100) * 10) / 10;

    if (dragState.kind === "actor") {
      if (hasScriptLines && activeScriptLine && selectedSceneId !== null) {
        const nextPositions = {
          ...activePositions,
          [dragState.personId]: { x: nextX, y: nextY },
        };
        const nextBlockingState = positionsToBlockingState(
          nextPositions,
          castById,
          getActorColor,
          activeScriptLine.blockingState?.notes
        );
        scriptDragDirtyRef.current = nextBlockingState;
        const targetLineId = activeScriptLine.id;
        setScriptLinesMap((prev) => ({
          ...prev,
          [selectedSceneId]: (prev[selectedSceneId] ?? []).map((l) =>
            l.id === targetLineId ? { ...l, blockingState: nextBlockingState } : l
          ),
        }));
      } else {
        updateCurrentData((prev) => ({
          ...prev,
          beats: prev.beats.map((b, idx) =>
            idx === safeBeatIndex
              ? {
                  ...b,
                  positions: {
                    ...b.positions,
                    [dragState.personId]: { x: nextX, y: nextY },
                  },
                }
              : b
          ),
        }));
      }
    } else if (dragState.kind === "piece") {
      updateCurrentData((prev) => ({
        ...prev,
        setPieces: prev.setPieces.map((p) =>
          p.id === dragState.pieceId ? { ...p, x: nextX, y: nextY } : p
        ),
      }));
    }
  };

  const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragState) return;
    const droppedKind = dragState.kind;
    if (svgRef.current?.hasPointerCapture?.(e.pointerId)) {
      svgRef.current.releasePointerCapture(e.pointerId);
    }
    setDragState(null);
    if (droppedKind === "actor") {
      hapticLight();
    }
    if (scriptDragDirtyRef.current) {
      const pendingState = scriptDragDirtyRef.current;
      scriptDragDirtyRef.current = null;
      void persistActiveLineKeyframe(pendingState);
    }
  };

  const handleCanvasDragOver = (e: React.DragEvent<SVGSVGElement>) => {
    if (!canEdit) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };

  const handleCanvasDrop = (e: React.DragEvent<SVGSVGElement>) => {
    if (!canEdit) return;
    e.preventDefault();
    const personId = e.dataTransfer.getData("text/x-blocking-person-id");
    if (!personId) return;
    const pt = clientToStage(e.clientX, e.clientY);
    hapticLight();
    placeActorOnStage(personId, pt);
  };

  // Offline Booth Export data across all scenes (using latest local edits)
  const exportableScenes = useMemo(
    () =>
      initialScenes.map((scene) => ({
        id: scene.id,
        name: scene.name,
        act: scene.act,
        blockingData: sceneDataMap[scene.id] || scene.blockingData,
      })),
    [initialScenes, sceneDataMap]
  );

  const exportStats = useMemo(() => {
    let totalBeats = 0;
    let totalSoundCues = 0;
    const audioFiles: Array<{
      sceneName: string;
      cueNum: string;
      filename: string;
      url: string;
    }> = [];

    for (const s of exportableScenes) {
      for (const b of s.blockingData.beats || []) {
        totalBeats += 1;
        const fname = extractAudioFilename(b.audioUrl);
        if (fname || b.soundCueNumber?.trim() || b.soundCueTitle?.trim()) {
          totalSoundCues += 1;
        }
        if (b.audioUrl?.trim()) {
          audioFiles.push({
            sceneName: s.name,
            cueNum: b.soundCueNumber?.trim() || `Beat ${b.order}`,
            filename: fname || "audio-cue",
            url: b.audioUrl.trim(),
          });
        }
      }
    }

    return {
      totalScenes: exportableScenes.length,
      totalBeats,
      totalSoundCues,
      assignedMics: Object.keys(effectiveMicAssignments).length,
      audioFiles,
    };
  }, [exportableScenes, effectiveMicAssignments]);

  const handleDownloadCsv = () => {
    const csv = buildTechCueSheetCsv(
      exportableScenes,
      castById,
      effectiveMicAssignments
    );
    const base = slugifyFilename(productionTitle);
    triggerTextDownload(`${base}-tech-cue-sheet.csv`, csv, "text/csv;charset=utf-8");
  };

  const handleDownloadQLabScript = () => {
    const script = buildQLabAppleScript(productionTitle, exportableScenes);
    const base = slugifyFilename(productionTitle);
    triggerTextDownload(
      `${base}-qlab-builder.applescript`,
      script,
      "text/plain;charset=utf-8"
    );
  };

  // Zero-cost AI Blocking Prompt & JSON Import/Export
  const aiPromptText = useMemo(() => {
    if (!currentScene || !currentData) return "";
    return buildAiBlockingPrompt({
      productionTitle,
      sceneName: currentScene.name,
      act: currentScene.act,
      cast,
      existingSetPieces: currentData.setPieces,
    });
  }, [productionTitle, currentScene, currentData, cast]);

  const jsonValidation = useMemo(() => {
    if (!jsonImportText.trim()) return null;
    return parseAndValidateBlockingJson(jsonImportText, currentData ?? undefined);
  }, [jsonImportText, currentData]);

  const copyTextToClipboard = useCallback(
    async (text: string, key: "prompt" | "json", toastLabel: string) => {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
        } else {
          const ta = document.createElement("textarea");
          ta.value = text;
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          document.body.removeChild(ta);
        }
        setCopiedKey(key);
        setSaveToast({ type: "success", text: toastLabel });
        window.setTimeout(() => {
          setCopiedKey((prev) => (prev === key ? null : prev));
        }, 2000);
      } catch {
        setSaveToast({
          type: "error",
          text: "Could not access clipboard. Select and copy manually.",
        });
      }
    },
    []
  );

  const handleCopyPrompt = () => {
    if (!aiPromptText) return;
    void copyTextToClipboard(
      aiPromptText,
      "prompt",
      "AI blocking prompt copied to clipboard"
    );
  };

  const handleCopyCurrentSceneJson = () => {
    if (!currentData) return;
    const payload: SceneBlockingData = {
      ...currentData,
      micAssignments: effectiveMicAssignments,
    };
    const json = serializeSceneBlockingJson(payload);
    void copyTextToClipboard(
      json,
      "json",
      "Current scene JSON copied to clipboard"
    );
  };

  const handleApplyImportedJson = async () => {
    if (!canEdit || selectedSceneId === null || !jsonValidation?.ok || applyingImport) {
      return;
    }

    const nextData: SceneBlockingData = {
      ...jsonValidation.data,
      micAssignments: {
        ...effectiveMicAssignments,
        ...(jsonValidation.data.micAssignments || {}),
      },
    };

    setIsPlaying(false);
    stopAudio();
    setSceneDataMap((prev) => ({
      ...prev,
      [selectedSceneId]: ensureInitialBeat(nextData),
    }));
    if (nextData.micAssignments) {
      setSharedMicAssignments(nextData.micAssignments);
    }
    setBeatIndex(0);
    setSelectedActorId(null);
    setSelectedPieceId(null);
    setDirtySceneIds((prev) => ({ ...prev, [selectedSceneId]: true }));

    setApplyingImport(true);
    const result = await saveSceneBlockingAction(
      tenant,
      productionId,
      selectedSceneId,
      nextData
    );
    setApplyingImport(false);

    if (result.ok) {
      if (result.blockingData) {
        setSceneDataMap((prev) => ({
          ...prev,
          [selectedSceneId]: ensureInitialBeat(result.blockingData!),
        }));
      }
      setDirtySceneIds((prev) => ({ ...prev, [selectedSceneId]: false }));
      setSaveToast({
        type: "success",
        text: `Imported & saved ${jsonValidation.summary.beatCount} beat${
          jsonValidation.summary.beatCount === 1 ? "" : "s"
        }`,
      });
      setJsonImportText("");
      setAiModalOpen(false);
    } else {
      setSaveToast({
        type: "error",
        text: result.error
          ? `Applied locally, but save failed: ${result.error}`
          : "Applied locally — click Save to persist changes",
      });
      setAiModalOpen(false);
    }
  };

  const filteredCast = useMemo(() => {
    const q = castSearch.trim().toLowerCase();
    if (!q) return cast;
    return cast.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.roleName.toLowerCase().includes(q)
    );
  }, [cast, castSearch]);

  const selectedPiece = useMemo(
    () => currentData?.setPieces.find((p) => p.id === selectedPieceId) ?? null,
    [currentData, selectedPieceId]
  );

  const selectedActor = useMemo(
    () => (selectedActorId ? castById.get(selectedActorId) ?? null : null),
    [selectedActorId, castById]
  );

  if (initialScenes.length === 0 || !currentData || !currentScene || !currentBeat) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-400">
          {canEdit ? <Layers className="w-7 h-7" /> : <Lock className="w-7 h-7" />}
        </div>
        <h1 className="text-xl font-bold text-white mb-2">
          {canEdit ? "No Scenes Found for Blocking" : "No Shared Blocking Diagrams Yet"}
        </h1>
        <p className="text-sm text-zinc-400 max-w-md mx-auto">
          {canEdit
            ? `Add scenes to ${productionTitle} in the Show Hub before plotting blocking beats.`
            : `The creative team for ${productionTitle} hasn't shared any blocking diagrams with the cast yet. Check back after rehearsal!`}
        </p>
      </div>
    );
  }

  const onStageEntries = Object.entries(activePositions);
  const myHighlightedInScene = onStageEntries.some(([pid]) =>
    highlightedSet.has(pid)
  );
  const litZonesSummary = formatLitZonesSummary(currentBeat.lightingZones);
  const scriptKeyframeCount = currentScriptLines.filter(
    (l) => l.blockingState !== null
  ).length;

  return (
    <div className="flex flex-col min-h-[calc(100vh-4rem)] max-w-[100vw] overflow-x-hidden bg-zinc-950 text-zinc-100 pb-[calc(env(safe-area-inset-bottom)+5.5rem)] lg:pb-4">
      {/* Hidden shared audio player for Virtual Tech Demo */}
      <audio
        ref={audioRef}
        muted={isMuted}
        onEnded={() => setAudioPlayingUrl(null)}
        onPause={() => setAudioPlayingUrl(null)}
        className="hidden"
      />

      {/* TOP TOOLBAR */}
      <header className="border-b border-zinc-800 bg-zinc-900/80 px-3 sm:px-5 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Left: Production badge + Scene selector */}
          <div className="flex items-center gap-2 min-w-0 flex-1 sm:flex-initial">
            <div className="hidden md:flex flex-col pr-2 border-r border-zinc-800">
              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-400">
                Blocking Board
              </span>
              <span className="text-xs font-semibold text-zinc-200 truncate max-w-[160px]">
                {productionTitle}
              </span>
            </div>

            <select
              aria-label="Select Scene"
              value={selectedSceneId ?? ""}
              onChange={(e) => handleSceneChange(Number(e.target.value))}
              className="bg-zinc-950 border border-zinc-700 text-zinc-100 text-sm font-medium rounded-lg px-2.5 py-1.5 min-w-0 max-w-[240px] sm:max-w-[280px] focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {initialScenes.map((scene) => {
                const sData = sceneDataMap[scene.id];
                const shared = sData?.shareWithCast;
                const beatCount = sData?.beats.length ?? 0;
                return (
                  <option key={scene.id} value={scene.id}>
                    {scene.act ? `${scene.act} · ` : ""}
                    {scene.name}
                    {canEdit && shared ? " (Shared)" : ""}
                    {beatCount > 1 ? ` · ${beatCount} beats` : ""}
                  </option>
                );
              })}
            </select>

            {!canEdit && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 whitespace-nowrap">
                <Eye className="w-3 h-3" /> Cast View
              </span>
            )}
          </div>

          {/* Center: Beat Stepper + Play/Stop + Mute */}
          <div className="flex items-center gap-1 bg-zinc-950 border border-zinc-800 rounded-xl p-1">
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                stopAudio();
                setBeatIndex((i) => Math.max(0, i - 1));
              }}
              disabled={safeBeatIndex === 0}
              className="p-1.5 rounded-lg text-zinc-300 hover:bg-zinc-800 disabled:opacity-35 disabled:hover:bg-transparent transition"
              title="Previous Beat"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <span className="px-2 text-xs font-semibold text-zinc-200 tabular-nums whitespace-nowrap">
              Beat {safeBeatIndex + 1} of {beats.length}
            </span>

            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                stopAudio();
                setBeatIndex((i) => Math.min(beats.length - 1, i + 1));
              }}
              disabled={safeBeatIndex >= beats.length - 1}
              className="p-1.5 rounded-lg text-zinc-300 hover:bg-zinc-800 disabled:opacity-35 disabled:hover:bg-transparent transition"
              title="Next Beat"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <div className="w-px h-5 bg-zinc-800 mx-0.5" />

            <button
              type="button"
              onClick={() => {
                if (isPlaying) {
                  setIsPlaying(false);
                  stopAudio();
                } else {
                  setIsPlaying(true);
                }
              }}
              disabled={beats.length <= 1 && !currentBeat.audioUrl}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition disabled:opacity-35 ${
                isPlaying
                  ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                  : "text-zinc-200 hover:bg-zinc-800"
              }`}
              title={isPlaying ? "Stop Virtual Demo" : "Play Virtual Tech Demo"}
            >
              {isPlaying ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span className="hidden sm:inline">Stop</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span className="hidden sm:inline">Demo</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                const nextMuted = !isMuted;
                setIsMuted(nextMuted);
                if (nextMuted) stopAudio();
              }}
              className={`p-1.5 rounded-lg transition ${
                isMuted
                  ? "text-red-400 bg-red-500/10"
                  : audioPlayingUrl
                  ? "text-emerald-400 bg-emerald-500/15 animate-pulse"
                  : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800"
              }`}
              title={isMuted ? "Unmute Audio Cues" : "Mute / Stop Audio"}
            >
              {isMuted ? (
                <VolumeX className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
            </button>

            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={handleAddBeat}
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold bg-blue-600/20 text-blue-300 hover:bg-blue-600/30 border border-blue-500/30 transition"
                  title="Add Beat (copies current positions & lighting)"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Add Beat</span>
                </button>
                {beats.length > 1 && (
                  <button
                    type="button"
                    onClick={handleDeleteBeat}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10 transition"
                    title="Delete Current Beat"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            )}
          </div>

          {/* Right: Show Caller + AI / JSON + Export for Booth + Share + Save + Panel Toggle */}
          <div className="flex items-center gap-1.5">
            {canEdit && (
              <>
                {showCallerData && (
                  <ShowCallerDrawer
                    tenant={tenant}
                    productionId={productionId}
                    productionTitle={productionTitle}
                    scenes={showCallerData.scenes}
                    cast={showCallerData.cast}
                    initialLiveState={showCallerData.liveState}
                    compactTrigger
                  />
                )}
                <button
                  type="button"
                  onClick={() => setPasteScriptModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/35 transition"
                  title="Paste raw script text or JSON for this scene"
                >
                  <FileText className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden sm:inline">Paste Script</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAiModalTab("prompt");
                    setAiModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-zinc-950 hover:bg-zinc-800 text-zinc-200 border border-zinc-700 transition"
                  title="Generate AI Blocking Prompt or Import / Export Scene JSON"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden sm:inline">AI / JSON</span>
                </button>

                <button
                  type="button"
                  onClick={() => setExportModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-zinc-950 hover:bg-zinc-800 text-zinc-200 border border-zinc-700 transition"
                  title="Export Cue Sheet CSV & QLab AppleScript for Offline Booth"
                >
                  <Download className="w-3.5 h-3.5 text-purple-400" />
                  <span className="hidden md:inline">Export for Booth</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    updateCurrentData((prev) => ({
                      ...prev,
                      shareWithCast: !prev.shareWithCast,
                    }))
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${
                    currentData.shareWithCast
                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                      : "bg-zinc-950 text-zinc-400 border-zinc-700 hover:text-zinc-200"
                  }`}
                  title="Allow students and parents to view this scene's blocking"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">
                    {currentData.shareWithCast ? "Shared" : "Share"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={saving}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                    isDirty
                      ? "bg-blue-600 hover:bg-blue-500 text-white shadow-sm shadow-blue-900/40"
                      : "bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                  } disabled:opacity-60`}
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? "Saving..." : isDirty ? "Save*" : "Save"}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setPanelOpen((o) => !o)}
              className="p-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-300 hover:bg-zinc-800 transition"
              title={panelOpen ? "Hide Side Panel" : "Show Side Panel"}
            >
              {panelOpen ? (
                <PanelRightClose className="w-4 h-4" />
              ) : (
                <PanelRightOpen className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {/* Save / upload status toast */}
        {saveToast && (
          <div
            className={`mt-2 inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md ${
              saveToast.type === "success"
                ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                : "bg-red-500/15 text-red-300 border border-red-500/30"
            }`}
          >
            {saveToast.type === "success" ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5" />
            )}
            {saveToast.text}
          </div>
        )}
      </header>

      {/* MOBILE (< lg) SEGMENTED CONTROL: [ Stage | Script ] */}
      <div className="lg:hidden sticky top-0 z-20 border-b border-zinc-800 bg-zinc-950/95 backdrop-blur px-3 py-2">
        <div
          role="tablist"
          aria-label="Blocking View"
          className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mobileView === "stage"}
            onClick={() => setMobileView("stage")}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold transition ${
              mobileView === "stage"
                ? "bg-amber-500 text-zinc-950 shadow-sm"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Stage</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileView === "script"}
            onClick={() => setMobileView("script")}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold transition ${
              mobileView === "script"
                ? "bg-amber-500 text-zinc-950 shadow-sm"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Script</span>
            {currentScriptLines.length > 0 && (
              <span
                className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                  mobileView === "script"
                    ? "bg-zinc-950/20 text-zinc-950"
                    : "bg-zinc-800 text-amber-300"
                }`}
              >
                {currentScriptLines.length}
                {scriptKeyframeCount > 0 ? ` · ${scriptKeyframeCount}●` : ""}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* MAIN WORKSPACE: Left Script Split (lg+) + Stage Canvas + Collapsible Side/Bottom Panel */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 max-w-full">
        {/* LEFT SCRIPT COLUMN (Mobile Script Tab OR Desktop/iPad lg+ Split View) */}
        <section
          className={`${
            mobileView === "script" ? "flex" : "hidden"
          } lg:flex flex-col w-full lg:w-80 xl:w-96 shrink-0 border-b lg:border-b-0 lg:border-r border-zinc-800 min-h-[60vh] lg:min-h-0 lg:max-h-[calc(100vh-8rem)]`}
        >
          <ScriptPanel
            sceneName={currentScene?.name || "Scene"}
            lines={currentScriptLines}
            activeLineIndex={safeLineIndex}
            canEdit={canEdit}
            onSelectLine={(idx, switchToStage) => {
              setActiveLineIndex(idx);
              if (switchToStage) {
                setMobileView("stage");
              }
            }}
            onOpenPasteModal={() => setPasteScriptModalOpen(true)}
            onAddLine={handleAddScriptLine}
            onUpdateLine={handleUpdateScriptLine}
            onDeleteLine={handleDeleteScriptLine}
          />
        </section>

        {/* STAGE COLUMN */}
        <div
          className={`${
            mobileView === "stage" ? "flex" : "hidden"
          } lg:flex flex-1 flex-col p-3 sm:p-4 min-w-0 gap-3`}
        >
          {/* Canvas sub-toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className="text-sm font-bold text-white truncate">
                {currentBeat.label || `Beat ${safeBeatIndex + 1}`}
              </span>
              {currentBeat.pageRef && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                  p. {currentBeat.pageRef}
                </span>
              )}
              {currentBeat.lightingCue && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  LX: {currentBeat.lightingCue}
                </span>
              )}
              {(currentBeat.soundCueNumber || currentBeat.audioUrl) && (
                <button
                  type="button"
                  onClick={toggleBeatAudioPreview}
                  disabled={!currentBeat.audioUrl}
                  className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded border transition ${
                    audioPlayingUrl && audioPlayingUrl === currentBeat.audioUrl
                      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                      : "bg-purple-500/15 text-purple-300 border-purple-500/30 hover:bg-purple-500/25"
                  } disabled:opacity-60`}
                  title={
                    currentBeat.audioUrl
                      ? "Click to preview audio cue"
                      : "No audio file attached yet"
                  }
                >
                  <Music className="w-3 h-3" />
                  <span>
                    {currentBeat.soundCueNumber || "SQ"}
                    {currentBeat.soundCueTitle ? ` · ${currentBeat.soundCueTitle}` : ""}
                  </span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (!canEdit) return;
                  updateCurrentData((prev) => ({
                    ...prev,
                    stageConfig: {
                      ...(prev.stageConfig || stageConfig),
                      showGrid: !stageConfig.showGrid,
                    },
                  }));
                }}
                disabled={!canEdit}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border transition ${
                  stageConfig.showGrid
                    ? "bg-zinc-800 text-zinc-100 border-zinc-700"
                    : "bg-zinc-950 text-zinc-500 border-zinc-800"
                } disabled:opacity-50`}
                title="Toggle 9-Zone Stage Grid"
              >
                <Grid3X3 className="w-3.5 h-3.5" />
                Grid
              </button>

              {canEdit && (
                <>
                  <div className="w-px h-4 bg-zinc-800 mx-0.5 hidden sm:block" />
                  {PIECE_PRESETS.map((preset) => (
                    <button
                      key={preset.key}
                      type="button"
                      onClick={() => addSetPiece(preset)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 transition"
                    >
                      <Box className="w-3 h-3 text-zinc-400" />
                      <span>+ {preset.label}</span>
                    </button>
                  ))}
                </>
              )}
            </div>
          </div>

          {/* Read-only cast callout */}
          {!canEdit && myHighlightedInScene && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs">
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                Your mark is highlighted in <strong>gold</strong>. Tap{" "}
                <strong>Next</strong> or <strong>Demo</strong> to step through your
                blocking transitions.
              </span>
            </div>
          )}

          {/* 2D PROSCENIUM SVG STAGE CANVAS */}
          <div className="relative w-full bg-zinc-900/70 border border-zinc-800 rounded-2xl overflow-hidden shadow-xl">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${VIEWBOX_W} ${VIEWBOX_H}`}
              className="w-full h-auto block select-none no-touch-callout"
              style={{ touchAction: "none" }}
              onContextMenu={(e) => e.preventDefault()}
              onPointerMove={handleSvgPointerMove}
              onPointerUp={handleSvgPointerUp}
              onPointerCancel={handleSvgPointerUp}
              onPointerDown={() => {
                setSelectedActorId(null);
                setSelectedPieceId(null);
              }}
              onDragOver={handleCanvasDragOver}
              onDrop={handleCanvasDrop}
            >
              <defs>
                <marker
                  id="motion-arrow"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="4.5"
                  markerHeight="4.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="rgba(148, 163, 184, 0.75)" />
                </marker>
                <marker
                  id="motion-arrow-gold"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="4.5"
                  markerHeight="4.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="rgba(251, 191, 36, 0.9)" />
                </marker>

                {/* Clip lighting washes neatly to the stage deck */}
                <clipPath id="stage-deck-clip">
                  <rect
                    x={STAGE_X}
                    y={STAGE_Y}
                    width={STAGE_W}
                    height={STAGE_H}
                    rx="0.6"
                  />
                </clipPath>

                {/* Radial wash gradients for any active lighting zones */}
                {STAGE_ZONE_KEYS.map((zoneKey) => {
                  const color = currentBeat.lightingZones?.[zoneKey];
                  if (!color || color === "off") return null;
                  return (
                    <radialGradient
                      key={`grad-${zoneKey}`}
                      id={`wash-grad-${zoneKey}`}
                      cx="50%"
                      cy="50%"
                      r="50%"
                    >
                      <stop offset="0%" stopColor={color} stopOpacity="0.42" />
                      <stop offset="60%" stopColor={color} stopOpacity="0.18" />
                      <stop offset="100%" stopColor={color} stopOpacity="0" />
                    </radialGradient>
                  );
                })}
              </defs>

              {/* Wings background */}
              <rect x={0} y={0} width={VIEWBOX_W} height={VIEWBOX_H} fill="#09090b" />

              {/* Left Wing */}
              <rect
                x={0.5}
                y={STAGE_Y}
                width={STAGE_X - 1}
                height={STAGE_H}
                fill="#18181b"
                stroke="#27272a"
                strokeWidth="0.25"
              />
              <text
                x={STAGE_X / 2}
                y={STAGE_Y + STAGE_H / 2}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="#52525b"
                fontSize="2.1"
                fontWeight="700"
                letterSpacing="0.2"
                transform={`rotate(-90 ${STAGE_X / 2} ${STAGE_Y + STAGE_H / 2})`}
              >
                WING
              </text>

              {/* Right Wing */}
              <rect
                x={STAGE_X + STAGE_W + 0.5}
                y={STAGE_Y}
                width={VIEWBOX_W - (STAGE_X + STAGE_W) - 1}
                height={STAGE_H}
                fill="#18181b"
                stroke="#27272a"
                strokeWidth="0.25"
              />
              <text
                x={STAGE_X + STAGE_W + (VIEWBOX_W - (STAGE_X + STAGE_W)) / 2}
                y={STAGE_Y + STAGE_H / 2}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="#52525b"
                fontSize="2.1"
                fontWeight="700"
                letterSpacing="0.2"
                transform={`rotate(90 ${
                  STAGE_X + STAGE_W + (VIEWBOX_W - (STAGE_X + STAGE_W)) / 2
                } ${STAGE_Y + STAGE_H / 2})`}
              >
                WING
              </text>

              {/* Main Stage Deck */}
              <rect
                x={STAGE_X}
                y={STAGE_Y}
                width={STAGE_W}
                height={STAGE_H}
                fill="#141418"
                stroke="#3f3f46"
                strokeWidth="0.45"
                rx="0.6"
              />

              {/* LIGHTING ZONES RADIAL WASH OVERLAY */}
              <g clipPath="url(#stage-deck-clip)" pointerEvents="none">
                {ZONE_GRID.map((row, rIdx) =>
                  row.map((zoneKey, cIdx) => {
                    const color = currentBeat.lightingZones?.[zoneKey];
                    if (!color || color === "off") return null;
                    const cx = STAGE_X + ((cIdx + 0.5) * STAGE_W) / 3;
                    const cy = STAGE_Y + ((rIdx + 0.5) * STAGE_H) / 3;
                    return (
                      <ellipse
                        key={`wash-${zoneKey}`}
                        cx={cx}
                        cy={cy}
                        rx={STAGE_W / 2.6}
                        ry={STAGE_H / 2.2}
                        fill={`url(#wash-grad-${zoneKey})`}
                        style={{ transition: "opacity 450ms ease" }}
                      />
                    );
                  })
                )}
              </g>

              {/* Upstage label */}
              <text
                x={VIEWBOX_W / 2}
                y={2.2}
                textAnchor="middle"
                fill="#71717a"
                fontSize="1.8"
                fontWeight="700"
                letterSpacing="0.3"
              >
                UPSTAGE / BACK WALL
              </text>

              {/* Apron curve */}
              {stageConfig.showApron && (
                <path
                  d={`M ${STAGE_X} ${STAGE_Y + STAGE_H} Q ${VIEWBOX_W / 2} ${
                    STAGE_Y + STAGE_H + 8
                  } ${STAGE_X + STAGE_W} ${STAGE_Y + STAGE_H} Z`}
                  fill="#18181f"
                  stroke="#3f3f46"
                  strokeWidth="0.35"
                />
              )}

              {/* Proscenium Arch Pillars */}
              <rect
                x={STAGE_X - 1.2}
                y={STAGE_Y + STAGE_H - 1.6}
                width={2.4}
                height={2.4}
                rx="0.3"
                fill="#52525b"
              />
              <rect
                x={STAGE_X + STAGE_W - 1.2}
                y={STAGE_Y + STAGE_H - 1.6}
                width={2.4}
                height={2.4}
                rx="0.3"
                fill="#52525b"
              />

              {/* Audience Label */}
              <text
                x={VIEWBOX_W / 2}
                y={VIEWBOX_H - 1.5}
                textAnchor="middle"
                fill="#a1a1aa"
                fontSize="2.1"
                fontWeight="700"
                letterSpacing="0.45"
              >
                AUDIENCE / HOUSE
              </text>

              {/* 9-Zone Stage Grid */}
              {stageConfig.showGrid && (
                <g pointerEvents="none">
                  <line
                    x1={STAGE_X + STAGE_W / 3}
                    y1={STAGE_Y}
                    x2={STAGE_X + STAGE_W / 3}
                    y2={STAGE_Y + STAGE_H}
                    stroke="#27272a"
                    strokeWidth="0.3"
                    strokeDasharray="1.2 1.2"
                  />
                  <line
                    x1={STAGE_X + (STAGE_W * 2) / 3}
                    y1={STAGE_Y}
                    x2={STAGE_X + (STAGE_W * 2) / 3}
                    y2={STAGE_Y + STAGE_H}
                    stroke="#27272a"
                    strokeWidth="0.3"
                    strokeDasharray="1.2 1.2"
                  />
                  <line
                    x1={STAGE_X}
                    y1={STAGE_Y + STAGE_H / 3}
                    x2={STAGE_X + STAGE_W}
                    y2={STAGE_Y + STAGE_H / 3}
                    stroke="#27272a"
                    strokeWidth="0.3"
                    strokeDasharray="1.2 1.2"
                  />
                  <line
                    x1={STAGE_X}
                    y1={STAGE_Y + (STAGE_H * 2) / 3}
                    x2={STAGE_X + STAGE_W}
                    y2={STAGE_Y + (STAGE_H * 2) / 3}
                    stroke="#27272a"
                    strokeWidth="0.3"
                    strokeDasharray="1.2 1.2"
                  />
                  {ZONE_GRID.map((row, rIdx) =>
                    row.map((label, cIdx) => {
                      const isLit =
                        currentBeat.lightingZones?.[label] &&
                        currentBeat.lightingZones?.[label] !== "off";
                      return (
                        <text
                          key={label}
                          x={STAGE_X + ((cIdx + 0.5) * STAGE_W) / 3}
                          y={STAGE_Y + ((rIdx + 0.5) * STAGE_H) / 3}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fill={isLit ? "rgba(255,255,255,0.4)" : "#3f3f46"}
                          fontSize="2.7"
                          fontWeight="800"
                          letterSpacing="0.2"
                        >
                          {label}
                        </text>
                      );
                    })
                  )}
                </g>
              )}

              {/* SET PIECES LAYER */}
              {currentData.setPieces.map((piece) => {
                const { sx, sy } = stageToSvg(piece.x, piece.y);
                const pw = (piece.w / 100) * STAGE_W;
                const ph = (piece.h / 100) * STAGE_H;
                const isSelected = selectedPieceId === piece.id;
                const fill = piece.color || "#52525b";
                const rotation = piece.rotation || 0;

                return (
                  <g
                    key={piece.id}
                    transform={`translate(${sx}, ${sy}) rotate(${rotation})`}
                    onPointerDown={(e) => handlePiecePointerDown(e, piece)}
                    className={
                      canEdit ? "cursor-grab active:cursor-grabbing" : "cursor-default"
                    }
                  >
                    {piece.shape === "circle" ? (
                      <ellipse
                        cx={0}
                        cy={0}
                        rx={pw / 2}
                        ry={ph / 2}
                        fill={fill}
                        fillOpacity="0.84"
                        stroke={isSelected ? "#60a5fa" : "#a1a1aa"}
                        strokeWidth={isSelected ? "0.6" : "0.3"}
                      />
                    ) : (
                      <rect
                        x={-pw / 2}
                        y={-ph / 2}
                        width={pw}
                        height={ph}
                        rx={piece.shape === "block" ? "0.6" : "0.35"}
                        fill={fill}
                        fillOpacity="0.84"
                        stroke={isSelected ? "#60a5fa" : "#a1a1aa"}
                        strokeWidth={isSelected ? "0.6" : "0.3"}
                      />
                    )}
                    <text
                      x={0}
                      y={0.2}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill="#f4f4f5"
                      fontSize="1.85"
                      fontWeight="700"
                      pointerEvents="none"
                    >
                      {piece.label.slice(0, 18)}
                    </text>
                  </g>
                );
              })}

              {/* MOTION ARROWS (Previous Keyframe / Beat N-1 -> Current) */}
              {previousPositions &&
                onStageEntries.map(([personId, pos]) => {
                  const prevPos = previousPositions[personId];
                  if (!prevPos) return null;
                  const dist = Math.hypot(pos.x - prevPos.x, pos.y - prevPos.y);
                  if (dist < 1.8) return null;

                  const from = stageToSvg(prevPos.x, prevPos.y);
                  const to = stageToSvg(pos.x, pos.y);
                  const dx = to.sx - from.sx;
                  const dy = to.sy - from.sy;
                  const len = Math.hypot(dx, dy);
                  if (len < 3) return null;

                  const shrink = 2.9;
                  const endX = to.sx - (dx / len) * shrink;
                  const endY = to.sy - (dy / len) * shrink;
                  const isHighlighted = !canEdit && highlightedSet.has(personId);

                  return (
                    <g key={`arrow-${personId}`} pointerEvents="none">
                      <circle
                        cx={from.sx}
                        cy={from.sy}
                        r={0.9}
                        fill={
                          isHighlighted
                            ? "rgba(251, 191, 36, 0.55)"
                            : "rgba(148, 163, 184, 0.4)"
                        }
                      />
                      <line
                        x1={from.sx}
                        y1={from.sy}
                        x2={endX}
                        y2={endY}
                        stroke={
                          isHighlighted
                            ? "rgba(251, 191, 36, 0.85)"
                            : "rgba(148, 163, 184, 0.55)"
                        }
                        strokeWidth={isHighlighted ? "0.5" : "0.38"}
                        strokeDasharray="1.1 1.1"
                        markerEnd={
                          isHighlighted
                            ? "url(#motion-arrow-gold)"
                            : "url(#motion-arrow)"
                        }
                      />
                    </g>
                  );
                })}

              {/* ACTOR TOKENS LAYER */}
              {onStageEntries.map(([personId, pos]) => {
                const actor = castById.get(personId);
                const actorName = actor?.name || `Actor #${personId}`;
                const roleLabel = actor?.roleName || "";
                const { sx, sy } = stageToSvg(pos.x, pos.y);
                const isSelected = selectedActorId === personId;
                const isHighlighted = !canEdit && highlightedSet.has(personId);
                const isDraggingThis =
                  dragState?.kind === "actor" && dragState.personId === personId;
                const baseColor = isHighlighted
                  ? "#f59e0b"
                  : getActorColor(Number(personId) || 0);
                const micCh = effectiveMicAssignments[personId];

                return (
                  <g
                    key={`actor-${personId}`}
                    onPointerDown={(e) => handleActorPointerDown(e, personId, pos)}
                    className={
                      canEdit ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
                    }
                    style={{
                      transform: `translate(${sx}px, ${sy}px)`,
                      transition: isDraggingThis
                        ? "none"
                        : "transform 550ms cubic-bezier(0.22, 1, 0.36, 1)",
                    }}
                  >
                    {(isHighlighted || isSelected) && (
                      <circle
                        cx={0}
                        cy={0}
                        r={isHighlighted ? 3.8 : 3.4}
                        fill={
                          isHighlighted
                            ? "rgba(245, 158, 11, 0.28)"
                            : "rgba(96, 165, 250, 0.25)"
                        }
                        stroke={isHighlighted ? "#fbbf24" : "#60a5fa"}
                        strokeWidth="0.45"
                      />
                    )}

                    <circle
                      cx={0}
                      cy={0}
                      r={2.55}
                      fill={baseColor}
                      stroke={isHighlighted ? "#fef08a" : "#ffffff"}
                      strokeWidth={isHighlighted ? "0.55" : "0.35"}
                    />

                    <text
                      x={0}
                      y={0.15}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill={isHighlighted ? "#18181b" : "#ffffff"}
                      fontSize="1.85"
                      fontWeight="800"
                      pointerEvents="none"
                    >
                      {getInitials(actorName)}
                    </text>

                    {/* Tiny Mic Channel pip on top-right of actor token */}
                    {micCh && (
                      <g pointerEvents="none">
                        <circle
                          cx={2.1}
                          cy={-2.1}
                          r={1.15}
                          fill="#10b981"
                          stroke="#09090b"
                          strokeWidth="0.25"
                        />
                        <text
                          x={2.1}
                          y={-2.0}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fill="#052e16"
                          fontSize="1.2"
                          fontWeight="900"
                        >
                          {micCh}
                        </text>
                      </g>
                    )}

                    <rect
                      x={-5.8}
                      y={3.0}
                      width={11.6}
                      height={2.5}
                      rx="1.1"
                      fill={isHighlighted ? "#b45309" : "rgba(9, 9, 11, 0.86)"}
                      stroke={isHighlighted ? "#fbbf24" : "rgba(63, 63, 70, 0.8)"}
                      strokeWidth="0.22"
                      pointerEvents="none"
                    />
                    <text
                      x={0}
                      y={4.35}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill={isHighlighted ? "#fef3c7" : "#f4f4f5"}
                      fontSize="1.5"
                      fontWeight="700"
                      pointerEvents="none"
                    >
                      {getShortName(
                        roleLabel ? roleLabel.split("/")[0].trim() : actorName
                      ).slice(0, 11)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* ACTIVE LINE BANNER + HORIZONTAL CUE SCRUBBER */}
          {hasScriptLines && resolvedScriptBlocking && (
            <CueScrubberBar
              lines={currentScriptLines}
              activeLineIndex={safeLineIndex}
              isKeyframeOnThisLine={resolvedScriptBlocking.isKeyframeOnThisLine}
              canEdit={canEdit}
              savingKeyframe={savingLineKeyframe}
              onSelectLine={(idx) => setActiveLineIndex(idx)}
              onClearKeyframe={() => {
                void persistActiveLineKeyframe(null);
              }}
            />
          )}

          {/* LIVE MIC PLOT STRIP */}
          {(activeMics.length > 0 || canEdit) && (
            <div className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl bg-zinc-900/90 border border-zinc-800 text-xs">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-400 shrink-0">
                <Mic className="w-3.5 h-3.5" />
                Active Mics
              </span>
              {activeMics.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeMics.map((m) => {
                    const isMine = !canEdit && highlightedSet.has(m.personId);
                    return (
                      <span
                        key={`${m.channel}-${m.personId}`}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                          isMine
                            ? "bg-amber-500/20 text-amber-200 border-amber-500/40"
                            : "bg-emerald-500/10 text-emerald-200 border-emerald-500/30"
                        }`}
                      >
                        <span className="font-mono font-bold text-emerald-400">
                          Ch {m.channel}
                        </span>
                        <span>{m.shortLabel}</span>
                      </span>
                    );
                  })}
                </div>
              ) : (
                <span className="text-[11px] text-zinc-500">
                  Assign wireless mic channels (Ch 1–16) in the Cast Tray to see live
                  on-stage mics per beat.
                </span>
              )}
            </div>
          )}

          {/* INLINE INSPECTOR BAR FOR SELECTED SET PIECE OR ACTOR */}
          {canEdit && selectedPiece && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-900 border border-blue-500/40 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-blue-400">
                  Set Piece
                </span>
                <input
                  type="text"
                  value={selectedPiece.label}
                  onChange={(e) => updateSelectedPiece({ label: e.target.value })}
                  className="bg-zinc-950 border border-zinc-700 rounded-md px-2 py-1 text-xs text-white w-36 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  placeholder="Piece label"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateSelectedPiece({
                      rotation: ((selectedPiece.rotation || 0) + 15) % 360,
                    })
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                  title="Rotate +15°"
                >
                  <RotateCw className="w-3 h-3" /> +15°
                </button>
                <div className="flex items-center gap-1">
                  <span className="text-zinc-500">W</span>
                  <input
                    type="number"
                    min={3}
                    max={50}
                    value={Math.round(selectedPiece.w)}
                    onChange={(e) =>
                      updateSelectedPiece({
                        w: clamp(Number(e.target.value) || 8, 3, 50),
                      })
                    }
                    className="w-12 bg-zinc-950 border border-zinc-700 rounded px-1.5 py-0.5 text-xs text-white"
                  />
                  <span className="text-zinc-500">H</span>
                  <input
                    type="number"
                    min={3}
                    max={40}
                    value={Math.round(selectedPiece.h)}
                    onChange={(e) =>
                      updateSelectedPiece({
                        h: clamp(Number(e.target.value) || 8, 3, 40),
                      })
                    }
                    className="w-12 bg-zinc-950 border border-zinc-700 rounded px-1.5 py-0.5 text-xs text-white"
                  />
                </div>
                <div className="flex items-center gap-1">
                  {PIECE_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => updateSelectedPiece({ color: hex })}
                      className={`w-4 h-4 rounded-full border ${
                        selectedPiece.color === hex
                          ? "border-white scale-110"
                          : "border-zinc-700"
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={`Set color ${hex}`}
                    />
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={deleteSelectedPiece}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 font-semibold"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            </div>
          )}

          {selectedActor && selectedActorId && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs">
              <div className="flex items-center gap-2">
                <span
                  className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white"
                  style={{
                    backgroundColor:
                      !canEdit && highlightedSet.has(selectedActorId)
                        ? "#f59e0b"
                        : getActorColor(selectedActor.personId),
                  }}
                >
                  {getInitials(selectedActor.name)}
                </span>
                <div>
                  <span className="font-bold text-white">{selectedActor.name}</span>
                  <span className="text-zinc-400 ml-2">{selectedActor.roleName}</span>
                  {effectiveMicAssignments[selectedActorId] && (
                    <span className="ml-2 text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                      Mic Ch {effectiveMicAssignments[selectedActorId]}
                    </span>
                  )}
                </div>
              </div>

              {canEdit && activePositions[selectedActorId] && (
                <button
                  type="button"
                  onClick={() => removeActorFromBeat(selectedActorId)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-red-500/20 text-zinc-300 hover:text-red-300 transition"
                >
                  <X className="w-3.5 h-3.5" />{" "}
                  {hasScriptLines ? "Remove on This Line" : "Remove from Beat"}
                </button>
              )}
            </div>
          )}
        </div>

        {/* COLLAPSIBLE SIDE / BOTTOM PANEL */}
        {panelOpen && (
          <aside className="w-full lg:w-80 xl:w-96 border-t lg:border-t-0 lg:border-l border-zinc-800 bg-zinc-900/50 flex flex-col shrink-0">
            {/* Panel Tab Switcher */}
            <div className="flex border-b border-zinc-800">
              <button
                type="button"
                onClick={() => setPanelTab("cast")}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold border-b-2 transition ${
                  panelTab === "cast"
                    ? "border-blue-500 text-white bg-zinc-900/60"
                    : "border-transparent text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                Cast & Mics ({onStageEntries.length}/{cast.length})
              </button>
              <button
                type="button"
                onClick={() => setPanelTab("notes")}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold border-b-2 transition ${
                  panelTab === "notes"
                    ? "border-blue-500 text-white bg-zinc-900/60"
                    : "border-transparent text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                Beat & Tech Cues
              </button>
            </div>

            {/* CAST TRAY & MIC ASSIGNMENTS */}
            {panelTab === "cast" && (
              <div className="flex-1 flex flex-col min-h-0 p-3 gap-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={castSearch}
                    onChange={(e) => setCastSearch(e.target.value)}
                    placeholder="Filter cast or role..."
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                {canEdit && (
                  <p className="text-[11px] text-zinc-500">
                    Tap an actor to place on stage, or assign their wireless mic channel
                    (Ch 1–16).
                  </p>
                )}

                <div className="flex-1 overflow-y-auto max-h-[360px] lg:max-h-[calc(100vh-16rem)] space-y-1.5 pr-1">
                  {filteredCast.length === 0 ? (
                    <div className="text-center py-8 text-xs text-zinc-500">
                      No cast members found.
                    </div>
                  ) : (
                    filteredCast.map((member) => {
                      const pid = String(member.personId);
                      const isOnStage = Boolean(activePositions[pid]);
                      const isHighlighted = !canEdit && highlightedSet.has(pid);
                      const micCh = effectiveMicAssignments[pid];

                      return (
                        <div
                          key={pid}
                          draggable={canEdit}
                          onDragStart={(e) => {
                            if (!canEdit) return;
                            e.dataTransfer.setData("text/x-blocking-person-id", pid);
                            e.dataTransfer.effectAllowed = "copy";
                          }}
                          onClick={() => {
                            if (!canEdit) {
                              if (isOnStage) setSelectedActorId(pid);
                              return;
                            }
                            if (isOnStage) {
                              setSelectedActorId(pid);
                              setSelectedPieceId(null);
                            } else {
                              placeActorOnStage(pid);
                            }
                          }}
                          className={`flex items-center justify-between gap-2 p-2 rounded-xl border transition ${
                            isHighlighted
                              ? "bg-amber-500/15 border-amber-500/40"
                              : isOnStage
                              ? "bg-zinc-900 border-blue-500/30"
                              : "bg-zinc-950/70 border-zinc-800/80 hover:border-zinc-700"
                          } ${canEdit || isOnStage ? "cursor-pointer" : "opacity-60"}`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0"
                              style={{
                                backgroundColor: isHighlighted
                                  ? "#f59e0b"
                                  : getActorColor(member.personId),
                              }}
                            >
                              {getInitials(member.name)}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-zinc-100 truncate">
                                {member.name}
                              </div>
                              <div className="text-[11px] text-zinc-400 truncate">
                                {member.roleName}
                              </div>
                            </div>
                          </div>

                          <div
                            className="flex items-center gap-1 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {canEdit && (
                              <select
                                aria-label={`Mic channel for ${member.name}`}
                                value={micCh ?? ""}
                                onChange={(e) => handleMicChange(pid, e.target.value)}
                                className={`bg-zinc-950 border rounded-md px-1.5 py-0.5 text-[10px] font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-500 ${
                                  micCh
                                    ? "border-emerald-500/50 text-emerald-300"
                                    : "border-zinc-800 text-zinc-500"
                                }`}
                              >
                                <option value="">Mic</option>
                                {MIC_CHANNELS.map((ch) => (
                                  <option key={ch} value={ch}>
                                    Ch {ch}
                                  </option>
                                ))}
                              </select>
                            )}

                            {isOnStage ? (
                              <>
                                <span
                                  onClick={() => setSelectedActorId(pid)}
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                    isHighlighted
                                      ? "bg-amber-500/25 text-amber-200"
                                      : "bg-emerald-500/15 text-emerald-300"
                                  }`}
                                >
                                  On
                                </span>
                                {canEdit && (
                                  <button
                                    type="button"
                                    onClick={() => removeActorFromBeat(pid)}
                                    className="p-1 rounded text-zinc-500 hover:text-red-400 hover:bg-red-500/10"
                                    title="Remove from beat"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </>
                            ) : canEdit ? (
                              <button
                                type="button"
                                onClick={() => placeActorOnStage(pid)}
                                className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                              >
                                + Place
                              </button>
                            ) : (
                              <span className="text-[10px] text-zinc-600">Off</span>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* BEAT NOTES + LIGHTING ZONES + AUDIO CUE */}
            {panelTab === "notes" && (
              <div className="flex-1 p-3.5 space-y-4 overflow-y-auto max-h-[520px] lg:max-h-[calc(100vh-11rem)]">
                {canEdit ? (
                  <>
                    {/* Basic Beat Info */}
                    <div className="space-y-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                          Beat Title
                        </label>
                        <input
                          type="text"
                          value={currentBeat.label}
                          onChange={(e) => updateCurrentBeat({ label: e.target.value })}
                          placeholder="e.g., Beat 1: Opening Picture"
                          className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                            Page #
                          </label>
                          <input
                            type="text"
                            value={currentBeat.pageRef || ""}
                            onChange={(e) =>
                              updateCurrentBeat({ pageRef: e.target.value })
                            }
                            placeholder="e.g., 14"
                            className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                            Lighting Cue
                          </label>
                          <input
                            type="text"
                            value={currentBeat.lightingCue || ""}
                            onChange={(e) =>
                              updateCurrentBeat({ lightingCue: e.target.value })
                            }
                            placeholder="e.g., LQ 12"
                            className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                          Cue Line
                        </label>
                        <input
                          type="text"
                          value={currentBeat.cueLine || ""}
                          onChange={(e) =>
                            updateCurrentBeat({ cueLine: e.target.value })
                          }
                          placeholder="Line or music cue that triggers this move..."
                          className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                          Blocking Notes
                        </label>
                        <textarea
                          rows={3}
                          value={currentBeat.notes || ""}
                          onChange={(e) => updateCurrentBeat({ notes: e.target.value })}
                          placeholder="Crosses, sightlines, prop handoffs..."
                          className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500 resize-y"
                        />
                      </div>
                    </div>

                    {/* LIGHTING ZONES SECTION */}
                    <div className="pt-3 border-t border-zinc-800 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-400">
                          <Lightbulb className="w-3.5 h-3.5" />
                          Lighting Zones
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => applyWashToAllZones(activeWashColor)}
                            className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                          >
                            All
                          </button>
                          <button
                            type="button"
                            onClick={() => applyWashToAllZones("off")}
                            className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-400"
                          >
                            Blackout
                          </button>
                        </div>
                      </div>

                      {/* Wash Presets */}
                      <div className="flex flex-wrap gap-1">
                        {LIGHTING_WASH_PRESETS.map((preset) => {
                          const isActive = activeWashColor === preset.color;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => setActiveWashColor(preset.color)}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold border transition ${
                                isActive
                                  ? "border-white text-white bg-zinc-800"
                                  : "border-zinc-800 text-zinc-400 bg-zinc-950 hover:text-zinc-200"
                              }`}
                            >
                              <span
                                className="w-2.5 h-2.5 rounded-full border border-zinc-600"
                                style={{ backgroundColor: preset.swatch }}
                              />
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>

                      {/* 3x3 Clickable Zone Grid */}
                      <div className="grid grid-cols-3 gap-1.5">
                        {STAGE_ZONE_KEYS.map((zone) => {
                          const wash = currentBeat.lightingZones?.[zone];
                          const isLit = Boolean(wash && wash !== "off");
                          return (
                            <button
                              key={zone}
                              type="button"
                              onClick={() => toggleLightingZone(zone)}
                              className="py-2 rounded-lg text-[11px] font-bold border transition"
                              style={{
                                backgroundColor: isLit ? `${wash}33` : "#09090b",
                                borderColor: isLit ? wash : "#27272a",
                                color: isLit ? "#ffffff" : "#71717a",
                              }}
                            >
                              {zone}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* AUDIO / QLAB CUE SECTION */}
                    <div className="pt-3 border-t border-zinc-800 space-y-2.5">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-purple-400">
                        <Music className="w-3.5 h-3.5" />
                        Audio / QLab Cue
                      </span>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-semibold text-zinc-400 mb-1">
                            Sound Cue #
                          </label>
                          <input
                            type="text"
                            value={currentBeat.soundCueNumber || ""}
                            onChange={(e) =>
                              updateCurrentBeat({ soundCueNumber: e.target.value })
                            }
                            placeholder="e.g., SQ-12"
                            className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-purple-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-zinc-400 mb-1">
                            Cue Title
                          </label>
                          <input
                            type="text"
                            value={currentBeat.soundCueTitle || ""}
                            onChange={(e) =>
                              updateCurrentBeat({ soundCueTitle: e.target.value })
                            }
                            placeholder="e.g., Piano Intro"
                            className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-purple-500"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold text-zinc-400 mb-1">
                          Audio URL or Upload (MP3 / WAV)
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            type="url"
                            value={currentBeat.audioUrl || ""}
                            onChange={(e) =>
                              updateCurrentBeat({ audioUrl: e.target.value })
                            }
                            placeholder="https://... or upload ->"
                            className="flex-1 min-w-0 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-purple-500"
                          />
                          <input
                            ref={audioFileInputRef}
                            type="file"
                            accept="audio/*,.mp3,.wav,.m4a,.ogg"
                            onChange={handleAudioFileUpload}
                            className="hidden"
                          />
                          <button
                            type="button"
                            onClick={() => audioFileInputRef.current?.click()}
                            disabled={uploadingAudio}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 border border-purple-500/30 shrink-0 disabled:opacity-50"
                            title="Upload MP3/WAV to Cloud Storage"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>{uploadingAudio ? "..." : "Upload"}</span>
                          </button>
                        </div>
                      </div>

                      {currentBeat.audioUrl && (
                        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs">
                          <button
                            type="button"
                            onClick={toggleBeatAudioPreview}
                            className="inline-flex items-center gap-1.5 text-purple-300 hover:text-purple-200 font-semibold truncate"
                          >
                            {audioPlayingUrl === currentBeat.audioUrl ? (
                              <Square className="w-3 h-3 fill-current shrink-0" />
                            ) : (
                              <Play className="w-3 h-3 fill-current shrink-0" />
                            )}
                            <span className="truncate">
                              {extractAudioFilename(currentBeat.audioUrl) ||
                                "Preview Audio"}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              stopAudio();
                              updateCurrentBeat({ audioUrl: "" });
                            }}
                            className="text-zinc-500 hover:text-red-400 p-0.5"
                            title="Remove audio"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="space-y-3">
                    <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2">
                      <div className="text-xs font-bold text-white">
                        {currentBeat.label}
                      </div>
                      <div className="flex flex-wrap gap-2 text-[11px]">
                        {currentBeat.pageRef && (
                          <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                            Page {currentBeat.pageRef}
                          </span>
                        )}
                        {currentBeat.lightingCue && (
                          <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300">
                            LX: {currentBeat.lightingCue}
                          </span>
                        )}
                        {currentBeat.soundCueNumber && (
                          <span className="px-2 py-0.5 rounded bg-purple-500/15 text-purple-300">
                            {currentBeat.soundCueNumber}
                          </span>
                        )}
                      </div>
                      {litZonesSummary && (
                        <div className="pt-1 border-t border-zinc-800">
                          <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold mb-0.5">
                            Lit Zones
                          </div>
                          <p className="text-xs text-amber-200/90">{litZonesSummary}</p>
                        </div>
                      )}
                      {currentBeat.cueLine && (
                        <div className="pt-1 border-t border-zinc-800">
                          <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold mb-0.5">
                            Cue Line
                          </div>
                          <p className="text-xs text-zinc-200 italic">
                            &ldquo;{currentBeat.cueLine}&rdquo;
                          </p>
                        </div>
                      )}
                      {currentBeat.notes ? (
                        <div className="pt-1 border-t border-zinc-800">
                          <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold mb-0.5">
                            Director&apos;s Notes
                          </div>
                          <p className="text-xs text-zinc-300 whitespace-pre-wrap">
                            {currentBeat.notes}
                          </p>
                        </div>
                      ) : (
                        <p className="text-xs text-zinc-500">
                          No blocking notes for this beat yet.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </aside>
        )}
      </div>

      {/* OFFLINE TECH BOOTH EXPORTER MODAL */}
      {exportModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setExportModalOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-zinc-900 border border-zinc-700 rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800">
              <div>
                <h2 className="text-base font-bold text-white">
                  Export for Tech Booth (Offline)
                </h2>
                <p className="text-xs text-zinc-400">
                  QLab &amp; ETCnomad ready exports for {productionTitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExportModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Summary pills */}
              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="p-2 rounded-xl bg-zinc-950 border border-zinc-800">
                  <div className="text-sm font-bold text-white">
                    {exportStats.totalScenes}
                  </div>
                  <div className="text-[10px] text-zinc-400">Scenes</div>
                </div>
                <div className="p-2 rounded-xl bg-zinc-950 border border-zinc-800">
                  <div className="text-sm font-bold text-white">
                    {exportStats.totalBeats}
                  </div>
                  <div className="text-[10px] text-zinc-400">Beats</div>
                </div>
                <div className="p-2 rounded-xl bg-zinc-950 border border-zinc-800">
                  <div className="text-sm font-bold text-purple-300">
                    {exportStats.totalSoundCues}
                  </div>
                  <div className="text-[10px] text-zinc-400">Sound Cues</div>
                </div>
                <div className="p-2 rounded-xl bg-zinc-950 border border-zinc-800">
                  <div className="text-sm font-bold text-emerald-300">
                    {exportStats.assignedMics}
                  </div>
                  <div className="text-[10px] text-zinc-400">Mics Assigned</div>
                </div>
              </div>

              {/* Export Actions */}
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="w-full flex items-center justify-between p-3.5 rounded-xl bg-zinc-950 hover:bg-zinc-800/80 border border-zinc-800 hover:border-blue-500/40 transition text-left"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-blue-500/15 text-blue-400 flex items-center justify-center shrink-0">
                      <FileSpreadsheet className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-white">
                        Download Tech Cue Sheet (.csv)
                      </div>
                      <div className="text-xs text-zinc-400">
                        All scenes &amp; beats with LX cues, lit zones, sound cues &amp;
                        active mics for ETCnomad / SM binder
                      </div>
                    </div>
                  </div>
                  <Download className="w-4 h-4 text-zinc-400 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={handleDownloadQLabScript}
                  className="w-full flex items-center justify-between p-3.5 rounded-xl bg-zinc-950 hover:bg-zinc-800/80 border border-zinc-800 hover:border-purple-500/40 transition text-left"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-purple-500/15 text-purple-400 flex items-center justify-center shrink-0">
                      <Terminal className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-white">
                        Download QLab Builder Script (.applescript)
                      </div>
                      <div className="text-xs text-zinc-400">
                        Auto-builds Audio Cues in QLab linked to{" "}
                        <code className="text-purple-300">~/Desktop/ShowAudio/</code> for
                        100% offline playback
                      </div>
                    </div>
                  </div>
                  <Download className="w-4 h-4 text-zinc-400 shrink-0" />
                </button>
              </div>

              {/* Offline Audio File Checklist */}
              {exportStats.audioFiles.length > 0 && (
                <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Audio Files to Save in ~/Desktop/ShowAudio/
                  </div>
                  <div className="max-h-32 overflow-y-auto space-y-1">
                    {exportStats.audioFiles.map((item, idx) => (
                      <div
                        key={`${item.url}-${idx}`}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="truncate text-zinc-300">
                          <span className="text-purple-400 font-semibold mr-1.5">
                            {item.cueNum}
                          </span>
                          {item.filename}
                        </span>
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          download={item.filename}
                          className="text-[11px] font-semibold text-blue-400 hover:underline shrink-0"
                        >
                          Download
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* AI BLOCKING PROMPT & JSON IMPORT/EXPORT MODAL */}
      {aiModalOpen && canEdit && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setAiModalOpen(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-zinc-900 border border-zinc-700 rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800 shrink-0">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>AI Blocking Prompt &amp; JSON</span>
                </h2>
                <p className="text-xs text-zinc-400 truncate">
                  {currentScene.act ? `${currentScene.act} · ` : ""}
                  {currentScene.name} — Use with ChatGPT, Claude, or Gemini at zero API cost
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAiModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 shrink-0"
                aria-label="Close AI / JSON modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-zinc-800 bg-zinc-950/60 px-5 pt-2 gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setAiModalTab("prompt")}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition ${
                  aiModalTab === "prompt"
                    ? "border-amber-400 text-amber-300"
                    : "border-transparent text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Generate Prompt
              </button>
              <button
                type="button"
                onClick={() => setAiModalTab("json")}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition ${
                  aiModalTab === "json"
                    ? "border-blue-400 text-blue-300"
                    : "border-transparent text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                Import / Export JSON
              </button>
            </div>

            {/* Tab Content */}
            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {aiModalTab === "prompt" ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-zinc-300">
                      Paste this prompt into any AI assistant along with your script pages or
                      staging ideas, then paste the returned JSON in the{" "}
                      <button
                        type="button"
                        onClick={() => setAiModalTab("json")}
                        className="text-blue-400 hover:underline font-semibold"
                      >
                        Import / Export JSON
                      </button>{" "}
                      tab.
                    </div>
                  </div>

                  {/* Context summary chips */}
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    <span className="px-2.5 py-1 rounded-full bg-zinc-950 border border-zinc-800 text-zinc-300">
                      Stage: <strong className="text-white">0..100 × 0..65</strong>
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-zinc-950 border border-zinc-800 text-zinc-300">
                      Cast IDs included: <strong className="text-white">{cast.length}</strong>
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-zinc-950 border border-zinc-800 text-zinc-300">
                      Existing set pieces:{" "}
                      <strong className="text-white">{currentData.setPieces.length}</strong>
                    </span>
                  </div>

                  {/* Prompt preview */}
                  <textarea
                    readOnly
                    value={aiPromptText}
                    rows={13}
                    aria-label="Generated AI Blocking Prompt"
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 p-3 text-xs font-mono text-zinc-200 leading-relaxed focus:outline-none focus:ring-2 focus:ring-amber-500/50 resize-y"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setAiModalTab("json")}
                      className="text-xs font-semibold text-zinc-400 hover:text-zinc-200 transition"
                    >
                      Already have JSON? Go to Import →
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyPrompt}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-zinc-950 transition shadow-lg shadow-amber-500/15"
                    >
                      {copiedKey === "prompt" ? (
                        <>
                          <Check className="w-4 h-4" />
                          Copied Prompt!
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" />
                          Copy Prompt to Clipboard
                        </>
                      )}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  {/* Export current scene JSON */}
                  <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white">
                        Export Current Scene JSON
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        Copy this scene ({beats.length} beat{beats.length === 1 ? "" : "s"},{" "}
                        {currentData.setPieces.length} set piece
                        {currentData.setPieces.length === 1 ? "" : "s"}) to paste back into an LLM
                        and iterate.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyCurrentSceneJson}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700 transition shrink-0"
                    >
                      {copiedKey === "json" ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          Copied JSON!
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-blue-400" />
                          Copy Current Scene JSON
                        </>
                      )}
                    </button>
                  </div>

                  {/* Import LLM JSON */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="blocking-json-import"
                        className="text-xs font-bold text-white"
                      >
                        Import Scene JSON from LLM
                      </label>
                      {jsonImportText.trim() && (
                        <button
                          type="button"
                          onClick={() => setJsonImportText("")}
                          className="text-[11px] text-zinc-400 hover:text-zinc-200"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <textarea
                      id="blocking-json-import"
                      value={jsonImportText}
                      onChange={(e) => setJsonImportText(e.target.value)}
                      rows={10}
                      placeholder={
                        'Paste raw JSON or ```json ... ``` from ChatGPT, Claude, or Gemini...\n{\n  "setPieces": [...],\n  "beats": [{ "id": "beat-1", "order": 1, "label": "Opening", "positions": { "101": { "x": 50, "y": 32 } } }]\n}'
                      }
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-800 p-3 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
                    />
                  </div>

                  {/* Live Validation Feedback */}
                  {jsonValidation && !jsonValidation.ok && (
                    <div className="flex items-start gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                      <span>{jsonValidation.error}</span>
                    </div>
                  )}

                  {jsonValidation && jsonValidation.ok && (
                    <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
                      <Check className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                      <span>
                        <strong>Valid JSON:</strong> {jsonValidation.summary.beatCount} beat
                        {jsonValidation.summary.beatCount === 1 ? "" : "s"},{" "}
                        {jsonValidation.summary.setPieceCount} set piece
                        {jsonValidation.summary.setPieceCount === 1 ? "" : "s"},{" "}
                        {jsonValidation.summary.uniqueActorsPlaced} actor
                        {jsonValidation.summary.uniqueActorsPlaced === 1 ? "" : "s"} placed
                      </span>
                    </div>
                  )}

                  {/* Apply Action */}
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setAiModalOpen(false)}
                      className="px-3.5 py-2 rounded-xl text-xs font-semibold text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!jsonValidation?.ok || applyingImport}
                      onClick={handleApplyImportedJson}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:hover:bg-blue-600 text-white transition"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {applyingImport ? "Applying & Saving..." : "Apply to Scene"}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* PASTE SCRIPT MODAL */}
      <PasteScriptModal
        open={pasteScriptModalOpen}
        sceneName={currentScene?.name || "Scene"}
        existingLineCount={currentScriptLines.length}
        importing={importingScript}
        onClose={() => setPasteScriptModalOpen(false)}
        onImport={handleImportScript}
      />
    </div>
  );
}
