import { getOrganizationBrandingPg } from "@/app/lib/db/phase4-repo";
import { formatTenantDisplayName } from "@/app/lib/tenant-utils";
import ResetPasswordClient from "./ResetPasswordClient";

export default async function ResetPasswordPage({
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
    <ResetPasswordClient
      tenant={tenant}
      orgName={orgName}
      logoUrl={logoUrl}
      primaryColor={primaryColor}
    />
  );
}
