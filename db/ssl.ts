/**
 * TLS settings for the PostgreSQL pool.
 *
 * The production database is a self-managed Postgres (Docker container
 * `staged-postgres` on a DigitalOcean droplet). It uses a private certificate
 * authority rather than a public one, so the node-postgres driver cannot verify
 * it with `sslmode=require` / `verify-full` alone: Node only trusts the public
 * CA bundle. Setting `DATABASE_SSL_CA` (the PEM text of OUR CA certificate, or
 * its base64) makes the pool trust exactly that CA and fully verify the server
 * certificate chain and host/IP name.
 *
 * Behaviour is strictly opt-in. With no `DATABASE_SSL_CA` the connection string
 * is returned untouched, so Neon / local / CI connections work as before.
 *
 * This module is pure (no imports, no I/O) so it can be unit tested.
 */

export interface ResolvedPgConnection {
  /** Connection string to hand to `new Pool({ connectionString })`. */
  connectionString: string;
  /** Explicit TLS options, only present when `DATABASE_SSL_CA` is set. */
  ssl?: { ca: string; rejectUnauthorized: true };
}

/** Query parameters that would make node-postgres replace our explicit `ssl` object. */
const SSL_QUERY_PARAMS = new Set([
  "ssl",
  "sslmode",
  "sslcert",
  "sslkey",
  "sslrootcert",
  "sslnegotiation",
  "uselibpqcompat",
]);

/**
 * Accepts a PEM certificate, a PEM with literal "\n" sequences (common when a
 * multi-line value is pasted into a one-line env UI), or base64 of the PEM.
 */
export function normalizeCaCertificate(raw: string): string {
  let value = raw.trim();
  if (!value) {
    throw new Error("DATABASE_SSL_CA is set but empty.");
  }

  if (!value.includes("BEGIN CERTIFICATE")) {
    const decoded = Buffer.from(value, "base64").toString("utf8").trim();
    if (!decoded.includes("BEGIN CERTIFICATE")) {
      throw new Error(
        "DATABASE_SSL_CA must be a PEM certificate (-----BEGIN CERTIFICATE-----) or the base64 of one."
      );
    }
    value = decoded;
  }

  return `${value.replace(/\\n/g, "\n").trim()}\n`;
}

function stripSslQueryParams(connectionString: string): string {
  const queryStart = connectionString.indexOf("?");
  if (queryStart === -1) {
    return connectionString;
  }

  const base = connectionString.slice(0, queryStart);
  const kept = connectionString
    .slice(queryStart + 1)
    .split("&")
    .filter((pair) => {
      if (!pair) return false;
      const name = decodeURIComponent(pair.split("=")[0] ?? "").toLowerCase();
      return !SSL_QUERY_PARAMS.has(name);
    });

  return kept.length > 0 ? `${base}?${kept.join("&")}` : base;
}

function readSslMode(connectionString: string): string | undefined {
  const queryStart = connectionString.indexOf("?");
  if (queryStart === -1) return undefined;
  for (const pair of connectionString.slice(queryStart + 1).split("&")) {
    const [name, value] = pair.split("=");
    if (name?.toLowerCase() === "sslmode") {
      return value?.toLowerCase();
    }
  }
  return undefined;
}

export function resolvePgConnection(
  connectionString: string,
  env: Record<string, string | undefined> = process.env
): ResolvedPgConnection {
  const rawCa = env.DATABASE_SSL_CA;
  if (rawCa === undefined || rawCa.trim() === "") {
    return { connectionString };
  }

  // An explicit sslmode=disable (local dev against a plain Postgres) wins.
  if (readSslMode(connectionString) === "disable") {
    return { connectionString };
  }

  return {
    connectionString: stripSslQueryParams(connectionString),
    ssl: { ca: normalizeCaCertificate(rawCa), rejectUnauthorized: true },
  };
}
