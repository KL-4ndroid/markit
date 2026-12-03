-- DISPOSABLE REHEARSAL ONLY. Not a Supabase migration or production schema.
-- Execute only in the unnetworked CI PostgreSQL container.
BEGIN;
CREATE ROLE fixture_public NOLOGIN;
CREATE ROLE fixture_product_user NOLOGIN;
CREATE ROLE fixture_admin_reader NOLOGIN;
CREATE ROLE fixture_action_worker NOLOGIN;
CREATE SCHEMA admin_fixture;
REVOKE ALL ON SCHEMA admin_fixture FROM PUBLIC;
GRANT USAGE ON SCHEMA admin_fixture TO fixture_admin_reader, fixture_action_worker;
CREATE TABLE admin_fixture.principals (
  id uuid PRIMARY KEY,
  state text NOT NULL CHECK (state IN ('active','inactive','revoked'))
);
CREATE TABLE admin_fixture.sessions (
  id uuid PRIMARY KEY,
  principal_id uuid NOT NULL REFERENCES admin_fixture.principals(id),
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK (expires_at > issued_at),
  CHECK (expires_at <= issued_at + interval '8 hours'),
  CHECK (revoked_at IS NULL OR revoked_at >= issued_at)
);
CREATE TABLE admin_fixture.action_receipts (
  actor_id uuid NOT NULL REFERENCES admin_fixture.principals(id),
  request_key uuid NOT NULL,
  action_kind text NOT NULL CHECK (action_kind = 'fixture.record'),
  payload_digest text NOT NULL CHECK (payload_digest ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (actor_id, request_key, action_kind)
);
CREATE TABLE admin_fixture.fixture_effects (
  actor_id uuid NOT NULL,
  request_key uuid NOT NULL,
  action_kind text NOT NULL,
  PRIMARY KEY (actor_id, request_key, action_kind),
  FOREIGN KEY (actor_id, request_key, action_kind)
    REFERENCES admin_fixture.action_receipts(actor_id, request_key, action_kind)
);
CREATE TABLE admin_fixture.audit_events (
  actor_id uuid NOT NULL,
  request_key uuid NOT NULL,
  action_kind text NOT NULL,
  outcome text NOT NULL CHECK (outcome = 'recorded'),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (actor_id, request_key, action_kind),
  FOREIGN KEY (actor_id, request_key, action_kind)
    REFERENCES admin_fixture.action_receipts(actor_id, request_key, action_kind)
);
ALTER TABLE admin_fixture.principals ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_fixture.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_fixture.action_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_fixture.fixture_effects ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_fixture.audit_events ENABLE ROW LEVEL SECURITY;
-- Fixture roles are separate from product roles. These policies are NOT a final
-- production authorization design. No role has LOGIN or BYPASSRLS.
CREATE POLICY fixture_principal_read ON admin_fixture.principals
  FOR SELECT TO fixture_admin_reader USING (true);
CREATE POLICY fixture_session_read ON admin_fixture.sessions
  FOR SELECT TO fixture_admin_reader USING (true);
GRANT SELECT ON admin_fixture.principals, admin_fixture.sessions TO fixture_admin_reader;
CREATE POLICY fixture_receipt_read ON admin_fixture.action_receipts
  FOR SELECT TO fixture_action_worker USING (true);
CREATE POLICY fixture_receipt_insert ON admin_fixture.action_receipts
  FOR INSERT TO fixture_action_worker WITH CHECK (true);
CREATE POLICY fixture_effect_insert ON admin_fixture.fixture_effects
  FOR INSERT TO fixture_action_worker WITH CHECK (true);
CREATE POLICY fixture_audit_insert ON admin_fixture.audit_events
  FOR INSERT TO fixture_action_worker WITH CHECK (true);
GRANT SELECT, INSERT ON admin_fixture.action_receipts TO fixture_action_worker;
GRANT INSERT ON admin_fixture.fixture_effects, admin_fixture.audit_events TO fixture_action_worker;
-- SECURITY INVOKER only. This function models transaction behavior, not login
-- or authorization. The future production adapter must verify actor identity,
-- current grants, request digest and operation allowlist independently.
CREATE FUNCTION admin_fixture.record_fixture_action(p_actor uuid, p_key uuid, p_digest text)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, admin_fixture
AS $fn$
DECLARE stored_digest text;
BEGIN
  INSERT INTO admin_fixture.action_receipts(actor_id, request_key, action_kind, payload_digest)
    VALUES (p_actor,p_key,'fixture.record',p_digest)
    ON CONFLICT (actor_id,request_key,action_kind) DO NOTHING;
  IF NOT FOUND THEN
    SELECT payload_digest INTO STRICT stored_digest
    FROM admin_fixture.action_receipts
    WHERE actor_id=p_actor AND request_key=p_key AND action_kind='fixture.record';
    IF stored_digest IS DISTINCT FROM p_digest THEN
      RAISE EXCEPTION 'fixture request conflict' USING ERRCODE='22023';
    END IF;
    RETURN 'replayed';
  END IF;
  INSERT INTO admin_fixture.fixture_effects VALUES (p_actor,p_key,'fixture.record');
  INSERT INTO admin_fixture.audit_events(actor_id,request_key,action_kind,outcome)
    VALUES (p_actor,p_key,'fixture.record','recorded');
  RETURN 'recorded';
END;
$fn$;
REVOKE ALL ON FUNCTION admin_fixture.record_fixture_action(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_fixture.record_fixture_action(uuid,uuid,text) TO fixture_action_worker;
COMMIT;
