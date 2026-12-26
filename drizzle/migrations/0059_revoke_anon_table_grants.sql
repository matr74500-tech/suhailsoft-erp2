-- 0059_revoke_anon_table_grants.sql
-- Safe defense-in-depth hardening:
-- Revokes unnecessary table/view privileges from the unauthenticated `anon` role
-- in schema `public` without dropping any RLS policy, table, or function, and
-- without changing `authenticated` or `service_role` grants.
--
-- Also blocks anonymous writes that could otherwise pass the legacy
-- `categories` policy ("Allow anon insert/update on categories").
--
-- Verified against application source: no unauthenticated screen reads or
-- writes schema `public` tables directly.

BEGIN;

REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM anon;

-- Ensure future tables/sequences created by `postgres` in `public` do not
-- grant default privileges to `anon`.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL PRIVILEGES ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL PRIVILEGES ON SEQUENCES FROM anon;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Optional scheduled reconciliation (manual owner step — requires enabling `pg_cron`
-- in Supabase Dashboard -> Database -> Extensions, version 1.6.4 is available):
-- SELECT cron.schedule(
--   'nightly-reconciliation',
--   '0 2 * * *',
--   $$SELECT public._reconcile_run_internal('all');$$
-- );
