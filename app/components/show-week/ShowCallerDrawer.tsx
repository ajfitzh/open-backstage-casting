"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  ChevronRight,
  Loader2,
  Megaphone,
  Radio,
  Search,
  Send,
  Trash2,
  UserSearch,
  X,
} from "lucide-react";
import {
  clearRunnerAlertAction,
  toggleRehearsalDismissedAction,
  triggerRunnerAlertAction,
  updateLiveShowCuesAction,
} from "@/app/actions/show-week";
import {
  LIVE_STATE_UPDATED_EVENT,
  dispatchLiveStateUpdated,
  type ProductionLiveStateDto,
  type ShowCallerCastOption,
  type ShowCallerSceneOption,
} from "@/app/lib/show-week-types";
import { toast } from "@/app/components/ToastProvider";
import { hapticMedium } from "@/app/lib/haptics";

interface ShowCallerDrawerProps {
  tenant: string;
  productionId: number;
  productionTitle: string;
  scenes: ShowCallerSceneOption[];
  cast: ShowCallerCastOption[];
  initialLiveState: ProductionLiveStateDto;
  compactTrigger?: boolean;
}

const LOCATION_PRESETS = ["Stage Left", "Stage Right", "Mic Check", "Lobby"] as const;

export default function ShowCallerDrawer({
  tenant,
  productionId,
  productionTitle,
  scenes,
  cast,
  initialLiveState,
  compactTrigger = false,
}: ShowCallerDrawerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [liveState, setLiveState] = useState<ProductionLiveStateDto>(initialLiveState);

  // Cue form state
  const [currentSceneId, setCurrentSceneId] = useState<number | "">(
    initialLiveState.currentSceneId ?? ""
  );
  const [onDeckSceneId, setOnDeckSceneId] = useState<number | "">(
    initialLiveState.onDeckSceneId ?? ""
  );
  const [onDeckCastText, setOnDeckCastText] = useState<string>(
    (initialLiveState.onDeckCastNames || []).join(", ")
  );
  const [savingCues, setSavingCues] = useState(false);
  const [togglingDismissed, setTogglingDismissed] = useState(false);

  // Runner alert state
  const [actorQuery, setActorQuery] = useState("");
  const [selectedActorName, setSelectedActorName] = useState("");
  const [selectedLocation, setSelectedLocation] = useState<string>("Stage Left");
  const [sendingRunner, setSendingRunner] = useState(false);
  const [clearingId, setClearingId] = useState<string | null>(null);

  const sceneById = useMemo(() => {
    const map = new Map<number, ShowCallerSceneOption>();
    for (const s of scenes) map.set(s.id, s);
    return map;
  }, [scenes]);

  const filteredCast = useMemo(() => {
    const q = actorQuery.trim().toLowerCase();
    if (!q) return cast.slice(0, 12);
    return cast
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.roles.some((r) => r.toLowerCase().includes(q))
      )
      .slice(0, 12);
  }, [actorQuery, cast]);

  // Keep synced with external updates from LiveShowBanner polling
  useEffect(() => {
    const onUpdate = (ev: Event) => {
      const custom = ev as CustomEvent<ProductionLiveStateDto>;
      if (custom.detail && custom.detail.productionId === productionId) {
        setLiveState(custom.detail);
      }
    };
    window.addEventListener(LIVE_STATE_UPDATED_EVENT, onUpdate);
    return () => window.removeEventListener(LIVE_STATE_UPDATED_EVENT, onUpdate);
  }, [productionId]);

  const handleSelectOnDeckScene = (rawVal: string) => {
    if (!rawVal) {
      setOnDeckSceneId("");
      setOnDeckCastText("");
      return;
    }
    const id = Number(rawVal);
    setOnDeckSceneId(id);
    const scene = sceneById.get(id);
    setOnDeckCastText(scene ? scene.castNames.join(", ") : "");
  };

  const pushCues = async (
    nextCurrentId: number | null,
    nextOnDeckId: number | null,
    castNamesOverride?: string[]
  ) => {
    setSavingCues(true);
    const curScene = nextCurrentId ? sceneById.get(nextCurrentId) : null;
    const deckScene = nextOnDeckId ? sceneById.get(nextOnDeckId) : null;
    const parsedNames =
      castNamesOverride ??
      onDeckCastText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

    const res = await updateLiveShowCuesAction(tenant, productionId, {
      currentSceneId: curScene ? curScene.id : null,
      currentSceneLabel: curScene ? curScene.name : null,
      onDeckSceneId: deckScene ? deckScene.id : null,
      onDeckSceneLabel: deckScene ? deckScene.name : null,
      onDeckCastNames: deckScene ? parsedNames : [],
    });

    if (res.success && res.state) {
      hapticMedium();
      setLiveState(res.state);
      dispatchLiveStateUpdated(res.state);
      toast.success("Live stage cues updated.");
    } else {
      toast.error(res.error || "Failed to update live cues.");
    }
    setSavingCues(false);
  };

  const handleAdvanceNextScene = async () => {
    if (scenes.length === 0) return;

    let nextCurrent: ShowCallerSceneOption | null = null;
    let nextOnDeck: ShowCallerSceneOption | null = null;

    if (onDeckSceneId !== "") {
      const deckIdx = scenes.findIndex((s) => s.id === Number(onDeckSceneId));
      if (deckIdx >= 0) {
        nextCurrent = scenes[deckIdx];
        nextOnDeck = scenes[deckIdx + 1] ?? null;
      }
    } else if (currentSceneId !== "") {
      const curIdx = scenes.findIndex((s) => s.id === Number(currentSceneId));
      if (curIdx >= 0) {
        nextCurrent = scenes[curIdx + 1] ?? null;
        nextOnDeck = scenes[curIdx + 2] ?? null;
      }
    } else {
      nextCurrent = scenes[0] ?? null;
      nextOnDeck = scenes[1] ?? null;
    }

    const nextCurId = nextCurrent ? nextCurrent.id : null;
    const nextDeckId = nextOnDeck ? nextOnDeck.id : null;
    const nextCast = nextOnDeck ? nextOnDeck.castNames : [];

    setCurrentSceneId(nextCurId ?? "");
    setOnDeckSceneId(nextDeckId ?? "");
    setOnDeckCastText(nextCast.join(", "));
    await pushCues(nextCurId, nextDeckId, nextCast);
  };

  const handleClearCues = async () => {
    setCurrentSceneId("");
    setOnDeckSceneId("");
    setOnDeckCastText("");
    await pushCues(null, null, []);
  };

  const handleToggleDismissed = async () => {
    setTogglingDismissed(true);
    const nextVal = !liveState.rehearsalDismissed;
    const res = await toggleRehearsalDismissedAction(tenant, productionId, nextVal);
    if (res.success && res.state) {
      setLiveState(res.state);
      dispatchLiveStateUpdated(res.state);
      toast.success(
        nextVal
          ? "Rehearsal marked Dismissed — Ready for Pickup!"
          : "Dismissal banner cleared."
      );
    } else {
      toast.error(res.error || "Failed to toggle dismissal status.");
    }
    setTogglingDismissed(false);
  };

  const handleTriggerRunner = async () => {
    const targetActor = (selectedActorName || actorQuery).trim();
    if (!targetActor) {
      toast.error("Select or type an actor name first.");
      return;
    }
    setSendingRunner(true);
    const res = await triggerRunnerAlertAction(
      tenant,
      productionId,
      targetActor,
      selectedLocation
    );
    if (res.success && res.state) {
      hapticMedium();
      setLiveState(res.state);
      dispatchLiveStateUpdated(res.state);
      setActorQuery("");
      setSelectedActorName("");
      toast.success(`Runner paged for ${targetActor} (${selectedLocation}).`);
    } else {
      toast.error(res.error || "Failed to send runner alert.");
    }
    setSendingRunner(false);
  };

  const handleClearRunner = async (alertId: string) => {
    setClearingId(alertId);
    const res = await clearRunnerAlertAction(tenant, productionId, alertId);
    if (res.success && res.state) {
      setLiveState(res.state);
      dispatchLiveStateUpdated(res.state);
    }
    setClearingId(null);
  };

  const activeAlertsCount = liveState.activeRunnerAlerts.length;
  const isCueActive = Boolean(
    liveState.currentSceneLabel || liveState.onDeckSceneLabel
  );

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className={
          compactTrigger
            ? "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-bold transition-colors shrink-0"
            : "inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-black uppercase tracking-wider transition-colors shrink-0 shadow-lg"
        }
        title="Open Live Show Caller Controls"
      >
        <Radio className={`w-3.5 h-3.5 ${isCueActive ? "animate-pulse text-emerald-400" : ""}`} />
        <span>Show Caller</span>
        {activeAlertsCount > 0 && (
          <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-black leading-none">
            {activeAlertsCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm animate-in fade-in"
          onClick={() => setIsOpen(false)}
        >
          <aside
            className="w-full max-w-md h-full bg-zinc-950 border-l border-zinc-800 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-zinc-800 bg-zinc-900/80 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Radio className="w-4 h-4 text-amber-400" />
                  <h2 className="text-base font-black text-white uppercase tracking-wider">
                    Show Caller
                  </h2>
                </div>
                <p className="text-xs text-zinc-400 truncate mt-0.5">
                  {productionTitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                aria-label="Close Show Caller"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 pb-[calc(env(safe-area-inset-bottom)+5.5rem)] space-y-6 custom-scrollbar overscroll-y-contain">
              {/* SECTION 1: ON DECK / PLACES CUE CONTROLLER */}
              <section className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-black uppercase tracking-widest text-amber-400">
                    On Deck / Places Cues
                  </h3>
                  <button
                    type="button"
                    disabled={savingCues || scenes.length === 0}
                    onClick={() => void handleAdvanceNextScene()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black uppercase tracking-wider disabled:opacity-50"
                  >
                    Next Scene <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      Now On Stage
                    </label>
                    <select
                      value={currentSceneId}
                      onChange={(e) =>
                        setCurrentSceneId(e.target.value ? Number(e.target.value) : "")
                      }
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
                    >
                      <option value="">— None / Cleared —</option>
                      {scenes.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.order ? `#${s.order} ` : ""}
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      On Deck
                    </label>
                    <select
                      value={onDeckSceneId}
                      onChange={(e) => handleSelectOnDeckScene(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-amber-500"
                    >
                      <option value="">— None / Cleared —</option>
                      {scenes.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.order ? `#${s.order} ` : ""}
                          {s.name}
                          {s.castNames.length > 0 ? ` (${s.castNames.length} cast)` : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      On Deck Cast (Auto-filled, editable)
                    </label>
                    <textarea
                      rows={2}
                      value={onDeckCastText}
                      onChange={(e) => setOnDeckCastText(e.target.value)}
                      placeholder="Comma-separated actor names..."
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-200 outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={savingCues}
                    onClick={() =>
                      void pushCues(
                        currentSceneId === "" ? null : Number(currentSceneId),
                        onDeckSceneId === "" ? null : Number(onDeckSceneId)
                      )
                    }
                    className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black uppercase tracking-wider disabled:opacity-50"
                  >
                    {savingCues ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Radio className="w-3.5 h-3.5" />
                    )}
                    Push Cues Live
                  </button>
                  <button
                    type="button"
                    disabled={savingCues}
                    onClick={() => void handleClearCues()}
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-bold"
                    title="Clear Now & On Deck banner"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Clear
                  </button>
                </div>
              </section>

              {/* SECTION 2: ONE-TAP RUNNER NEEDED */}
              <section className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-3.5">
                <div className="flex items-center gap-2">
                  <UserSearch className="w-4 h-4 text-red-400" />
                  <h3 className="text-xs font-black uppercase tracking-widest text-red-400">
                    Page Runner for Actor
                  </h3>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={actorQuery}
                    onChange={(e) => {
                      setActorQuery(e.target.value);
                      setSelectedActorName("");
                    }}
                    placeholder="Search cast member..."
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl py-2 pl-9 pr-3 text-sm text-white outline-none focus:border-red-500"
                  />
                </div>

                {filteredCast.length > 0 && (
                  <div className="max-h-32 overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-950 divide-y divide-zinc-900 custom-scrollbar">
                    {filteredCast.map((actor) => {
                      const isSelected = selectedActorName === actor.name;
                      return (
                        <button
                          key={actor.personId}
                          type="button"
                          onClick={() => {
                            setSelectedActorName(actor.name);
                            setActorQuery(actor.name);
                          }}
                          className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                            isSelected
                              ? "bg-red-500/20 text-white font-bold"
                              : "hover:bg-zinc-900 text-zinc-300"
                          }`}
                        >
                          <span className="truncate">{actor.name}</span>
                          {actor.roles.length > 0 && (
                            <span className="text-[10px] text-zinc-500 truncate max-w-[140px]">
                              {actor.roles[0]}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                    Needed At
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {LOCATION_PRESETS.map((loc) => (
                      <button
                        key={loc}
                        type="button"
                        onClick={() => setSelectedLocation(loc)}
                        className={`py-2 px-3 rounded-xl text-xs font-bold border transition-colors ${
                          selectedLocation === loc
                            ? "bg-amber-500/20 border-amber-400 text-amber-200"
                            : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white"
                        }`}
                      >
                        {loc}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={sendingRunner || !(selectedActorName || actorQuery).trim()}
                  onClick={() => void handleTriggerRunner()}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider disabled:opacity-50"
                >
                  {sendingRunner ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  Send Runner Alert
                </button>

                {liveState.activeRunnerAlerts.length > 0 && (
                  <div className="pt-2 border-t border-zinc-800 space-y-2">
                    <p className="text-[10px] font-black uppercase tracking-widest text-zinc-400">
                      Active Runner Alerts ({liveState.activeRunnerAlerts.length})
                    </p>
                    {liveState.activeRunnerAlerts.map((alert) => (
                      <div
                        key={alert.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-red-950/50 border border-red-500/30"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {alert.actorName}
                          </div>
                          <div className="text-[11px] text-amber-300">
                            {alert.location} • by {alert.createdBy}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={clearingId === alert.id}
                          onClick={() => void handleClearRunner(alert.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-black uppercase tracking-wider shrink-0 disabled:opacity-50"
                        >
                          {clearingId === alert.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Check className="w-3 h-3" />
                          )}
                          Found / Clear
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* SECTION 3: REHEARSAL DISMISSAL TOGGLE */}
              <section className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Megaphone className="w-4 h-4 text-emerald-400" />
                  <h3 className="text-xs font-black uppercase tracking-widest text-emerald-400">
                    Parent Pickup Status
                  </h3>
                </div>
                <p className="text-xs text-zinc-400">
                  When enabled, parents see a live{" "}
                  <strong className="text-emerald-300">
                    Dismissed / Ready for Pickup
                  </strong>{" "}
                  banner on their Family Hub.
                </p>
                <button
                  type="button"
                  disabled={togglingDismissed}
                  onClick={() => void handleToggleDismissed()}
                  className={`w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-black uppercase tracking-wider transition-all disabled:opacity-50 ${
                    liveState.rehearsalDismissed
                      ? "bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-950/60"
                      : "bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700"
                  }`}
                >
                  {togglingDismissed ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  {liveState.rehearsalDismissed
                    ? "Rehearsal Dismissed (Tap to Reset)"
                    : "Mark Rehearsal Dismissed / Ready for Pickup"}
                </button>
              </section>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
