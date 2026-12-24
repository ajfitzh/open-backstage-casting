// app/[tenant]/(main)/production/[id]/rehearsal-check-in/page.tsx
import { getShowById, getAssignments, getProductionEvents } from '@/app/lib/baserow';
import CheckInKioskClient from '@/app/components/production/CheckInKioskClient';
import { CalendarX } from 'lucide-react';
import { getAttendanceForEventPg } from '@/app/lib/db/operations-repo';
import { enforcePagePermission } from '@/app/lib/page-access';
import { todayIso } from '@/app/lib/scenario-clock';

export const dynamic = 'force-dynamic';

async function getTodayAttendance(tenant: string, eventId: number) {
    try {
        return (await getAttendanceForEventPg(tenant, eventId)) ?? [];
    } catch (error) {
        console.error("Failed to fetch today attendance:", error);
        return [];
    }
}

export default async function RehearsalCheckInPage({ 
  params 
}: { 
  params: Promise<{ tenant: string; id: string }> 
}) {
    const { tenant, id } = await params;
    const showId = parseInt(id, 10);
    if (!Number.isFinite(showId)) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4 bg-zinc-950">
                <h2 className="text-xl font-bold text-white mb-2">Production Not Found</h2>
            </div>
        );
    }

    const access = await enforcePagePermission(tenant, "view_checkin", showId, {
        title: "Check-In Access Restricted",
        message: "You need check-in access for this production to view rehearsal attendance.",
    });
    if (!access.ok) return access.denied;

    // 1. Fetch Show and Cast
    const show = await getShowById(tenant, showId);
    if (!show) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4 bg-zinc-950">
                <h2 className="text-xl font-bold text-white mb-2">Production Not Found</h2>
            </div>
        );
    }

    const assignments = await getAssignments(tenant, show.id);
    const castList = (assignments || [])
        .filter((a) => a.personId)
        .map((a) => ({
            personId: Number(a.personId),
            name: a.personName || "Cast Member",
            role: a.assignment || "Ensemble"
        }))
        .sort((a, b) => a.name.localeCompare(b.name));

    // 2. Fetch Events and find the "Active" one
    const allEvents = await getProductionEvents(tenant, show.id);
    const todayStr = await todayIso();
    
    let activeEvent = (allEvents || []).find((e) => e.date >= todayStr);
    
    // Fallback if no future events exist
    if (!activeEvent && allEvents && allEvents.length > 0) {
        activeEvent = allEvents[allEvents.length - 1]; 
    }

    // 🛑 EMPTY STATE: No Rehearsal Today
    if (!activeEvent) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[70vh] text-center px-4 bg-zinc-950 animate-in fade-in">
                <div className="w-20 h-20 bg-blue-500/10 text-blue-500 rounded-full flex items-center justify-center mb-6 border border-blue-500/20">
                    <CalendarX size={40} />
                </div>
                <h2 className="text-3xl font-black text-white uppercase tracking-tighter mb-3">No Rehearsal Scheduled</h2>
                <p className="text-zinc-400 max-w-md text-lg">There are no upcoming events scheduled for <strong>{show.title}</strong> today.</p>
            </div>
        );
    }

    // 3. Fetch existing attendance for this specific event
    const initialAttendance = await getTodayAttendance(tenant, activeEvent.id);

    return (
        <div className="p-6 lg:p-8 min-h-screen bg-zinc-950">
            <CheckInKioskClient 
                tenant={tenant} 
                productionId={show.id} 
                event={activeEvent} 
                castList={castList} 
                initialAttendance={initialAttendance} 
            />
        </div>
    );
}