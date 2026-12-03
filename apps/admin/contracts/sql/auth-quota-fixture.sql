-- DISPOSABLE POSTGRESQL 17 CI ONLY. Never a hosted Supabase migration.
-- Five preseeded global/single-enrolled-admin counters; no user identifiers.
BEGIN;
CREATE ROLE fixture_quota_store NOLOGIN;
GRANT USAGE ON SCHEMA admin_fixture TO fixture_quota_store;
CREATE TABLE admin_fixture.auth_quota_buckets (
  bucket text PRIMARY KEY,
  window_seconds integer NOT NULL,
  max_hits integer NOT NULL,
  window_started_at timestamptz,
  used integer NOT NULL DEFAULT 0,
  CHECK ((bucket, window_seconds, max_hits) IN (
    ('ingress',60,60), ('password',600,5), ('mfa',600,15), ('logout',60,15), ('logout_reserve',60,5)
  )),
  CHECK (used BETWEEN 0 AND max_hits),
  CHECK ((window_started_at IS NULL) = (used = 0)),
  CHECK (window_started_at IS NULL OR isfinite(window_started_at))
);
INSERT INTO admin_fixture.auth_quota_buckets(bucket, window_seconds, max_hits) VALUES
  ('ingress',60,60), ('password',600,5), ('mfa',600,15), ('logout',60,15), ('logout_reserve',60,5);
-- Separate object ownership, fixed-operation execution and caller privileges.
CREATE ROLE fixture_auth_quota_owner NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE fixture_auth_quota_executor NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA admin_fixture TO fixture_auth_quota_owner, fixture_auth_quota_executor;
ALTER TABLE admin_fixture.auth_quota_buckets OWNER TO fixture_auth_quota_owner;
ALTER TABLE admin_fixture.auth_quota_buckets ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_fixture.auth_quota_buckets FORCE ROW LEVEL SECURITY;
REVOKE ALL ON admin_fixture.auth_quota_buckets FROM PUBLIC, fixture_quota_store;
CREATE POLICY auth_quota_executor_read ON admin_fixture.auth_quota_buckets
 FOR SELECT TO fixture_auth_quota_executor USING (true);
CREATE POLICY auth_quota_executor_update ON admin_fixture.auth_quota_buckets
 FOR UPDATE TO fixture_auth_quota_executor USING (true) WITH CHECK (true);
GRANT SELECT ON admin_fixture.auth_quota_buckets TO fixture_auth_quota_executor;
GRANT UPDATE(window_started_at,used) ON admin_fixture.auth_quota_buckets TO fixture_auth_quota_executor;
-- No runtime membership in either owner or executor. Fixed SQL, no dynamic
-- identifier, no caller clock or policy settings. Function owner is NOT the
-- table owner and has no BYPASSRLS. Privileged operation is fixture-only.
ALTER DEFAULT PRIVILEGES FOR ROLE fixture_auth_quota_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE fixture_auth_quota_executor REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE FUNCTION admin_fixture.consume_auth_quota(p_bucket text)
RETURNS boolean
LANGUAGE sql VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $quota$
WITH locked AS MATERIALIZED (
  SELECT bucket, window_started_at, window_seconds, used, max_hits
  FROM admin_fixture.auth_quota_buckets
  WHERE bucket = p_bucket AND p_bucket IN ('ingress','password','mfa','logout','logout_reserve')
  FOR UPDATE
), timed AS MATERIALIZED (
  SELECT locked.*, clock_timestamp() AS observed_at FROM locked
), consumed AS (
  UPDATE admin_fixture.auth_quota_buckets AS target
  SET window_started_at = CASE
        WHEN timed.window_started_at IS NULL OR
          timed.observed_at >= timed.window_started_at + timed.window_seconds * interval '1 second'
        THEN timed.observed_at ELSE timed.window_started_at END,
      used = CASE
        WHEN timed.window_started_at IS NULL OR
          timed.observed_at >= timed.window_started_at + timed.window_seconds * interval '1 second'
        THEN 1 ELSE timed.used + 1 END
  FROM timed
  WHERE target.bucket = timed.bucket AND (
    timed.window_started_at IS NULL OR (
      timed.observed_at >= timed.window_started_at AND (
        timed.observed_at >= timed.window_started_at + timed.window_seconds * interval '1 second'
        OR timed.used < timed.max_hits
      )
    )
  )
  RETURNING 1
)
SELECT CASE WHEN EXISTS (SELECT 1 FROM consumed) THEN true
  WHEN EXISTS (SELECT 1 FROM locked) THEN false
  ELSE NULL END AS allowed;
$quota$;
ALTER FUNCTION admin_fixture.consume_auth_quota(text) OWNER TO fixture_auth_quota_executor;
REVOKE ALL ON FUNCTION admin_fixture.consume_auth_quota(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_fixture.consume_auth_quota(text) TO fixture_quota_store;
COMMIT;
