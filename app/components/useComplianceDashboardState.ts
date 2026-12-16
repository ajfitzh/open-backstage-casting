"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { TechPlotTarget } from "./show-week/TechPlotModal";
import {
  addWalkInAudition,
  dropOrSwapCastMember,
  updateAuditionAdmin,
} from "@/app/actions/admin-crud";
import {
  classifyBackgroundCheckStatus,
  needsBackgroundCheckRenewal,
} from "@/app/lib/compliance-helpers";
import type {
  ComplianceDashboardProps,
  EditDraftState,
  EvaluatedVolunteer,
  Student,
} from "./complianceTypes";

export function useComplianceDashboardState({
  tenant = "",
  productionId = 0,
  students = [],
  productionTitle = "Select a Production",
  auditionSlots = [],
  adultVolunteers = [],
  onAssignMissingNumbers,
}: ComplianceDashboardProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [isFixing, setIsFixing] = useState(false);

  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [expandedRowId, setExpandedRowId] = useState<string | number | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Add Walk-In Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [walkInMode, setWalkInMode] = useState<"new" | "existing">("new");
  const [walkInExistingId, setWalkInExistingId] = useState("");
  const [walkInName, setWalkInName] = useState("");
  const [walkInEmail, setWalkInEmail] = useState("");
  const [walkInPhone, setWalkInPhone] = useState("");
  const [walkInSlotId, setWalkInSlotId] = useState("");
  const [walkInStatus, setWalkInStatus] = useState("Pending");
  const [walkInPaid, setWalkInPaid] = useState(false);
  const [walkInSigned, setWalkInSigned] = useState(false);
  const [savingWalkIn, setSavingWalkIn] = useState(false);

  // Inline Edit Drafts per expanded student
  const [editDraft, setEditDraft] = useState<EditDraftState | null>(null);
  const [savingRowId, setSavingRowId] = useState<string | number | null>(null);

  // Swap / Drop Cast Member Modal
  const [swapTarget, setSwapTarget] = useState<Student | null>(null);
  const [replacementPersonId, setReplacementPersonId] = useState("");
  const [swapping, setSwapping] = useState(false);

  // Tech Plot (Mic / Props / Quick-Change) Modal
  const [techPlotTarget, setTechPlotTarget] = useState<TechPlotTarget | null>(null);
  const [localPlots, setLocalPlots] = useState<
    Record<string, { micNumber: string | null; personalProps: string | null; quickChanges: string | null }>
  >({});

  const openExpandRow = (student: Student) => {
    if (expandedRowId === student.id) {
      setExpandedRowId(null);
      setEditDraft(null);
      return;
    }
    const matchedSlot = auditionSlots.find((s) => s.label === student.timeSlot);
    setExpandedRowId(student.id);
    setEditDraft({
      status: student.status || "Pending",
      auditionNumber:
        student.auditionNumber && student.auditionNumber !== "N/A" ? student.auditionNumber : "",
      paidFees: Boolean(student.paidFees),
      productionFeeStatus: student.paidFees ? "Paid (Manual Override)" : "Unpaid",
      signedAgreement: Boolean(student.signedAgreement),
      measurementsTaken: Boolean(student.measurementsTaken),
      slotId: matchedSlot ? String(matchedSlot.id) : "",
      vocalRange: student.vocalRange || "",
      preferredRoles: student.preferredRoles || "",
      otherTalents: student.otherTalents || "",
      adminNotes: student.adminNotes || "",
    });
  };

  const handleSaveRowOverrides = async (student: Student) => {
    if (!editDraft || !tenant || !productionId) return;
    setSavingRowId(student.id);
    setNotice(null);
    const res = await updateAuditionAdmin(tenant, productionId, Number(student.id), {
      status: editDraft.status,
      auditionNumber: editDraft.auditionNumber,
      paidFees: editDraft.paidFees,
      productionFeeStatus: editDraft.productionFeeStatus,
      signedAgreement: editDraft.signedAgreement,
      measurementsTaken: editDraft.measurementsTaken,
      slotId: editDraft.slotId ? Number(editDraft.slotId) : null,
      vocalRange: editDraft.vocalRange,
      preferredRoles: editDraft.preferredRoles,
      otherTalents: editDraft.otherTalents,
      adminNotes: editDraft.adminNotes,
    });
    setSavingRowId(null);
    if (res.success) {
      setNotice({ type: "success", text: `Updated ${student.name}.` });
      router.refresh();
    } else {
      setNotice({ type: "error", text: res.error || "Could not update student record." });
    }
  };

  const handleQuickToggle = async (
    student: Student,
    field: "paidFees" | "signedAgreement" | "measurementsTaken"
  ) => {
    if (!tenant || !productionId) return;
    setSavingRowId(student.id);
    const nextVal = !student[field];
    const res = await updateAuditionAdmin(tenant, productionId, Number(student.id), {
      [field]: nextVal,
    });
    setSavingRowId(null);
    if (res.success) {
      setNotice({ type: "success", text: `Updated ${student.name}.` });
      router.refresh();
    } else {
      setNotice({ type: "error", text: res.error || "Failed to update compliance status." });
    }
  };

  const handleAddWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant || !productionId) return;
    setSavingWalkIn(true);
    setNotice(null);

    const res = await addWalkInAudition(tenant, productionId, {
      existingPersonId:
        walkInMode === "existing" && walkInExistingId ? Number(walkInExistingId) : undefined,
      fullName: walkInMode === "new" ? walkInName : undefined,
      email: walkInMode === "new" ? walkInEmail : undefined,
      phone: walkInMode === "new" ? walkInPhone : undefined,
      slotId: walkInSlotId ? Number(walkInSlotId) : null,
      status: walkInStatus,
      paidFees: walkInPaid,
      signedAgreement: walkInSigned,
    });

    setSavingWalkIn(false);
    if (res.success && "auditionNumber" in res) {
      setShowAddModal(false);
      setWalkInName("");
      setWalkInEmail("");
      setWalkInPhone("");
      setWalkInExistingId("");
      setNotice({ type: "success", text: `Added student to ${productionTitle} (#${res.auditionNumber}).` });
      router.refresh();
    } else {
      setNotice({ type: "error", text: res.error || "Could not add student." });
    }
  };

  const handleDropOrSwap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!swapTarget || !tenant || !productionId) return;
    const personId = Number(swapTarget.performerId || swapTarget.id);
    setSwapping(true);
    setNotice(null);
    const res = await dropOrSwapCastMember(
      tenant,
      productionId,
      personId,
      replacementPersonId ? Number(replacementPersonId) : null
    );
    setSwapping(false);
    if (res.success) {
      setSwapTarget(null);
      setReplacementPersonId("");
      const affected = "rolesAffected" in res ? (res.rolesAffected ?? 0) : 0;
      setNotice({
        type: "success",
        text: replacementPersonId
          ? `Swapped ${swapTarget.name} out and transferred ${affected} role(s).`
          : `Dropped ${swapTarget.name} from cast (${affected} role(s) cleared).`,
      });
      router.refresh();
    } else {
      setNotice({ type: "error", text: res.error || "Failed to update cast assignment." });
    }
  };

  const handleAutoAssignNumbers = async () => {
    if (!onAssignMissingNumbers) return;
    setIsFixing(true);
    try {
      await onAssignMissingNumbers();
    } finally {
      setIsFixing(false);
    }
  };

  const filteredStudents = students.filter((s) => {
    const matchesSearch = s.name.toLowerCase().includes(searchQuery.toLowerCase());
    const studentStatus = s.status || "Pending";

    if (activeTab === "Cast") return matchesSearch && studentStatus === "Cast";
    if (activeTab === "Pending") return matchesSearch && studentStatus === "Pending";
    if (activeTab === "Callbacks") return matchesSearch && studentStatus === "Called Back";
    if (activeTab === "Dropped") return matchesSearch && (studentStatus === "Dropped" || studentStatus === "Not Cast");
    return matchesSearch;
  });

  const castCount = students.filter((s) => s.status === "Cast").length;
  const isMajorityCast = students.length > 0 && castCount > students.length / 2;

  const missingNumbersCount = students.filter(
    (s) => !s.auditionNumber || s.auditionNumber.trim() === "" || s.auditionNumber === "N/A"
  ).length;

  const evaluatedVolunteers: EvaluatedVolunteer[] = adultVolunteers.map((v) => ({
    ...v,
    clearance: classifyBackgroundCheckStatus(v.backgroundCheckDate),
  }));
  const bgRenewalVolunteers = evaluatedVolunteers.filter((v) =>
    needsBackgroundCheckRenewal(v.clearance.status)
  );
  const filteredBgRenewalVolunteers = bgRenewalVolunteers.filter((v) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      v.name.toLowerCase().includes(q) ||
      v.email.toLowerCase().includes(q) ||
      v.committee.toLowerCase().includes(q) ||
      v.clearance.status.toLowerCase().includes(q)
    );
  });

  const handleSaveTechPlot = (updated: {
    micNumber: string | null;
    personalProps: string | null;
    quickChanges: string | null;
  }) => {
    if (techPlotTarget) {
      setLocalPlots((prev) => ({
        ...prev,
        [String(techPlotTarget.personId)]: updated,
      }));
    }
    setTechPlotTarget(null);
  };

  return {
    activeTab,
    setActiveTab,
    searchQuery,
    setSearchQuery,
    isFixing,
    selectedStudent,
    setSelectedStudent,
    expandedRowId,
    setExpandedRowId,
    openExpandRow,
    notice,
    setNotice,
    showAddModal,
    setShowAddModal,
    walkInMode,
    setWalkInMode,
    walkInExistingId,
    setWalkInExistingId,
    walkInName,
    setWalkInName,
    walkInEmail,
    setWalkInEmail,
    walkInPhone,
    setWalkInPhone,
    walkInSlotId,
    setWalkInSlotId,
    walkInStatus,
    setWalkInStatus,
    walkInPaid,
    setWalkInPaid,
    walkInSigned,
    setWalkInSigned,
    savingWalkIn,
    editDraft,
    setEditDraft,
    savingRowId,
    swapTarget,
    setSwapTarget,
    replacementPersonId,
    setReplacementPersonId,
    swapping,
    techPlotTarget,
    setTechPlotTarget,
    localPlots,
    handleSaveTechPlot,
    handleSaveRowOverrides,
    handleQuickToggle,
    handleAddWalkIn,
    handleDropOrSwap,
    handleAutoAssignNumbers,
    filteredStudents,
    castCount,
    isMajorityCast,
    missingNumbersCount,
    evaluatedVolunteers,
    bgRenewalVolunteers,
    filteredBgRenewalVolunteers,
  };
}
