-- DISPOSABLE REHEARSAL ONLY. All IDs and rows are synthetic.
\set ON_ERROR_STOP on
INSERT INTO admin_fixture.principals VALUES
 ('00000000-0000-4000-8000-000000000001','active'),
 ('00000000-0000-4000-8000-000000000002','active');
INSERT INTO admin_fixture.sessions VALUES
 ('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000001',
 '2026-01-01 00:00:00+00','2026-01-01 08:00:00+00',NULL);
DO $test$
DECLARE t text; r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['principals','sessions','action_receipts','fixture_effects','audit_events'] LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid=('admin_fixture.'||t)::regclass) THEN
      RAISE EXCEPTION 'missing RLS: %',t;
    END IF;
    FOREACH r IN ARRAY ARRAY['fixture_public','fixture_product_user'] LOOP
      IF has_schema_privilege(r,'admin_fixture','USAGE') OR
         has_table_privilege(r,'admin_fixture.'||t,'SELECT,INSERT,UPDATE,DELETE') THEN
        RAISE EXCEPTION 'unexpected product privilege';
      END IF;
    END LOOP;
  END LOOP;
  IF has_function_privilege('fixture_public','admin_fixture.record_fixture_action(uuid,uuid,text)','EXECUTE')
    OR has_function_privilege('fixture_product_user','admin_fixture.record_fixture_action(uuid,uuid,text)','EXECUTE')
    OR has_function_privilege('fixture_admin_reader','admin_fixture.record_fixture_action(uuid,uuid,text)','EXECUTE')
    THEN RAISE EXCEPTION 'unexpected action privilege'; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname LIKE 'fixture_%' AND (rolcanlogin OR rolbypassrls OR rolsuper))
    THEN RAISE EXCEPTION 'fixture role escalation'; END IF;
END;
$test$;
SET ROLE fixture_product_user;
DO $test$ BEGIN
  BEGIN
    PERFORM * FROM admin_fixture.principals;
    RAISE EXCEPTION 'product user unexpectedly read principals';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END; $test$;
RESET ROLE;
SET ROLE fixture_admin_reader;
DO $test$ BEGIN
  IF (SELECT count(*) FROM admin_fixture.principals) <> 2 THEN RAISE EXCEPTION 'reader fixture failed'; END IF;
  BEGIN
    UPDATE admin_fixture.principals SET state='revoked';
    RAISE EXCEPTION 'reader unexpectedly wrote';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM * FROM admin_fixture.audit_events;
    RAISE EXCEPTION 'reader unexpectedly read audit';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END; $test$;
RESET ROLE;
SET ROLE fixture_action_worker;
DO $test$
DECLARE a uuid := '00000000-0000-4000-8000-000000000001';
        b uuid := '00000000-0000-4000-8000-000000000002';
        k uuid := '00000000-0000-4000-8000-000000000021';
BEGIN
  IF admin_fixture.record_fixture_action(a,k,repeat('a',64)) <> 'recorded' THEN RAISE EXCEPTION 'first request failed'; END IF;
  IF admin_fixture.record_fixture_action(a,k,repeat('a',64)) <> 'replayed' THEN RAISE EXCEPTION 'identical replay failed'; END IF;
  BEGIN
    PERFORM admin_fixture.record_fixture_action(a,k,repeat('b',64));
    RAISE EXCEPTION 'different payload unexpectedly accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  IF admin_fixture.record_fixture_action(b,k,repeat('a',64)) <> 'recorded' THEN RAISE EXCEPTION 'actor namespace failed'; END IF;
  BEGIN
    DELETE FROM admin_fixture.audit_events;
    RAISE EXCEPTION 'audit deletion unexpectedly allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE admin_fixture.action_receipts SET payload_digest=repeat('c',64);
    RAISE EXCEPTION 'receipt update unexpectedly allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$test$;
RESET ROLE;
-- Simulate an audit sink failure at the actual DB boundary. The exception must
-- roll back receipt and effect inserts in the same transaction.
CREATE FUNCTION admin_fixture.fixture_fail_audit() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
BEGIN RAISE EXCEPTION 'synthetic audit sink unavailable' USING ERRCODE='P0001'; END;
$fn$;
REVOKE ALL ON FUNCTION admin_fixture.fixture_fail_audit() FROM PUBLIC;
CREATE TRIGGER fixture_audit_failure BEFORE INSERT ON admin_fixture.audit_events
FOR EACH ROW EXECUTE FUNCTION admin_fixture.fixture_fail_audit();
SET ROLE fixture_action_worker;
DO $test$ BEGIN
  BEGIN
    PERFORM admin_fixture.record_fixture_action(
      '00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000022',repeat('a',64));
    RAISE EXCEPTION 'audit failure did not stop operation' USING ERRCODE='XX000';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'synthetic audit sink unavailable' THEN RAISE; END IF;
  END;
END; $test$;
RESET ROLE;
DROP TRIGGER fixture_audit_failure ON admin_fixture.audit_events;
DROP FUNCTION admin_fixture.fixture_fail_audit();
DO $test$ BEGIN
  IF (SELECT count(*) FROM admin_fixture.action_receipts) <> 2
    OR (SELECT count(*) FROM admin_fixture.fixture_effects) <> 2
    OR (SELECT count(*) FROM admin_fixture.audit_events) <> 2
    THEN RAISE EXCEPTION 'atomicity, replay or audit count mismatch'; END IF;
  IF EXISTS (SELECT 1 FROM admin_fixture.action_receipts WHERE request_key='00000000-0000-4000-8000-000000000022')
    THEN RAISE EXCEPTION 'failed receipt persisted'; END IF;
END; $test$;
-- Session constraint and foreign-key checks use actual PostgreSQL.
DO $test$ BEGIN
  BEGIN
    INSERT INTO admin_fixture.sessions VALUES
    ('00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000001',
    '2026-01-01 00:00:00+00','2026-01-01 09:00:00+00',NULL);
    RAISE EXCEPTION 'oversized session accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO admin_fixture.sessions VALUES
    ('00000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000099',
    '2026-01-01 00:00:00+00','2026-01-01 01:00:00+00',NULL);
    RAISE EXCEPTION 'unknown principal accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
END; $test$;
SELECT 'PASS: fixture ACL/RLS, session constraints, idempotency, append-only audit permissions and atomic rollback' AS result;
