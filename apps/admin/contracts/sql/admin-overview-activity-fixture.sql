-- Disposable PostgreSQL 17 fixture only. No production migration or live data.
BEGIN;
CREATE ROLE fixture_activity_writer NOLOGIN;
CREATE ROLE fixture_activity_executor NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE fixture_read_audit_owner NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA admin_fixture TO fixture_activity_writer,fixture_activity_executor,fixture_read_audit_owner;
ALTER DEFAULT PRIVILEGES FOR ROLE fixture_activity_executor REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE fixture_read_audit_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE TABLE admin_fixture.admin_read_audit (
  event_id uuid PRIMARY KEY,
  lifecycle_id uuid NOT NULL REFERENCES admin_fixture.admin_session_handles(lifecycle_id),
  principal_id uuid NOT NULL REFERENCES admin_fixture.principals(id),
  capability text NOT NULL CHECK(capability='overview.read'),
  scope_kind text NOT NULL CHECK(scope_kind='platform'),
  outcome text NOT NULL CHECK(outcome='authorized_read'),
  occurred_at timestamptz NOT NULL
);
ALTER TABLE admin_fixture.admin_read_audit OWNER TO fixture_read_audit_owner;
ALTER TABLE admin_fixture.admin_read_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_fixture.admin_read_audit FORCE ROW LEVEL SECURITY;
REVOKE ALL ON admin_fixture.admin_read_audit FROM PUBLIC;
CREATE POLICY activity_audit_append ON admin_fixture.admin_read_audit
  FOR INSERT TO fixture_activity_executor WITH CHECK(true);
GRANT INSERT ON admin_fixture.admin_read_audit TO fixture_activity_executor;

CREATE POLICY activity_session_read ON admin_fixture.admin_session_handles
  FOR SELECT TO fixture_activity_executor USING(lifecycle_id IS NOT NULL);
CREATE POLICY activity_session_touch ON admin_fixture.admin_session_handles
  FOR UPDATE TO fixture_activity_executor USING(lifecycle_id IS NOT NULL AND revoked_at IS NULL)
  WITH CHECK(lifecycle_id IS NOT NULL AND revoked_at IS NULL);
GRANT SELECT ON admin_fixture.admin_session_handles TO fixture_activity_executor;
GRANT UPDATE(last_seen_at) ON admin_fixture.admin_session_handles TO fixture_activity_executor;
CREATE POLICY activity_principal_read ON admin_fixture.principals FOR SELECT TO fixture_activity_executor USING(true);
CREATE POLICY activity_link_read ON admin_fixture.admin_identity_links FOR SELECT TO fixture_activity_executor USING(true);
CREATE POLICY activity_assignment_read ON admin_fixture.admin_role_assignments FOR SELECT TO fixture_activity_executor USING(true);
CREATE POLICY activity_grant_read ON admin_fixture.admin_scope_grants FOR SELECT TO fixture_activity_executor USING(true);
CREATE POLICY activity_catalog_read ON admin_fixture.admin_role_capabilities FOR SELECT TO fixture_activity_executor USING(true);
GRANT SELECT ON admin_fixture.principals, admin_fixture.admin_identity_links,
  admin_fixture.admin_role_assignments, admin_fixture.admin_scope_grants,
  admin_fixture.admin_role_capabilities TO fixture_activity_executor;

-- Fixed operation: caller has EXECUTE only; nonowner execution role has the
-- narrow table permissions above. Synthetic fixture, not production wiring.
-- Session touch and minimal audit share one transaction. The provider proof
-- must be verified independently before invocation. No general read/write API.
CREATE FUNCTION admin_fixture.record_overview_activity(
  p_digest text, p_principal uuid, p_user uuid, p_provider uuid,
  p_issued_ms bigint, p_provider_exp_ms bigint, p_event uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  s admin_fixture.admin_session_handles%ROWTYPE;
  observed timestamptz;
BEGIN
  IF current_setting('transaction_isolation') <> 'serializable' THEN
    RAISE EXCEPTION 'fixture activity requires serializable transaction' USING ERRCODE='25000';
  END IF;
  -- SQL callers cannot rely on validation in the JavaScript adapter.
  IF p_digest IS NULL OR p_digest !~ '^[0-9a-f]{64}$' OR
     p_principal IS NULL OR p_user IS NULL OR p_provider IS NULL OR p_event IS NULL OR
     p_issued_ms IS NULL OR p_provider_exp_ms IS NULL OR
     p_issued_ms<0 OR p_provider_exp_ms<=p_issued_ms OR p_provider_exp_ms>253402300799999
  THEN RETURN false; END IF;
  SELECT * INTO s FROM admin_fixture.admin_session_handles
    WHERE handle_digest=p_digest AND principal_id=p_principal
      AND provider_session_id=p_provider AND lifecycle_id IS NOT NULL
    FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  observed := clock_timestamp();
  IF s.revoked_at IS NOT NULL OR s.issued_at>observed OR s.last_seen_at>observed
    OR s.expires_at<=observed OR s.last_seen_at<=observed-interval '30 minutes'
    OR s.issued_at<=observed-interval '8 hours'
    OR floor(extract(epoch FROM s.issued_at)*1000)::bigint<>p_issued_ms
    OR to_timestamp(p_provider_exp_ms::double precision/1000)<=observed
  THEN RETURN false; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM admin_fixture.principals p
    JOIN admin_fixture.admin_identity_links l ON l.principal_id=p.id
    JOIN admin_fixture.admin_role_assignments a ON a.principal_id=p.id
    JOIN admin_fixture.admin_scope_grants g ON g.assignment_id=a.id AND g.role_name=a.role_name
    JOIN admin_fixture.admin_role_capabilities c ON c.role_name=g.role_name AND c.capability=g.capability AND c.scope_kind=g.scope_kind
    WHERE p.id=p_principal AND p.state='active' AND l.provider_user_id=p_user
      AND l.revoked_at IS NULL AND l.linked_at<=observed
      AND a.revoked_at IS NULL AND a.granted_at<=observed
      AND g.revoked_at IS NULL AND g.granted_at<=observed
      AND g.capability='overview.read' AND g.scope_kind='platform' AND g.scope_id=''
  ) THEN RETURN false; END IF;
  UPDATE admin_fixture.admin_session_handles
    SET last_seen_at=observed WHERE handle_digest=p_digest AND revoked_at IS NULL;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO admin_fixture.admin_read_audit(event_id,lifecycle_id,principal_id,capability,scope_kind,outcome,occurred_at)
    VALUES(p_event,s.lifecycle_id,p_principal,'overview.read','platform','authorized_read',observed);
  RETURN true;
END;
$$;
ALTER FUNCTION admin_fixture.record_overview_activity(text,uuid,uuid,uuid,bigint,bigint,uuid) OWNER TO fixture_activity_executor;
REVOKE ALL ON FUNCTION admin_fixture.record_overview_activity(text,uuid,uuid,uuid,bigint,bigint,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_fixture.record_overview_activity(text,uuid,uuid,uuid,bigint,bigint,uuid) TO fixture_activity_writer;
COMMIT;
