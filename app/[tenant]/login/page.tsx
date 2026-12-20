import { getOrganizationBrandingPg } from "@/app/lib/db/phase4-repo";
import { formatTenantDisplayName } from "@/app/lib/tenant-utils";
import {
  QA_TESTER_TENANT,
  getQaTesterAccounts,
  getQaTesterLauncherAccounts,
  resolveQaTesterHandoff,
} from "@/app/lib/qa-tester-accounts";
import LoginClient from "./LoginClient";

export default async function LoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenant: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { tenant } = await params;
  const { tester } = await searchParams;
  const branding = await getOrganizationBrandingPg(tenant);

  const orgName = branding?.name || formatTenantDisplayName(tenant);
  const logoUrl = branding?.logoUrl || "";
  const primaryColor = branding ? (branding.primaryColor || "#2563eb") : "";

  // QA tenant: real tester accounts (with passwords). Launcher tenants (e.g.
  // cytfred): accounts without passwords that redirect to the QA tenant.
  const qaAccounts = getQaTesterAccounts(tenant);
  const launcherAccounts = qaAccounts.length ? [] : getQaTesterLauncherAccounts(tenant);
  const autoTesterAccount = resolveQaTesterHandoff(tenant, tester);

  return (
    <LoginClient
      tenant={tenant}
      orgName={orgName}
      logoUrl={logoUrl}
      primaryColor={primaryColor}
      testerAccounts={qaAccounts.length ? qaAccounts : launcherAccounts}
      testerRedirectTenant={launcherAccounts.length ? QA_TESTER_TENANT : undefined}
      autoTesterAccount={autoTesterAccount}
    />
  );
}
