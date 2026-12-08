"use client";

import React, { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PDFDocument } from "pdf-lib";
import {
  AlertCircle,
  BookOpen,
  Boxes,
  CheckCircle2,
  FileUp,
  Loader2,
  Music,
  Sparkles,
  Upload,
  Users,
  X,
} from "lucide-react";
import type { ScriptCharacter } from "@/src/types/script";
import type {
  ScriptIngestionProgressEvent,
  ScriptIngestionSummary,
} from "@/app/lib/script-pdf-ingestion";

export interface CompletedIngestionSummary extends ScriptIngestionSummary {
  scenesSyncedCount?: number;
  linesSyncedCount?: number;
  rolesCreatedCount?: number;
  rolesMatchedCount?: number;
}

interface ScriptPdfUploadDropzoneProps {
  tenant: string;
  productionId: number;
  productionTitle: string;
  isReplaceMode?: boolean;
  onComplete?: (summary: CompletedIngestionSummary) => void;
  onClose?: () => void;
}

const MAX_PDF_BYTES = 50 * 1024 * 1024; // 50 MB

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function parseSseEventsFromBuffer(buffer: string): {
  events: Array<{ event: string; data: string }>;
  remaining: string;
} {
  const normalized = buffer.replace(/\r\n/g, "\n");
  const blocks = normalized.split("\n\n");
  const remaining = blocks.pop() ?? "";
  const events: Array<{ event: string; data: string }> = [];

  for (const block of blocks) {
    const trimmed = block.trim();
    if (!trimmed) continue;
    let eventName = "message";
    const dataLines: string[] = [];

    for (const line of trimmed.split("\n")) {
      if (line.startsWith("event:")) {
        eventName = line.slice("event:".length).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice("data:".length).trim());
      }
    }

    if (dataLines.length > 0) {
      events.push({
        event: eventName,
        data: dataLines.join("\n"),
      });
    }
  }

  return { events, remaining };
}

export default function ScriptPdfUploadDropzone({
  tenant,
  productionId,
  productionTitle,
  isReplaceMode = false,
  onComplete,
  onClose,
}: ScriptPdfUploadDropzoneProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewPageCount, setPreviewPageCount] = useState<number | null>(null);
  const [inspectingPdf, setInspectingPdf] = useState(false);

  const [syncScenes, setSyncScenes] = useState(true);
  const [populateRoles, setPopulateRoles] = useState(true);
  const [geminiModel, setGeminiModel] = useState<
    "gemini-2.5-flash" | "gemini-2.5-pro"
  >("gemini-2.5-flash");

  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] =
    useState<ScriptIngestionProgressEvent | null>(null);
  const [completedSummary, setCompletedSummary] =
    useState<CompletedIngestionSummary | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const resolveTenantHref = useCallback(
    (subPath: string) => {
      if (
        typeof window !== "undefined" &&
        tenant &&
        window.location.pathname.startsWith(`/${tenant}/`)
      ) {
        return `/${tenant}${subPath}`;
      }
      return subPath;
    },
    [tenant]
  );

  const handleSelectFile = useCallback(async (file: File | null) => {
    setErrorMessage(null);
    setCompletedSummary(null);
    setProgress(null);
    setPreviewPageCount(null);

    if (!file) {
      setSelectedFile(null);
      return;
    }

    const isPdf =
      file.type === "application/pdf" ||
      file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      setSelectedFile(null);
      setErrorMessage("Please select a valid PDF file (.pdf).");
      return;
    }

    if (file.size <= 0) {
      setSelectedFile(null);
      setErrorMessage("Selected PDF file is empty.");
      return;
    }

    if (file.size > MAX_PDF_BYTES) {
      setSelectedFile(null);
      setErrorMessage("PDF exceeds the 50 MB upload limit.");
      return;
    }

    setSelectedFile(file);
    setInspectingPdf(true);
    try {
      const buf = await file.arrayBuffer();
      const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
      setPreviewPageCount(doc.getPageCount());
    } catch {
      // Allow server-side pdfjs-dist to attempt parsing even if pdf-lib preview fails
      setPreviewPageCount(null);
    } finally {
      setInspectingPdf(false);
    }
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setDragActive(false);
      if (uploading) return;
      const droppedFile = e.dataTransfer.files?.[0] ?? null;
      void handleSelectFile(droppedFile);
    },
    [handleSelectFile, uploading]
  );

  const handleStartIngestion = useCallback(async () => {
    if (!selectedFile || uploading) return;

    setUploading(true);
    setErrorMessage(null);
    setCompletedSummary(null);
    setProgress({
      stage: "extracting",
      message: "Uploading PDF & extracting pages...",
      currentPage: 0,
      totalPages: previewPageCount ?? 0,
      scenesDetected: 0,
      charactersDetected: [],
      scannedFallbackPages: [],
    });

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("tenant", tenant);
      formData.append("showTitle", productionTitle);
      formData.append("syncScenes", String(syncScenes));
      formData.append("populateRoles", String(populateRoles));
      formData.append("model", geminiModel);

      const res = await fetch(
        `/api/productions/${productionId}/script/upload?tenant=${encodeURIComponent(
          tenant
        )}`,
        {
          method: "POST",
          body: formData,
        }
      );

      if (!res.ok) {
        let message = `Upload failed (HTTP ${res.status}).`;
        try {
          const errJson = (await res.json()) as { error?: string };
          if (errJson?.error) message = errJson.error;
        } catch {
          // Ignore non-JSON error body
        }
        throw new Error(message);
      }

      if (!res.body) {
        throw new Error("Streaming response body unavailable.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = "";
      let receivedComplete = false;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        sseBuffer += decoder.decode(value, { stream: true });
        const parsed = parseSseEventsFromBuffer(sseBuffer);
        sseBuffer = parsed.remaining;

        for (const evt of parsed.events) {
          if (evt.event === "progress") {
            const payload = JSON.parse(
              evt.data
            ) as ScriptIngestionProgressEvent;
            setProgress(payload);
          } else if (evt.event === "complete") {
            const payload = JSON.parse(evt.data) as {
              summary: CompletedIngestionSummary;
            };
            receivedComplete = true;
            setCompletedSummary(payload.summary);
            onComplete?.(payload.summary);
          } else if (evt.event === "error") {
            const payload = JSON.parse(evt.data) as { error?: string };
            throw new Error(
              payload.error || "Script PDF ingestion failed on server."
            );
          }
        }
      }

      if (!receivedComplete) {
        throw new Error(
          "Connection closed before script ingestion completed. Please try again."
        );
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Unexpected error during PDF ingestion."
      );
    } finally {
      setUploading(false);
    }
  }, [
    geminiModel,
    onComplete,
    populateRoles,
    previewPageCount,
    productionId,
    productionTitle,
    selectedFile,
    syncScenes,
    tenant,
    uploading,
  ]);

  const progressPercent = React.useMemo(() => {
    if (completedSummary) return 100;
    if (!progress) return 0;
    if (progress.stage === "persisting" || progress.stage === "assembling") {
      return 95;
    }
    if (progress.totalPages > 0) {
      return Math.max(
        6,
        Math.min(92, Math.round((progress.currentPage / progress.totalPages) * 90))
      );
    }
    return 8;
  }, [completedSummary, progress]);

  const handleOpenInScriptReader = useCallback(() => {
    router.refresh();
    onClose?.();
  }, [onClose, router]);

  return (
    <div
      data-testid="script-pdf-upload-dropzone"
      className="bg-zinc-900 border border-white/10 rounded-3xl p-5 sm:p-7 text-left space-y-5 shadow-2xl"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-[10px] font-black uppercase tracking-widest">
            <Sparkles size={11} />
            AI Script Ingestion Pipeline
          </div>
          <h2 className="text-lg sm:text-xl font-black tracking-tight text-white">
            {isReplaceMode ? "Import / Replace Script PDF" : "Import Script PDF"}
          </h2>
          <p className="text-xs text-zinc-400">
            Drop a play or musical libretto PDF for{" "}
            <span className="text-zinc-200 font-semibold">
              {productionTitle}
            </span>
            . Pages are parsed with Gemini Structured Outputs into acts, scenes,
            dialogue, lyrics, and song cues.
          </p>
        </div>

        {onClose && !uploading && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close PDF importer"
            className="p-2 rounded-xl bg-zinc-950/80 border border-white/10 text-zinc-400 hover:text-white transition-colors"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Post-parse review summary */}
      {completedSummary ? (
        <div
          data-testid="script-pdf-upload-summary"
          className="space-y-5 rounded-2xl bg-zinc-950/80 border border-emerald-500/30 p-5"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <CheckCircle2 size={20} className="text-emerald-400" />
            </div>
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-emerald-300">
                Script Ingested &amp; Saved to PostgreSQL
              </p>
              <p className="text-sm font-bold text-white">
                {completedSummary.showTitle} · {completedSummary.totalPages} PDF
                pages processed
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl bg-zinc-900 border border-white/10 p-3">
              <p className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
                Acts &amp; Scenes
              </p>
              <p className="text-lg font-black text-white mt-0.5">
                {completedSummary.actsCount}A · {completedSummary.scenesCount}S
              </p>
            </div>

            <div className="rounded-xl bg-zinc-900 border border-white/10 p-3">
              <p className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
                Dialogue &amp; Lyrics
              </p>
              <p className="text-lg font-black text-white mt-0.5">
                {completedSummary.dialogueCount + completedSummary.lyricsCount}
              </p>
              <p className="text-[10px] text-zinc-500">
                {completedSummary.dialogueCount} spoken ·{" "}
                {completedSummary.lyricsCount} sung
              </p>
            </div>

            <div className="rounded-xl bg-zinc-900 border border-white/10 p-3">
              <p className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
                Musical Cues
              </p>
              <p className="text-lg font-black text-emerald-300 mt-0.5 flex items-center gap-1.5">
                <Music size={14} />
                {completedSummary.musicalCuesCount}
              </p>
            </div>

            <div className="rounded-xl bg-zinc-900 border border-white/10 p-3">
              <p className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
                Characters
              </p>
              <p className="text-lg font-black text-sky-300 mt-0.5 flex items-center gap-1.5">
                <Users size={14} />
                {completedSummary.characters.length}
              </p>
              {typeof completedSummary.rolesCreatedCount === "number" && (
                <p className="text-[10px] text-zinc-500">
                  +{completedSummary.rolesCreatedCount} new roles added
                </p>
              )}
            </div>
          </div>

          {completedSummary.characters.length > 0 && (
            <div className="space-y-2">
              <p className="text-[10px] font-black uppercase tracking-widest text-zinc-400">
                Detected Cast Characters ({completedSummary.characters.length})
              </p>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
                {completedSummary.characters.map((ch: ScriptCharacter) => (
                  <span
                    key={ch.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-900 border border-white/10 text-[11px] font-bold text-zinc-200"
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: ch.badgeColor }}
                    />
                    {ch.scriptName}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              data-testid="open-in-script-reader-cta"
              onClick={handleOpenInScriptReader}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-black uppercase tracking-wider transition-colors shadow-lg"
            >
              <BookOpen size={15} />
              Open in Script Reader
            </button>

            <Link
              href={resolveTenantHref(
                `/production/${productionId}/blocking?view=3d`
              )}
              data-testid="open-in-3d-blocking-cta"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black uppercase tracking-wider transition-colors shadow-lg"
            >
              <Boxes size={15} />
              Open in 3D Blocking
            </Link>

            <button
              type="button"
              onClick={() => {
                setCompletedSummary(null);
                setSelectedFile(null);
                setPreviewPageCount(null);
                setProgress(null);
              }}
              className="px-3.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-bold text-zinc-300 transition-colors"
            >
              Import Another PDF
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Drag-and-Drop Zone */}
          <div
            role="button"
            tabIndex={uploading ? -1 : 0}
            onDragEnter={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (!uploading) setDragActive(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (!uploading) setDragActive(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setDragActive(false);
            }}
            onDrop={handleDrop}
            onClick={() => {
              if (!uploading) fileInputRef.current?.click();
            }}
            onKeyDown={(e) => {
              if (!uploading && (e.key === "Enter" || e.key === " ")) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`relative rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center transition-all cursor-pointer ${
              dragActive
                ? "border-emerald-400 bg-emerald-500/10"
                : selectedFile
                ? "border-emerald-500/40 bg-zinc-950/70"
                : "border-white/15 bg-zinc-950/50 hover:border-white/30 hover:bg-zinc-950/80"
            } ${uploading ? "pointer-events-none opacity-80" : ""}`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              data-testid="script-pdf-file-input"
              className="hidden"
              disabled={uploading}
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                void handleSelectFile(f);
                e.target.value = "";
              }}
            />

            <div className="flex flex-col items-center justify-center space-y-2.5">
              <div className="w-12 h-12 rounded-2xl bg-zinc-900 border border-white/10 flex items-center justify-center">
                <FileUp
                  size={22}
                  className={
                    selectedFile ? "text-emerald-400" : "text-zinc-400"
                  }
                />
              </div>

              {selectedFile ? (
                <div className="space-y-1">
                  <p className="text-sm font-black text-white break-all">
                    {selectedFile.name}
                  </p>
                  <p className="text-xs font-semibold text-emerald-300">
                    {formatBytes(selectedFile.size)}
                    {inspectingPdf
                      ? " · Inspecting pages..."
                      : previewPageCount !== null
                      ? ` · ${previewPageCount} page${
                          previewPageCount === 1 ? "" : "s"
                        }`
                      : ""}
                  </p>
                  {!uploading && (
                    <p className="text-[11px] text-zinc-500">
                      Click or drop another PDF to replace selection
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-1">
                  <p className="text-sm font-bold text-white">
                    Drag &amp; drop your script PDF here, or{" "}
                    <span className="text-emerald-400 underline underline-offset-2">
                      browse files
                    </span>
                  </p>
                  <p className="text-xs text-zinc-500">
                    Supports digital text PDFs &amp; scanned librettos up to 50
                    MB
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Options Row */}
          {!uploading && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-2xl bg-zinc-950/60 border border-white/10 p-3.5 text-xs">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncScenes}
                  onChange={(e) => setSyncScenes(e.target.checked)}
                  className="mt-0.5 rounded border-white/20 bg-zinc-900 text-emerald-500"
                />
                <span className="text-zinc-300 leading-snug">
                  <strong className="text-white block">
                    Sync to 3D Blocking
                  </strong>
                  Create scenes, lines &amp; song cue beats
                </span>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={populateRoles}
                  onChange={(e) => setPopulateRoles(e.target.checked)}
                  className="mt-0.5 rounded border-white/20 bg-zinc-900 text-emerald-500"
                />
                <span className="text-zinc-300 leading-snug">
                  <strong className="text-white block">
                    Auto-Populate Roles
                  </strong>
                  Add missing characters to Blueprint Roles
                </span>
              </label>

              <div className="space-y-1">
                <label
                  htmlFor="gemini-script-model"
                  className="text-[10px] font-black uppercase tracking-wider text-zinc-400 block"
                >
                  Gemini Model
                </label>
                <select
                  id="gemini-script-model"
                  value={geminiModel}
                  onChange={(e) =>
                    setGeminiModel(
                      e.target.value as "gemini-2.5-flash" | "gemini-2.5-pro"
                    )
                  }
                  className="w-full rounded-xl bg-zinc-900 border border-white/15 px-2.5 py-1.5 text-xs font-bold text-white"
                >
                  <option value="gemini-2.5-flash">
                    Gemini 2.5 Flash (Fast)
                  </option>
                  <option value="gemini-2.5-pro">
                    Gemini 2.5 Pro (Deep Scan)
                  </option>
                </select>
              </div>
            </div>
          )}

          {/* Live Streaming Progress Panel */}
          {uploading && progress && (
            <div
              data-testid="script-pdf-upload-progress"
              className="rounded-2xl bg-zinc-950/90 border border-white/10 p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Loader2
                    size={16}
                    className="text-emerald-400 animate-spin shrink-0"
                  />
                  <p className="text-xs font-bold text-white truncate">
                    {progress.message}
                  </p>
                </div>
                <span className="text-xs font-black text-emerald-300 tabular-nums shrink-0">
                  {progressPercent}%
                </span>
              </div>

              <div className="w-full h-2 rounded-full bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 to-sky-400 transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-400">
                {progress.activeAct && (
                  <span>
                    Active:{" "}
                    <strong className="text-zinc-200">
                      Act {progress.activeAct}
                      {progress.activeScene ? ` · ${progress.activeScene}` : ""}
                    </strong>
                  </span>
                )}
                <span>
                  Scenes:{" "}
                  <strong className="text-zinc-200">
                    {progress.scenesDetected}
                  </strong>
                </span>
                <span>
                  Characters:{" "}
                  <strong className="text-zinc-200">
                    {progress.charactersDetected.length}
                  </strong>
                </span>
                {progress.scannedFallbackPages.length > 0 && (
                  <span className="text-amber-300">
                    {progress.scannedFallbackPages.length} scanned page
                    {progress.scannedFallbackPages.length === 1 ? "" : "s"} via
                    PDF vision
                  </span>
                )}
              </div>

              {progress.charactersDetected.length > 0 && (
                <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto pt-1">
                  {progress.charactersDetected.map((name) => (
                    <span
                      key={name}
                      className="px-2 py-0.5 rounded-full bg-zinc-900 border border-white/10 text-[10px] font-bold text-zinc-300"
                    >
                      {name}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-2xl bg-red-500/10 border border-red-500/30 p-3.5 text-xs text-red-200"
            >
              <AlertCircle size={16} className="text-red-400 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3">
            {isReplaceMode && (
              <p className="text-[11px] text-amber-300/90 mr-auto">
                Importing a new PDF replaces the published script text while
                preserving existing 3D stage set pieces &amp; actor marks.
              </p>
            )}
            <button
              type="button"
              data-testid="start-script-pdf-ingest-btn"
              disabled={!selectedFile || uploading}
              onClick={() => void handleStartIngestion()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 text-xs font-black uppercase tracking-wider transition-colors shadow-lg"
            >
              {uploading ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  Parsing with Gemini...
                </>
              ) : (
                <>
                  <Upload size={14} />
                  {isReplaceMode ? "Parse & Replace Script" : "Parse Script PDF"}
                </>
              )}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
