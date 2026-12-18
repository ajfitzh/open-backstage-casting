import { getOrganizationBrandingPg } from "@/app/lib/db/phase4-repo";
import { formatTenantDisplayName } from "@/app/lib/tenant-utils";
import SignupClient from "./SignupClient";

export default async function SignUpPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  const branding = await getOrganizationBrandingPg(tenant);

  const orgName = branding?.name || formatTenantDisplayName(tenant);
  const logoUrl = branding?.logoUrl || "";
  const primaryColor = branding ? (branding.primaryColor || "#2563eb") : "";

  return (
    <SignupClient
      tenant={tenant}
      orgName={orgName}
      logoUrl={logoUrl}
      primaryColor={primaryColor}
    />
  );
}
