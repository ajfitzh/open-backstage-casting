// app/lib/tenant-utils.ts
// Pure, client-safe and test-safe tenant helpers (no next/headers dependency)

export type HostRouting =
  | { kind: 'marketing'; tenant: null }
  | { kind: 'tenant'; tenant: string }
  | { kind: 'unknown'; tenant: null };

/**
 * Playwright CI serves `next start` over http://*.localhost. That build must
 * opt in with PLAYWRIGHT_HTTP_ORIGIN=1. Deployed production leaves it unset,
 * so localhost hosts stay unrecognized there.
 */
export function isPlaywrightLocalHttpOrigin(
  playwrightHttpOrigin: string | undefined
): boolean {
  return playwrightHttpOrigin === '1';
}

function allowsLocalhostHosts(
  nodeEnv: string,
  playwrightHttpOrigin: string | undefined
): boolean {
  return nodeEnv !== 'production' || isPlaywrightLocalHttpOrigin(playwrightHttpOrigin);
}

function routeAgainstBase(currentHost: string, baseHost: string): HostRouting | null {
  if (!currentHost || !baseHost) return null;
  if (currentHost === baseHost || currentHost === `www.${baseHost}`) {
    return { kind: 'marketing', tenant: null };
  }
  if (currentHost.endsWith(`.${baseHost}`) && currentHost !== `www.${baseHost}`) {
    const tenant = currentHost.replace(`.${baseHost}`, '');
    if (tenant) return { kind: 'tenant', tenant };
  }
  return null;
}

export function resolveHostRouting(
  host: string,
  nodeEnv: string = process.env.NODE_ENV || 'development',
  playwrightHttpOrigin: string | undefined = process.env.PLAYWRIGHT_HTTP_ORIGIN
): HostRouting {
  const currentHost = (host || '').split(':')[0].trim().toLowerCase();
  if (!currentHost) return { kind: 'unknown', tenant: null };

  if (nodeEnv === 'production') {
    const productionRoute = routeAgainstBase(currentHost, 'open-backstage.org');
    if (productionRoute) return productionRoute;
  }

  if (allowsLocalhostHosts(nodeEnv, playwrightHttpOrigin)) {
    const localRoute = routeAgainstBase(currentHost, 'localhost');
    if (localRoute) return localRoute;
  }

  return { kind: 'unknown', tenant: null };
}

/**
 * Login tenant for a request host. Bare localhost keeps the historical
 * cytfred fallback. Production localhost hosts are recognized only when
 * PLAYWRIGHT_HTTP_ORIGIN=1.
 */
export function resolveAuthTenantFromHost(
  host: string,
  nodeEnv: string | undefined = process.env.NODE_ENV,
  playwrightHttpOrigin: string | undefined = process.env.PLAYWRIGHT_HTTP_ORIGIN
): string | null {
  const allowLocalhost =
    nodeEnv === 'development' || isPlaywrightLocalHttpOrigin(playwrightHttpOrigin);

  if (allowLocalhost && host.includes('localhost')) {
    const currentHost = host.split(':')[0];
    if (currentHost !== 'localhost') {
      return currentHost.replace('.localhost', '');
    }
    return 'cytfred';
  }

  const mainDomain = nodeEnv === 'production' ? 'open-backstage.org' : 'localhost:3000';
  const currentHost = host.split(':')[0];
  const baseHost = mainDomain.split(':')[0];

  if (currentHost === baseHost || currentHost === `www.${baseHost}`) {
    return null;
  }

  return currentHost.replace(`.${baseHost}`, '');
}

export function extractTenantFromHost(
  host: string,
  nodeEnv: string = process.env.NODE_ENV || 'development',
  playwrightHttpOrigin: string | undefined = process.env.PLAYWRIGHT_HTTP_ORIGIN
): string | null {
  if (!host) return null;

  const currentHost = host.split(':')[0].trim().toLowerCase();
  if (!currentHost) return null;

  if (
    allowsLocalhostHosts(nodeEnv, playwrightHttpOrigin) &&
    (currentHost === 'localhost' || currentHost.endsWith('.localhost'))
  ) {
    if (currentHost === 'localhost' || currentHost === 'www.localhost') {
      return null;
    }
    const sub = currentHost.slice(0, -'.localhost'.length);
    return sub && sub !== 'www' ? sub : null;
  }

  const baseHost = nodeEnv === 'production' ? 'open-backstage.org' : 'localhost';
  if (currentHost === baseHost || currentHost === `www.${baseHost}`) {
    return null;
  }

  const suffix = `.${baseHost}`;
  if (currentHost.endsWith(suffix)) {
    const sub = currentHost.slice(0, -suffix.length);
    return sub && sub !== 'www' ? sub : null;
  }

  return null;
}

export function formatTenantDisplayName(slug: string, registryName?: string | null): string {
  if (registryName && registryName.trim()) {
    return registryName.trim();
  }

  const normalized = (slug || '').trim().toLowerCase();
  if (!normalized || normalized === 'sandbox' || normalized === 'default') {
    return 'Staged';
  }
  if (normalized === 'cytfred') {
    return 'CYT Fredericksburg';
  }
  if (normalized === 'e2e') {
    return 'Open Backstage E2E';
  }

  return normalized
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function buildTenantUrl(
  slug: string,
  currentHost: string,
  protocol: string = 'https',
  path: string = '/'
): string {
  const cleanSlug = slug.trim().toLowerCase();
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const [rawHostname, port] = (currentHost || '').split(':');
  const hostname = (rawHostname || '').trim().toLowerCase();

  if (hostname === 'localhost' || hostname.endsWith('.localhost') || !hostname) {
    const portSuffix = port ? `:${port}` : ':3001';
    return `http://${cleanSlug}.localhost${portSuffix}${cleanPath}`;
  }

  const baseHost = hostname.startsWith('www.')
    ? hostname.slice(4)
    : hostname.endsWith('.open-backstage.org')
      ? 'open-backstage.org'
      : hostname;
  const portSuffix = port ? `:${port}` : '';
  return `${protocol}://${cleanSlug}.${baseHost}${portSuffix}${cleanPath}`;
}
