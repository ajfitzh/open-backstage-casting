import { requireAuthenticatedUser } from "@/app/lib/auth-guard";
import { getTenantAccessProfilePg } from "@/app/lib/db/core-repo";
import {
  canManageShiftGrants,
  isPlatformAdminRole,
} from "@/app/lib/permissions";
import { eventDutyWindow } from "@/app/lib/duty-access";

export async function requireShiftGrantManager(tenant: string) {
  const authResult = await requireAuthenticatedUser();
  if (!authResult.ok) return authResult;

  const profile = await getTenantAccessProfilePg(tenant, authResult.user.email).catch(
    () => null
  );
  const tenantRoles = profile?.roles ?? [];
  if (
    !isPlatformAdminRole(authResult.user.role) &&
    !isPlatformAdminRole(tenantRoles) &&
    !canManageShiftGrants(tenantRoles)
  ) {
    return { ok: false as const, error: "Forbidden: administrator or director access required." };
  }

  return { ok: true as const, user: authResult.user, roles: tenantRoles };
}

function parsePositiveInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
    return value;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const parsed = Number.parseInt(value.trim(), 10);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

function parseOptionalDate(value: unknown): Date | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function parseShiftGrantCreatePayload(body: unknown):
  | {
      ok: true;
      data: {
        tenant: string;
        personId: number;
        eventId: number;
        productionId: number | null;
        role: string;
        startsAt: Date | null;
        expiresAt: Date | null;
      };
    }
  | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Request body must be a JSON object." };
  }
  const obj = body as Record<string, unknown>;
  const tenant = typeof obj.tenant === "string" ? obj.tenant.trim().toLowerCase() : "";
  if (!tenant) return { ok: false, error: "tenant is required." };

  const personId = parsePositiveInt(obj.personId);
  if (!personId) return { ok: false, error: "Valid personId is required." };

  const eventId = parsePositiveInt(obj.eventId);
  if (!eventId) return { ok: false, error: "Valid eventId is required." };

  const productionId =
    obj.productionId == null || obj.productionId === ""
      ? null
      : parsePositiveInt(obj.productionId);
  if (obj.productionId != null && obj.productionId !== "" && !productionId) {
    return { ok: false, error: "Valid productionId is required." };
  }

  const role = typeof obj.role === "string" ? obj.role.trim() : "";
  if (!role || role.length > 80) {
    return { ok: false, error: "Role label is required." };
  }

  const startsAt = parseOptionalDate(obj.startsAt);
  const expiresAt = parseOptionalDate(obj.expiresAt);
  if (obj.startsAt && !startsAt) return { ok: false, error: "startsAt must be a valid date." };
  if (obj.expiresAt && !expiresAt) {
    return { ok: false, error: "expiresAt must be a valid date." };
  }

  return {
    ok: true,
    data: { tenant, personId, eventId, productionId, role, startsAt, expiresAt },
  };
}

export function resolveGrantWindow(
  event: { eventDate?: string | null; startTime?: string | null; endTime?: string | null },
  startsAt: Date | null,
  expiresAt: Date | null,
  now = new Date()
) {
  const defaults = eventDutyWindow(event, now);
  return {
    startsAt: startsAt ?? defaults.startsAt,
    expiresAt: expiresAt ?? defaults.expiresAt,
  };
}
