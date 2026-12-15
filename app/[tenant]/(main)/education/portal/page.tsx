import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { BaserowClient } from "@/app/lib/BaserowClient";
import { requireStaffAccess } from "@/app/lib/auth-guard";
import TeacherPortalClient from "@/app/components/education/TeacherPortalClient";

export const dynamic = "force-dynamic";

// 🟢 1. Add params to the page signature
export default async function TeacherPortalPage(props: { params: Promise<{ tenant: string }> }) {
    const params = await props.params;
    // 🟢 2. Extract the tenant
    const tenant = params.tenant;

    const session = await auth();
    if (!session?.user?.email) redirect("/login");

    const staff = await requireStaffAccess(tenant);
    if (!staff.ok) {
        return (
            <div className="h-screen flex flex-col items-center justify-center text-zinc-500 gap-4">
                <h1 className="text-2xl font-black text-white">Faculty Portal Restricted</h1>
                <p>Only faculty and staff can view class assignments.</p>
            </div>
        );
    }

    const teacherName = session.user.name || "Unknown Teacher";

    // 🟢 3. Pass the tenant string to fetch ALL classes cleanly
    const allClasses = await BaserowClient.getAllClasses(tenant);

    // 3. Filter them for this specific teacher
    const myClasses = allClasses.filter((c) => c.teacher === teacherName);

    // 4. Filter them for Open Bounties
    const bounties = allClasses.filter((c) => c.status === "Seeking Instructor" && c.teacher === "TBA");

    return (
        <div className="flex flex-col h-full bg-zinc-950 text-white overflow-y-auto custom-scrollbar">
            <header className="p-8 border-b border-white/5 bg-zinc-900/30 shrink-0">
                <div className="max-w-5xl mx-auto">
                    <h1 className="text-3xl font-black uppercase italic tracking-tighter">Faculty Portal</h1>
                    <p className="text-zinc-400 mt-1">Welcome back, <span className="text-white font-bold">{teacherName}</span>.</p>
                </div>
            </header>
            <main className="p-8 max-w-5xl mx-auto w-full pb-24">
                <TeacherPortalClient 
                    tenant={tenant}
                    teacherName={teacherName} 
                    history={myClasses} 
                    bounties={bounties} 
                    currentSession="Winter 2025" // Updated to match your current data
                />
            </main>
        </div>
    );
}