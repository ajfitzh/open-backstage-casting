import { BaserowClient } from "@/app/lib/BaserowClient";
import {
  getAssignments,
  getAuditionees,
  getAuditionSlots,
  getPeople,
} from "@/app/lib/baserow";
import ComplianceDashboard, { type Student } from "@/app/components/ComplianceDashboard";
import { cancelAudition } from "@/app/actions/auditions";
import { requirePermission } from "@/app/lib/auth-guard";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  assignMissingAuditionNumbersPg,
  changeAuditionTimeSlotPg,
  getCommitteeDataPg,
} from "@/app/lib/db/operations-repo";
import { getStudentShowPlotsPg } from "@/app/lib/db/show-week-repo";

export const dynamic = "force-dynamic";

export default async function RosterPage({
  params,
}: {
  params: Promise<{ tenant: string; id: string }>;
}) {
  const { tenant, id } = await params;
  const showId = parseInt(id, 10);

  if (isNaN(showId)) {
    return (
      <main className="h-full bg-zinc-950 flex flex-col items-center justify-center p-10 text-center">
        <div className="w-16 h-16 bg-red-500/10 rounded-full flex items-center justify-center mb-4 text-red-500">
          <span className="text-2xl">⚠️</span>
        </div>
        <h2 className="text-xl font-bold text-white mb-2">Invalid Production ID</h2>
        <p className="text-zinc-400 max-w-md">
          The production ID provided in the URL is invalid. Please return to the Show Hub.
        </p>
      </main>
    );
  }

  const guard = await requirePermission(tenant, "manage_casting", showId);
  if (!guard.ok) {
    if (guard.error.startsWith("Unauthorized")) {
      redirect("/login");
    }
    return (
      <main className="h-full bg-zinc-950 flex flex-col items-center justify-center p-10 text-center">
        <div className="w-16 h-16 bg-zinc-800 rounded-full flex items-center justify-center mb-4">
          <span className="text-2xl">🔒</span>
        </div>
        <h2 className="text-xl font-bold text-white mb-2">Roster Access Restricted</h2>
        <p className="text-zinc-400 max-w-md">
          You need casting access for this production to view the roster and organization directory.
        </p>
      </main>
    );
  }

  const [
    production,
    castRoster,
    auditioners,
    auditionSlots,
    directoryPeople,
    assignments,
    showPlots,
    committeeVolunteers,
  ] = await Promise.all([
    BaserowClient.getProduction(tenant, showId),
    BaserowClient.getRosterForShow(tenant, showId).catch(() => []),
    getAuditionees(tenant, showId).catch(() => []),
    getAuditionSlots(tenant, showId).catch(() => []),
    getPeople(tenant).catch(() => []),
    getAssignments(tenant, showId).catch(() => []),
    getStudentShowPlotsPg(tenant, showId).catch(() => []),
    getCommitteeDataPg(tenant, showId).catch(() => []),
  ]);

  const plotByPersonId = new Map<number, { micNumber: string | null; personalProps: string | null; quickChanges: string | null }>();
  for (const plot of showPlots) {
    const val = {
      micNumber: plot.micNumber,
      personalProps: plot.personalProps,
      quickChanges: plot.quickChanges,
    };
    plotByPersonId.set(plot.personId, val);
    plotByPersonId.set(plot.externalPersonId, val);
  }

  if (!production) {
    return (
      <main className="h-full bg-zinc-950 flex flex-col items-center justify-center p-10 text-center">
        <div className="w-16 h-16 bg-zinc-800 rounded-full flex items-center justify-center mb-4">
          <span className="text-2xl">📋</span>
        </div>
        <h2 className="text-xl font-bold text-white mb-2">Production Not Found</h2>
        <p className="text-zinc-400 max-w-md">
          We couldn&apos;t find a production matching ID <strong>{showId}</strong> in the {tenant} database.
        </p>
      </main>
    );
  }

  const rolesByPersonId = new Map<number, string[]>();
  const rolesByPersonName = new Map<string, string[]>();

  interface RosterAssignment {
    assignment?: string;
    personId?: string | number | null;
    personName?: string | null;
  }
interface RosterStudentRef {
  performerId?: string | number | null;
  id?: string | number | null;
  studentId?: string | number | null;
  name?: string;
  role?: string;
  isCast?: boolean;
  avatar?: string | null;
  signedAgreement?: boolean;
  paidFees?: boolean;
  headshotSubmitted?: boolean;
  measurementsTaken?: boolean;
}

  (assignments || []).forEach((a: RosterAssignment) => {
    const roleLabel = typeof a.assignment === "string" ? a.assignment.trim() : "";
    if (!roleLabel || roleLabel === "Unknown Role") return;

    const pid = Number(a.personId);
    if (Number.isFinite(pid) && pid > 0) {
      const list = rolesByPersonId.get(pid) || [];
      if (!list.includes(roleLabel)) list.push(roleLabel);
      rolesByPersonId.set(pid, list);
    }

    const pname = typeof a.personName === "string" ? a.personName.trim().toLowerCase() : "";
    if (pname) {
      const list = rolesByPersonName.get(pname) || [];
      if (!list.includes(roleLabel)) list.push(roleLabel);
      rolesByPersonName.set(pname, list);
    }
  });

  const resolveCastRoles = (student: RosterStudentRef): string[] => {
    const byPerformerId = student.performerId ? rolesByPersonId.get(Number(student.performerId)) : undefined;
    if (byPerformerId && byPerformerId.length > 0) return byPerformerId;
    const byId = student.id ? rolesByPersonId.get(Number(student.id)) : undefined;
    if (byId && byId.length > 0) return byId;
    const nameKey = typeof student.name === "string" ? student.name.trim().toLowerCase() : "";
    return (nameKey ? rolesByPersonName.get(nameKey) : undefined) || [];
  };

  const resolveShowPlot = (student: RosterStudentRef) => {
    const byPerformerId = student.performerId ? plotByPersonId.get(Number(student.performerId)) : undefined;
    if (byPerformerId) return byPerformerId;
    const byStudentId = student.studentId ? plotByPersonId.get(Number(student.studentId)) : undefined;
    if (byStudentId) return byStudentId;
    const byId = student.id ? plotByPersonId.get(Number(student.id)) : undefined;
    return byId ?? null;
  };

  const combinedRoster: Student[] = [...(castRoster || [])].map((s: Student) => ({
    ...s,
    castRoles: resolveCastRoles(s),
    showPlot: resolveShowPlot(s),
  }));
  const castNames = new Set(combinedRoster.map((s) => s.name));

  (auditioners || []).forEach((auditioner: RosterStudentRef) => {
    if (!auditioner.name || castNames.has(auditioner.name)) return;
    const performerId = Number(auditioner.performerId);
    combinedRoster.push({
      ...auditioner,
      id: auditioner.id ?? (Number.isFinite(performerId) ? performerId : 0),
      performerId: Number.isFinite(performerId) && performerId > 0 ? performerId : undefined,
      name: auditioner.name,
      avatar: auditioner.avatar ?? null,
      signedAgreement: Boolean(auditioner.signedAgreement),
      paidFees: Boolean(auditioner.paidFees),
      headshotSubmitted: Boolean(auditioner.headshotSubmitted),
      measurementsTaken: Boolean(auditioner.measurementsTaken),
      role: auditioner.role || "Auditionee",
      isCast: false,
      castRoles: resolveCastRoles(auditioner),
      showPlot: resolveShowPlot(auditioner),
    });
  });

  async function handleDeleteAudition(auditionId: string | number) {
    "use server";
    const actionGuard = await requirePermission(tenant, "manage_casting", showId);
    if (!actionGuard.ok) return;
    await cancelAudition(tenant, parseInt(auditionId.toString(), 10));
    revalidatePath(`/${tenant}/production/${showId}/roster`);
  }

  async function handleChangeTimeSlot(auditionId: string | number, newSlotLabel: string) {
    "use server";
    const actionGuard = await requirePermission(tenant, "manage_casting", showId);
    if (!actionGuard.ok) return;
    await changeAuditionTimeSlotPg(tenant, showId, parseInt(auditionId.toString(), 10), newSlotLabel);
    revalidatePath(`/${tenant}/production/${showId}/roster`);
  }

  async function handleAssignMissingNumbers() {
    "use server";
    const actionGuard = await requirePermission(tenant, "manage_casting", showId);
    if (!actionGuard.ok) return;
    await assignMissingAuditionNumbersPg(tenant, showId);
    revalidatePath(`/${tenant}/production/${showId}/roster`);
  }

  return (
    <main className="h-full bg-zinc-950">
      <ComplianceDashboard
        tenant={tenant}
        productionId={showId}
        productionTitle={String(production.title || "Active Production")}
        students={combinedRoster}
        auditionSlots={(auditionSlots || []).map((s: { id: string | number; label?: string; day?: string; time?: string }) => ({
          id: Number(s.id),
          label: s.label || `${s.day || ""} ${s.time || ""}`.trim() || "Slot",
        }))}
        directoryPeople={(directoryPeople || []).map((p: { id: string | number; name?: string; email?: string }) => ({
          id: Number(p.id),
          name: p.name || "Unnamed",
          email: p.email || "",
        }))}
        adultVolunteers={(committeeVolunteers || []).map((v) => ({
          id: v.id,
          name: v.name,
          email: v.email || "",
          committee: v.assignedPreShow || v.assignedShowWeek || "Unassigned",
          isChair: Boolean(v.isChair),
          backgroundCheckDate: v.backgroundCheckDate || null,
        }))}
        onDeleteAudition={handleDeleteAudition}
        onChangeTimeSlot={handleChangeTimeSlot}
        onAssignMissingNumbers={handleAssignMissingNumbers}
      />
    </main>
  );
}
