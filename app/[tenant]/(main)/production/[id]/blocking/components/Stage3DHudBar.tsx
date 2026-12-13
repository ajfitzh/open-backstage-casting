"use client";

import React from "react";
import { Camera, Eye, Lightbulb, Tag } from "lucide-react";
import type {
  CameraPresetId,
  StageActorMarker,
  StageArchitectureMeters,
} from "../blocking-types";
import {
  POV_SEAT_PRESETS,
  serializePovTargetValue,
} from "../pov-camera-math";
import { CAMERA_PRESET_BUTTONS } from "../StageControls3D";

export interface Stage3DHudBarProps {
  stageExpanded: boolean;
  isPovActive: boolean;
  cameraPreset: CameraPresetId;
  onSelectCameraPreset: (presetId: CameraPresetId) => void;
  onTogglePov: () => void;
  serializedPovValue: string;
  onSelectPovTarget: (event: React.ChangeEvent<HTMLSelectElement>) => void;
  safeActors: readonly StageActorMarker[];
  showActorNames: boolean;
  onToggleActorNames: () => void;
  showLightBeams: boolean;
  onToggleLightBeams: () => void;
  stagePresetLabel?: string;
  safeArch: StageArchitectureMeters;
}

export function Stage3DHudBar({
  stageExpanded,
  isPovActive,
  cameraPreset,
  onSelectCameraPreset,
  onTogglePov,
  serializedPovValue,
  onSelectPovTarget,
  safeActors,
  showActorNames,
  onToggleActorNames,
  showLightBeams,
  onToggleLightBeams,
  stagePresetLabel,
  safeArch,
}: Stage3DHudBarProps) {
  if (stageExpanded) return null;

  return (
    /* 3D HUD Strip: Camera Presets, POV Sightline Selector & Light Beam Toggle.
       Below md this is one horizontal scroll row instead of a wrapped stack. */
    <div className="flex flex-nowrap items-center gap-1 overflow-x-auto overscroll-x-contain px-2 py-1.5 border-b border-zinc-800/90 bg-zinc-900/90 md:flex-wrap md:justify-between md:gap-2 md:overflow-visible md:px-3 md:py-2">
      <div className="flex flex-nowrap items-center gap-1 shrink-0 md:flex-wrap">
        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400 mr-1">
          <Camera className="w-3 h-3 text-blue-400" />
          Camera
        </span>
        {CAMERA_PRESET_BUTTONS.map((preset) => {
          const isActive = !isPovActive && cameraPreset === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelectCameraPreset(preset.id)}
              className={`shrink-0 px-2 py-1 rounded-md text-[11px] font-semibold border transition whitespace-nowrap ${
                isActive
                  ? "bg-blue-500/20 text-blue-200 border-blue-500/45"
                  : "bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-zinc-200 hover:border-zinc-700"
              }`}
            >
              {preset.label}
            </button>
          );
        })}

        <span className="mx-1 h-4 w-px bg-zinc-800 hidden sm:inline-block" />

        <button
          type="button"
          onClick={onTogglePov}
          aria-pressed={isPovActive}
          className={`inline-flex shrink-0 items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold border transition whitespace-nowrap ${
            isPovActive
              ? "bg-emerald-500/20 text-emerald-200 border-emerald-500/50"
              : "bg-zinc-950 text-zinc-300 border-zinc-800 hover:text-zinc-100 hover:border-zinc-700"
          }`}
          title="Toggle first-person Actor or Auditorium Seat POV sightline camera (Esc to exit)"
        >
          <Eye className="w-3 h-3" />
          POV
        </button>

        <select
          aria-label="POV actor or auditorium seat"
          value={serializedPovValue}
          onChange={onSelectPovTarget}
          className={`max-w-[9.5rem] shrink-0 px-2 py-1 rounded-md text-[11px] font-semibold border transition focus:outline-none focus:ring-1 focus:ring-emerald-500/60 md:max-w-[190px] ${
            isPovActive
              ? "bg-emerald-950/60 text-emerald-100 border-emerald-500/45"
              : "bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-700"
          }`}
        >
          {safeActors.length > 0 && (
            <optgroup label="Actor POV (On Stage)">
              {safeActors.map((actor) => (
                <option
                  key={actor.personId}
                  value={serializePovTargetValue({
                    kind: "actor",
                    personId: actor.personId,
                  })}
                >
                  {actor.roleName ? `${actor.roleName} · ${actor.name}` : actor.name}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label="Auditorium & Booth Seats">
            {POV_SEAT_PRESETS.map((seat) => (
              <option
                key={seat.id}
                value={serializePovTargetValue({
                  kind: "seat",
                  seatId: seat.id,
                })}
              >
                {seat.label}
              </option>
            ))}
          </optgroup>
        </select>
      </div>

      <div className="flex flex-nowrap items-center gap-1 shrink-0 md:flex-wrap md:gap-2">
        <button
          type="button"
          onClick={onToggleActorNames}
          aria-pressed={showActorNames}
          className={`inline-flex shrink-0 items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold border transition whitespace-nowrap ${
            showActorNames
              ? "bg-violet-500/20 text-violet-100 border-violet-500/45"
              : "bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-zinc-200 hover:border-zinc-700"
          }`}
          title={
            showActorNames
              ? "Showing names up close. Zoomed out tags stay initials. Full names also appear on the selected actor."
              : "Show actor names when the camera is close. Zoomed-out tags stay initials."
          }
        >
          <Tag className="w-3 h-3" />
          Labels
        </button>

        <button
          type="button"
          onClick={onToggleLightBeams}
          aria-pressed={showLightBeams}
          className={`inline-flex shrink-0 items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold border transition whitespace-nowrap ${
            showLightBeams
              ? "bg-amber-500/20 text-amber-200 border-amber-500/45"
              : "bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-zinc-200 hover:border-zinc-700"
          }`}
          title="Toggle translucent spotlight beams and draggable aim pucks"
        >
          <Lightbulb className="w-3 h-3" />
          Show Light Beams
        </button>

        <span className="hidden md:inline text-[10px] font-mono text-zinc-500 whitespace-nowrap">
          {stagePresetLabel ? `${stagePresetLabel} · ` : ""}
          {safeArch.widthMeters.toFixed(1)}m ×{" "}
          {safeArch.depthMeters.toFixed(1)}m
        </span>
      </div>
    </div>
  );
}
