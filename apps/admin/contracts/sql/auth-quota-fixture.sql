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
ALTER TABLE admin_fixture.auth_quota_buckets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON admin_fixture.auth_quota_buckets FROM PUBLIC;
CREATE POLICY quota_fixture_select ON admin_fixture.auth_quota_buckets
  FOR SELECT TO fixture_quota_store USING (true);
CREATE POLICY quota_fixture_update ON admin_fixture.auth_quota_buckets
  FOR UPDATE TO fixture_quota_store USING (true) WITH CHECK (true);
GRANT SELECT ON admin_fixture.auth_quota_buckets TO fixture_quota_store;
GRANT UPDATE(window_started_at, used) ON admin_fixture.auth_quota_buckets TO fixture_quota_store;
-- No INSERT, DELETE, TRUNCATE, policy modification, product table access,
-- LOGIN or BYPASSRLS. This trusted fixture role can update counters directly;
-- production storage privilege design and ingress proof remain review gates.
COMMIT;
