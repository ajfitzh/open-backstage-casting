"use client";

import React, { useMemo, useState } from "react";
import {
  Check,
  Code2,
  Copy,
  Lightbulb,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import type {
  FixtureCapability,
  FixtureCueOverride,
  FixtureEffectType,
  FixtureType,
  VenueLightFixture,
  VenueLightingRig,
} from "./blocking-types";
import {
  LIGHTING_RIG_PRESETS,
  cloneVenueLightingRig,
  getAmbientSpillLabel,
  parseAndValidateVenueLightingRigJson,
} from "./blocking-math";

interface RigCustomizerModalProps {
  open: boolean;
  onClose: () => void;
  rig: VenueLightingRig;
  activeBeatLabel: string;
  fixtureOverrides: readonly FixtureCueOverride[];
  onChangeRig: (nextRig: VenueLightingRig) => void;
  onSelectPreset: (presetId: string) => void;
  onUpsertFixtureOverride: (override: FixtureCueOverride) => void;
  onClearFixtureOverride: (fixtureId: string) => void;
}

const FIXTURE_TYPE_OPTIONS: ReadonlyArray<{ value: FixtureType; label: string }> = [
  { value: "ers-spot", label: "ERS Spot" },
  { value: "led-wash", label: "LED Wash" },
  { value: "house-puck", label: "House Puck" },
  { value: "effect-bar", label: "Effect Bar" },
  { value: "cyc-bar", label: "Cyc Bar" },
];

const EFFECT_TYPE_OPTIONS: ReadonlyArray<{ value: FixtureEffectType; label: string }> = [
  { value: "steady", label: "Steady" },
  { value: "thunderstorm", label: "Thunderstorm" },
  { value: "strobe", label: "Strobe" },
  { value: "pulse", label: "Pulse" },
  { value: "candle-flicker", label: "Candle Flicker" },
];

function defaultCapabilitiesForType(type: FixtureType): FixtureCapability[] {
  switch (type) {
    case "house-puck":
      return ["dimmer"];
    case "effect-bar":
      return ["dimmer", "rgb-wash", "thunderstorm", "strobe", "pulse"];
    case "led-wash":
    case "cyc-bar":
      return ["dimmer", "rgb-wash", "pulse"];
    case "ers-spot":
      return ["dimmer", "gobo", "zoom"];
  }
}

export default function RigCustomizerModal({
  open,
  onClose,
  rig,
  activeBeatLabel,
  fixtureOverrides,
  onChangeRig,
  onSelectPreset,
  onUpsertFixtureOverride,
  onClearFixtureOverride,
}: RigCustomizerModalProps) {
  const [activeTab, setActiveTab] = useState<"editor" | "json">("editor");
  const [jsonDraft, setJsonDraft] = useState<string>("");
  const [copiedJson, setCopiedJson] = useState(false);

  const overridesById = useMemo(
    () => new Map(fixtureOverrides.map((o) => [o.fixtureId, o])),
    [fixtureOverrides]
  );

  const effectiveJsonText =
    activeTab === "json" ? jsonDraft : JSON.stringify(rig, null, 2);

  const jsonValidation = useMemo(
    () =>
      activeTab === "json"
        ? parseAndValidateVenueLightingRigJson(jsonDraft)
        : null,
    [activeTab, jsonDraft]
  );

  if (!open) return null;

  const openJsonTab = () => {
    setJsonDraft(JSON.stringify(rig, null, 2));
    setActiveTab("json");
  };

  const updateRigMeta = (patch: Partial<Pick<VenueLightingRig, "name" | "ambientFill" | "ambientColor">>) => {
    const cloned = cloneVenueLightingRig(rig);
    const isBuiltIn = LIGHTING_RIG_PRESETS.some((p) => p.id === cloned.id);
    onChangeRig({
      ...cloned,
      id: isBuiltIn ? `custom-${cloned.id}` : cloned.id,
      ...patch,
    });
  };

  const updateFixture = (
    fixtureId: string,
    updater: (fixture: VenueLightFixture) => VenueLightFixture
  ) => {
    const cloned = cloneVenueLightingRig(rig);
    const isBuiltIn = LIGHTING_RIG_PRESETS.some((p) => p.id === cloned.id);
    onChangeRig({
      ...cloned,
      id: isBuiltIn ? `custom-${cloned.id}` : cloned.id,
      fixtures: cloned.fixtures.map((f) =>
        f.id === fixtureId ? updater(f) : f
      ),
    });
  };

  const handleAddFixture = () => {
    const cloned = cloneVenueLightingRig(rig);
    const isBuiltIn = LIGHTING_RIG_PRESETS.some((p) => p.id === cloned.id);
    const nextIdx = cloned.fixtures.length + 1;
    const maxDmx = cloned.fixtures.reduce(
      (max, f) => Math.max(max, f.dmxChannel ?? 0),
      0
    );
    const newFixture: VenueLightFixture = {
      id: `custom-fixture-${Date.now().toString(36).slice(-4)}-${nextIdx}`,
      label: `Custom Spot #${nextIdx}`,
      type: "ers-spot",
      dmxChannel: Math.min(512, maxDmx + 1),
      mountPositionMeters: { x: 0, y: 5.5, z: 4.5 },
      defaultTargetNormalized: { x: 0.5, z: 0.55 },
      beamAngleDeg: 32,
      penumbra: 0.6,
      maxCandela: 240,
      colorTempOrHex: "#fbbf24",
      capabilities: ["dimmer", "rgb-wash", "gobo", "zoom"],
    };
    onChangeRig({
      ...cloned,
      id: isBuiltIn ? `custom-${cloned.id}` : cloned.id,
      fixtures: [...cloned.fixtures, newFixture],
    });
  };

  const handleRemoveFixture = (fixtureId: string) => {
    const cloned = cloneVenueLightingRig(rig);
    const isBuiltIn = LIGHTING_RIG_PRESETS.some((p) => p.id === cloned.id);
    onChangeRig({
      ...cloned,
      id: isBuiltIn ? `custom-${cloned.id}` : cloned.id,
      fixtures: cloned.fixtures.filter((f) => f.id !== fixtureId),
    });
    onClearFixtureOverride(fixtureId);
  };

  const handleCopyRigJson = async () => {
    const text = effectiveJsonText;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      setCopiedJson(true);
      window.setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      // Clipboard blocked in restricted browser contexts
    }
  };

  const handleApplyJson = () => {
    if (!jsonValidation || !jsonValidation.ok) return;
    onChangeRig(jsonValidation.rig);
    setActiveTab("editor");
  };

  const spillLabel = getAmbientSpillLabel(rig.ambientFill);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] flex flex-col bg-zinc-900 border border-zinc-700 rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-800 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Customize Venue Lighting Rig</span>
            </h2>
            <p className="text-xs text-zinc-400 truncate">
              {rig.name} · {rig.fixtures.length} fixture
              {rig.fixtures.length === 1 ? "" : "s"} · {spillLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 shrink-0"
            aria-label="Close Customize Rig modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-950/60 px-5 pt-2 shrink-0">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("editor")}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition ${
                activeTab === "editor"
                  ? "border-amber-400 text-amber-300"
                  : "border-transparent text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Lightbulb className="w-3.5 h-3.5" />
              Visual Rig &amp; Effects
            </button>
            <button
              type="button"
              onClick={openJsonTab}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition ${
                activeTab === "json"
                  ? "border-blue-400 text-blue-300"
                  : "border-transparent text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              Rig JSON
            </button>
          </div>

          <span className="text-[10px] text-zinc-500 pb-2 hidden sm:inline">
            Active Beat: <strong className="text-zinc-300">{activeBeatLabel}</strong>
          </span>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {activeTab === "editor" ? (
            <>
              {/* Quick Preset Bar */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Venue Rig Presets
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {LIGHTING_RIG_PRESETS.map((preset) => {
                    const isSelected = rig.id === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onSelectPreset(preset.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                          isSelected
                            ? "bg-amber-500/20 text-amber-200 border-amber-500/45"
                            : "bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-600"
                        }`}
                      >
                        {preset.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Rig Name & Ambient Spill */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-zinc-950 border border-zinc-800">
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                    Rig Name
                  </label>
                  <input
                    type="text"
                    value={rig.name}
                    onChange={(e) => updateRigMeta({ name: e.target.value })}
                    className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                    <span>Ambient Spill</span>
                    <span className="font-mono text-sky-300">
                      {Math.round(rig.ambientFill * 100)}% ({spillLabel})
                    </span>
                  </label>
                  <input
                    type="range"
                    min={0.05}
                    max={0.4}
                    step={0.01}
                    value={rig.ambientFill}
                    onChange={(e) =>
                      updateRigMeta({ ambientFill: Number(e.target.value) })
                    }
                    className="w-full accent-sky-400 cursor-pointer"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                    Spill Tint
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={
                        /^#[0-9a-f]{6}$/i.test(rig.ambientColor)
                          ? rig.ambientColor
                          : "#cbd5e1"
                      }
                      onChange={(e) =>
                        updateRigMeta({ ambientColor: e.target.value })
                      }
                      className="w-8 h-7 rounded border border-zinc-700 bg-zinc-900 cursor-pointer"
                    />
                    <input
                      type="text"
                      value={rig.ambientColor}
                      onChange={(e) =>
                        updateRigMeta({ ambientColor: e.target.value })
                      }
                      className="flex-1 bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1 text-xs font-mono text-zinc-200"
                    />
                  </div>
                </div>
              </div>

              {/* Fixtures List */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Instruments ({rig.fixtures.length}) · Mount (X, Y, Z meters; +Z = house/booth)
                  </span>
                  <button
                    type="button"
                    onClick={handleAddFixture}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-500 hover:bg-amber-400 text-zinc-950 transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Fixture
                  </button>
                </div>

                {rig.fixtures.length === 0 ? (
                  <div className="p-6 text-center rounded-xl border border-dashed border-zinc-800 text-xs text-zinc-500">
                    No fixtures configured. Click <strong>Add Fixture</strong> or pick a preset above.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {rig.fixtures.map((fixture) => {
                      const override = overridesById.get(fixture.id);
                      const effectiveEnabled = override?.enabled !== false;
                      const effectiveIntensity = override?.intensity ?? 1;
                      const effectiveEffect: FixtureEffectType =
                        override?.effect?.type ?? "steady";

                      return (
                        <div
                          key={fixture.id}
                          className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2.5"
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                            <input
                              type="text"
                              aria-label={`${fixture.id} label`}
                              value={fixture.label}
                              onChange={(e) =>
                                updateFixture(fixture.id, (f) => ({
                                  ...f,
                                  label: e.target.value,
                                }))
                              }
                              className="sm:col-span-4 bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1 text-xs font-semibold text-white"
                            />
                            <select
                              aria-label={`${fixture.id} type`}
                              value={fixture.type}
                              onChange={(e) => {
                                const nextType = e.target.value as FixtureType;
                                updateFixture(fixture.id, (f) => ({
                                  ...f,
                                  type: nextType,
                                  capabilities: defaultCapabilitiesForType(nextType),
                                }));
                              }}
                              className="sm:col-span-3 bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1 text-xs text-zinc-200"
                            >
                              {FIXTURE_TYPE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            <div className="sm:col-span-2 flex items-center gap-1">
                              <span className="text-[10px] text-zinc-500">DMX</span>
                              <input
                                type="number"
                                min={1}
                                max={512}
                                value={fixture.dmxChannel ?? ""}
                                placeholder="—"
                                onChange={(e) => {
                                  const val = Number.parseInt(e.target.value, 10);
                                  updateFixture(fixture.id, (f) => ({
                                    ...f,
                                    dmxChannel:
                                      Number.isInteger(val) && val >= 1 && val <= 512
                                        ? val
                                        : undefined,
                                  }));
                                }}
                                className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1 text-xs font-mono text-zinc-200"
                              />
                            </div>
                            <div className="sm:col-span-2 flex items-center gap-1">
                              <input
                                type="color"
                                value={
                                  /^#[0-9a-f]{6}$/i.test(fixture.colorTempOrHex)
                                    ? fixture.colorTempOrHex
                                    : "#fbbf24"
                                }
                                onChange={(e) =>
                                  updateFixture(fixture.id, (f) => ({
                                    ...f,
                                    colorTempOrHex: e.target.value,
                                  }))
                                }
                                className="w-7 h-7 rounded border border-zinc-700 bg-zinc-900 cursor-pointer shrink-0"
                              />
                              <input
                                type="text"
                                value={fixture.colorTempOrHex}
                                onChange={(e) =>
                                  updateFixture(fixture.id, (f) => ({
                                    ...f,
                                    colorTempOrHex: e.target.value,
                                  }))
                                }
                                className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-1.5 py-1 text-[11px] font-mono text-zinc-300"
                              />
                            </div>
                            <div className="sm:col-span-1 flex justify-end">
                              <button
                                type="button"
                                onClick={() => handleRemoveFixture(fixture.id)}
                                className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10 transition"
                                title="Remove fixture"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Mount (x, y, z) + Optics */}
                          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-[10px]">
                            <label className="space-y-0.5 text-zinc-500">
                              <span>Mount X (m)</span>
                              <input
                                type="number"
                                step={0.2}
                                value={fixture.mountPositionMeters.x}
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  if (!Number.isFinite(v)) return;
                                  updateFixture(fixture.id, (f) => ({
                                    ...f,
                                    mountPositionMeters: {
                                      ...f.mountPositionMeters,
                                      x: v,
                                    },
                                  }));
                                }}
                                className="w-full bg-zinc-900 border border-zinc-800 rounded px-2 py-1 text-xs font-mono text-zinc-200"
                              />
                            </label>
                            <label className="space-y-0.5 text-zinc-500">
                              <span>Mount Y (m)</span>
                              <input
                                type="number"
                                step={0.2}
                                min={0.3}
                                value={fixture.mountPositionMeters.y}
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  if (!Number.isFinite(v)) return;
                                  updateFixture(fixture.id, (f) => ({
                                    ...f,
                                    mountPositionMeters: {
                                      ...f.mountPositionMeters,
                                      y: Math.max(0.3, v),
                                    },
                                  }));
                                }}
                                className="w-full bg-zinc-900 border border-zinc-800 rounded px-2 py-1 text-xs font-mono text-zinc-200"
                              />
                            </label>
                            <label className="space-y-0.5 text-zinc-500">
                              <span>Mount Z (m)</span>
                              <input
                                type="number"
                                step={0.5}
                                value={fixture.mountPositionMeters.z}
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  if (!Number.isFinite(v)) return;
                                  updateFixture(fixture.id, (f) => ({
                                    ...f,
                                    mountPositionMeters: {
                                      ...f.mountPositionMeters,
                                      z: v,
                                    },
                                  }));
                                }}
                                className="w-full bg-zinc-900 border border-zinc-800 rounded px-2 py-1 text-xs font-mono text-zinc-200"
                              />
                            </label>
                            <label className="space-y-0.5 text-zinc-500">
                              <span>Beam (°)</span>
                              <input
                                type="number"
                                min={6}
                                max={105}
                                step={2}
                                value={fixture.beamAngleDeg}
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  if (!Number.isFinite(v)) return;
                                  updateFixture(fixture.id, (f) => ({
                                    ...f,
                                    beamAngleDeg: Math.max(6, Math.min(105, v)),
                                  }));
                                }}
                                className="w-full bg-zinc-900 border border-zinc-800 rounded px-2 py-1 text-xs font-mono text-zinc-200"
                              />
                            </label>
                            <label className="space-y-0.5 text-zinc-500">
                              <span>Candela</span>
                              <input
                                type="number"
                                min={10}
                                max={3000}
                                step={20}
                                value={fixture.maxCandela}
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  if (!Number.isFinite(v)) return;
                                  updateFixture(fixture.id, (f) => ({
                                    ...f,
                                    maxCandela: Math.max(10, Math.min(5000, v)),
                                  }));
                                }}
                                className="w-full bg-zinc-900 border border-zinc-800 rounded px-2 py-1 text-xs font-mono text-zinc-200"
                              />
                            </label>
                            <label className="space-y-0.5 text-zinc-500">
                              <span>Soft Edge</span>
                              <input
                                type="number"
                                min={0}
                                max={1}
                                step={0.05}
                                value={fixture.penumbra}
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  if (!Number.isFinite(v)) return;
                                  updateFixture(fixture.id, (f) => ({
                                    ...f,
                                    penumbra: Math.max(0, Math.min(1, v)),
                                  }));
                                }}
                                className="w-full bg-zinc-900 border border-zinc-800 rounded px-2 py-1 text-xs font-mono text-zinc-200"
                              />
                            </label>
                          </div>

                          {/* Per-Beat Cue & Effect Override Controls */}
                          <div className="pt-2 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-indigo-300">
                                <Zap className="w-3 h-3" />
                                Beat Cue
                              </span>
                              <label className="inline-flex items-center gap-1 text-zinc-300 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={effectiveEnabled}
                                  onChange={(e) =>
                                    onUpsertFixtureOverride({
                                      ...(override ?? {
                                        fixtureId: fixture.id,
                                        intensity: 1,
                                      }),
                                      enabled: e.target.checked,
                                    })
                                  }
                                  className="accent-amber-500"
                                />
                                <span>On</span>
                              </label>
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] text-zinc-500">Dim</span>
                                <input
                                  type="range"
                                  min={0}
                                  max={1}
                                  step={0.05}
                                  value={effectiveIntensity}
                                  onChange={(e) =>
                                    onUpsertFixtureOverride({
                                      ...(override ?? {
                                        fixtureId: fixture.id,
                                        enabled: true,
                                      }),
                                      intensity: Number(e.target.value),
                                    })
                                  }
                                  className="w-20 accent-amber-400 cursor-pointer"
                                />
                                <span className="font-mono text-[10px] text-zinc-400 w-7">
                                  {Math.round(effectiveIntensity * 100)}%
                                </span>
                              </div>
                              <select
                                aria-label={`${fixture.id} effect`}
                                value={effectiveEffect}
                                onChange={(e) => {
                                  const nextEffect = e.target.value as FixtureEffectType;
                                  onUpsertFixtureOverride({
                                    ...(override ?? {
                                      fixtureId: fixture.id,
                                      enabled: true,
                                      intensity: 1,
                                    }),
                                    effect:
                                      nextEffect === "steady"
                                        ? { type: "steady" }
                                        : {
                                            type: nextEffect,
                                            speedHz: override?.effect?.speedHz,
                                            secondaryColor:
                                              override?.effect?.secondaryColor,
                                          },
                                  });
                                }}
                                className="bg-zinc-900 border border-zinc-700 rounded-md px-2 py-0.5 text-[11px] text-zinc-200"
                              >
                                {EFFECT_TYPE_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    Effect: {opt.label}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {override && (
                              <button
                                type="button"
                                onClick={() => onClearFixtureOverride(fixture.id)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[10px] text-zinc-400 hover:text-zinc-200 transition"
                              >
                                <RotateCcw className="w-2.5 h-2.5" />
                                Reset Cue
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-zinc-400">
                  Paste or edit a <code className="text-zinc-200">VenueLightingRig</code> JSON payload
                  (also exported inside scene blocking JSON under{" "}
                  <code className="text-zinc-200">rigConfig</code>).
                </p>
                <button
                  type="button"
                  onClick={handleCopyRigJson}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700 transition"
                >
                  {copiedJson ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      Copied Rig JSON
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy Rig JSON
                    </>
                  )}
                </button>
              </div>

              <textarea
                rows={16}
                value={jsonDraft}
                onChange={(e) => setJsonDraft(e.target.value)}
                aria-label="VenueLightingRig JSON Editor"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 p-3 text-xs font-mono text-zinc-200 leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500/50 resize-y"
              />

              {jsonValidation && (
                <div
                  className={`px-3 py-2 rounded-xl text-xs border ${
                    jsonValidation.ok
                      ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
                      : "bg-red-500/10 border-red-500/30 text-red-200"
                  }`}
                >
                  {jsonValidation.ok
                    ? `Valid rig: "${jsonValidation.rig.name}" (${jsonValidation.rig.fixtures.length} fixture${jsonValidation.rig.fixtures.length === 1 ? "" : "s"}, ${Math.round(jsonValidation.rig.ambientFill * 100)}% spill)`
                    : jsonValidation.error}
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab("editor")}
                  className="px-3 py-2 rounded-xl text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition"
                >
                  Back to Editor
                </button>
                <button
                  type="button"
                  disabled={!jsonValidation?.ok}
                  onClick={handleApplyJson}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-40 transition"
                >
                  Apply Rig JSON
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
