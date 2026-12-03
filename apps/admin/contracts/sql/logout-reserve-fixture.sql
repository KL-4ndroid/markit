-- Disposable CI only, after lifecycle and overview activity fixtures.
BEGIN;
CREATE ROLE fixture_logout_lookup NOLOGIN;
GRANT USAGE ON SCHEMA admin_fixture TO fixture_logout_lookup;
CREATE POLICY logout_lookup_session ON admin_fixture.admin_session_handles
  FOR SELECT TO fixture_logout_lookup USING(lifecycle_id IS NOT NULL);
GRANT SELECT(handle_digest,lifecycle_id,revoked_at) ON admin_fixture.admin_session_handles TO fixture_logout_lookup;
CREATE POLICY logout_lookup_pending ON admin_fixture.pending_logins
  FOR SELECT TO fixture_logout_lookup USING(true);
GRANT SELECT(handle_digest,expires_at_ms) ON admin_fixture.pending_logins TO fixture_logout_lookup;
-- No credential columns, grants, mutations or quota management.
COMMIT;
