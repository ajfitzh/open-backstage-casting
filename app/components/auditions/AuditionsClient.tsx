// app/components/auditions/AuditionsClient.tsx
"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { toast } from "@/app/components/ToastProvider";
import ActorProfileModal from "@/app/components/ActorProfileModal";
import ChoreoWorkspace from "@/app/components/ChoreoWorkspace";
import ScoringSidebar, { type BallotDraft } from "./ScoringSidebar";
import VideoRecorderModal from "./VideoRecorderModal";
import AuditionSlotBuilderModal from "./AuditionSlotBuilderModal";
import { AuditionDeckFilterBar } from "./AuditionDeckFilterBar";
import { AuditionPerformerList } from "./AuditionPerformerList";
import {
  fetchAuditionDeckData,
  saveAuditionVideoAction,
  saveGroupDanceVideoAction,
  saveJudgeBallotAction,
  toggleCallbackSelectionAction,
} from "@/app/actions/audition-panel";
import {
  sortAuditionSlots,
  type VideoKind,
} from "@/app/lib/audition-workflow-helpers";
import type { AuditionDeckPerformer } from "@/app/lib/db/audition-panel-repo";

export type AuditionSession = "Scheduled" | "Video/Remote" | "Walk-In";
export type JudgeRole = "Director" | "Music" | "Choreographer" | "Drop-In" | "Admin";
export type Performer = AuditionDeckPerformer;

export const ROLE_THEMES: Record<
  JudgeRole,
  { color: string; text: string; glow: string; weight: string }
> = {
  Director: {
    color: "border-blue-500",
    text: "text-blue-400",
    glow: "shadow-blue-500/20",
    weight: "Acting Priority",
  },
  Music: {
    color: "border-purple-500",
    text: "text-purple-400",
    glow: "shadow-purple-500/20",
    weight: "Vocal Priority",
  },
  Choreographer: {
    color: "border-emerald-500",
    text: "text-emerald-400",
    glow: "shadow-emerald-500/20",
    weight: "Dance Priority",
  },
  "Drop-In": {
    color: "border-amber-500",
    text: "text-amber-400",
    glow: "shadow-amber-500/20",
    weight: "Panel Judge",
  },
  Admin: {
    color: "border-zinc-400",
    text: "text-zinc-200",
    glow: "shadow-white/5",
    weight: "Full Panel",
  },
};

function mapRawRoleToJudgeRole(rawRole: string): JudgeRole {
  const lower = (rawRole || "").toLowerCase();
  if (lower.includes("director") && !lower.includes("music")) return "Director";
  if (lower.includes("music") || lower.includes("vocal")) return "Music";
  if (lower.includes("choreo") || lower.includes("dance")) return "Choreographer";
  if (lower.includes("admin") || lower.includes("producer") || lower.includes("executive")) {
    return "Admin";
  }
  return "Drop-In";
}

function parseHeightInches(heightStr: string): number {
  if (!heightStr || heightStr === "N/A") return 0;
  const match = heightStr.match(/(\d+)'(\d+)?/);
  if (match) return parseInt(match[1], 10) * 12 + (parseInt(match[2], 10) || 0);
  return parseInt(heightStr, 10) || 0;
}

interface AuditionsClientProps {
  tenant: string;
  productionId: number;
  productionTitle: string;
  serverJudgeName: string;
  serverJudgeEmail: string;
  serverJudgeRole: string;
  initialPerformers: AuditionDeckPerformer[];
  blueprintRoles?: string[];
}

export default function AuditionsClient({
  tenant,
  productionId,
  productionTitle,
  serverJudgeName,
  serverJudgeEmail,
  serverJudgeRole,
  initialPerformers,
  blueprintRoles = [],
}: AuditionsClientProps) {
  const judgeName = serverJudgeName || "Panel Judge";
  const judgeEmail = (serverJudgeEmail || "").toLowerCase();
  const initialJudgeRole = mapRawRoleToJudgeRole(serverJudgeRole);

  const [judgeRole, setJudgeRole] = useState<JudgeRole>(initialJudgeRole);
  const [workspaceMode, setWorkspaceMode] = useState<"deck" | "dance">(
    initialJudgeRole === "Choreographer" ? "dance" : "deck"
  );

  const [performers, setPerformers] = useState<AuditionDeckPerformer[]>(
    initialPerformers || []
  );
  const [selectedSlot, setSelectedSlot] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "checked_in" | "unscored" | "called_back" | "has_video"
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [maxHeight, setMaxHeight] = useState<number>(84);
  const [rangeFilter, setRangeFilter] = useState<string>("all");

  const [selectedPersonId, setSelectedPersonId] = useState<number | null>(null);
  const [inspectingActorId, setInspectingActorId] = useState<number | null>(null);
  const [showSlotBuilder, setShowSlotBuilder] = useState(false);
  const [recordingTarget, setRecordingTarget] = useState<{
    auditionId: number;
    name: string;
    kind: VideoKind;
  } | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [currentScores, setCurrentScores] = useState<BallotDraft>({
    vocal: 0,
    acting: 0,
    dance: 0,
    presence: 0,
    callbackVote: null,
    suggestedRoles: "",
    notes: "",
  });

  const selectedPerson = useMemo(
    () => performers.find((p) => p.id === selectedPersonId) || null,
    [performers, selectedPersonId]
  );

  const inspectingActor = useMemo(
    () => performers.find((p) => p.id === inspectingActorId) || null,
    [performers, inspectingActorId]
  );

  const refreshDeck = useCallback(async () => {
    const res = await fetchAuditionDeckData(tenant, productionId, false);
    if (res.success) {
      setPerformers(res.performers);
    }
  }, [tenant, productionId]);

  // Live 15-second panel sync so all 3-6 judges see updates in near real-time
  useEffect(() => {
    const timer = setInterval(() => {
      refreshDeck().catch(() => {});
    }, 15000);
    return () => clearInterval(timer);
  }, [refreshDeck]);

  const getMyBallot = useCallback(
    (person: AuditionDeckPerformer) => {
      return person.ballots.find(
        (b) => b.round === "audition" && b.judgeEmail.toLowerCase() === judgeEmail
      );
    },
    [judgeEmail]
  );

  const openPersonForScoring = useCallback(
    (person: AuditionDeckPerformer) => {
      setSelectedPersonId(person.id);
      const mine = getMyBallot(person);
      setCurrentScores({
        vocal: mine?.vocalScore ?? 0,
        acting: mine?.actingScore ?? 0,
        dance: mine?.danceScore ?? 0,
        presence: mine?.stagePresenceScore ?? 0,
        callbackVote: mine?.callbackVote ?? null,
        suggestedRoles: mine?.suggestedRoles || "",
        notes: mine?.notes || "",
      });
    },
    [getMyBallot]
  );

  // Chronologically sorted standardized audition slots
  const slotCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of performers) {
      const slot = p.timeSlot || "Unscheduled";
      counts.set(slot, (counts.get(slot) || 0) + 1);
    }
    return counts;
  }, [performers]);

  const sortedSlots = useMemo(
    () => sortAuditionSlots(Array.from(slotCounts.keys())),
    [slotCounts]
  );

  const visibleList = useMemo(() => {
    return performers.filter((p) => {
      if (selectedSlot !== "ALL" && (p.timeSlot || "Unscheduled") !== selectedSlot) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hit =
          p.name.toLowerCase().includes(q) ||
          (p.auditionNumber || "").toLowerCase().includes(q) ||
          (p.song || "").toLowerCase().includes(q) ||
          (p.preferredRoles || "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (statusFilter === "checked_in" && !p.isCheckedIn) return false;
      if (statusFilter === "unscored" && Boolean(getMyBallot(p))) return false;
      if (statusFilter === "called_back" && !p.isCalledBack) return false;
      if (
        statusFilter === "has_video" &&
        !p.auditionVideoUrl &&
        !p.danceVideoUrl &&
        !p.callbackVideoUrl
      ) {
        return false;
      }
      const pHeight = parseHeightInches(p.height);
      if (maxHeight < 84 && pHeight > 0 && pHeight > maxHeight) return false;
      if (
        rangeFilter !== "all" &&
        !(p.vocalRange || p.voiceType || "").toLowerCase().includes(rangeFilter.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [performers, selectedSlot, searchQuery, statusFilter, maxHeight, rangeFilter, getMyBallot]);

  const grouped = useMemo(() => {
    const map: Record<string, AuditionDeckPerformer[]> = {};
    for (const p of visibleList) {
      const key = p.timeSlot || "Unscheduled";
      if (!map[key]) map[key] = [];
      map[key].push(p);
    }
    const ordered: Record<string, AuditionDeckPerformer[]> = {};
    for (const key of sortAuditionSlots(Object.keys(map))) {
      ordered[key] = map[key];
    }
    return ordered;
  }, [visibleList]);

  const flatVisible = useMemo(() => Object.values(grouped).flat(), [grouped]);
  const currentIndex = selectedPerson
    ? flatVisible.findIndex((p) => p.id === selectedPerson.id)
    : -1;

  const navigateActor = (delta: -1 | 1) => {
    const nextIdx = currentIndex + delta;
    if (nextIdx >= 0 && nextIdx < flatVisible.length) {
      openPersonForScoring(flatVisible[nextIdx]);
    }
  };

  const handleSaveBallot = async (advanceNext = false) => {
    if (!selectedPerson) return;
    setIsSaving(true);
    try {
      const res = await saveJudgeBallotAction(tenant, productionId, selectedPerson.id, {
        round: "audition",
        judgeRoleOverride: judgeRole,
        vocalScore: currentScores.vocal || null,
        actingScore: currentScores.acting || null,
        danceScore: currentScores.dance || null,
        stagePresenceScore: currentScores.presence || null,
        callbackVote: currentScores.callbackVote,
        suggestedRoles: currentScores.suggestedRoles,
        notes: currentScores.notes,
      });

      if (!res.success) {
        toast.error(res.error || "Could not save judge ballot.");
        return;
      }

      setPerformers((prev) =>
        prev.map((p) =>
          p.id === selectedPerson.id
            ? {
                ...p,
                ballots: res.ballots,
                auditionConsensus: res.auditionConsensus,
                callbackConsensus: res.callbackConsensus,
                vocal: res.auditionConsensus.avgVocal,
                acting: res.auditionConsensus.avgActing,
                dance: res.auditionConsensus.avgDance,
                presence: res.auditionConsensus.avgPresence,
              }
            : p
        )
      );

      toast.success(`Ballot saved for ${selectedPerson.name}`);
      if (advanceNext && currentIndex >= 0 && currentIndex < flatVisible.length - 1) {
        openPersonForScoring(flatVisible[currentIndex + 1]);
      }
    } catch {
      toast.error("Failed to save ballot. Check your connection.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleCallback = async (person: AuditionDeckPerformer) => {
    const next = !person.isCalledBack;
    setPerformers((prev) =>
      prev.map((p) =>
        p.id === person.id
          ? { ...p, isCalledBack: next, status: next ? "Called Back" : p.isCheckedIn ? "Checked In" : "Pending" }
          : p
      )
    );
    const res = await toggleCallbackSelectionAction(tenant, productionId, person.id, next);
    if (!res.success) {
      toast.error(res.error || "Failed to update callback status.");
      refreshDeck();
    } else {
      toast.success(next ? `${person.name} added to Callbacks` : `${person.name} removed from Callbacks`);
    }
  };

  const handleVideoSaved = async (auditionId: number, kind: VideoKind, publicUrl: string | null) => {
    const res = await saveAuditionVideoAction(tenant, productionId, auditionId, kind, publicUrl);
    if (!res.success) {
      toast.error(res.error || "Failed to save video URL.");
      return;
    }
    setPerformers((prev) =>
      prev.map((p) => {
        if (p.id !== auditionId) return p;
        const updated = { ...p };
        if (kind === "audition") updated.auditionVideoUrl = publicUrl;
        if (kind === "dance") updated.danceVideoUrl = publicUrl;
        if (kind === "callback") updated.callbackVideoUrl = publicUrl;
        updated.video =
          updated.auditionVideoUrl || updated.danceVideoUrl || updated.callbackVideoUrl || null;
        return updated;
      })
    );
  };

  const handleDanceBallotSave = async (auditionId: number, score: number, notes: string) => {
    const res = await saveJudgeBallotAction(tenant, productionId, auditionId, {
      round: "audition",
      judgeRoleOverride: "Choreographer",
      danceScore: score > 0 ? score : null,
      notes,
    });
    if (res.success) {
      setPerformers((prev) =>
        prev.map((p) =>
          p.id === auditionId
            ? {
                ...p,
                ballots: res.ballots,
                auditionConsensus: res.auditionConsensus,
                dance: res.auditionConsensus.avgDance,
                choreoNotes: notes,
              }
            : p
        )
      );
    } else {
      toast.error(res.error || "Could not save dance score.");
    }
  };

  const handleGroupDanceVideo = async (auditionIds: number[], videoUrl: string | null) => {
    const res = await saveGroupDanceVideoAction(tenant, productionId, auditionIds, videoUrl);
    if (!res.success) {
      toast.error(res.error || "Failed to save group dance video.");
      return;
    }
    const idSet = new Set(auditionIds);
    setPerformers((prev) =>
      prev.map((p) =>
        idSet.has(p.id)
          ? {
              ...p,
              danceVideoUrl: videoUrl,
              video: p.auditionVideoUrl || videoUrl || p.callbackVideoUrl || null,
            }
          : p
      )
    );
  };

  const calledBackCount = useMemo(
    () => performers.filter((p) => p.isCalledBack).length,
    [performers]
  );
  const myScoredCount = useMemo(
    () => performers.filter((p) => Boolean(getMyBallot(p))).length,
    [performers, getMyBallot]
  );

  return (
    <>
      <div className="flex flex-col h-full bg-black text-white overflow-hidden">
        {/* TOP HEADER */}
        <AuditionDeckFilterBar
          productionTitle={productionTitle}
          productionId={productionId}
          judgeName={judgeName}
          judgeRole={judgeRole}
          onJudgeRoleChange={setJudgeRole}
          workspaceMode={workspaceMode}
          onWorkspaceModeChange={setWorkspaceMode}
          myScoredCount={myScoredCount}
          totalPerformers={performers.length}
          calledBackCount={calledBackCount}
          sortedSlots={sortedSlots}
          selectedSlot={selectedSlot}
          onSelectSlot={setSelectedSlot}
          slotCounts={slotCounts}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          maxHeight={maxHeight}
          onMaxHeightChange={setMaxHeight}
          rangeFilter={rangeFilter}
          onRangeFilterChange={setRangeFilter}
          onOpenSlotBuilder={() => setShowSlotBuilder(true)}
        />

        {/* WORKSPACE BODY */}
        {workspaceMode === "dance" ? (
          <div className="flex-1 overflow-hidden">
            <ChoreoWorkspace
              tenant={tenant}
              people={performers}
              judgeEmail={judgeEmail}
              onSaveDanceBallot={handleDanceBallotSave}
              onSaveGroupVideo={handleGroupDanceVideo}
            />
          </div>
        ) : (
          <div className="flex-1 flex min-h-0 overflow-hidden">
            {/* LEFT ROSTER LIST */}
            <div className="flex-1 overflow-y-auto p-3 md:p-5 space-y-5 custom-scrollbar">
              <AuditionPerformerList
                grouped={grouped}
                totalVisibleCount={flatVisible.length}
                selectedPersonId={selectedPersonId}
                getMyBallot={getMyBallot}
                onOpenPersonForScoring={openPersonForScoring}
                onToggleCallback={handleToggleCallback}
                onInspectActor={(id) => setInspectingActorId(id)}
                onRecordVideo={(info) => setRecordingTarget(info)}
              />
            </div>

            {/* RIGHT SCORING DRAWER */}
            {selectedPerson && (
              <ScoringSidebar
                selectedPerson={selectedPerson}
                setSelectedPerson={(p) => setSelectedPersonId(p ? p.id : null)}
                judgeRole={judgeRole}
                judgeEmail={judgeEmail}
                round="audition"
                blueprintRoles={blueprintRoles}
                currentScores={currentScores}
                setCurrentScores={setCurrentScores}
                isSaving={isSaving}
                onSave={handleSaveBallot}
                onNavigate={navigateActor}
                canGoPrev={currentIndex > 0}
                canGoNext={currentIndex >= 0 && currentIndex < flatVisible.length - 1}
                onInspectActor={() => setInspectingActorId(selectedPerson.id)}
                onToggleCallback={() => handleToggleCallback(selectedPerson)}
                onRecordVideo={(kind) =>
                  setRecordingTarget({
                    auditionId: selectedPerson.id,
                    name: selectedPerson.name,
                    kind,
                  })
                }
                onDeleteVideo={(kind) => {
                  if (confirm(`Remove this ${kind} video?`)) {
                    handleVideoSaved(selectedPerson.id, kind, null);
                  }
                }}
              />
            )}
          </div>
        )}
      </div>

      {/* ACTOR DOSSIER MODAL */}
      {inspectingActor && (
        <ActorProfileModal
          actor={inspectingActor}
          onClose={() => setInspectingActorId(null)}
          onRecordVideo={(kind) =>
            setRecordingTarget({
              auditionId: inspectingActor.id,
              name: inspectingActor.name,
              kind,
            })
          }
          onDeleteVideo={(kind) => {
            if (confirm(`Remove this ${kind} video?`)) {
              handleVideoSaved(inspectingActor.id, kind, null);
            }
          }}
        />
      )}

      {/* VIDEO RECORDER MODAL */}
      {recordingTarget && (
        <VideoRecorderModal
          tenant={tenant}
          subjectLabel={recordingTarget.name}
          videoKind={recordingTarget.kind}
          onSaved={(publicUrl) =>
            handleVideoSaved(recordingTarget.auditionId, recordingTarget.kind, publicUrl)
          }
          onClose={() => setRecordingTarget(null)}
        />
      )}

      {/* STANDARDIZED SLOT GENERATOR MODAL */}
      {showSlotBuilder && (
        <AuditionSlotBuilderModal
          tenant={tenant}
          productionId={productionId}
          onCreated={refreshDeck}
          onClose={() => setShowSlotBuilder(false)}
        />
      )}
    </>
  );
}
