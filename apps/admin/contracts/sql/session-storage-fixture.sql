-- Disposable CI only, never a production migration.
BEGIN;
CREATE ROLE fixture_login_store NOLOGIN;
CREATE ROLE fixture_pending_executor NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE fixture_pending_owner NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA admin_fixture TO fixture_pending_executor,fixture_pending_owner;
ALTER DEFAULT PRIVILEGES FOR ROLE fixture_pending_executor REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE fixture_pending_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE ROLE fixture_session_store NOLOGIN;
GRANT USAGE ON SCHEMA admin_fixture TO fixture_login_store, fixture_session_store;
CREATE TABLE admin_fixture.pending_logins (
  handle_digest text PRIMARY KEY CHECK (handle_digest ~ '^[0-9a-f]{64}$'),
  expires_at_ms bigint NOT NULL,
  nonce text NOT NULL CHECK (length(nonce)=16),
  ciphertext text NOT NULL CHECK (length(ciphertext) BETWEEN 1 AND 64000),
  tag text NOT NULL CHECK (length(tag)=22)
);
CREATE INDEX pending_login_expiry ON admin_fixture.pending_logins(expires_at_ms);
ALTER TABLE admin_fixture.pending_logins OWNER TO fixture_pending_owner;
ALTER TABLE admin_fixture.pending_logins ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_fixture.pending_logins FORCE ROW LEVEL SECURITY;
REVOKE ALL ON admin_fixture.pending_logins FROM PUBLIC;
CREATE POLICY pending_insert ON admin_fixture.pending_logins FOR INSERT TO fixture_pending_executor WITH CHECK (true);
CREATE POLICY pending_read ON admin_fixture.pending_logins FOR SELECT TO fixture_pending_executor USING (true);
CREATE POLICY pending_take ON admin_fixture.pending_logins FOR DELETE TO fixture_pending_executor USING (true);
GRANT SELECT, INSERT, DELETE ON admin_fixture.pending_logins TO fixture_pending_executor;

-- Disposable fixed operations, not production authentication. Caller may not
-- scan, update, or directly insert/delete rows. The vault still owns AEAD
-- validation, random handles and preservation of the original flow deadline.
CREATE FUNCTION admin_fixture.insert_fixture_pending(p_digest text,p_exp_ms bigint,p_nonce text,p_ciphertext text,p_tag text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $pending_insert$
DECLARE current_ms bigint; affected integer;
BEGIN
 current_ms:=floor(extract(epoch FROM clock_timestamp())*1000)::bigint;
 IF p_digest IS NULL OR p_digest !~ '^[0-9a-f]{64}$'
   OR p_exp_ms IS NULL OR p_exp_ms<=current_ms OR p_exp_ms>current_ms+300000
   OR p_nonce IS NULL OR p_nonce !~ '^[A-Za-z0-9_-]{16}$'
   OR p_ciphertext IS NULL OR length(p_ciphertext) NOT BETWEEN 1 AND 64000 OR p_ciphertext !~ '^[A-Za-z0-9_-]+$'
   OR p_tag IS NULL OR p_tag !~ '^[A-Za-z0-9_-]{22}$' THEN RETURN false; END IF;
 INSERT INTO admin_fixture.pending_logins(handle_digest,expires_at_ms,nonce,ciphertext,tag)
 VALUES(p_digest,p_exp_ms,p_nonce,p_ciphertext,p_tag) ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS affected = ROW_COUNT;
 RETURN affected=1;
END;
$pending_insert$;
ALTER FUNCTION admin_fixture.insert_fixture_pending(text,bigint,text,text,text) OWNER TO fixture_pending_executor;
REVOKE ALL ON FUNCTION admin_fixture.insert_fixture_pending(text,bigint,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_fixture.insert_fixture_pending(text,bigint,text,text,text) TO fixture_login_store;

-- Destructive read uses DELETE RETURNING, not SELECT followed by DELETE.
-- Expired rows are discarded but never returned as credentials.
CREATE FUNCTION admin_fixture.take_fixture_pending(p_digest text)
RETURNS TABLE(expires_at_ms bigint,nonce text,ciphertext text,tag text)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $pending_take$
 WITH removed AS (
  DELETE FROM admin_fixture.pending_logins p
  WHERE p_digest ~ '^[0-9a-f]{64}$' AND p.handle_digest=p_digest
  RETURNING p.expires_at_ms,p.nonce,p.ciphertext,p.tag
 ) SELECT r.expires_at_ms,r.nonce,r.ciphertext,r.tag FROM removed r
 WHERE r.expires_at_ms>floor(extract(epoch FROM clock_timestamp())*1000);
$pending_take$;
ALTER FUNCTION admin_fixture.take_fixture_pending(text) OWNER TO fixture_pending_executor;
REVOKE ALL ON FUNCTION admin_fixture.take_fixture_pending(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_fixture.take_fixture_pending(text) TO fixture_login_store;

CREATE FUNCTION admin_fixture.cleanup_fixture_pending()
RETURNS integer LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $pending_cleanup$
 WITH cutoff AS MATERIALIZED (
  SELECT floor(extract(epoch FROM statement_timestamp())*1000)::bigint AS ms
 ), removed AS (
  DELETE FROM admin_fixture.pending_logins
  WHERE handle_digest IN (
   SELECT p.handle_digest FROM admin_fixture.pending_logins p,cutoff c
   WHERE p.expires_at_ms<=c.ms ORDER BY p.expires_at_ms,p.handle_digest LIMIT 100
  ) AND expires_at_ms<=(SELECT ms FROM cutoff)
  RETURNING 1
 ) SELECT count(*)::int FROM removed;
$pending_cleanup$;
ALTER FUNCTION admin_fixture.cleanup_fixture_pending() OWNER TO fixture_pending_executor;
REVOKE ALL ON FUNCTION admin_fixture.cleanup_fixture_pending() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_fixture.cleanup_fixture_pending() TO fixture_login_store;
CREATE TABLE admin_fixture.admin_session_handles (
  handle_digest text PRIMARY KEY CHECK (handle_digest ~ '^[0-9a-f]{64}$'),
  principal_id uuid NOT NULL REFERENCES admin_fixture.principals(id),
  provider_session_id uuid NOT NULL,
  issued_at timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK (issued_at <= last_seen_at AND last_seen_at < expires_at),
  CHECK (expires_at > issued_at AND expires_at <= issued_at + interval '8 hours'),
  CHECK (revoked_at IS NULL OR revoked_at >= issued_at)
);
CREATE INDEX admin_session_expiry ON admin_fixture.admin_session_handles(expires_at);
ALTER TABLE admin_fixture.admin_session_handles ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_store_principal_read ON admin_fixture.principals FOR SELECT TO fixture_session_store USING (true);
GRANT SELECT ON admin_fixture.principals TO fixture_session_store;
CREATE POLICY session_handle_read ON admin_fixture.admin_session_handles FOR SELECT TO fixture_session_store USING (true);
CREATE POLICY session_handle_insert ON admin_fixture.admin_session_handles FOR INSERT TO fixture_session_store WITH CHECK (true);
CREATE POLICY session_handle_update ON admin_fixture.admin_session_handles FOR UPDATE TO fixture_session_store USING (true) WITH CHECK (true);
GRANT SELECT, INSERT ON admin_fixture.admin_session_handles TO fixture_session_store;
GRANT UPDATE(last_seen_at, revoked_at) ON admin_fixture.admin_session_handles TO fixture_session_store;
COMMIT;
