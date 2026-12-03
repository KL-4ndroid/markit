-- DISPOSABLE PostgreSQL 17 rehearsal only. Run after all older fixture tests.
-- Not a migration, production authorization API or credential store.
BEGIN;
CREATE ROLE fixture_lifecycle_writer NOLOGIN;
GRANT USAGE ON SCHEMA admin_fixture TO fixture_lifecycle_writer;

-- Older fixture rows retain NULL. Newly managed rows get an independent audit
-- identifier. One managed issue per provider session, including revoked rows.
ALTER TABLE admin_fixture.admin_session_handles ADD COLUMN lifecycle_id uuid UNIQUE;
CREATE UNIQUE INDEX lifecycle_provider_once ON admin_fixture.admin_session_handles(provider_session_id)
  WHERE lifecycle_id IS NOT NULL;
CREATE TABLE admin_fixture.admin_lifecycle_audit (
  lifecycle_id uuid NOT NULL REFERENCES admin_fixture.admin_session_handles(lifecycle_id),
  principal_id uuid NOT NULL REFERENCES admin_fixture.principals(id),
  event_kind text NOT NULL CHECK(event_kind IN ('issued','revoked')),
  occurred_at timestamptz NOT NULL,
  PRIMARY KEY(lifecycle_id,event_kind)
);
ALTER TABLE admin_fixture.admin_lifecycle_audit ENABLE ROW LEVEL SECURITY;
CREATE POLICY lifecycle_audit_append ON admin_fixture.admin_lifecycle_audit
  FOR INSERT TO fixture_lifecycle_writer WITH CHECK(true);
GRANT INSERT ON admin_fixture.admin_lifecycle_audit TO fixture_lifecycle_writer;

-- Keep this rehearsal role separate from the existing pending-token reader and
-- grant administrator. It cannot read encrypted pending payload columns.
CREATE POLICY lifecycle_principal_read ON admin_fixture.principals FOR SELECT TO fixture_lifecycle_writer USING(true);
CREATE POLICY lifecycle_link_read ON admin_fixture.admin_identity_links FOR SELECT TO fixture_lifecycle_writer USING(true);
CREATE POLICY lifecycle_assignment_read ON admin_fixture.admin_role_assignments FOR SELECT TO fixture_lifecycle_writer USING(true);
CREATE POLICY lifecycle_grant_read ON admin_fixture.admin_scope_grants FOR SELECT TO fixture_lifecycle_writer USING(true);
CREATE POLICY lifecycle_catalog_read ON admin_fixture.admin_role_capabilities FOR SELECT TO fixture_lifecycle_writer USING(true);
GRANT SELECT ON admin_fixture.principals, admin_fixture.admin_identity_links,
  admin_fixture.admin_role_assignments, admin_fixture.admin_scope_grants,
  admin_fixture.admin_role_capabilities TO fixture_lifecycle_writer;
CREATE POLICY lifecycle_session_read ON admin_fixture.admin_session_handles FOR SELECT TO fixture_lifecycle_writer USING(lifecycle_id IS NOT NULL);
CREATE POLICY lifecycle_session_insert ON admin_fixture.admin_session_handles FOR INSERT TO fixture_lifecycle_writer WITH CHECK(lifecycle_id IS NOT NULL AND revoked_at IS NULL);
CREATE POLICY lifecycle_session_update ON admin_fixture.admin_session_handles FOR UPDATE TO fixture_lifecycle_writer USING(lifecycle_id IS NOT NULL) WITH CHECK(lifecycle_id IS NOT NULL);
GRANT SELECT, INSERT ON admin_fixture.admin_session_handles TO fixture_lifecycle_writer;
GRANT UPDATE(revoked_at) ON admin_fixture.admin_session_handles TO fixture_lifecycle_writer;
CREATE POLICY lifecycle_pending_find ON admin_fixture.pending_logins FOR SELECT TO fixture_lifecycle_writer USING(true);
CREATE POLICY lifecycle_pending_discard ON admin_fixture.pending_logins FOR DELETE TO fixture_lifecycle_writer USING(true);
GRANT SELECT(handle_digest), DELETE ON admin_fixture.pending_logins TO fixture_lifecycle_writer;

-- The old session role belongs to an earlier rehearsal; once the new lifecycle
-- is installed it must not issue or change managed sessions. No production
-- roles are affected. Do not expose this trusted writer as generic SQL.
REVOKE INSERT ON admin_fixture.admin_session_handles FROM fixture_session_store;
REVOKE UPDATE(last_seen_at,revoked_at) ON admin_fixture.admin_session_handles FROM fixture_session_store;

CREATE FUNCTION admin_fixture.guard_lifecycle_session() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,admin_fixture AS $$
BEGIN
  IF NEW.lifecycle_id IS DISTINCT FROM OLD.lifecycle_id OR
     NEW.handle_digest IS DISTINCT FROM OLD.handle_digest OR
     NEW.principal_id IS DISTINCT FROM OLD.principal_id OR
     NEW.provider_session_id IS DISTINCT FROM OLD.provider_session_id OR
     NEW.issued_at IS DISTINCT FROM OLD.issued_at OR
     NEW.expires_at IS DISTINCT FROM OLD.expires_at OR
     (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at) THEN
    RAISE EXCEPTION 'immutable fixture session' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION admin_fixture.guard_lifecycle_session() FROM PUBLIC;
CREATE TRIGGER lifecycle_guard BEFORE UPDATE ON admin_fixture.admin_session_handles
  FOR EACH ROW EXECUTE FUNCTION admin_fixture.guard_lifecycle_session();

-- Trigger execution is invoker-only. Failure to append the audit rolls back the
-- session mutation. Only non-secret internal IDs and timestamps are recorded.
CREATE FUNCTION admin_fixture.append_lifecycle_audit() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,admin_fixture AS $$
BEGIN
  IF NEW.lifecycle_id IS NULL THEN RETURN NEW; END IF;
  IF current_setting('transaction_isolation') <> 'serializable' THEN
    RAISE EXCEPTION 'fixture lifecycle requires serializable transaction' USING ERRCODE='25000';
  END IF;
  IF TG_OP='INSERT' THEN
    INSERT INTO admin_fixture.admin_lifecycle_audit VALUES(NEW.lifecycle_id,NEW.principal_id,'issued',NEW.issued_at);
  ELSIF OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL THEN
    INSERT INTO admin_fixture.admin_lifecycle_audit VALUES(NEW.lifecycle_id,NEW.principal_id,'revoked',NEW.revoked_at);
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION admin_fixture.append_lifecycle_audit() FROM PUBLIC;
CREATE TRIGGER lifecycle_audit AFTER INSERT OR UPDATE OF revoked_at ON admin_fixture.admin_session_handles
  FOR EACH ROW EXECUTE FUNCTION admin_fixture.append_lifecycle_audit();

-- Owner-only maintenance in this fixture. Revocation is permanent even when a
-- principal is reactivated. Issuance and maintenance must run SERIALIZABLE;
-- any serialization failure is a denial/retry from a fresh verified proof.
CREATE FUNCTION admin_fixture.invalidate_on_principal_disable() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,admin_fixture AS $$
BEGIN
  IF OLD.state='active' AND NEW.state<>'active' THEN
    IF current_setting('transaction_isolation') <> 'serializable' THEN
      RAISE EXCEPTION 'fixture disable requires serializable transaction' USING ERRCODE='25000';
    END IF;
    UPDATE admin_fixture.admin_session_handles SET revoked_at=clock_timestamp()
      WHERE principal_id=NEW.id AND revoked_at IS NULL;
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION admin_fixture.invalidate_on_principal_disable() FROM PUBLIC;
CREATE TRIGGER lifecycle_principal_disable AFTER UPDATE OF state ON admin_fixture.principals
  FOR EACH ROW EXECUTE FUNCTION admin_fixture.invalidate_on_principal_disable();

CREATE FUNCTION admin_fixture.invalidate_on_link_revoke() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,admin_fixture AS $$
BEGIN
  IF NEW.provider_user_id IS DISTINCT FROM OLD.provider_user_id OR NEW.principal_id IS DISTINCT FROM OLD.principal_id OR
    NEW.linked_at IS DISTINCT FROM OLD.linked_at OR
    (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at) THEN
    RAISE EXCEPTION 'immutable fixture identity link' USING ERRCODE='23514';
  END IF;
  IF OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL THEN
    IF current_setting('transaction_isolation') <> 'serializable' THEN
      RAISE EXCEPTION 'fixture revoke requires serializable transaction' USING ERRCODE='25000';
    END IF;
    UPDATE admin_fixture.admin_session_handles SET revoked_at=clock_timestamp()
      WHERE principal_id=NEW.principal_id AND revoked_at IS NULL;
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION admin_fixture.invalidate_on_link_revoke() FROM PUBLIC;
CREATE TRIGGER lifecycle_link_revoke AFTER UPDATE ON admin_fixture.admin_identity_links
  FOR EACH ROW EXECUTE FUNCTION admin_fixture.invalidate_on_link_revoke();
COMMIT;
