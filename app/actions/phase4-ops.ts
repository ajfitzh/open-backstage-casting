// app/actions/phase4-ops.ts
"use server";
import {
  organizationBrandingSchema,
  tenantIdSchema,
  tenantOnlySchema,
} from "@/app/lib/action-input-schemas";
import { formatZodError } from "@/app/lib/action-schemas";

import { revalidatePath } from "next/cache";
import { isPostgresEnabled } from "@/db";
import { requirePermission } from "@/app/lib/auth-guard";
import {
  approveOnboardingRequestPg,
  getOrganizationBrandingPg,
  listAuditLogsPg,
  listOnboardingRequestsPg,
  updateOrganizationBrandingPg,
} from "@/app/lib/db/phase4-repo";
import { provisionOrganizationPg } from "@/app/lib/db/core-repo";
import { normalizeAndValidateOrgSlug } from "@/app/lib/db/role-helpers";
import { isPlatformAdminRole } from "@/app/lib/permissions";
import { buildTenantUrl } from "@/app/lib/tenant-utils";

export async function loadPhase4AdminDataAction(tenant: string) {
  const parsed = tenantOnlySchema.safeParse({ tenant });
  if (!parsed.success) return { success: false as const, error: formatZodError(parsed.error), branding: null, auditLogs: [], onboardingRequests: [] };

  if (!isPostgresEnabled()) {
    return {
      success: false as const,
      error: "PostgreSQL required.",
      branding: null,
      auditLogs: [],
      onboardingRequests: [],
    };
  }
  const guard = await requirePermission(tenant, "view_billing");
  if (!guard.ok) {
    return {
      success: false as const,
      error: guard.error,
      branding: null,
      auditLogs: [],
      onboardingRequests: [],
    };
  }

  const [branding, auditLogs, onboardingRequests] = await Promise.all([
    getOrganizationBrandingPg(tenant),
    listAuditLogsPg(tenant, 30),
    listOnboardingRequestsPg(),
  ]);

  return {
    success: true as const,
    branding,
    auditLogs,
    onboardingRequests,
  };
}

export async function saveOrganizationBrandingAction(
  tenant: string,
  input: {
    primaryColor: string;
    logoUrl: string;
    contactEmail: string;
    websiteUrl: string;
    timezone: string;
    waiverText: string;
    committeeTemplates: string;
  }
) {
  const parsed = organizationBrandingSchema.safeParse({ tenant, input });
  if (!parsed.success) return { success: false as const, error: formatZodError(parsed.error) };

  if (!isPostgresEnabled()) {
    return { success: false as const, error: "PostgreSQL required." };
  }
  const guard = await requirePermission(tenant, "view_billing");
  if (!guard.ok) return { success: false as const, error: guard.error };

  const res = await updateOrganizationBrandingPg(tenant, input, {
    email: guard.user.email,
    name: guard.user.name,
  });
  if (res.success) {
    revalidatePath(`/${tenant}/settings`);
    revalidatePath(`/${tenant}/tickets`);
    revalidatePath(`/${tenant}/classes`);
  }
  return res;
}

export async function approveOnboardingRequestAction(tenant: string, requestId: number) {
  const parsed = tenantIdSchema("requestId").safeParse({ tenant, requestId });
  if (!parsed.success) return { success: false as const, error: formatZodError(parsed.error) };

  if (!isPostgresEnabled()) {
    return { success: false as const, error: "PostgreSQL required." };
  }
  const guard = await requirePermission(tenant, "view_billing");
  if (!guard.ok) return { success: false as const, error: guard.error };

  const res = await approveOnboardingRequestPg(requestId, {
    tenant,
    email: guard.user.email,
    name: guard.user.name,
  });
  if (res.success) {
    revalidatePath(`/${tenant}/settings`);
  }
  return res;
}

export async function createWorkspaceFromAdminAction(
  tenant: string,
  input: {
    organizationName: string;
    slug: string;
    organizationType?: string;
    ownerEmail?: string;
    ownerName?: string;
    isHidden?: boolean;
  }
) {
  if (!isPostgresEnabled()) {
    return { success: false as const, error: "PostgreSQL required." };
  }
  const guard = await requirePermission(tenant, "view_billing");
  if (!guard.ok) return { success: false as const, error: guard.error };
  if (!isPlatformAdminRole(guard.user.role)) {
    return {
      success: false as const,
      error: "Only platform SuperAdmins can directly provision new theater workspaces.",
    };
  }

  const orgName = (input.organizationName || "").trim();
  if (!orgName) {
    return { success: false as const, error: "Organization name is required." };
  }

  const slugCheck = normalizeAndValidateOrgSlug(input.slug, orgName);
  if (!slugCheck.valid) {
    return { success: false as const, error: slugCheck.error };
  }

  const creatorEmail = (input.ownerEmail || guard.user.email || "").trim().toLowerCase();
  const creatorName = (input.ownerName || guard.user.name || creatorEmail).trim();

  const res = await provisionOrganizationPg({
    organizationName: orgName,
    slug: slugCheck.slug,
    organizationType: input.organizationType || "Theater",
    creatorEmail,
    creatorName,
    isHidden: input.isHidden ?? true,
    notes: "Created from Platform Admin panel",
  });

  if (!res.success) return res;

  revalidatePath(`/${tenant}/settings`);
  return {
    success: true as const,
    organization: {
      id: res.organization.id,
      slug: res.organization.slug,
      name: res.organization.name,
      isHidden: res.organization.isHidden,
      url: buildTenantUrl(res.organization.slug, "/"),
    },
  };
}
