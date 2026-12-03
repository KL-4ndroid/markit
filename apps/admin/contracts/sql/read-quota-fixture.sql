-- Disposable CI only. Separate fixed budgets, never a hosted migration.
BEGIN;
CREATE ROLE fixture_read_quota NOLOGIN;
GRANT USAGE ON SCHEMA admin_fixture TO fixture_read_quota;
CREATE TABLE admin_fixture.read_quota_buckets (
 bucket text PRIMARY KEY, window_seconds integer NOT NULL, max_hits integer NOT NULL,
 window_started_at timestamptz, used integer NOT NULL DEFAULT 0,
 CHECK ((bucket,window_seconds,max_hits) IN
  (('read_ingress',60,60),('overview',60,20),('logout_lookup',60,15))),
 CHECK (used BETWEEN 0 AND max_hits),
 CHECK ((window_started_at IS NULL)=(used=0)),
 CHECK (window_started_at IS NULL OR isfinite(window_started_at))
);
INSERT INTO admin_fixture.read_quota_buckets(bucket,window_seconds,max_hits)
 VALUES('read_ingress',60,60),('overview',60,20),('logout_lookup',60,15);
ALTER TABLE admin_fixture.read_quota_buckets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON admin_fixture.read_quota_buckets FROM PUBLIC;
CREATE POLICY read_quota_select ON admin_fixture.read_quota_buckets FOR SELECT TO fixture_read_quota USING(true);
CREATE POLICY read_quota_update ON admin_fixture.read_quota_buckets FOR UPDATE TO fixture_read_quota USING(true) WITH CHECK(true);
GRANT SELECT,UPDATE(window_started_at,used) ON admin_fixture.read_quota_buckets TO fixture_read_quota;
COMMIT;
