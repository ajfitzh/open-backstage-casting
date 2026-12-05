"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Grid3X3,
  Loader2,
  Mic,
  Save,
  Sliders,
  Users,
} from "lucide-react";
import {
  saveActorMicAssignmentAction,
  saveMicPlotDcaConfigAction,
} from "@/app/actions/show-week";
import {
  buildMicPlotMatrix,
  DCA_NUMBERS,
  exportX32WingSceneSheetCsv,
  normalizeMicChannel,
  type MicPlotCastMember,
  type MicPlotSceneInput,
  type ProductionMicPlotDcaConfig,
} from "@/app/lib/mic-plot-helpers";

interface MicPlotClientProps {
  tenant: string;
  productionId: number;
  productionTitle: string;
  scenes: MicPlotSceneInput[];
  initialCast: MicPlotCastMember[];
  initialDcaConfig: ProductionMicPlotDcaConfig;
}

export default function MicPlotClient({
  tenant,
  productionId,
  productionTitle,
  scenes,
  initialCast,
  initialDcaConfig,
}: MicPlotClientProps) {
  const [activeTab, setActiveTab] = useState<"matrix" | "cast" | "dca">("matrix");
  const [cast, setCast] = useState<MicPlotCastMember[]>(initialCast);
  const [micDrafts, setMicDrafts] = useState<Record<number, string>>(() => {
    const map: Record<number, string> = {};
    for (const c of initialCast) {
      map[c.personId] = c.micNumber || "";
    }
    return map;
  });
  const [savingPersonId, setSavingPersonId] = useState<number | null>(null);

  const [dcaConfig, setDcaConfig] = useState<ProductionMicPlotDcaConfig>(initialDcaConfig);
  const [selectedDcaSceneId, setSelectedDcaSceneId] = useState<number>(scenes[0]?.id ?? 0);
  const [savingDca, setSavingDca] = useState(false);

  const [turnaroundWindow, setTurnaroundWindow] = useState<1 | 2>(1);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const matrix = useMemo(
    () => buildMicPlotMatrix(scenes, cast, turnaroundWindow),
    [scenes, cast, turnaroundWindow]
  );

  const sharedSet = useMemo(() => new Set(matrix.sharedChannels), [matrix.sharedChannels]);

  const handleSaveActorMic = async (personId: number) => {
    setSavingPersonId(personId);
    setNotice(null);
    const raw = (micDrafts[personId] || "").trim();
    const res = await saveActorMicAssignmentAction({
      tenant,
      productionId,
      personId,
      micNumber: raw || null,
    });
    setSavingPersonId(null);
    if (res.success && res.plot) {
      const savedMic = res.plot.micNumber ?? null;
      setCast((prev) =>
        prev.map((c) => (c.personId === personId ? { ...c, micNumber: savedMic } : c))
      );
      setMicDrafts((prev) => ({ ...prev, [personId]: savedMic || "" }));
      setNotice({ type: "success", text: "Mic assignment saved." });
    } else {
      setNotice({ type: "error", text: res.error || "Could not save mic assignment." });
    }
  };

  const toggleChannelInDca = (sceneId: number, dcaNum: number, micChannel: string) => {
    const sceneKey = String(sceneId);
    const dcaKey = String(dcaNum);
    setDcaConfig((prev) => {
      const existingScene = prev.bySceneId[sceneKey] || { dcaChannels: {}, swapNote: "" };
      const currentList = existingScene.dcaChannels[dcaKey] || [];
      const nextList = currentList.includes(micChannel)
        ? currentList.filter((ch) => ch !== micChannel)
        : [...currentList, micChannel];
      return {
        ...prev,
        bySceneId: {
          ...prev.bySceneId,
          [sceneKey]: {
            ...existingScene,
            dcaChannels: {
              ...existingScene.dcaChannels,
              [dcaKey]: nextList,
            },
          },
        },
      };
    });
  };

  const handleSaveDcaConfig = async () => {
    setSavingDca(true);
    setNotice(null);
    const res = await saveMicPlotDcaConfigAction({
      tenant,
      productionId,
      config: dcaConfig,
    });
    setSavingDca(false);
    if (res.success && res.config) {
      setDcaConfig(res.config);
      setNotice({ type: "success", text: "DCA 1–8 scene assignments saved." });
    } else {
      setNotice({ type: "error", text: res.error || "Could not save DCA assignments." });
    }
  };

  const handleExportCsv = () => {
    const csv = exportX32WingSceneSheetCsv(matrix, dcaConfig);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${productionTitle.replace(/[^a-z0-9]+/gi, "_")}_X32_Wing_Mic_Plot.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const selectedSceneRow = useMemo(
    () => matrix.rows.find((r) => r.sceneId === selectedDcaSceneId) ?? matrix.rows[0] ?? null,
    [matrix.rows, selectedDcaSceneId]
  );

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20">
      {/* HEADER */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/25 text-[10px] font-black uppercase tracking-widest text-purple-300 mb-2">
            <Mic size={12} /> Sound &amp; RF Coordination
          </div>
          <h1 className="text-3xl sm:text-4xl font-black uppercase italic tracking-tighter text-white">
            Wireless Mic &amp; DCA Scene Plotter
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            {productionTitle} — {matrix.micChannels.length} wireless channels mapped across{" "}
            {matrix.rows.length} scenes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="px-3.5 py-2 rounded-2xl bg-zinc-900 border border-white/10 text-xs">
            <span className="text-zinc-500 font-bold uppercase tracking-wider text-[10px] block">
              Swap Warnings
            </span>
            <span
              className={`font-black text-base ${
                matrix.swapWarnings.length > 0 ? "text-amber-400" : "text-emerald-400"
              }`}
            >
              {matrix.swapWarnings.length}
            </span>
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider transition-colors shadow-lg"
          >
            <Download size={15} /> Export X32 / Wing CSV
          </button>
        </div>
      </div>

      {/* SWAP WARNINGS BANNER */}
      {matrix.swapWarnings.length > 0 && (
        <div className="bg-amber-500/10 border border-amber-500/35 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-300">
            <AlertTriangle size={15} />
            Back-to-Back Mic Swap Warnings ({matrix.swapWarnings.length})
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {matrix.swapWarnings.map((sw, idx) => (
              <div
                key={`${sw.micChannel}-${sw.fromSceneId}-${sw.toSceneId}-${idx}`}
                className="px-3.5 py-2.5 rounded-xl bg-zinc-950/80 border border-amber-500/25 text-xs flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <span className="font-black text-amber-300">{sw.micChannel}:</span>{" "}
                  <span className="font-bold text-white">{sw.fromActor}</span>{" "}
                  <span className="text-zinc-500">→</span>{" "}
                  <span className="font-bold text-white">{sw.toActor}</span>
                  <div className="text-[11px] text-zinc-400 truncate">
                    {sw.fromSceneLabel} → {sw.toSceneLabel}
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 text-[10px] font-black uppercase shrink-0">
                  {sw.scenesBetween === 0 ? "Immediate" : `${sw.scenesBetween} scene gap`}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {notice && (
        <div
          className={`px-4 py-3 rounded-xl text-xs font-bold border flex items-center gap-2 ${
            notice.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
              : "bg-red-500/10 border-red-500/30 text-red-300"
          }`}
        >
          {notice.type === "success" ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* TAB BAR */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-zinc-900 p-1.5 rounded-2xl border border-white/10">
          <button
            type="button"
            onClick={() => setActiveTab("matrix")}
            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors ${
              activeTab === "matrix" ? "bg-purple-600 text-white" : "text-zinc-400 hover:text-white"
            }`}
          >
            <Grid3X3 size={14} /> Scene × Mic Matrix
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("cast")}
            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors ${
              activeTab === "cast" ? "bg-purple-600 text-white" : "text-zinc-400 hover:text-white"
            }`}
          >
            <Users size={14} /> Cast Mic Assignments ({cast.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("dca")}
            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors ${
              activeTab === "dca" ? "bg-purple-600 text-white" : "text-zinc-400 hover:text-white"
            }`}
          >
            <Sliders size={14} /> DCA 1–8 Groups
          </button>
        </div>

        {activeTab === "matrix" && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[10px] font-black uppercase tracking-wider text-zinc-500">
              Swap Alert Window:
            </span>
            <button
              type="button"
              onClick={() => setTurnaroundWindow(1)}
              className={`px-3 py-1.5 rounded-xl border text-[11px] font-bold ${
                turnaroundWindow === 1
                  ? "bg-amber-500/20 border-amber-400/40 text-amber-200"
                  : "bg-zinc-900 border-white/10 text-zinc-400"
              }`}
            >
              Consecutive (1)
            </button>
            <button
              type="button"
              onClick={() => setTurnaroundWindow(2)}
              className={`px-3 py-1.5 rounded-xl border text-[11px] font-bold ${
                turnaroundWindow === 2
                  ? "bg-amber-500/20 border-amber-400/40 text-amber-200"
                  : "bg-zinc-900 border-white/10 text-zinc-400"
              }`}
            >
              Within 2 Scenes
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: SCENE × MIC MATRIX */}
      {activeTab === "matrix" && (
        <div className="rounded-3xl bg-zinc-900/60 border border-white/10 overflow-hidden">
          {matrix.micChannels.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <Mic size={36} className="mx-auto text-zinc-600" />
              <p className="text-sm font-bold text-zinc-300">No wireless mic channels assigned yet.</p>
              <button
                type="button"
                onClick={() => setActiveTab("cast")}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black uppercase tracking-wider"
              >
                Assign Cast Mic Channels
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs whitespace-nowrap">
                <thead className="bg-zinc-950 text-[10px] font-black uppercase tracking-wider text-zinc-400 border-b border-white/10">
                  <tr>
                    <th className="px-4 py-3 sticky left-0 bg-zinc-950 z-10">Scene</th>
                    {matrix.micChannels.map((ch) => (
                      <th key={ch} className="px-3 py-3 text-center">
                        <div className="text-white">{ch}</div>
                        {sharedSet.has(ch) && (
                          <span className="text-[9px] text-amber-400 font-black">SHARED</span>
                        )}
                      </th>
                    ))}
                    <th className="px-4 py-3">Swap Alerts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {matrix.rows.map((row) => (
                    <tr key={row.sceneId} className="hover:bg-white/5">
                      <td className="px-4 py-3 sticky left-0 bg-zinc-950/95 z-10 border-r border-white/5">
                        <div className="text-[10px] font-bold text-zinc-500 uppercase">
                          #{row.sceneNumber} • {row.act}
                        </div>
                        <div className="font-bold text-white">{row.sceneName}</div>
                      </td>
                      {matrix.micChannels.map((ch) => {
                        const cell = row.cellsByMic[ch];
                        if (!cell?.isActive) {
                          return (
                            <td key={ch} className="px-2 py-2 text-center">
                              <span className="inline-block px-2 py-1 rounded-lg bg-zinc-950/70 text-zinc-700 text-[10px] font-mono">
                                MUTE
                              </span>
                            </td>
                          );
                        }
                        return (
                          <td key={ch} className="px-2 py-2 text-center">
                            <span
                              title={cell.activeActors.join(", ")}
                              className={`inline-block max-w-[120px] truncate px-2.5 py-1 rounded-lg border text-[10px] font-black ${
                                cell.isDoubleBooked
                                  ? "bg-red-500/20 border-red-500/50 text-red-200"
                                  : "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                              }`}
                            >
                              {cell.activeActors.join(" / ")}
                            </span>
                          </td>
                        );
                      })}
                      <td className="px-4 py-2">
                        {row.incomingSwaps.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {row.incomingSwaps.map((sw, i) => (
                              <span
                                key={`${sw.micChannel}-${i}`}
                                className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-black"
                              >
                                {sw.micChannel}: {sw.fromActor} → {sw.toActor}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-zinc-600">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CAST MIC ASSIGNMENTS */}
      {activeTab === "cast" && (
        <div className="rounded-3xl bg-zinc-900/60 border border-white/10 overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-950 text-[10px] font-black uppercase tracking-wider text-zinc-400 border-b border-white/10">
              <tr>
                <th className="px-5 py-3">Cast Member</th>
                <th className="px-5 py-3">Roles</th>
                <th className="px-5 py-3">Wireless Mic Channel</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {cast.map((member) => {
                const draft = micDrafts[member.personId] ?? "";
                const norm = normalizeMicChannel(draft);
                const isShared = Boolean(norm && sharedSet.has(norm));
                const dirty = (member.micNumber || "") !== draft.trim();
                return (
                  <tr key={member.personId} className="hover:bg-white/5">
                    <td className="px-5 py-3 font-bold text-white">{member.name}</td>
                    <td className="px-5 py-3 text-zinc-400">{member.roles.join(", ") || "Cast"}</td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2">
                        <input
                          value={draft}
                          onChange={(e) =>
                            setMicDrafts((prev) => ({
                              ...prev,
                              [member.personId]: e.target.value,
                            }))
                          }
                          placeholder="e.g., Mic 1"
                          className="w-36 px-3 py-1.5 rounded-xl bg-zinc-950 border border-white/10 text-xs font-mono text-white outline-none focus:border-purple-500"
                        />
                        {isShared && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-black uppercase">
                            Shared Pack
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        disabled={savingPersonId === member.personId || !dirty}
                        onClick={() => handleSaveActorMic(member.personId)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white text-[11px] font-black uppercase tracking-wider"
                      >
                        {savingPersonId === member.personId ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <Save size={12} />
                        )}
                        Save
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 3: DCA 1–8 SCENE FADER GROUPS */}
      {activeTab === "dca" && (
        <div className="space-y-5">
          {/* DCA Labels */}
          <div className="p-5 rounded-3xl bg-zinc-900/60 border border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-black uppercase tracking-widest text-zinc-300">
                Console DCA 1–8 Fader Group Labels
              </h2>
              <button
                type="button"
                disabled={savingDca}
                onClick={handleSaveDcaConfig}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider"
              >
                {savingDca ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                Save DCA Plot
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {DCA_NUMBERS.map((num) => {
                const key = String(num);
                return (
                  <label
                    key={num}
                    className="flex items-center gap-2 px-3 py-2 rounded-xl bg-zinc-950 border border-white/10"
                  >
                    <span className="text-[10px] font-black text-purple-400 shrink-0">
                      DCA {num}
                    </span>
                    <input
                      value={dcaConfig.dcaLabels[key] || ""}
                      onChange={(e) =>
                        setDcaConfig((prev) => ({
                          ...prev,
                          dcaLabels: { ...prev.dcaLabels, [key]: e.target.value },
                        }))
                      }
                      className="w-full min-w-0 bg-transparent text-xs font-bold text-white outline-none"
                    />
                  </label>
                );
              })}
            </div>
          </div>

          {/* Per-Scene DCA Matrix */}
          {selectedSceneRow && (
            <div className="p-5 rounded-3xl bg-zinc-900/60 border border-white/10 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-widest text-zinc-500">
                    Editing Scene:
                  </span>
                  <select
                    value={String(selectedSceneRow.sceneId)}
                    onChange={(e) => setSelectedDcaSceneId(Number(e.target.value))}
                    className="px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-xs font-black text-white outline-none"
                  >
                    {matrix.rows.map((r) => (
                      <option key={r.sceneId} value={r.sceneId}>
                        #{r.sceneNumber} [{r.act}] {r.sceneName} ({r.activeChannels.length} active)
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  value={dcaConfig.bySceneId[String(selectedSceneRow.sceneId)]?.swapNote || ""}
                  onChange={(e) => {
                    const sceneKey = String(selectedSceneRow.sceneId);
                    const val = e.target.value;
                    setDcaConfig((prev) => ({
                      ...prev,
                      bySceneId: {
                        ...prev.bySceneId,
                        [sceneKey]: {
                          dcaChannels: prev.bySceneId[sceneKey]?.dcaChannels || {},
                          swapNote: val,
                        },
                      },
                    }));
                  }}
                  placeholder="Optional sound / mic-swap cue note for this scene..."
                  className="flex-1 min-w-[240px] px-3 py-2 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white outline-none focus:border-purple-500"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {DCA_NUMBERS.map((num) => {
                  const sceneKey = String(selectedSceneRow.sceneId);
                  const dcaKey = String(num);
                  const assigned = dcaConfig.bySceneId[sceneKey]?.dcaChannels?.[dcaKey] || [];
                  const candidateChannels =
                    selectedSceneRow.activeChannels.length > 0
                      ? selectedSceneRow.activeChannels
                      : matrix.micChannels;

                  return (
                    <div
                      key={num}
                      className="p-3.5 rounded-2xl bg-zinc-950 border border-white/10 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-white">
                          DCA {num}:{" "}
                          <span className="text-purple-300">
                            {dcaConfig.dcaLabels[dcaKey] || `Group ${num}`}
                          </span>
                        </span>
                        <span className="text-[10px] font-bold text-zinc-500">
                          {assigned.length} ch
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {candidateChannels.length === 0 ? (
                          <span className="text-[11px] text-zinc-600 italic">
                            Assign mic channels first
                          </span>
                        ) : (
                          candidateChannels.map((ch) => {
                            const active = assigned.includes(ch);
                            const actor = selectedSceneRow.cellsByMic[ch]?.activeActors[0];
                            return (
                              <button
                                key={ch}
                                type="button"
                                onClick={() => toggleChannelInDca(selectedSceneRow.sceneId, num, ch)}
                                className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold transition-colors ${
                                  active
                                    ? "bg-purple-600 border-purple-400 text-white"
                                    : "bg-zinc-900 border-white/10 text-zinc-400 hover:text-white"
                                }`}
                              >
                                {ch}
                                {actor ? ` (${actor.split(" ")[0]})` : ""}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
