// app/components/auditions/CallbacksClient.tsx
"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { toast } from "@/app/components/ToastProvider";
import { X } from "lucide-react";
import ActorProfileModal from "@/app/components/ActorProfileModal";
import ScoringSidebar, { type BallotDraft } from "./ScoringSidebar";
import VideoRecorderModal from "./VideoRecorderModal";
import CallbackInviteModal from "./CallbackInviteModal";
import { CallbackFilterToolbar } from "./CallbackFilterToolbar";
import { CallbackPerformerGrid } from "./CallbackPerformerGrid";
import { PromoteToCallbacksModal } from "./PromoteToCallbacksModal";
import { CallbackCompareModal } from "./CallbackCompareModal";
import { type JudgeRole, ROLE_THEMES } from "./AuditionsClient";
import {
  fetchAuditionDeckData,
  saveAuditionVideoAction,
  saveJudgeBallotAction,
  toggleCallbackSelectionAction,
} from "@/app/actions/audition-panel";
import type { AuditionDeckPerformer } from "@/app/lib/db/audition-panel-repo";
import type { VideoKind } from "@/app/lib/audition-workflow-helpers";

interface CallbacksClientProps {
  tenant: string;
  productionId: number;
  productionTitle: string;
  serverJudgeName: string;
  serverJudgeEmail: string;
  serverJudgeRole: string;
  initialPerformers: AuditionDeckPerformer[];
  blueprintRoles?: string[];
}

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

export default function CallbacksClient({
  tenant,
  productionId,
  productionTitle,
  serverJudgeName,
  serverJudgeEmail,
  serverJudgeRole,
  initialPerformers,
  blueprintRoles = [],
}: CallbacksClientProps) {
  const judgeName = serverJudgeName || "Panel Judge";
  const judgeEmail = (serverJudgeEmail || "").toLowerCase();
  const [judgeRole, setJudgeRole] = useState<JudgeRole>(mapRawRoleToJudgeRole(serverJudgeRole));

  // Keep full production pool so staff can promote/add actors into Callbacks anytime
  const [allPerformers, setAllPerformers] = useState<AuditionDeckPerformer[]>(
    initialPerformers || []
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [groupFilter, setGroupFilter] = useState<string>("ALL");

  const [selectedPersonId, setSelectedPersonId] = useState<number | null>(null);
  const [inspectingActorId, setInspectingActorId] = useState<number | null>(null);
  const [showPromoteModal, setShowPromoteModal] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [promoteSearch, setPromoteSearch] = useState("");
  const [editingGroupFor, setEditingGroupFor] = useState<{
    id: number;
    name: string;
    value: string;
  } | null>(null);

  // Side-by-side comparison (2-4 actors)
  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [showCompareModal, setShowCompareModal] = useState(false);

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

  const refreshDeck = useCallback(async () => {
    const res = await fetchAuditionDeckData(tenant, productionId, false);
    if (res.success) {
      setAllPerformers(res.performers);
    }
  }, [tenant, productionId]);

  useEffect(() => {
    const timer = setInterval(() => {
      refreshDeck().catch(() => {});
    }, 15000);
    return () => clearInterval(timer);
  }, [refreshDeck]);

  const calledBackList = useMemo(
    () => allPerformers.filter((p) => p.isCalledBack),
    [allPerformers]
  );

  // Unique callback groups from callbackStatus tags (comma-separated)
  const callbackGroups = useMemo(() => {
    const set = new Set<string>();
    for (const p of calledBackList) {
      if (p.callbackStatus) {
        for (const tag of p.callbackStatus.split(",")) {
          const clean = tag.trim();
          if (clean) set.add(clean);
        }
      }
    }
    return Array.from(set).sort();
  }, [calledBackList]);

  const visibleCallbacks = useMemo(() => {
    return calledBackList.filter((p) => {
      if (groupFilter !== "ALL") {
        const tags = (p.callbackStatus || "")
          .split(",")
          .map((t) => t.trim().toLowerCase());
        if (!tags.includes(groupFilter.toLowerCase())) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hit =
          p.name.toLowerCase().includes(q) ||
          (p.auditionNumber || "").toLowerCase().includes(q) ||
          (p.callbackStatus || "").toLowerCase().includes(q) ||
          p.auditionConsensus.suggestedRoles.some((r) => r.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [calledBackList, groupFilter, searchQuery]);

  const selectedPerson = useMemo(
    () => allPerformers.find((p) => p.id === selectedPersonId) || null,
    [allPerformers, selectedPersonId]
  );

  const inspectingActor = useMemo(
    () => allPerformers.find((p) => p.id === inspectingActorId) || null,
    [allPerformers, inspectingActorId]
  );

  const getMyCallbackBallot = useCallback(
    (person: AuditionDeckPerformer) => {
      return person.ballots.find(
        (b) => b.round === "callback" && b.judgeEmail.toLowerCase() === judgeEmail
      );
    },
    [judgeEmail]
  );

  const openPersonForCallbackScoring = useCallback(
    (person: AuditionDeckPerformer) => {
      setSelectedPersonId(person.id);
      const mine = getMyCallbackBallot(person);
      setCurrentScores({
        vocal: mine?.vocalScore ?? 0,
        acting: mine?.actingScore ?? 0,
        dance: mine?.danceScore ?? 0,
        presence: mine?.stagePresenceScore ?? 0,
        callbackVote: mine?.callbackVote ?? null,
        suggestedRoles: mine?.suggestedRoles || person.callbackStatus || "",
        notes: mine?.notes || "",
      });
    },
    [getMyCallbackBallot]
  );

  const currentIndex = selectedPerson
    ? visibleCallbacks.findIndex((p) => p.id === selectedPerson.id)
    : -1;

  const navigateActor = (delta: -1 | 1) => {
    const nextIdx = currentIndex + delta;
    if (nextIdx >= 0 && nextIdx < visibleCallbacks.length) {
      openPersonForCallbackScoring(visibleCallbacks[nextIdx]);
    }
  };

  const handleSaveCallbackBallot = async (advanceNext = false) => {
    if (!selectedPerson) return;
    setIsSaving(true);
    try {
      const res = await saveJudgeBallotAction(tenant, productionId, selectedPerson.id, {
        round: "callback",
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
        toast.error(res.error || "Could not save callback ballot.");
        return;
      }

      setAllPerformers((prev) =>
        prev.map((p) =>
          p.id === selectedPerson.id
            ? {
                ...p,
                ballots: res.ballots,
                auditionConsensus: res.auditionConsensus,
                callbackConsensus: res.callbackConsensus,
              }
            : p
        )
      );
      toast.success(`Callback ballot saved for ${selectedPerson.name}`);

      if (advanceNext && currentIndex >= 0 && currentIndex < visibleCallbacks.length - 1) {
        openPersonForCallbackScoring(visibleCallbacks[currentIndex + 1]);
      }
    } catch {
      toast.error("Failed to save callback ballot.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleCallback = async (
    person: AuditionDeckPerformer,
    nextState: boolean,
    groupLabel?: string
  ) => {
    setAllPerformers((prev) =>
      prev.map((p) =>
        p.id === person.id
          ? {
              ...p,
              isCalledBack: nextState,
              status: nextState ? "Called Back" : p.isCheckedIn ? "Checked In" : "Pending",
              callbackStatus:
                groupLabel !== undefined ? groupLabel : nextState ? p.callbackStatus : "",
            }
          : p
      )
    );
    const res = await toggleCallbackSelectionAction(
      tenant,
      productionId,
      person.id,
      nextState,
      groupLabel
    );
    if (!res.success) {
      toast.error(res.error || "Failed to update callback status.");
      refreshDeck();
    } else {
      toast.success(
        nextState
          ? `${person.name} updated in Callbacks`
          : `${person.name} removed from Callbacks`
      );
    }
  };

  const handleVideoSaved = async (auditionId: number, kind: VideoKind, publicUrl: string | null) => {
    const res = await saveAuditionVideoAction(tenant, productionId, auditionId, kind, publicUrl);
    if (!res.success) {
      toast.error(res.error || "Failed to save video.");
      return;
    }
    setAllPerformers((prev) =>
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

  const toggleCompare = (id: number) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 4) {
        toast.warning("You can compare up to 4 actors side-by-side.");
        return prev;
      }
      return [...prev, id];
    });
  };

  const compareActors = useMemo(
    () => allPerformers.filter((p) => compareIds.includes(p.id)),
    [allPerformers, compareIds]
  );

  // Candidates not yet called back, sorted by Strong Yes / Yes votes then Panel Average
  const promotableCandidates = useMemo(() => {
    return allPerformers
      .filter((p) => !p.isCalledBack)
      .filter((p) =>
        promoteSearch.trim()
          ? p.name.toLowerCase().includes(promoteSearch.toLowerCase()) ||
            (p.auditionNumber || "").includes(promoteSearch.trim())
          : true
      )
      .sort((a, b) => {
        const scoreA =
          a.auditionConsensus.votes.strongYes * 3 +
          a.auditionConsensus.votes.yes * 2 +
          a.auditionConsensus.overallAverage;
        const scoreB =
          b.auditionConsensus.votes.strongYes * 3 +
          b.auditionConsensus.votes.yes * 2 +
          b.auditionConsensus.overallAverage;
        return scoreB - scoreA;
      });
  }, [allPerformers, promoteSearch]);

  return (
    <>
      <div className="flex flex-col h-full bg-black text-white overflow-hidden">
        {/* HEADER TOOLBAR */}
        <CallbackFilterToolbar
          tenant={tenant}
          productionId={productionId}
          productionTitle={productionTitle}
          calledBackCount={calledBackList.length}
          judgeName={judgeName}
          judgeRole={judgeRole}
          onJudgeRoleChange={setJudgeRole}
          compareCount={compareIds.length}
          onOpenCompareModal={() => setShowCompareModal(true)}
          onOpenPromoteModal={() => setShowPromoteModal(true)}
          onOpenInviteModal={() => setShowInviteModal(true)}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          groupFilter={groupFilter}
          onGroupFilterChange={setGroupFilter}
          callbackGroups={callbackGroups}
        />

        {/* BODY */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <div className="flex-1 overflow-y-auto p-4 md:p-6 custom-scrollbar">
            <CallbackPerformerGrid
              visibleCallbacks={visibleCallbacks}
              calledBackCount={calledBackList.length}
              selectedPersonId={selectedPersonId}
              compareIds={compareIds}
              judgeEmail={judgeEmail}
              onOpenPersonForScoring={openPersonForCallbackScoring}
              onToggleCompare={toggleCompare}
              onEditGroupFor={setEditingGroupFor}
              onRecordVideo={setRecordingTarget}
              onInspectActor={setInspectingActorId}
              onOpenPromoteModal={() => setShowPromoteModal(true)}
            />
          </div>

          {/* RIGHT CALLBACK SCORING DRAWER */}
          {selectedPerson && (
            <ScoringSidebar
              selectedPerson={selectedPerson}
              setSelectedPerson={(p) => setSelectedPersonId(p ? p.id : null)}
              judgeRole={judgeRole}
              judgeEmail={judgeEmail}
              round="callback"
              blueprintRoles={blueprintRoles}
              currentScores={currentScores}
              setCurrentScores={setCurrentScores}
              isSaving={isSaving}
              onSave={handleSaveCallbackBallot}
              onNavigate={navigateActor}
              canGoPrev={currentIndex > 0}
              canGoNext={currentIndex >= 0 && currentIndex < visibleCallbacks.length - 1}
              onInspectActor={() => setInspectingActorId(selectedPerson.id)}
              onToggleCallback={() => handleToggleCallback(selectedPerson, !selectedPerson.isCalledBack)}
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
      </div>

      {/* PROMOTE / ADD TO CALLBACKS MODAL */}
      <PromoteToCallbacksModal
        isOpen={showPromoteModal}
        onClose={() => setShowPromoteModal(false)}
        promoteSearch={promoteSearch}
        onPromoteSearchChange={setPromoteSearch}
        promotableCandidates={promotableCandidates}
        onCallBackPerformer={(p) =>
          handleToggleCallback(
            p,
            true,
            p.auditionConsensus.suggestedRoles.slice(0, 2).join(", ")
          )
        }
      />

      {/* EDIT CALLBACK ROLE GROUP MODAL */}
      {editingGroupFor && (
        <div
          className="fixed inset-0 z-[240] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setEditingGroupFor(null)}
        >
          <div
            className="w-full max-w-md bg-zinc-950 border border-white/10 rounded-2xl p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black uppercase text-white">
                Callback Groups — {editingGroupFor.name}
              </h3>
              <button
                type="button"
                onClick={() => setEditingGroupFor(null)}
                className="text-zinc-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>
            <input
              value={editingGroupFor.value}
              onChange={(e) =>
                setEditingGroupFor({ ...editingGroupFor, value: e.target.value })
              }
              placeholder="e.g., Lead Vocals, Belle, Dance Call"
              className="w-full bg-zinc-900 border border-white/10 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-purple-500"
            />
            {blueprintRoles.length > 0 && (
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                {blueprintRoles.slice(0, 16).map((role) => (
                  <button
                    key={role}
                    type="button"
                    onClick={() => {
                      const parts = editingGroupFor.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean);
                      const has = parts.some((x) => x.toLowerCase() === role.toLowerCase());
                      const next = has
                        ? parts.filter((x) => x.toLowerCase() !== role.toLowerCase())
                        : [...parts, role];
                      setEditingGroupFor({ ...editingGroupFor, value: next.join(", ") });
                    }}
                    className="px-2 py-1 rounded-full bg-zinc-900 border border-white/10 hover:border-purple-400 text-[10px] font-bold text-zinc-300"
                  >
                    + {role}
                  </button>
                ))}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingGroupFor(null)}
                className="px-4 py-2 rounded-xl bg-zinc-900 text-xs font-bold text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = allPerformers.find((p) => p.id === editingGroupFor.id);
                  if (target) {
                    await handleToggleCallback(target, true, editingGroupFor.value);
                  }
                  setEditingGroupFor(null);
                }}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-black uppercase text-white"
              >
                Save Groups
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SIDE-BY-SIDE COMPARISON MODAL (2-4 ACTORS) */}
      {showCompareModal && (
        <CallbackCompareModal
          compareActors={compareActors}
          onClearSelection={() => {
            setCompareIds([]);
            setShowCompareModal(false);
          }}
          onClose={() => setShowCompareModal(false)}
        />
      )}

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

      {/* SEND CALLBACK INVITES MODAL */}
      {showInviteModal && (
        <CallbackInviteModal
          tenant={tenant}
          productionId={productionId}
          productionTitle={productionTitle}
          performers={calledBackList}
          onClose={() => setShowInviteModal(false)}
          onSent={(notifiedIds, notifiedAtIso) => {
            const notifiedSet = new Set(notifiedIds);
            setAllPerformers((prev) =>
              prev.map((p) =>
                notifiedSet.has(p.id) || notifiedSet.has(p.originalId)
                  ? { ...p, callbackNotifiedAt: notifiedAtIso }
                  : p
              )
            );
          }}
        />
      )}
    </>
  );
}
