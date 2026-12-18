import { auth } from "@/auth";
import { getFamilyMembers } from "@/app/actions/family";
import FamilyProfileClient from "@/app/components/settings/FamilyProfileClient";

export default async function FamilySettingsPage(props: { params: Promise<{ tenant: string }> }) {
   const params = await props.params;
   const session = await auth();
   const userEmail = session?.user?.email;

   if (!userEmail) return <div>Please log in.</div>;

   const familyMembers = await getFamilyMembers(params.tenant, userEmail);

   return (
      <div
        data-theme-surface="parent"
        className="min-h-screen bg-[#faf6f1] dark:bg-zinc-950 text-slate-900 dark:text-white p-4 sm:p-6 pb-20"
      >
         <FamilyProfileClient 
            tenant={params.tenant} 
            initialFamily={familyMembers} 
            userEmail={userEmail} 
         />
      </div>
   );
}