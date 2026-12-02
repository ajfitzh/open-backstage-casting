export interface PlaywrightOriginEnvironment {
  [key: string]: string | undefined;
  PLAYWRIGHT_ORIGIN?: string;
  PLAYWRIGHT_PORT?: string;
}

const DEFAULT_PLAYWRIGHT_PORT = 3001;

function parsePortValue(value: string, label: string): number {
  if (!/^[0-9]+$/.test(value)) {
    throw new Error(`${label} must be an integer.`);
  }

  const port = Number.parseInt(value, 10);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`${label} must be between 1 and 65535.`);
  }

  return port;
}

function parseOrigin(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`PLAYWRIGHT_ORIGIN is not a valid absolute URL: ${value}`);
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("PLAYWRIGHT_ORIGIN must use http or https.");
  }

  if (url.username || url.password) {
    throw new Error("PLAYWRIGHT_ORIGIN must not contain credentials.");
  }

  if (url.pathname !== "/" || url.search || url.hash) {
    throw new Error(
      "PLAYWRIGHT_ORIGIN must contain only scheme, hostname, and optional port."
    );
  }

  return url;
}

function effectivePort(url: URL): number {
  if (url.port) return parsePortValue(url.port, "PLAYWRIGHT_ORIGIN port");
  return url.protocol === "https:" ? 443 : 80;
}

export function resolvePlaywrightPort(
  environment: PlaywrightOriginEnvironment = process.env
): number {
  const configuredPort = environment.PLAYWRIGHT_PORT?.trim();
  const configuredOrigin = environment.PLAYWRIGHT_ORIGIN?.trim();

  if (configuredPort) {
    const port = parsePortValue(configuredPort, "PLAYWRIGHT_PORT");

    if (configuredOrigin) {
      const originPort = effectivePort(parseOrigin(configuredOrigin));
      if (originPort !== port) {
        throw new Error(
          `PLAYWRIGHT_PORT ${port} does not match PLAYWRIGHT_ORIGIN port ${originPort}.`
        );
      }
    }

    return port;
  }

  if (configuredOrigin) {
    return effectivePort(parseOrigin(configuredOrigin));
  }

  return DEFAULT_PLAYWRIGHT_PORT;
}

export function resolvePlaywrightOrigin(
  environment: PlaywrightOriginEnvironment = process.env
): string {
  const configuredOrigin = environment.PLAYWRIGHT_ORIGIN?.trim();

  if (configuredOrigin) {
    const url = parseOrigin(configuredOrigin);

    if (environment.PLAYWRIGHT_PORT?.trim()) {
      resolvePlaywrightPort(environment);
    }

    return url.origin;
  }

  return `http://localhost:${resolvePlaywrightPort(environment)}`;
}

export function tenantOrigin(
  tenant: string,
  rootOrigin: string = resolvePlaywrightOrigin()
): string {
  const normalizedTenant = tenant.trim().toLowerCase();

  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(normalizedTenant)) {
    throw new Error(`Invalid tenant subdomain: ${tenant}`);
  }

  const url = parseOrigin(rootOrigin);
  let baseHostname = url.hostname.toLowerCase();

  if (
    baseHostname === "localhost" ||
    baseHostname.endsWith(".localhost")
  ) {
    baseHostname = "localhost";
  } else if (baseHostname.startsWith("www.")) {
    baseHostname = baseHostname.slice(4);
  }

  url.hostname = `${normalizedTenant}.${baseHostname}`;
  return url.origin;
}

export function originPattern(
  origin: string,
  pathPattern: string = ""
): RegExp {
  const escapedOrigin = origin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${escapedOrigin}${pathPattern}`);
}

export const BASE_ORIGIN = resolvePlaywrightOrigin();
export const E2E_ORIGIN = tenantOrigin("e2e", BASE_ORIGIN);
export const QA_ORIGIN = tenantOrigin("qa", BASE_ORIGIN);
export const CYTFRED_ORIGIN = tenantOrigin("cytfred", BASE_ORIGIN);
