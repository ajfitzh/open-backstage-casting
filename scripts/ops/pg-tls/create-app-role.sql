-- scripts/ops/pg-tls/create-app-role.sql
-- Creates `ob_app`, a NON-superuser runtime role for the Vercel app.
-- The app only runs DML (no runtime DDL: confirmed by grep of app/, db/, src/).
-- Migrations, seeds, repair scripts and pg_dump keep using `openbackstage`.
--
-- Run as the table owner / superuser, inside the target database, e.g. on the droplet:
--   APP_PW="$(openssl rand -hex 24)"      # 192-bit; store in a password manager
--   docker exec -i -u postgres staged-postgres \
--     psql -X -U openbackstage -d openbackstage -v ON_ERROR_STOP=1 -v app_password="$APP_PW" \
--     < create-app-role.sql
-- To rehearse first, create a scratch DB (see DB_HARDENING_RUNBOOK.md step 5) and run
-- this file against that database.
--
-- Rollback: DROP OWNED BY ob_app; DROP ROLE ob_app;

\set ON_ERROR_STOP on

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ob_app') THEN
    CREATE ROLE ob_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS
      CONNECTION LIMIT 80;
  END IF;
END
$$;

-- psql expands :'app_password' as a safely quoted SQL literal.
ALTER ROLE ob_app WITH PASSWORD :'app_password';

-- (current_database() so the same file works on the production DB and on a scratch rehearsal copy)
SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_database()) \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO ob_app', current_database()) \gexec

GRANT USAGE ON SCHEMA public TO ob_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ob_app;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO ob_app;

-- Tables/sequences created later by migrations (run as `openbackstage`) are granted automatically.
ALTER DEFAULT PRIVILEGES FOR ROLE openbackstage IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ob_app;
ALTER DEFAULT PRIVILEGES FOR ROLE openbackstage IN SCHEMA public
  GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO ob_app;

-- The drizzle migration bookkeeping schema is admin-only.
REVOKE ALL ON SCHEMA drizzle FROM ob_app;

-- Sanity output
SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolconnlimit
FROM pg_roles WHERE rolname IN ('ob_app', 'openbackstage') ORDER BY 1;
