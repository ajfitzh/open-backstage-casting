// app/lib/tenant-server.ts
import { extractTenantFromHost } from './tenant-utils.ts';

const VALID_TENANT_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;

export function isValidTenantSlug(value: unknown): value is string {
  return typeof value === 'string' && VALID_TENANT_SLUG_RE.test(value);
}

export function extractTenantFromRequest(request: Request): string | null {
  const headerHost = request.headers.get('x-forwarded-host') || request.headers.get('host') || '';
  const fromHeader = extractTenantFromHost(headerHost);
  if (fromHeader) {
    return fromHeader.trim().toLowerCase();
  }
  try {
    const urlHost = new URL(request.url).host;
    const fromUrl = extractTenantFromHost(urlHost);
    return fromUrl ? fromUrl.trim().toLowerCase() : null;
  } catch {
    return null;
  }
}

export async function extractTenantFromRequestAsync(request: Request): Promise<string | null> {
  const fromHost = extractTenantFromRequest(request);
  if (fromHost) return fromHost;
  const { resolveDemoTenantFromCookie } = await import('./demo-tenant.ts');
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || '';
  return resolveDemoTenantFromCookie({
    host,
    cookieHeader: request.headers.get('cookie'),
  });
}

export function validateHostBoundTenant(
  request: Request,
  suppliedTenant: unknown
):
  | { ok: true; tenantSlug: string }
  | { ok: false; status: 400 | 403; error: string } {
  const normalizedSupplied =
    typeof suppliedTenant === 'string' ? suppliedTenant.trim().toLowerCase() : '';
  if (!isValidTenantSlug(normalizedSupplied)) {
    return { ok: false, status: 400, error: 'Invalid tenantSlug.' };
  }

  const hostTenant = extractTenantFromRequest(request);
  if (!hostTenant || !isValidTenantSlug(hostTenant)) {
    return {
      ok: false,
      status: 400,
      error: 'Intercom requests must originate from an organization workspace host.',
    };
  }

  if (hostTenant !== normalizedSupplied) {
    return {
      ok: false,
      status: 403,
      error: 'Forbidden: tenantSlug does not match the request host.',
    };
  }

  return { ok: true, tenantSlug: hostTenant };
}

export async function resolveTenant(explicitTenant?: string | null): Promise<string> {
  if (explicitTenant && explicitTenant.trim()) {
    return explicitTenant.trim();
  }

  try {
    const { headers } = await import('next/headers');
    const headerList = await headers();
    const host = headerList.get('x-forwarded-host') || headerList.get('host') || '';
    const extracted = extractTenantFromHost(host);
    if (extracted) return extracted;
    const { cookies } = await import('next/headers');
    const cookieStore = await cookies();
    const { resolveDemoTenantFromCookie } = await import('./demo-tenant.ts');
    const demoTenant = await resolveDemoTenantFromCookie({
      host,
      cookieValue: cookieStore.get('ob_demo_tenant')?.value,
    });
    if (demoTenant) return demoTenant;
  } catch {
    // Outside request context (e.g., unit tests or build-time)
  }

  return process.env.DEFAULT_TENANT_SLUG || 'cytfred';
}
