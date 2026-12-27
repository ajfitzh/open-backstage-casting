import { auth } from "@/auth";
// 🟢 FIXED: getExistingAuditions is now imported from baserow!
import { getAuditionProduction, getAuditionSlots, getExistingAuditions } from '@/app/lib/baserow';
import AuditionWizardClient from './AuditionWizardClient';
import { createAuditionUploadIntent } from '@/app/lib/upload-policy';

export default async function PublicAuditionPage(props: { params: Promise<{ tenant: string }> }) {
  const params = await props.params;
  const tenant = params.tenant;

  // 1. Grab User Identity & Role
  const session = await auth();
  const userEmail = session?.user?.email || "";
  const userRole = (session?.user as { role?: string } | undefined)?.role || "Guest";
  const isGuest = userRole === "Guest"; // True if they need a password!

  // 2. ALWAYS lock the form to the Upcoming show
  const activeProduction = await getAuditionProduction(tenant);

  if (!activeProduction) {
    return (
      <main
        id="main-content"
        tabIndex={-1}
        data-theme-surface="parent"
        className="min-h-screen bg-[#faf6f1] dark:bg-zinc-950 text-slate-900 dark:text-white flex flex-col items-center justify-center p-4 focus:outline-none"
      >
        <div className="bg-white dark:bg-zinc-900 p-8 rounded-3xl text-center max-w-md border border-slate-200 dark:border-zinc-800 shadow-sm dark:shadow-xl">
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white mb-2 tracking-tight">Auditions Closed</h1>
          <p className="text-slate-600 dark:text-zinc-400 text-sm font-medium">
            We aren&apos;t currently accepting auditions for any upcoming shows. Please check back later! </p>
        </div>
      </main>
    );
  }

  // Scope guest media uploads to this tenant and currently open production.
  // A one-hour lifetime accommodates completion of the multi-step audition form.
  const auditionUploadIntent = createAuditionUploadIntent(
    {
      tenant,
      productionId: Number(activeProduction.id),
    },
    {
      ttlSeconds: 60 * 60,
    }
  );

  // 3. Fetch Slots & Existing Auditions for the Hub
  const dynamicSlots = await getAuditionSlots(tenant, activeProduction.id);
  const existingAuditions = await getExistingAuditions(tenant, userEmail, activeProduction.id);

  return (
    <main
      id="main-content"
      tabIndex={-1}
      data-theme-surface="parent"
      className="min-h-screen bg-[#faf6f1] dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 focus:outline-none"
    >
      <AuditionWizardClient 
        tenant={tenant} 
        productionId={activeProduction.id} 
        auditionUploadIntent={auditionUploadIntent}
        productionTitle={activeProduction.title} 
        productionType={activeProduction.type || ""}
        productionImage={activeProduction.image || null}
        slots={dynamicSlots} 
        initialEmail={userEmail}
        isGuest={isGuest} 
        initialExistingAuditions={existingAuditions} 
      />
    </main>
  );
}