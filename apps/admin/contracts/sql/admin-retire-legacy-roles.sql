-- Disposable PostgreSQL CI only. Run after all behavioral rehearsals.
BEGIN;
DO $guard$
BEGIN
  IF current_database() <> 'admin_fixture_db' OR current_user <> 'postgres'
     OR current_setting('server_version_num')::int / 10000 <> 17 THEN
    RAISE EXCEPTION 'Expected disposable PG17 fixture';
  END IF;
END
$guard$;

REVOKE SELECT ON admin_fixture.principals, admin_fixture.sessions FROM fixture_admin_reader;
REVOKE SELECT, INSERT ON admin_fixture.action_receipts FROM fixture_action_worker;
REVOKE INSERT ON admin_fixture.fixture_effects, admin_fixture.audit_events FROM fixture_action_worker;
REVOKE EXECUTE ON FUNCTION admin_fixture.record_fixture_action(uuid,uuid,text) FROM fixture_action_worker;
REVOKE SELECT ON admin_fixture.principals, admin_fixture.admin_session_handles FROM fixture_session_store;
REVOKE SELECT, UPDATE(value) ON admin_fixture.resource_probe FROM fixture_resource_worker;
REVOKE USAGE ON SCHEMA admin_fixture FROM
  fixture_admin_reader, fixture_action_worker, fixture_session_store, fixture_resource_worker;
COMMIT;
