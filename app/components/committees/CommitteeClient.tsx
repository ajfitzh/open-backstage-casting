// app/components/committees/CommitteeClient.tsx
/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import React, { useState, useMemo, useEffect, useTransition } from "react";
import {
  Wand2,
  RotateCcw,
  Save,
  Loader2,
  Settings2,
  LayoutGrid,
  LayoutList,
  Plus,
  Users,
} from "lucide-react";
import {
  saveCommitteeAssignments,
  saveCommitteeTargetsAction,
  updateCommitteeVolunteer,
  deleteCommitteeVolunteer,
} from "@/app/actions/committees";
import { addCommitteeVolunteerLinked } from "@/app/actions/admin-crud";
import { useTenant } from "@/app/components/TenantProvider";
import {
  solveOptimalCommitteeAssignments,
  findSwapSuggestions,
  computeHouseholdFulfillment,
  type CommitteeVolunteer,
  type CommitteePhase,
  type MatchReport,
} from "@/app/lib/committee-matcher";
import {
  COMMITTEES,
  DEFAULT_RULES,
  type CommitteeDashboardProps,
  type CommitteeViewMode,
  type FamilyFilter,
  type VolunteerEditForm,
} from "./committee/constants";
import { CommitteeFamiliesView } from "./committee/CommitteeFamiliesView";
import { CommitteeBoardView } from "./committee/CommitteeBoardView";
import { CommitteeListView } from "./committee/CommitteeListView";
import { BalanceReportModal, CommitteeLimitsModal } from "./committee/CommitteeModals";
import { VolunteerDetailModal } from "./committee/VolunteerDetailModal";
import { CommitteeAssignmentDrawer } from "./committee/CommitteeAssignmentDrawer";

export default function CommitteeDashboard({
  volunteers = [],
  students = [],
  activeId,
  initialSavedTargets = null,
  directoryPeople = [],
}: CommitteeDashboardProps) {
  const tenant = useTenant();

  const [groupBy, setGroupBy] = useState<CommitteePhase>("Pre-Show");
  const [viewMode, setViewMode] = useState<CommitteeViewMode>("board");
  const [familyFilter, setFamilyFilter] = useState<FamilyFilter>("all");

  // Local state for optimistic UI updates on add/edit/delete
  const [localVolunteers, setLocalVolunteers] = useState<CommitteeVolunteer[]>(volunteers);

  const initialPreShow = useMemo(() => {
    const acc: Record<number, string> = {};
    localVolunteers.forEach((v) => {
      if (v.assignedPreShow) acc[v.id] = v.assignedPreShow;
    });
    return acc;
  }, [localVolunteers]);

  const initialShowWeek = useMemo(() => {
    const acc: Record<number, string> = {};
    localVolunteers.forEach((v) => {
      if (v.assignedShowWeek) acc[v.id] = v.assignedShowWeek;
    });
    return acc;
  }, [localVolunteers]);

  const initialChairs = useMemo(() => {
    const acc: Record<number, boolean> = {};
    localVolunteers.forEach((v) => {
      if (v.isChair) acc[v.id] = true;
    });
    return acc;
  }, [localVolunteers]);

  const [preShowAssignments, setPreShowAssignments] =
    useState<Record<number, string>>(initialPreShow);
  const [showWeekAssignments, setShowWeekAssignments] =
    useState<Record<number, string>>(initialShowWeek);
  const [chairs, setChairs] = useState<Record<number, boolean>>(initialChairs);
  const [selectedCommittee, setSelectedCommittee] = useState<string | null>(null);

  // Edit & Add Modal State
  const [selectedVolunteer, setSelectedVolunteer] = useState<CommitteeVolunteer | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState<VolunteerEditForm>({
    name: "",
    email: "",
    phone: "",
    existingPersonId: "",
  });

  const targetStorageKey = `ob_committee_targets:${tenant}:${activeId}`;
  const [targets, setTargets] = useState<Record<string, number>>({});
  const [showSettings, setShowSettings] = useState(false);
  const [balanceReport, setBalanceReport] = useState<MatchReport | null>(null);

  const [isPending, startTransition] = useTransition();

  // Sync props if external DB changes
  useEffect(() => {
    setLocalVolunteers(volunteers);
  }, [volunteers]);

  // Initialize targets (restoring saved targets from localStorage if present)
  useEffect(() => {
    const defaults: Record<string, number> = {};
    const castSize = students.length || 40;

    (Object.entries(COMMITTEES) as [CommitteePhase, string[]][]).forEach(([phase, comms]) => {
      comms.forEach((c) => {
        const rule = DEFAULT_RULES[c] || DEFAULT_RULES.default;
        let val = rule.type === "fixed" ? rule.val : Math.ceil(castSize / rule.val);
        if (rule.min && val < rule.min) val = rule.min;
        defaults[`${phase}-${c}`] = val;
      });
    });

    if (initialSavedTargets && Object.keys(initialSavedTargets).length > 0) {
      setTargets({ ...defaults, ...initialSavedTargets });
      return;
    }

    try {
      const savedRaw = localStorage.getItem(targetStorageKey);
      if (savedRaw) {
        const parsed = JSON.parse(savedRaw) as Record<string, number>;
        setTargets({ ...defaults, ...parsed });
        return;
      }
    } catch {
      // ignore localStorage read errors
    }
    setTargets(defaults);
  }, [students.length, targetStorageKey, initialSavedTargets]);

  const targetSaveTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const persistTargetsToServer = (next: Record<string, number>) => {
    try {
      localStorage.setItem(targetStorageKey, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    if (targetSaveTimerRef.current) clearTimeout(targetSaveTimerRef.current);
    targetSaveTimerRef.current = setTimeout(() => {
      void saveCommitteeTargetsAction(tenant, activeId, next);
    }, 500);
  };

  const updateTarget = (key: string, value: number) => {
    setTargets((prev) => {
      const next = { ...prev, [key]: Math.max(0, value) };
      persistTargetsToServer(next);
      return next;
    });
  };

  useEffect(() => {
    setPreShowAssignments(initialPreShow);
    setShowWeekAssignments(initialShowWeek);
    setChairs(initialChairs);
  }, [initialPreShow, initialShowWeek, initialChairs]);

  const assignments = groupBy === "Pre-Show" ? preShowAssignments : showWeekAssignments;
  const setAssignments = groupBy === "Pre-Show" ? setPreShowAssignments : setShowWeekAssignments;
  const otherPhaseAssignments = groupBy === "Pre-Show" ? showWeekAssignments : preShowAssignments;

  const hasChanges =
    JSON.stringify(preShowAssignments) !== JSON.stringify(initialPreShow) ||
    JSON.stringify(showWeekAssignments) !== JSON.stringify(initialShowWeek) ||
    JSON.stringify(chairs) !== JSON.stringify(initialChairs);

  const getCommitteeTarget = (committeeName: string) => targets[`${groupBy}-${committeeName}`] || 0;

  const currentPhaseTargets = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of COMMITTEES[groupBy]) {
      map[c] = targets[`${groupBy}-${c}`] || 0;
    }
    return map;
  }, [groupBy, targets]);

  const volunteersWithLivePhases = useMemo(
    () =>
      localVolunteers.map((v) => ({
        ...v,
        assignedPreShow: preShowAssignments[v.id] || null,
        assignedShowWeek: showWeekAssignments[v.id] || null,
      })),
    [localVolunteers, preShowAssignments, showWeekAssignments]
  );

  const handleSave = () => {
    startTransition(async () => {
      await saveCommitteeAssignments(tenant, groupBy, assignments, chairs);
      const otherPhase: CommitteePhase = groupBy === "Pre-Show" ? "Show Week" : "Pre-Show";
      const otherChanged =
        otherPhase === "Pre-Show"
          ? JSON.stringify(preShowAssignments) !== JSON.stringify(initialPreShow)
          : JSON.stringify(showWeekAssignments) !== JSON.stringify(initialShowWeek);
      if (otherChanged) {
        await saveCommitteeAssignments(tenant, otherPhase, otherPhaseAssignments, chairs);
      }
    });
  };

  const handleOpenEdit = (p: CommitteeVolunteer | null) => {
    if (p) {
      setSelectedVolunteer(p);
      setEditForm({
        name: p.name || "",
        email: p.email || "",
        phone: p.phone || "",
        existingPersonId: "",
      });
      setIsEditing(false);
    } else {
      setSelectedVolunteer({ id: -1 } as CommitteeVolunteer);
      setEditForm({ name: "", email: "", phone: "", existingPersonId: "" });
      setIsEditing(true);
    }
  };

  const handleSaveVolunteer = async () => {
    if (!selectedVolunteer) return;
    const isNew = selectedVolunteer.id === -1;

    startTransition(async () => {
      if (isNew) {
        const res = await addCommitteeVolunteerLinked(tenant, activeId, {
          existingPersonId: editForm.existingPersonId
            ? Number(editForm.existingPersonId)
            : undefined,
          name: editForm.name,
          email: editForm.email,
          phone: editForm.phone,
        });
        if (res.success && "volunteer" in res && res.volunteer) {
          setLocalVolunteers([...localVolunteers, res.volunteer as CommitteeVolunteer]);
        }
      } else {
        await updateCommitteeVolunteer(tenant, selectedVolunteer.id, {
          name: editForm.name,
          email: editForm.email,
          phone: editForm.phone,
        });
        setLocalVolunteers(
          localVolunteers.map((v) =>
            v.id === selectedVolunteer.id
              ? { ...v, name: editForm.name, email: editForm.email, phone: editForm.phone }
              : v
          )
        );
      }
      setSelectedVolunteer(null);
      setIsEditing(false);
    });
  };

  const handleDeleteVolunteer = async () => {
    if (!selectedVolunteer || selectedVolunteer.id === -1) return;
    if (!confirm(`Are you sure you want to permanently delete ${selectedVolunteer.name}?`)) return;

    startTransition(async () => {
      await deleteCommitteeVolunteer(tenant, selectedVolunteer.id);
      setLocalVolunteers(localVolunteers.filter((v) => v.id !== selectedVolunteer.id));
      setSelectedVolunteer(null);
      setIsEditing(false);
    });
  };

  const handleClearBoard = () => {
    if (!confirm(`Revert all unsaved changes for ${groupBy}?`)) return;
    setPreShowAssignments(initialPreShow);
    setShowWeekAssignments(initialShowWeek);
    setChairs(initialChairs);
  };

  const runOptimalMatcher = (unassignedOnly: boolean, allowFallback = false) => {
    const report = solveOptimalCommitteeAssignments(
      volunteersWithLivePhases,
      groupBy,
      COMMITTEES[groupBy],
      currentPhaseTargets,
      assignments,
      chairs,
      {
        unassignedOnly,
        prioritizeChairInterest: true,
        continuityBonus: true,
        allowFallback,
      }
    );

    setAssignments(report.assignments);
    setChairs(report.suggestedChairs);
    setBalanceReport(report);
  };

  const handleAutoBalance = () => runOptimalMatcher(true, false);

  const handleReoptimizeWholeBoard = () => {
    if (
      !confirm(
        `Globally re-optimize all non-chair volunteers for ${groupBy}? Chairs stay locked; everyone else will be optimally matched to maximize 1st/2nd choices & continuity.`
      )
    ) {
      return;
    }
    runOptimalMatcher(false, false);
  };

  const handleForceFill = () => runOptimalMatcher(true, true);

  const handleSuggestLimits = () => {
    const currentComms = COMMITTEES[groupBy];
    const totalVolunteers = localVolunteers.length;
    const currentTotalTargets = currentComms.reduce(
      (sum, c) => sum + (targets[`${groupBy}-${c}`] || 0),
      0
    );
    if (currentTotalTargets === 0) return;
    const scale = totalVolunteers / currentTotalTargets;
    const newTargets = { ...targets };
    currentComms.forEach((c) => {
      const key = `${groupBy}-${c}`;
      newTargets[key] = Math.max(1, Math.round((targets[key] || 0) * scale));
    });
    setTargets(newTargets);
    persistTargetsToServer(newTargets);
  };

  const handleAssignChange = (volunteerId: number, committee: string, clearChair: boolean) => {
    setAssignments((prev) => ({ ...prev, [volunteerId]: committee }));
    if (clearChair) {
      setChairs((prev) => ({ ...prev, [volunteerId]: false }));
    }
  };

  const handleToggleChair = (volunteerId: number) => {
    setChairs((prev) => ({ ...prev, [volunteerId]: !prev[volunteerId] }));
  };

  const groupedData = useMemo(() => {
    const groups: Record<string, CommitteeVolunteer[]> = {};
    COMMITTEES[groupBy].forEach((c) => (groups[c] = []));
    groups["Unassigned"] = [];

    localVolunteers.forEach((p) => {
      const assignedVal = assignments[p.id];
      if (assignedVal && groups[assignedVal]) {
        groups[assignedVal].push(p);
      } else {
        groups["Unassigned"].push(p);
      }
    });
    return groups;
  }, [groupBy, localVolunteers, assignments]);

  const sortedListData = useMemo(() => {
    return [...localVolunteers].sort((a, b) => {
      const aAssigned = assignments[a.id] || "Unassigned";
      const bAssigned = assignments[b.id] || "Unassigned";
      if (aAssigned === "Unassigned" && bAssigned !== "Unassigned") return -1;
      if (aAssigned !== "Unassigned" && bAssigned === "Unassigned") return 1;
      return a.name.localeCompare(b.name);
    });
  }, [localVolunteers, assignments]);

  const householdRows = useMemo(() => {
    const normalizedStudents = (students || []).map((s) => ({
      id: typeof s.id === "number" ? s.id : Number(s.id) || undefined,
      name: s.Name || s.name || s.fullName || "",
      email: s.Email || s.email || "",
    }));
    return computeHouseholdFulfillment(
      localVolunteers,
      normalizedStudents,
      preShowAssignments,
      showWeekAssignments,
      chairs
    );
  }, [localVolunteers, students, preShowAssignments, showWeekAssignments, chairs]);

  const householdStats = useMemo(() => {
    let fulfilled = 0;
    let partial = 0;
    let missing = 0;
    let split = 0;
    for (const r of householdRows) {
      if (r.status === "fulfilled") fulfilled++;
      else if (r.status === "partial") partial++;
      else missing++;
      if (r.isSplitAcrossParents) split++;
    }
    return { fulfilled, partial, missing, split, total: householdRows.length };
  }, [householdRows]);

  const filteredHouseholds = useMemo(() => {
    if (familyFilter === "all") return householdRows;
    return householdRows.filter((r) => r.status === familyFilter);
  }, [householdRows, familyFilter]);

  const currentTeam = selectedCommittee ? groupedData[selectedCommittee] : [];

  const swapSuggestions = useMemo(() => {
    if (!selectedCommittee || selectedCommittee === "Unassigned") return [];
    return findSwapSuggestions(
      selectedCommittee,
      volunteersWithLivePhases,
      groupBy,
      assignments,
      chairs,
      currentPhaseTargets,
      6
    );
  }, [selectedCommittee, volunteersWithLivePhases, groupBy, assignments, chairs, currentPhaseTargets]);

  return (
    <div className="min-h-screen bg-zinc-950 text-white font-sans p-4 md:p-6 flex flex-col overflow-y-auto custom-scrollbar">
      {/* HEADER */}
      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4 mb-6 print:hidden">
        <div>
          <h1 className="text-2xl font-black uppercase italic tracking-tighter text-white">
            Committee Manager
          </h1>
          <p className="text-zinc-500 text-xs font-medium">
            {localVolunteers.length} Volunteers • Cast Size:{" "}
            <span className="text-blue-400 font-bold">{students.length}</span> • Households:{" "}
            <span className="text-emerald-400 font-bold">
              {householdStats.fulfilled}/{householdStats.total} Fulfilled
            </span>
          </p>
        </div>

        <div className="flex flex-wrap gap-2 w-full xl:w-auto items-center">
          <div className="bg-zinc-900 border border-white/10 rounded-lg p-1 flex shadow-inner mr-1">
            <button
              onClick={() => setViewMode("board")}
              className={`px-3 py-1.5 rounded text-xs font-bold uppercase transition-all flex items-center gap-1.5 ${
                viewMode === "board"
                  ? "bg-zinc-700 text-white shadow-lg"
                  : "text-zinc-500 hover:text-white"
              }`}
            >
              <LayoutGrid size={14} /> Board
            </button>
            <button
              onClick={() => setViewMode("list")}
              className={`px-3 py-1.5 rounded text-xs font-bold uppercase transition-all flex items-center gap-1.5 ${
                viewMode === "list"
                  ? "bg-zinc-700 text-white shadow-lg"
                  : "text-zinc-500 hover:text-white"
              }`}
            >
              <LayoutList size={14} /> List
            </button>
            <button
              onClick={() => setViewMode("families")}
              className={`px-3 py-1.5 rounded text-xs font-bold uppercase transition-all flex items-center gap-1.5 ${
                viewMode === "families"
                  ? "bg-zinc-700 text-white shadow-lg"
                  : "text-zinc-500 hover:text-white"
              }`}
            >
              <Users size={14} /> Families
              {householdStats.missing > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-400 text-[10px]">
                  {householdStats.missing}
                </span>
              )}
            </button>
          </div>

          {viewMode !== "families" && (
            <div className="bg-zinc-900 border border-white/10 rounded-lg p-1 flex shadow-inner mr-1">
              <button
                onClick={() => setGroupBy("Pre-Show")}
                className={`px-3.5 py-1.5 rounded text-xs font-bold uppercase transition-all ${
                  groupBy === "Pre-Show"
                    ? "bg-blue-600 text-white shadow-lg"
                    : "text-zinc-500 hover:text-white"
                }`}
              >
                Pre-Show
              </button>
              <button
                onClick={() => setGroupBy("Show Week")}
                className={`px-3.5 py-1.5 rounded text-xs font-bold uppercase transition-all ${
                  groupBy === "Show Week"
                    ? "bg-blue-600 text-white shadow-lg"
                    : "text-zinc-500 hover:text-white"
                }`}
              >
                Show Week
              </button>
            </div>
          )}

          <button
            onClick={handleSave}
            disabled={!hasChanges || isPending}
            className={`px-4 py-1.5 rounded-lg text-xs font-black uppercase flex items-center gap-2 transition-all border ${
              hasChanges
                ? "bg-emerald-600 text-white border-emerald-500 hover:bg-emerald-500 shadow-[0_0_15px_rgba(16,185,129,0.4)]"
                : "bg-zinc-900 text-zinc-500 border-white/10 cursor-not-allowed"
            }`}
          >
            {isPending ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            {hasChanges ? "Save Changes" : "Saved"}
          </button>

          <button
            onClick={() => handleOpenEdit(null)}
            className="bg-emerald-600/10 hover:bg-emerald-600/20 text-emerald-500 border border-emerald-600/50 px-3.5 py-1.5 rounded-lg text-xs font-black uppercase flex items-center gap-1.5 transition-all"
          >
            <Plus size={14} /> Add Person
          </button>
          <button
            onClick={() => setShowSettings(true)}
            className="bg-purple-600/10 hover:bg-purple-600/20 text-purple-400 border border-purple-600/50 px-3.5 py-1.5 rounded-lg text-xs font-black uppercase flex items-center gap-1.5 transition-all"
          >
            <Settings2 size={14} /> Limits
          </button>
          <button
            onClick={handleAutoBalance}
            title="Globally optimal assignment for unassigned volunteers using preferences, chair interest & phase continuity"
            className="bg-blue-600/15 hover:bg-blue-600/25 text-blue-400 border border-blue-500/50 px-3.5 py-1.5 rounded-lg text-xs font-black uppercase flex items-center gap-1.5 transition-all"
          >
            <Wand2 size={14} /> Smart Match
          </button>
          <button
            onClick={handleClearBoard}
            className="bg-red-500/10 hover:bg-red-500/20 text-red-500 border border-red-500/50 px-3.5 py-1.5 rounded-lg text-xs font-black uppercase flex items-center gap-1.5 transition-all"
          >
            <RotateCcw size={14} /> Revert
          </button>
        </div>
      </div>

      {/* --- CONDITIONAL RENDER: BOARD, LIST, OR FAMILIES --- */}
      {viewMode === "families" ? (
        <CommitteeFamiliesView
          familyFilter={familyFilter}
          onFamilyFilterChange={setFamilyFilter}
          householdStats={householdStats}
          filteredHouseholds={filteredHouseholds}
        />
      ) : viewMode === "board" ? (
        <CommitteeBoardView
          groupBy={groupBy}
          groupedData={groupedData}
          chairs={chairs}
          otherPhaseAssignments={otherPhaseAssignments}
          getCommitteeTarget={getCommitteeTarget}
          onSelectCommittee={setSelectedCommittee}
          onOpenEdit={handleOpenEdit}
        />
      ) : (
        <CommitteeListView
          groupBy={groupBy}
          sortedListData={sortedListData}
          assignments={assignments}
          otherPhaseAssignments={otherPhaseAssignments}
          chairs={chairs}
          onOpenEdit={handleOpenEdit}
          onAssignChange={handleAssignChange}
          onToggleChair={handleToggleChair}
        />
      )}

      {showSettings && (
        <CommitteeLimitsModal
          groupBy={groupBy}
          volunteerCount={localVolunteers.length}
          targets={targets}
          onUpdateTarget={updateTarget}
          onSuggestLimits={handleSuggestLimits}
          onClose={() => setShowSettings(false)}
        />
      )}

      {balanceReport && (
        <BalanceReportModal
          report={balanceReport}
          onReoptimizeWholeBoard={handleReoptimizeWholeBoard}
          onForceFill={handleForceFill}
          onClose={() => setBalanceReport(null)}
        />
      )}

      {selectedVolunteer && (
        <VolunteerDetailModal
          volunteer={selectedVolunteer}
          groupBy={groupBy}
          isEditing={isEditing}
          editForm={editForm}
          directoryPeople={directoryPeople}
          isPending={isPending}
          onSetIsEditing={setIsEditing}
          onEditFormChange={setEditForm}
          onSave={handleSaveVolunteer}
          onDelete={handleDeleteVolunteer}
          onClose={() => setSelectedVolunteer(null)}
        />
      )}

      {selectedCommittee && viewMode === "board" && (
        <CommitteeAssignmentDrawer
          selectedCommittee={selectedCommittee}
          groupBy={groupBy}
          target={getCommitteeTarget(selectedCommittee)}
          currentTeam={currentTeam}
          assignments={assignments}
          otherPhaseAssignments={otherPhaseAssignments}
          chairs={chairs}
          swapSuggestions={swapSuggestions}
          onClose={() => setSelectedCommittee(null)}
          onOpenEdit={handleOpenEdit}
          onAssignChange={handleAssignChange}
          onToggleChair={handleToggleChair}
          onMoveCandidate={(volunteerId, committee) =>
            setAssignments((prev) => ({ ...prev, [volunteerId]: committee }))
          }
        />
      )}
    </div>
  );
}
