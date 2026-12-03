-- Disposable PostgreSQL 17 only. Install after previous fixture rehearsals.
BEGIN;
CREATE ROLE fixture_access_reader NOLOGIN;
CREATE ROLE fixture_access_cleanup NOLOGIN;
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
ALTER TABLE admin_fixture.admin_access_envelopes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON admin_fixture.admin_access_envelopes FROM PUBLIC;
-- The legacy issue writer may append, but not delete or read ciphertext.
-- The fixed logout executor can delete the matching envelope through the
-- existing invoker trigger. Deferred issue constraint observes only lifecycle_id.
CREATE POLICY access_writer_insert ON admin_fixture.admin_access_envelopes FOR INSERT TO fixture_lifecycle_writer
 WITH CHECK(EXISTS(SELECT 1 FROM admin_fixture.admin_session_handles s
   WHERE s.lifecycle_id=admin_access_envelopes.lifecycle_id AND s.revoked_at IS NULL
     AND s.expires_at=admin_access_envelopes.expires_at AND s.expires_at>clock_timestamp()));
CREATE POLICY access_writer_find ON admin_fixture.admin_access_envelopes FOR SELECT TO fixture_lifecycle_writer USING(true);
CREATE POLICY access_revoke_find ON admin_fixture.admin_access_envelopes FOR SELECT TO fixture_lifecycle_revoke_executor USING(true);
CREATE POLICY access_revoke_delete ON admin_fixture.admin_access_envelopes FOR DELETE TO fixture_lifecycle_revoke_executor USING(true);
GRANT INSERT ON admin_fixture.admin_access_envelopes TO fixture_lifecycle_writer;
GRANT SELECT(lifecycle_id) ON admin_fixture.admin_access_envelopes TO fixture_lifecycle_writer;
GRANT SELECT(lifecycle_id),DELETE ON admin_fixture.admin_access_envelopes TO fixture_lifecycle_revoke_executor;

CREATE FUNCTION admin_fixture.require_access_envelope() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,admin_fixture AS $$
BEGIN
 IF NEW.lifecycle_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM admin_fixture.admin_access_envelopes e WHERE e.lifecycle_id=NEW.lifecycle_id) THEN
   RAISE EXCEPTION 'missing fixture access envelope' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;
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
CREATE POLICY access_reader_session ON admin_fixture.admin_session_handles FOR SELECT TO fixture_access_reader
 USING(lifecycle_id IS NOT NULL AND revoked_at IS NULL AND expires_at>statement_timestamp()
   AND last_seen_at>statement_timestamp()-interval '30 minutes' AND last_seen_at<=statement_timestamp());
CREATE POLICY access_reader_principal ON admin_fixture.principals FOR SELECT TO fixture_access_reader USING(state='active');
CREATE POLICY access_reader_link ON admin_fixture.admin_identity_links FOR SELECT TO fixture_access_reader
 USING(revoked_at IS NULL AND linked_at<=statement_timestamp());
GRANT SELECT(handle_digest,lifecycle_id,principal_id,provider_session_id,issued_at,expires_at) ON admin_fixture.admin_session_handles TO fixture_access_reader;
GRANT SELECT(id) ON admin_fixture.principals TO fixture_access_reader;
GRANT SELECT(principal_id,provider_user_id) ON admin_fixture.admin_identity_links TO fixture_access_reader;
CREATE POLICY access_reader_envelope ON admin_fixture.admin_access_envelopes FOR SELECT TO fixture_access_reader
 USING(expires_at>statement_timestamp() AND EXISTS(
   SELECT 1 FROM admin_fixture.admin_session_handles s
   JOIN admin_fixture.principals p ON p.id=s.principal_id
   JOIN admin_fixture.admin_identity_links l ON l.principal_id=p.id
   WHERE s.lifecycle_id=admin_access_envelopes.lifecycle_id AND s.expires_at=admin_access_envelopes.expires_at));
GRANT SELECT ON admin_fixture.admin_access_envelopes TO fixture_access_reader;

CREATE POLICY access_cleanup_find ON admin_fixture.admin_access_envelopes FOR SELECT TO fixture_access_cleanup
 USING(expires_at<=statement_timestamp());
CREATE POLICY access_cleanup_delete ON admin_fixture.admin_access_envelopes FOR DELETE TO fixture_access_cleanup
 USING(expires_at<=statement_timestamp());
GRANT SELECT(lifecycle_id,expires_at),DELETE ON admin_fixture.admin_access_envelopes TO fixture_access_cleanup;
COMMIT;
