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

/** Demo landing host and nested scenario tenants stay off the production wildcard. */
export const DEMO_LANDING_HOST = 'demo.open-backstage.org';
export const DEMO_LOCAL_LANDING_HOST = 'demo.localhost';

function demoBaseHosts(
  nodeEnv: string,
  playwrightHttpOrigin: string | undefined
): string[] {
  const bases = [DEMO_LANDING_HOST];
  if (allowsLocalhostHosts(nodeEnv, playwrightHttpOrigin)) {
    bases.push(DEMO_LOCAL_LANDING_HOST);
  }
  return bases;
}

function routeAgainstDemoBases(
  currentHost: string,
  nodeEnv: string,
  playwrightHttpOrigin: string | undefined
): HostRouting | null {
  for (const baseHost of demoBaseHosts(nodeEnv, playwrightHttpOrigin)) {
    const routed = routeAgainstBase(currentHost, baseHost);
    if (routed) return routed;
  }
  return null;
}

export function isDemoTenantHost(
  host: string,
  nodeEnv: string = process.env.NODE_ENV || 'development',
  playwrightHttpOrigin: string | undefined = process.env.PLAYWRIGHT_HTTP_ORIGIN
): boolean {
  const currentHost = (host || '').split(':')[0].trim().toLowerCase();
  return Boolean(demoTenantBaseForHost(currentHost, nodeEnv, playwrightHttpOrigin)) &&
    !isDemoLandingHost(host, nodeEnv, playwrightHttpOrigin);
}

export function isDemoLandingHost(
  host: string,
  nodeEnv: string = process.env.NODE_ENV || 'development',
  playwrightHttpOrigin: string | undefined = process.env.PLAYWRIGHT_HTTP_ORIGIN
): boolean {
  const currentHost = (host || '').split(':')[0].trim().toLowerCase();
  return demoBaseHosts(nodeEnv, playwrightHttpOrigin).includes(currentHost);
}

function demoTenantBaseForHost(
  currentHost: string,
  nodeEnv: string,
  playwrightHttpOrigin: string | undefined
): string | null {
  for (const baseHost of demoBaseHosts(nodeEnv, playwrightHttpOrigin)) {
    if (currentHost === baseHost || currentHost.endsWith(`.${baseHost}`)) {
      return baseHost;
    }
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

  const demoRoute = routeAgainstDemoBases(currentHost, nodeEnv, playwrightHttpOrigin);
  if (demoRoute) return demoRoute;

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

  const currentHost = host.split(':')[0].trim().toLowerCase();
  const demoBase = demoTenantBaseForHost(
    currentHost,
    nodeEnv || 'development',
    playwrightHttpOrigin
  );
  if (demoBase) {
    if (currentHost === demoBase) return null;
    return currentHost.slice(0, -(demoBase.length + 1)) || null;
  }

  if (allowLocalhost && host.includes('localhost')) {
    if (currentHost !== 'localhost') {
      return currentHost.replace('.localhost', '');
    }
    return 'cytfred';
  }

  const mainDomain = nodeEnv === 'production' ? 'open-backstage.org' : 'localhost:3000';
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

  const demoBase = demoTenantBaseForHost(currentHost, nodeEnv, playwrightHttpOrigin);
  if (demoBase) {
    if (currentHost === demoBase) return null;
    const sub = currentHost.slice(0, -(demoBase.length + 1));
    return sub && sub !== 'www' ? sub : null;
  }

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

  const demoBase = demoTenantBaseForHost(
    hostname,
    process.env.NODE_ENV || 'development',
    process.env.PLAYWRIGHT_HTTP_ORIGIN
  );
  if (demoBase) {
    const portSuffix = port ? `:${port}` : demoBase.endsWith('.localhost') || demoBase === 'demo.localhost' ? ':3001' : '';
    const scheme = demoBase.endsWith('localhost') ? 'http' : protocol;
    return `${scheme}://${cleanSlug}.${demoBase}${portSuffix}${cleanPath}`;
  }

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
