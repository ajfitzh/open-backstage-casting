const SSL_QUERY_PARAMS = new Set([
  "ssl",
  "sslmode",
  "sslcert",
  "sslkey",
  "sslrootcert",
  "sslnegotiation",
  "uselibpqcompat",
]);

function normalizeCaCertificate(raw) {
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

function stripSslQueryParams(connectionString) {
  const queryStart = connectionString.indexOf("?");
  if (queryStart === -1) return connectionString;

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

function readSslMode(connectionString) {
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

function resolvePgConnection(rawUrl) {
  const rawCa = process.env.DATABASE_SSL_CA;
  if (rawCa === undefined || rawCa.trim() === "") {
    return { connectionString: rawUrl };
  }
  if (readSslMode(rawUrl) === "disable") {
    return { connectionString: rawUrl };
  }
  return {
    connectionString: stripSslQueryParams(rawUrl),
    ssl: { ca: normalizeCaCertificate(rawCa), rejectUnauthorized: true },
  };
}

async function main() {
  if (process.env.DEMO_MODE === "true") {
    console.log(
      "[migrate-on-vercel] Skipping migrations because DEMO_MODE=true. Migrate the demo database manually."
    );
    return;
  }

  if (process.env.VERCEL_ENV !== "production") {
    console.log(
      `[migrate-on-vercel] Skipping migrations (VERCEL_ENV=${process.env.VERCEL_ENV ?? "unset"}).`
    );
    return;
  }

  const rawUrl =
    process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;

  if (!rawUrl) {
    console.error(
      "[migrate-on-vercel] Missing MIGRATION_DATABASE_URL and DATABASE_URL in production build environment."
    );
    process.exit(1);
  }

  const [{ drizzle }, { migrate }, pg] = await Promise.all([
    import("drizzle-orm/node-postgres"),
    import("drizzle-orm/node-postgres/migrator"),
    import("pg"),
  ]);

  const { connectionString, ssl } = resolvePgConnection(rawUrl);
  const Pool = pg.default?.Pool ?? pg.Pool;
  const pool = new Pool({
    connectionString,
    ...(ssl ? { ssl } : {}),
    max: 1,
  });

  try {
    console.log(
      `[migrate-on-vercel] Running pending Drizzle migrations (ssl=${ssl ? "ca-verified" : "default"})...`
    );
    const db = drizzle(pool);
    await migrate(db, { migrationsFolder: "./drizzle" });
    console.log("[migrate-on-vercel] Migrations complete.");
  } catch (err) {
    console.error("[migrate-on-vercel] Migration failed:", err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main();
