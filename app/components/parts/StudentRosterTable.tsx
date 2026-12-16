"use client";

import React from "react";
import {
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Mic,
  Ruler,
  User,
} from "lucide-react";
import type { TechPlotTarget } from "../show-week/TechPlotModal";
import type { EditDraftState, Student } from "../complianceTypes";
import StudentExpandedRow from "./StudentExpandedRow";

interface ComplianceToggleCellProps {
  checked: boolean;
  icon: React.ReactNode;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}

const ComplianceToggleCell = ({
  checked,
  icon,
  label,
  disabled,
  onClick,
}: ComplianceToggleCellProps) => {
  return (
    <td className="px-6 py-4 text-center">
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        className={`mx-auto flex items-center justify-center h-8 w-8 rounded-full transition-all duration-200 shadow-sm disabled:opacity-50 ${
          checked
            ? "bg-emerald-500 text-white shadow-[0_0_15px_rgba(16,185,129,0.3)] hover:bg-emerald-400"
            : "bg-zinc-900 border border-zinc-700 text-zinc-500 hover:border-zinc-500 hover:text-zinc-200"
        }`}
        title={label}
      >
        {checked ? <CheckCircle2 size={16} /> : icon}
      </button>
    </td>
  );
};

interface StudentRosterTableProps {
  students: Student[];
  tenant: string;
  productionId: number;
  auditionSlots: { id: number; label: string }[];
  expandedRowId: string | number | null;
  savingRowId: string | number | null;
  editDraft: EditDraftState | null;
  localPlots: Record<
    string,
    { micNumber: string | null; personalProps: string | null; quickChanges: string | null }
  >;
  onToggleExpandRow: (student: Student) => void;
  onSelectProfile: (student: Student) => void;
  onQuickToggle: (
    student: Student,
    field: "paidFees" | "signedAgreement" | "measurementsTaken"
  ) => void;
  onOpenTechPlot: (target: TechPlotTarget) => void;
  onOpenSwapModal: (student: Student) => void;
  onChangeDraft: (draft: EditDraftState) => void;
  onSaveOverrides: (student: Student) => void;
  onDeleteAudition?: (id: string | number) => void;
  onChangeTimeSlot?: (id: string | number, newSlotId: string) => void;
}

export default function StudentRosterTable({
  students,
  tenant,
  productionId,
  auditionSlots,
  expandedRowId,
  savingRowId,
  editDraft,
  localPlots,
  onToggleExpandRow,
  onSelectProfile,
  onQuickToggle,
  onOpenTechPlot,
  onOpenSwapModal,
  onChangeDraft,
  onSaveOverrides,
  onDeleteAudition,
  onChangeTimeSlot,
}: StudentRosterTableProps) {
  const getStatusBadge = (status?: string) => {
    switch (status?.toLowerCase()) {
      case "cast":
        return (
          <span className="px-3 py-1 bg-emerald-500/10 text-emerald-400 rounded-lg text-[10px] font-black uppercase tracking-widest border border-emerald-500/20">
            Cast
          </span>
        );
      case "called back":
        return (
          <span className="px-3 py-1 bg-purple-500/10 text-purple-400 rounded-lg text-[10px] font-black uppercase tracking-widest border border-purple-500/20">
            Callback
          </span>
        );
      case "not cast":
      case "dropped":
        return (
          <span className="px-3 py-1 bg-rose-500/10 text-rose-400 rounded-lg text-[10px] font-black uppercase tracking-widest border border-rose-500/20">
            {status}
          </span>
        );
      default:
        return (
          <span className="px-3 py-1 bg-zinc-800 text-zinc-400 rounded-lg text-[10px] font-black uppercase tracking-widest border border-zinc-700">
            Pending
          </span>
        );
    }
  };

  return (
    <div className="overflow-x-auto rounded-3xl border border-zinc-800 shadow-2xl bg-zinc-900/30">
      <table className="w-full text-left text-sm whitespace-nowrap">
        <thead className="bg-zinc-900/80 text-zinc-500 uppercase text-[10px] font-black tracking-widest border-b border-zinc-800">
          <tr>
            <th className="px-6 py-5">Performer</th>
            <th className="px-6 py-5">Status</th>
            <th className="px-6 py-5 text-center">Agreement</th>
            <th className="px-6 py-5 text-center">Fees</th>
            <th className="px-6 py-5 text-center">Paperwork</th>
            <th className="px-6 py-5 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-800/50">
          {students
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((student, index) => {
              const isExpanded = expandedRowId === student.id;
              const isRowBusy = savingRowId === student.id;

              return (
                <React.Fragment key={`${student.id}-${index}`}>
                  <tr
                    className={`hover:bg-zinc-800/40 transition-colors group ${
                      isExpanded ? "bg-zinc-800/20" : ""
                    }`}
                  >
                    <td className="px-6 py-4 font-black flex items-center gap-4">
                      <div className="h-10 w-10 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-500 border-2 border-zinc-700 overflow-hidden shrink-0">
                        {student.avatar ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={student.avatar}
                            alt={student.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <User size={18} />
                        )}
                      </div>
                      <div>
                        <span className="text-zinc-200 group-hover:text-white transition-colors text-base block">
                          {student.name}
                        </span>
                        {Array.isArray(student.castRoles) && student.castRoles.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {student.castRoles.map((role) => (
                              <span
                                key={role}
                                className="inline-flex items-center px-2 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-400/30 text-indigo-300 text-[10px] font-bold tracking-wide"
                              >
                                {role}
                              </span>
                            ))}
                          </div>
                        )}
                        {(() => {
                          const hasNumber = Boolean(
                            student.auditionNumber &&
                              student.auditionNumber.trim() !== "" &&
                              student.auditionNumber !== "N/A"
                          );
                          const hasSlot = Boolean(
                            student.timeSlot &&
                              student.timeSlot.trim() !== "" &&
                              student.timeSlot !== "No Slot"
                          );
                          const isUncastAuditioner =
                            (!student.castRoles || student.castRoles.length === 0) &&
                            student.status !== "Cast" &&
                            student.status !== "Dropped" &&
                            student.status !== "Not Cast";

                          if (!hasNumber && !hasSlot && !isUncastAuditioner) {
                            return null;
                          }

                          const parts: string[] = [];
                          if (hasNumber) parts.push(`#${student.auditionNumber}`);
                          else if (isUncastAuditioner) parts.push("#N/A");
                          if (hasSlot) parts.push(student.timeSlot!);
                          else if (isUncastAuditioner) parts.push("No Slot");

                          return (
                            <span
                              className={`block mt-0.5 text-[10px] uppercase tracking-widest font-bold ${
                                !hasNumber && isUncastAuditioner ? "text-amber-500" : "text-zinc-500"
                              }`}
                            >
                              {parts.join(" • ")}
                            </span>
                          );
                        })()}
                      </div>
                    </td>

                    <td className="px-6 py-4">{getStatusBadge(student.status)}</td>

                    <ComplianceToggleCell
                      checked={student.signedAgreement}
                      icon={<span className="text-xs font-bold">Doc</span>}
                      label="Toggle Agreement Signed"
                      disabled={isRowBusy || !tenant}
                      onClick={() => onQuickToggle(student, "signedAgreement")}
                    />
                    <ComplianceToggleCell
                      checked={student.paidFees}
                      icon={<span className="text-xs font-bold">$</span>}
                      label="Toggle Fees Paid"
                      disabled={isRowBusy || !tenant}
                      onClick={() => onQuickToggle(student, "paidFees")}
                    />

                    <td className="px-6 py-4 text-center">
                      <div className="flex gap-2 justify-center">
                        <div
                          className={`p-1.5 rounded-full ${
                            student.headshotSubmitted
                              ? "bg-emerald-500/20 text-emerald-500"
                              : "bg-zinc-800 text-zinc-600"
                          }`}
                          title="Headshot"
                        >
                          <Camera size={12} />
                        </div>
                        <button
                          type="button"
                          disabled={isRowBusy || !tenant}
                          onClick={() => onQuickToggle(student, "measurementsTaken")}
                          className={`p-1.5 rounded-full transition-colors ${
                            student.measurementsTaken
                              ? "bg-emerald-500/20 text-emerald-500"
                              : "bg-zinc-800 text-zinc-600 hover:text-zinc-300"
                          }`}
                          title="Click to toggle Measurements Taken"
                        >
                          <Ruler size={12} />
                        </button>
                      </div>
                    </td>

                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {tenant && productionId > 0 && (() => {
                          const resolvedPersonId = Number(
                            student.performerId ?? student.studentId ?? student.id
                          );
                          if (!Number.isFinite(resolvedPersonId) || resolvedPersonId <= 0) {
                            return null;
                          }
                          const activePlot =
                            localPlots[String(resolvedPersonId)] ?? student.showPlot ?? null;
                          return (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenTechPlot({
                                  personId: resolvedPersonId,
                                  name: student.name,
                                  roles: student.castRoles || [],
                                  micNumber: activePlot?.micNumber ?? null,
                                  personalProps: activePlot?.personalProps ?? null,
                                  quickChanges: activePlot?.quickChanges ?? null,
                                })
                              }
                              className={`inline-flex items-center gap-1 font-bold uppercase tracking-widest text-[10px] px-2.5 py-2 rounded-lg transition-colors border shadow-sm ${
                                activePlot?.micNumber || activePlot?.personalProps || activePlot?.quickChanges
                                  ? "bg-blue-500/15 border-blue-500/35 text-blue-300 hover:bg-blue-500/25"
                                  : "text-zinc-400 hover:text-white bg-zinc-900 border-zinc-800 hover:border-zinc-600"
                              }`}
                              title="Edit Tech Plot (Mic / Props / Quick-Change)"
                            >
                              <Mic size={11} />
                              {activePlot?.micNumber ? activePlot.micNumber : "Tech Plot"}
                            </button>
                          );
                        })()}
                        <button
                          onClick={() => onSelectProfile(student)}
                          className="text-zinc-400 font-bold uppercase tracking-widest hover:text-white text-[10px] hover:bg-zinc-800 px-3 py-2 rounded-lg transition-colors border border-zinc-800 hover:border-zinc-600 shadow-sm"
                        >
                          Profile
                        </button>

                        <button
                          onClick={() => onToggleExpandRow(student)}
                          className={`flex items-center gap-1 font-bold uppercase tracking-widest text-[10px] px-3 py-2 rounded-lg transition-colors border shadow-sm ${
                            isExpanded
                              ? "bg-blue-600 border-blue-500 text-white"
                              : "text-blue-400 bg-blue-500/10 border-blue-500/20 hover:bg-blue-500/20"
                          }`}
                        >
                          Admin {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </button>
                      </div>
                    </td>
                  </tr>

                  {isExpanded && editDraft && (
                    <StudentExpandedRow
                      student={student}
                      tenant={tenant}
                      productionId={productionId}
                      auditionSlots={auditionSlots}
                      editDraft={editDraft}
                      isRowBusy={isRowBusy}
                      onChangeDraft={onChangeDraft}
                      onSaveOverrides={onSaveOverrides}
                      onOpenSwapModal={onOpenSwapModal}
                      onDeleteAudition={onDeleteAudition}
                      onChangeTimeSlot={onChangeTimeSlot}
                    />
                  )}
                </React.Fragment>
              );
            })}

          {students.length === 0 && (
            <tr>
              <td colSpan={6} className="px-6 py-12 text-center text-zinc-500 font-bold">
                No students match your filter.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
