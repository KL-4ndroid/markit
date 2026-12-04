-- Disposable CI only, after lifecycle and overview activity fixtures.
BEGIN;
CREATE ROLE fixture_logout_lookup NOLOGIN;
CREATE ROLE fixture_logout_lookup_executor NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA admin_fixture TO fixture_logout_lookup,fixture_logout_lookup_executor;
ALTER DEFAULT PRIVILEGES FOR ROLE fixture_logout_lookup_executor REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE POLICY logout_lookup_session ON admin_fixture.admin_session_handles
  FOR SELECT TO fixture_logout_lookup_executor USING(lifecycle_id IS NOT NULL);
GRANT SELECT(handle_digest,lifecycle_id,revoked_at) ON admin_fixture.admin_session_handles TO fixture_logout_lookup_executor;
CREATE POLICY logout_lookup_pending ON admin_fixture.pending_logins
  FOR SELECT TO fixture_logout_lookup_executor USING(true);
GRANT SELECT(handle_digest,expires_at_ms) ON admin_fixture.pending_logins TO fixture_logout_lookup_executor;
-- No credential columns, grants, mutations or quota management.
-- No arbitrary scan. Invalid non-null digest makes the result unavailable.
CREATE FUNCTION admin_fixture.lookup_fixture_logout(p_session_digest text,p_pending_digest text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $lookup$
 SELECT CASE WHEN ($1 IS NOT NULL AND $1 !~ '^[0-9a-f]{64}$') OR
                  ($2 IS NOT NULL AND $2 !~ '^[0-9a-f]{64}$') THEN NULL
 ELSE (
  EXISTS(SELECT 1 FROM admin_fixture.admin_session_handles
    WHERE handle_digest=$1 AND lifecycle_id IS NOT NULL AND revoked_at IS NULL)
  OR EXISTS(SELECT 1 FROM admin_fixture.pending_logins
    WHERE handle_digest=$2 AND expires_at_ms>floor(extract(epoch FROM statement_timestamp())*1000))
 ) END;
$lookup$;
ALTER FUNCTION admin_fixture.lookup_fixture_logout(text,text) OWNER TO fixture_logout_lookup_executor;
REVOKE ALL ON FUNCTION admin_fixture.lookup_fixture_logout(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_fixture.lookup_fixture_logout(text,text) TO fixture_logout_lookup;
COMMIT;
