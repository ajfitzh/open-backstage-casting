

import { redirect } from "next/navigation";
import { requireStaffAccess } from "@/app/lib/auth-guard";

export default async function StaffLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ tenant: string }> | { tenant: string };
}) {
  const { tenant } = await params;
  const guard = await requireStaffAccess(tenant);
  if (!guard.ok) {
    if (guard.error.startsWith("Unauthorized")) {
      redirect("/login");
    }
    redirect("/");
  }

  return (
    <div className="flex h-full w-full">
      <div className="flex-1 overflow-auto bg-zinc-900/50 relative custom-scrollbar">
        {children}
      </div>
    </div>
  );
}