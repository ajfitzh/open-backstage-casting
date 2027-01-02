"use client";

import React, { useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Ruler, Upload, X } from "lucide-react";
import {
  DEFAULT_SET_TRACK_STAGE_DEPTH_FT,
  DEFAULT_SET_TRACK_STAGE_WIDTH_FT,
  DEFAULT_WING_PORTALS_PER_SIDE,
  SAMPLE_NEWSIES_SET_TRACK,
  compileSetTrackImport,
  type CompiledSetTrack,
} from "@/app/lib/set-piece-track";

export interface SetTrackImportModalProps {
  open: boolean;
  onClose: () => void;
  activeSceneName: string;
  onApply: (compiled: CompiledSetTrack) => void;
}

export function SetTrackImportModal({
  open,
  onClose,
  activeSceneName,
  onApply,
}: SetTrackImportModalProps) {
  const [stageWidthFt, setStageWidthFt] = useState(String(DEFAULT_SET_TRACK_STAGE_WIDTH_FT));
  const [stageDepthFt, setStageDepthFt] = useState(String(DEFAULT_SET_TRACK_STAGE_DEPTH_FT));
  const [wingPortals, setWingPortals] = useState(String(DEFAULT_WING_PORTALS_PER_SIDE));
  const [calibrationMode, setCalibrationMode] = useState<
    "none" | "proscenium_width" | "reference_piece"
  >("none");
  const [calibrationValueFt, setCalibrationValueFt] = useState("40");
  const [calibrationPieceId, setCalibrationPieceId] = useState("stairs-main");
  const [rawJson, setRawJson] = useState("");

  const preview = useMemo<{
    compiled: CompiledSetTrack | null;
    error: string | null;
  }>(() => {
    if (!rawJson.trim()) return { compiled: null, error: null };
    try {
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      const w = Number(stageWidthFt);
      const d = Number(stageDepthFt);
      const portals = Number(wingPortals);
      const merged: Record<string, unknown> = {
        ...parsed,
        stageFrame: {
          ...(parsed.stageFrame && typeof parsed.stageFrame === "object"
            ? (parsed.stageFrame as Record<string, unknown>)
            : {}),
          ...(Number.isFinite(w) && w >= 12 ? { widthFt: w } : {}),
          ...(Number.isFinite(d) && d >= 10 ? { depthFt: d } : {}),
          ...(Number.isFinite(portals) && portals >= 1 ? { wingPortalsPerSide: Math.round(portals) } : {}),
        },
      };
      if (calibrationMode !== "none") {
        const refVal = Number(calibrationValueFt);
        if (Number.isFinite(refVal) && refVal > 0) {
          merged.calibration = {
            mode: calibrationMode,
            referenceValueFt: refVal,
            ...(calibrationMode === "reference_piece"
              ? {
                  referencePieceId: calibrationPieceId.trim() || undefined,
                  referenceDimension: "widthFt",
                  label: `${calibrationPieceId.trim() || "Reference"} width = ${refVal} ft`,
                }
              : { label: `Proscenium = ${refVal} ft` }),
          };
        }
      }
      return { compiled: compileSetTrackImport(merged), error: null };
    } catch (err) {
      return {
        compiled: null,
        error: err instanceof Error ? err.message : "Invalid set track JSON.",
      };
    }
  }, [rawJson, stageWidthFt, stageDepthFt, wingPortals, calibrationMode, calibrationValueFt, calibrationPieceId]);

  if (!open) return null;

  function handleLoadSample() {
    setRawJson(JSON.stringify(SAMPLE_NEWSIES_SET_TRACK, null, 2));
    setCalibrationMode("reference_piece");
    setCalibrationPieceId("stairs-main");
    setCalibrationValueFt("3.5");
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((txt) => setRawJson(txt)).catch(() => undefined);
  }

  function handleApply() {
    if (!preview.compiled) return;
    onApply(preview.compiled);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl space-y-4 rounded-2xl border border-zinc-800 bg-zinc-950 p-5 text-zinc-100 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">Import Set Track (JSON)</h2>
            <p className="text-xs text-zinc-400">
              Load multi-scene wagons, wedges, stairs, and mid-scene CW/CCW rotations. Unmatched scenes apply to{" "}
              <span className="font-semibold text-zinc-200">{activeSceneName}</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Stage Width (ft)</span>
            <input
              type="number"
              min={12}
              max={120}
              value={stageWidthFt}
              onChange={(e) => setStageWidthFt(e.target.value)}
              className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Stage Depth (ft)</span>
            <input
              type="number"
              min={10}
              max={80}
              value={stageDepthFt}
              onChange={(e) => setStageDepthFt(e.target.value)}
              className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zinc-400">Wing Portals / Side</span>
            <input
              type="number"
              min={1}
              max={6}
              value={wingPortals}
              onChange={(e) => setWingPortals(e.target.value)}
              className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100"
            />
          </label>
        </div>

        <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
            <Ruler className="h-3.5 w-3.5 text-sky-400" />
            Calibration Ruler (optional)
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={calibrationMode}
              onChange={(e) =>
                setCalibrationMode(
                  e.target.value as "none" | "proscenium_width" | "reference_piece"
                )
              }
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-100"
            >
              <option value="none">No rescaling (1:1)</option>
              <option value="proscenium_width">Scale by Proscenium Width</option>
              <option value="reference_piece">Scale by Reference Piece Width</option>
            </select>
            {calibrationMode === "reference_piece" && (
              <input
                type="text"
                value={calibrationPieceId}
                onChange={(e) => setCalibrationPieceId(e.target.value)}
                placeholder="Piece ID (e.g. stairs-main)"
                className="w-36 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-100"
              />
            )}
            {calibrationMode !== "none" && (
              <label className="inline-flex items-center gap-1 text-zinc-400">
                <span>=</span>
                <input
                  type="number"
                  step="0.1"
                  min={0.25}
                  max={120}
                  value={calibrationValueFt}
                  onChange={(e) => setCalibrationValueFt(e.target.value)}
                  className="w-20 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-100"
                />
                <span>ft</span>
              </label>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-300">Set Track JSON</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleLoadSample}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800"
              >
                Load Newsies Sample
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800">
                <Upload className="h-3 w-3" />
                Upload .json
                <input type="file" accept=".json,application/json" onChange={handleFileChange} className="hidden" />
              </label>
            </div>
          </div>
          <textarea
            rows={8}
            value={rawJson}
            onChange={(e) => setRawJson(e.target.value)}
            placeholder='{"coordSpace":"feet_center","pieces":[...],"scenes":[...]}'
            className="w-full rounded-xl border border-zinc-800 bg-zinc-900 p-3 font-mono text-[11px] text-zinc-100 placeholder:text-zinc-600"
          />
        </div>

        {preview.error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{preview.error}</span>
          </div>
        )}

        {preview.compiled && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>
              Ready: {preview.compiled.pieceCount} piece(s) across {preview.compiled.scenes.length} scene(s) · scale{" "}
              {preview.compiled.scaleFactor}x ({preview.compiled.stageConfig.widthFt}&apos; ×{" "}
              {preview.compiled.stageConfig.depthFt}&apos;)
            </span>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-zinc-700 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-900"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!preview.compiled}
            onClick={handleApply}
            className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
          >
            Apply Set Track
          </button>
        </div>
      </div>
    </div>
  );
}
