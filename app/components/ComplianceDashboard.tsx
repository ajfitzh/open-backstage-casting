// app/components/ComplianceDashboard.tsx
"use client";

import React from "react";
import { AlertCircle, UserPlus, X } from "lucide-react";
import ActorProfileModal from "./ActorProfileModal";
import TechPlotModal from "./show-week/TechPlotModal";
import type {
  AdultVolunteerClearance,
  ComplianceDashboardProps,
  Student,
} from "./complianceTypes";
import { useComplianceDashboardState } from "./useComplianceDashboardState";
import ComplianceHeader from "./parts/ComplianceHeader";
import ComplianceToolbar from "./parts/ComplianceToolbar";
import VolunteerClearanceTable from "./parts/VolunteerClearanceTable";
import StudentRosterTable from "./parts/StudentRosterTable";
import AddWalkInModal from "./parts/AddWalkInModal";
import DropSwapModal from "./parts/DropSwapModal";

export type { AdultVolunteerClearance, Student };

export default function ComplianceDashboard(props: ComplianceDashboardProps) {
  const {
    tenant = "",
    productionId = 0,
    students = [],
    productionTitle = "Select a Production",
    auditionSlots = [],
    directoryPeople = [],
    adultVolunteers = [],
    onDeleteAudition,
    onChangeTimeSlot,
  } = props;

  const {
    activeTab,
    setActiveTab,
    searchQuery,
    setSearchQuery,
    isFixing,
    selectedStudent,
    setSelectedStudent,
    expandedRowId,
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
    isMajorityCast,
    missingNumbersCount,
    bgRenewalVolunteers,
    filteredBgRenewalVolunteers,
  } = useComplianceDashboardState(props);

  return (
    <div className="bg-zinc-950 text-zinc-50 p-6 md:p-10 pb-32 min-h-screen font-sans">
      <ComplianceHeader
        tenant={tenant}
        productionId={productionId}
        productionTitle={productionTitle}
        students={students}
        adultVolunteers={adultVolunteers}
        missingNumbersCount={missingNumbersCount}
        isMajorityCast={isMajorityCast}
        isFixing={isFixing}
        bgRenewalCount={bgRenewalVolunteers.length}
        onOpenAddModal={() => setShowAddModal(true)}
        onSelectTab={setActiveTab}
        onAutoAssignNumbers={handleAutoAssignNumbers}
      />

      {notice && (
        <div
          className={`mb-6 px-4 py-3 rounded-xl text-xs font-bold border flex items-center justify-between ${
            notice.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
              : "bg-red-500/10 border-red-500/30 text-red-300"
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="opacity-70 hover:opacity-100">
            <X size={14} />
          </button>
        </div>
      )}

      <ComplianceToolbar
        activeTab={activeTab}
        searchQuery={searchQuery}
        bgRenewalCount={bgRenewalVolunteers.length}
        onTabChange={setActiveTab}
        onSearchChange={setSearchQuery}
      />

      {activeTab === "BG Renewal" ? (
        <VolunteerClearanceTable volunteers={filteredBgRenewalVolunteers} />
      ) : students.length === 0 ? (
        <div className="p-12 text-center border border-dashed border-zinc-800 rounded-3xl bg-zinc-900/30">
          <AlertCircle className="mx-auto h-10 w-10 text-zinc-600 mb-3" />
          <h3 className="text-lg font-black text-white uppercase tracking-widest">No Students Yet</h3>
          <p className="text-sm text-zinc-500 mt-2 mb-5">
            Nobody has registered for <strong className="text-zinc-300">{productionTitle}</strong> yet.
            You can manually add walk-ins or cast members right now.
          </p>
          {tenant && productionId > 0 && (
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black uppercase tracking-widest"
            >
              <UserPlus size={14} /> Add First Student
            </button>
          )}
        </div>
      ) : (
        <StudentRosterTable
          students={filteredStudents}
          tenant={tenant}
          productionId={productionId}
          auditionSlots={auditionSlots}
          expandedRowId={expandedRowId}
          savingRowId={savingRowId}
          editDraft={editDraft}
          localPlots={localPlots}
          onToggleExpandRow={openExpandRow}
          onSelectProfile={setSelectedStudent}
          onQuickToggle={handleQuickToggle}
          onOpenTechPlot={setTechPlotTarget}
          onOpenSwapModal={setSwapTarget}
          onChangeDraft={setEditDraft}
          onSaveOverrides={handleSaveRowOverrides}
          onDeleteAudition={onDeleteAudition}
          onChangeTimeSlot={onChangeTimeSlot}
        />
      )}

      <AddWalkInModal
        show={showAddModal}
        productionTitle={productionTitle}
        directoryPeople={directoryPeople}
        auditionSlots={auditionSlots}
        walkInMode={walkInMode}
        walkInExistingId={walkInExistingId}
        walkInName={walkInName}
        walkInEmail={walkInEmail}
        walkInPhone={walkInPhone}
        walkInSlotId={walkInSlotId}
        walkInStatus={walkInStatus}
        walkInPaid={walkInPaid}
        walkInSigned={walkInSigned}
        savingWalkIn={savingWalkIn}
        onClose={() => setShowAddModal(false)}
        onChangeMode={setWalkInMode}
        onChangeExistingId={setWalkInExistingId}
        onChangeName={setWalkInName}
        onChangeEmail={setWalkInEmail}
        onChangePhone={setWalkInPhone}
        onChangeSlotId={setWalkInSlotId}
        onChangeStatus={setWalkInStatus}
        onChangePaid={setWalkInPaid}
        onChangeSigned={setWalkInSigned}
        onSubmit={handleAddWalkIn}
      />

      <DropSwapModal
        swapTarget={swapTarget}
        replacementPersonId={replacementPersonId}
        swapping={swapping}
        directoryPeople={directoryPeople}
        onClose={() => setSwapTarget(null)}
        onChangeReplacementPersonId={setReplacementPersonId}
        onSubmit={handleDropOrSwap}
      />

      {techPlotTarget && tenant && productionId > 0 && (
        <TechPlotModal
          isOpen={Boolean(techPlotTarget)}
          onClose={() => setTechPlotTarget(null)}
          tenant={tenant}
          productionId={productionId}
          target={techPlotTarget}
          onSaved={(saved) => {
            handleSaveTechPlot({
              micNumber: saved.micNumber,
              personalProps: saved.personalProps,
              quickChanges: saved.quickChanges,
            });
          }}
        />
      )}

      {selectedStudent && (
        <ActorProfileModal
          actor={selectedStudent}
          grades={selectedStudent.grades}
          onClose={() => setSelectedStudent(null)}
        />
      )}
    </div>
  );
}
