async function main() {
  if (process.env.VERCEL_ENV !== "production") {
    console.log(
      `[migrate-on-vercel] Skipping migrations (VERCEL_ENV=${process.env.VERCEL_ENV ?? "unset"}).`
    );
    return;
  }

  const connectionString =
    process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;

  if (!connectionString) {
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

  const Pool = pg.default?.Pool ?? pg.Pool;
  const pool = new Pool({
    connectionString,
    max: 1,
  });

  try {
    console.log("[migrate-on-vercel] Running pending Drizzle migrations...");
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
