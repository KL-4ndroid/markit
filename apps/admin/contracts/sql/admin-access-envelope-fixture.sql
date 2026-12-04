-- Disposable PostgreSQL 17 only. Install after previous fixture rehearsals.
BEGIN;
CREATE ROLE fixture_access_reader NOLOGIN;
CREATE ROLE fixture_access_cleanup NOLOGIN;
CREATE ROLE fixture_access_read_executor NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE fixture_access_cleanup_executor NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA admin_fixture TO fixture_access_read_executor,fixture_access_cleanup_executor;
ALTER DEFAULT PRIVILEGES FOR ROLE fixture_access_read_executor REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE fixture_access_cleanup_executor REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE ROLE fixture_envelope_issue_executor NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE fixture_envelope_owner NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA admin_fixture TO fixture_envelope_issue_executor,fixture_envelope_owner;
ALTER DEFAULT PRIVILEGES FOR ROLE fixture_envelope_issue_executor REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE fixture_envelope_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
GRANT USAGE ON SCHEMA admin_fixture TO fixture_access_reader,fixture_access_cleanup;
CREATE TABLE admin_fixture.admin_access_envelopes (
  lifecycle_id uuid PRIMARY KEY REFERENCES admin_fixture.admin_session_handles(lifecycle_id),
  expires_at timestamptz NOT NULL CHECK(isfinite(expires_at)),
  version integer NOT NULL CHECK(version=1),
  key_id text NOT NULL CHECK(key_id ~ '^[A-Za-z0-9_-]{1,40}$'),
  nonce text NOT NULL CHECK(nonce ~ '^[A-Za-z0-9_-]{16}$'),
  ciphertext text NOT NULL CHECK(length(ciphertext) BETWEEN 2 AND 21846 AND ciphertext ~ '^[A-Za-z0-9_-]+$'),
  tag text NOT NULL CHECK(tag ~ '^[A-Za-z0-9_-]{22}$')
);
CREATE INDEX access_envelope_expiry ON admin_fixture.admin_access_envelopes(expires_at,lifecycle_id);
ALTER TABLE admin_fixture.admin_access_envelopes OWNER TO fixture_envelope_owner;
ALTER TABLE admin_fixture.admin_access_envelopes ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_fixture.admin_access_envelopes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON admin_fixture.admin_access_envelopes FROM PUBLIC;
-- The caller has no direct envelope or session DML. The nonowner execution
-- role observes only binding columns and can insert, never read ciphertext.
CREATE POLICY envelope_issue_session_read ON admin_fixture.admin_session_handles FOR SELECT TO fixture_envelope_issue_executor
 USING(lifecycle_id IS NOT NULL);
GRANT SELECT(lifecycle_id,expires_at,revoked_at,issue_transaction) ON admin_fixture.admin_session_handles TO fixture_envelope_issue_executor;
CREATE POLICY access_writer_insert ON admin_fixture.admin_access_envelopes FOR INSERT TO fixture_envelope_issue_executor
 WITH CHECK(EXISTS(SELECT 1 FROM admin_fixture.admin_session_handles s
   WHERE s.lifecycle_id=admin_access_envelopes.lifecycle_id AND s.revoked_at IS NULL
     AND s.issue_transaction=pg_current_xact_id()
     AND s.expires_at=admin_access_envelopes.expires_at AND s.expires_at>clock_timestamp()));
CREATE POLICY access_writer_find ON admin_fixture.admin_access_envelopes FOR SELECT TO fixture_envelope_issue_executor USING(true);
CREATE POLICY access_revoke_find ON admin_fixture.admin_access_envelopes FOR SELECT TO fixture_lifecycle_revoke_executor USING(true);
CREATE POLICY access_revoke_delete ON admin_fixture.admin_access_envelopes FOR DELETE TO fixture_lifecycle_revoke_executor USING(true);
GRANT INSERT ON admin_fixture.admin_access_envelopes TO fixture_envelope_issue_executor;
GRANT SELECT(lifecycle_id,expires_at) ON admin_fixture.admin_access_envelopes TO fixture_envelope_issue_executor;
GRANT SELECT(lifecycle_id),DELETE ON admin_fixture.admin_access_envelopes TO fixture_lifecycle_revoke_executor;

CREATE FUNCTION admin_fixture.attach_fixture_envelope(p_id uuid,p_version integer,p_key text,p_nonce text,p_ciphertext text,p_tag text)
RETURNS TABLE(lifecycle_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $attach$
BEGIN
 IF current_setting('transaction_isolation') <> 'serializable' THEN
   RAISE EXCEPTION 'fixture attach requires serializable transaction' USING ERRCODE='25000';
 END IF;
 IF p_id IS NULL OR p_version IS DISTINCT FROM 1 OR p_key IS NULL OR p_key !~ '^[A-Za-z0-9_-]{1,40}$'
   OR p_nonce IS NULL OR p_nonce !~ '^[A-Za-z0-9_-]{16}$'
   OR p_ciphertext IS NULL OR length(p_ciphertext) NOT BETWEEN 2 AND 21846 OR p_ciphertext !~ '^[A-Za-z0-9_-]+$'
   OR p_tag IS NULL OR p_tag !~ '^[A-Za-z0-9_-]{22}$' THEN RETURN; END IF;
 RETURN QUERY
 INSERT INTO admin_fixture.admin_access_envelopes AS target(lifecycle_id,expires_at,version,key_id,nonce,ciphertext,tag)
 SELECT s.lifecycle_id,s.expires_at,p_version,p_key,p_nonce,p_ciphertext,p_tag
 FROM admin_fixture.admin_session_handles s
 WHERE s.lifecycle_id=p_id AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()
   AND s.issue_transaction=pg_current_xact_id()
 ON CONFLICT DO NOTHING RETURNING target.lifecycle_id;
END;
$attach$;
ALTER FUNCTION admin_fixture.attach_fixture_envelope(uuid,integer,text,text,text,text) OWNER TO fixture_envelope_issue_executor;
REVOKE ALL ON FUNCTION admin_fixture.attach_fixture_envelope(uuid,integer,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_fixture.attach_fixture_envelope(uuid,integer,text,text,text,text) TO fixture_lifecycle_writer;

-- Deferred trigger remains effective at COMMIT when the caller no longer
-- has direct envelope SELECT. The nonowner executor can see only ID/expiry.
CREATE FUNCTION admin_fixture.require_access_envelope() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF TG_RELID <> 'admin_fixture.admin_session_handles'::regclass OR TG_WHEN <> 'AFTER' OR TG_LEVEL <> 'ROW' OR TG_OP <> 'INSERT' THEN
   RAISE EXCEPTION 'unexpected fixture envelope trigger' USING ERRCODE='25000';
 END IF;
 IF NEW.lifecycle_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM admin_fixture.admin_access_envelopes e
    WHERE e.lifecycle_id=NEW.lifecycle_id AND e.expires_at=NEW.expires_at) THEN
   RAISE EXCEPTION 'missing fixture access envelope' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;
ALTER FUNCTION admin_fixture.require_access_envelope() OWNER TO fixture_envelope_issue_executor;
REVOKE ALL ON FUNCTION admin_fixture.require_access_envelope() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER access_envelope_required AFTER INSERT ON admin_fixture.admin_session_handles
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION admin_fixture.require_access_envelope();

CREATE FUNCTION admin_fixture.discard_revoked_access() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,admin_fixture AS $$
BEGIN
 IF OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL AND NEW.lifecycle_id IS NOT NULL THEN
   DELETE FROM admin_fixture.admin_access_envelopes WHERE lifecycle_id=NEW.lifecycle_id;
 END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION admin_fixture.discard_revoked_access() FROM PUBLIC;
CREATE TRIGGER access_envelope_revoke AFTER UPDATE OF revoked_at ON admin_fixture.admin_session_handles
 FOR EACH ROW EXECUTE FUNCTION admin_fixture.discard_revoked_access();

-- Reader sees active, nonexpired local bindings only. Current provider and RBAC
-- checks are separate; this is not a product authorization role.
CREATE POLICY access_reader_session ON admin_fixture.admin_session_handles FOR SELECT TO fixture_access_read_executor
 USING(lifecycle_id IS NOT NULL AND revoked_at IS NULL AND expires_at>statement_timestamp()
   AND last_seen_at>statement_timestamp()-interval '30 minutes' AND last_seen_at<=statement_timestamp());
CREATE POLICY access_reader_principal ON admin_fixture.principals FOR SELECT TO fixture_access_read_executor USING(state='active');
CREATE POLICY access_reader_link ON admin_fixture.admin_identity_links FOR SELECT TO fixture_access_read_executor
 USING(revoked_at IS NULL AND linked_at<=statement_timestamp());
GRANT SELECT(handle_digest,lifecycle_id,principal_id,provider_session_id,issued_at,expires_at) ON admin_fixture.admin_session_handles TO fixture_access_read_executor;
GRANT SELECT(id) ON admin_fixture.principals TO fixture_access_read_executor;
GRANT SELECT(principal_id,provider_user_id) ON admin_fixture.admin_identity_links TO fixture_access_read_executor;
CREATE POLICY access_reader_envelope ON admin_fixture.admin_access_envelopes FOR SELECT TO fixture_access_read_executor
 USING(expires_at>statement_timestamp() AND EXISTS(
   SELECT 1 FROM admin_fixture.admin_session_handles s
   JOIN admin_fixture.principals p ON p.id=s.principal_id
   JOIN admin_fixture.admin_identity_links l ON l.principal_id=p.id
   WHERE s.lifecycle_id=admin_access_envelopes.lifecycle_id AND s.expires_at=admin_access_envelopes.expires_at));
GRANT SELECT ON admin_fixture.admin_access_envelopes TO fixture_access_read_executor;

CREATE POLICY access_cleanup_find ON admin_fixture.admin_access_envelopes FOR SELECT TO fixture_access_cleanup_executor
 USING(expires_at<=statement_timestamp());
CREATE POLICY access_cleanup_delete ON admin_fixture.admin_access_envelopes FOR DELETE TO fixture_access_cleanup_executor
 USING(expires_at<=statement_timestamp());
GRANT SELECT(lifecycle_id,expires_at),DELETE ON admin_fixture.admin_access_envelopes TO fixture_access_cleanup_executor;
-- Fixed exact lookup. No direct reader table/column privileges.
CREATE FUNCTION admin_fixture.load_fixture_envelope(p_digest text)
RETURNS TABLE(lifecycle_id uuid,issued_at timestamptz,expires_at timestamptz,provider_session_id uuid,
 provider_user_id uuid,version integer,key_id text,nonce text,ciphertext text,tag text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $load$
 SELECT s.lifecycle_id,s.issued_at,s.expires_at,s.provider_session_id,l.provider_user_id,
  e.version,e.key_id,e.nonce,e.ciphertext,e.tag
 FROM admin_fixture.admin_session_handles s
 JOIN admin_fixture.principals p ON p.id=s.principal_id
 JOIN admin_fixture.admin_identity_links l ON l.principal_id=p.id
 JOIN admin_fixture.admin_access_envelopes e ON e.lifecycle_id=s.lifecycle_id AND e.expires_at=s.expires_at
 WHERE p_digest ~ '^[0-9a-f]{64}$' AND s.handle_digest=p_digest;
$load$;
ALTER FUNCTION admin_fixture.load_fixture_envelope(text) OWNER TO fixture_access_read_executor;
REVOKE ALL ON FUNCTION admin_fixture.load_fixture_envelope(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_fixture.load_fixture_envelope(text) TO fixture_access_reader;

-- Fixed batch cap is in the database, not caller-controlled. Return only count.
CREATE FUNCTION admin_fixture.cleanup_fixture_envelopes()
RETURNS integer LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $clean$
 WITH removed AS (
  DELETE FROM admin_fixture.admin_access_envelopes
  WHERE lifecycle_id IN (
   SELECT lifecycle_id FROM admin_fixture.admin_access_envelopes
   WHERE expires_at<=statement_timestamp() ORDER BY expires_at,lifecycle_id LIMIT 100
  ) AND expires_at<=statement_timestamp()
  RETURNING 1
 ) SELECT count(*)::int FROM removed;
$clean$;
ALTER FUNCTION admin_fixture.cleanup_fixture_envelopes() OWNER TO fixture_access_cleanup_executor;
REVOKE ALL ON FUNCTION admin_fixture.cleanup_fixture_envelopes() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_fixture.cleanup_fixture_envelopes() TO fixture_access_cleanup;
COMMIT;
