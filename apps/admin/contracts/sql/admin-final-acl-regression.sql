-- S0-02A-R4a: reviewed expected final ACL, not generated from live grants.
-- Run only after all earlier disposable fixture integration tests.
BEGIN;
DO $guard$
BEGIN
 IF current_database() <> 'admin_fixture_db' OR current_user <> 'postgres'
    OR current_setting('server_version_num')::int / 10000 <> 17 THEN
   RAISE EXCEPTION 'Expected disposable PG17 fixture';
 END IF;
END
$guard$;
CREATE TEMP TABLE expected_roles (name text PRIMARY KEY, schema_usage boolean NOT NULL, isolated boolean NOT NULL);
INSERT INTO expected_roles VALUES
  ('fixture_public', false, false),
  ('fixture_product_user', false, false),
  ('fixture_admin_reader', true, false),
  ('fixture_action_worker', true, false),
  ('fixture_login_store', true, false),
  ('fixture_pending_executor', true, true),
  ('fixture_pending_owner', true, true),
  ('fixture_session_store', true, false),
  ('fixture_quota_store', true, false),
  ('fixture_auth_quota_owner', true, true),
  ('fixture_auth_quota_executor', true, true),
  ('fixture_rbac_reader', true, false),
  ('fixture_rbac_read_executor', true, true),
  ('fixture_rbac_owner', true, true),
  ('fixture_lifecycle_writer', true, false),
  ('fixture_lifecycle_issue_executor', true, true),
  ('fixture_lifecycle_revoke_executor', true, true),
  ('fixture_lifecycle_audit_executor', true, true),
  ('fixture_lifecycle_audit_owner', true, true),
  ('fixture_activity_writer', true, false),
  ('fixture_activity_executor', true, true),
  ('fixture_read_audit_owner', true, true),
  ('fixture_logout_lookup', true, false),
  ('fixture_logout_lookup_executor', true, true),
  ('fixture_access_reader', true, false),
  ('fixture_access_cleanup', true, false),
  ('fixture_access_read_executor', true, true),
  ('fixture_access_cleanup_executor', true, true),
  ('fixture_envelope_issue_executor', true, true),
  ('fixture_envelope_owner', true, true),
  ('fixture_read_quota', true, false),
  ('fixture_read_quota_owner', true, true),
  ('fixture_read_quota_executor', true, true),
  ('fixture_resource_worker', true, false);
CREATE TEMP TABLE expected_tables (name text PRIMARY KEY, owner_name text NOT NULL, forced boolean NOT NULL);
INSERT INTO expected_tables VALUES
  ('principals', 'postgres', false),
  ('sessions', 'postgres', false),
  ('action_receipts', 'postgres', false),
  ('fixture_effects', 'postgres', false),
  ('audit_events', 'postgres', false),
  ('pending_logins', 'fixture_pending_owner', true),
  ('admin_session_handles', 'postgres', false),
  ('auth_quota_buckets', 'fixture_auth_quota_owner', true),
  ('admin_identity_links', 'fixture_rbac_owner', true),
  ('admin_role_capabilities', 'fixture_rbac_owner', true),
  ('admin_role_assignments', 'fixture_rbac_owner', true),
  ('admin_scope_grants', 'fixture_rbac_owner', true),
  ('admin_lifecycle_audit', 'fixture_lifecycle_audit_owner', true),
  ('admin_read_audit', 'fixture_read_audit_owner', true),
  ('admin_access_envelopes', 'fixture_envelope_owner', true),
  ('read_quota_buckets', 'fixture_read_quota_owner', true),
  ('resource_probe', 'postgres', false);
CREATE TEMP TABLE expected_functions (signature text PRIMARY KEY, owner_name text NOT NULL, definer boolean NOT NULL, caller text);
INSERT INTO expected_functions VALUES
  ('admin_fixture.record_fixture_action(uuid,uuid,text)', 'postgres', false, 'fixture_action_worker'),
  ('admin_fixture.insert_fixture_pending(text,bigint,text,text,text)', 'fixture_pending_executor', true, 'fixture_login_store'),
  ('admin_fixture.take_fixture_pending(text)', 'fixture_pending_executor', true, 'fixture_login_store'),
  ('admin_fixture.cleanup_fixture_pending()', 'fixture_pending_executor', true, 'fixture_login_store'),
  ('admin_fixture.consume_auth_quota(text)', 'fixture_auth_quota_executor', true, 'fixture_quota_store'),
  ('admin_fixture.load_fixture_rbac(text,uuid,uuid,bigint)', 'fixture_rbac_read_executor', true, 'fixture_rbac_reader'),
  ('admin_fixture.issue_fixture_lifecycle(text,uuid,uuid,bigint,uuid)', 'fixture_lifecycle_issue_executor', true, 'fixture_lifecycle_writer'),
  ('admin_fixture.end_fixture_lifecycle(text,text)', 'fixture_lifecycle_revoke_executor', true, 'fixture_lifecycle_writer'),
  ('admin_fixture.guard_lifecycle_session()', 'postgres', false, NULL),
  ('admin_fixture.append_lifecycle_audit()', 'fixture_lifecycle_audit_executor', true, NULL),
  ('admin_fixture.invalidate_on_principal_disable()', 'postgres', false, NULL),
  ('admin_fixture.invalidate_on_link_revoke()', 'postgres', false, NULL),
  ('admin_fixture.record_overview_activity(text,uuid,uuid,uuid,bigint,bigint,uuid)', 'fixture_activity_executor', true, 'fixture_activity_writer'),
  ('admin_fixture.lookup_fixture_logout(text,text)', 'fixture_logout_lookup_executor', true, 'fixture_logout_lookup'),
  ('admin_fixture.attach_fixture_envelope(uuid,integer,text,text,text,text)', 'fixture_envelope_issue_executor', true, 'fixture_lifecycle_writer'),
  ('admin_fixture.require_access_envelope()', 'fixture_envelope_issue_executor', true, NULL),
  ('admin_fixture.discard_revoked_access()', 'postgres', false, NULL),
  ('admin_fixture.load_fixture_envelope(text)', 'fixture_access_read_executor', true, 'fixture_access_reader'),
  ('admin_fixture.cleanup_fixture_envelopes()', 'fixture_access_cleanup_executor', true, 'fixture_access_cleanup'),
  ('admin_fixture.consume_read_quota(text)', 'fixture_read_quota_executor', true, 'fixture_read_quota');
CREATE TEMP TABLE expected_table_acl (role_name text, table_name text, privilege text, PRIMARY KEY(role_name,table_name,privilege));
INSERT INTO expected_table_acl VALUES
  ('fixture_admin_reader', 'principals', 'SELECT'),
  ('fixture_admin_reader', 'sessions', 'SELECT'),
  ('fixture_action_worker', 'action_receipts', 'SELECT'),
  ('fixture_action_worker', 'action_receipts', 'INSERT'),
  ('fixture_action_worker', 'fixture_effects', 'INSERT'),
  ('fixture_action_worker', 'audit_events', 'INSERT'),
  ('fixture_pending_executor', 'pending_logins', 'SELECT'),
  ('fixture_pending_executor', 'pending_logins', 'INSERT'),
  ('fixture_pending_executor', 'pending_logins', 'DELETE'),
  ('fixture_session_store', 'principals', 'SELECT'),
  ('fixture_session_store', 'admin_session_handles', 'SELECT'),
  ('fixture_auth_quota_executor', 'auth_quota_buckets', 'SELECT'),
  ('fixture_lifecycle_audit_executor', 'admin_lifecycle_audit', 'INSERT'),
  ('fixture_lifecycle_issue_executor', 'principals', 'SELECT'),
  ('fixture_lifecycle_issue_executor', 'admin_identity_links', 'SELECT'),
  ('fixture_lifecycle_issue_executor', 'admin_role_assignments', 'SELECT'),
  ('fixture_lifecycle_issue_executor', 'admin_scope_grants', 'SELECT'),
  ('fixture_lifecycle_issue_executor', 'admin_role_capabilities', 'SELECT'),
  ('fixture_lifecycle_revoke_executor', 'pending_logins', 'DELETE'),
  ('fixture_activity_executor', 'admin_read_audit', 'INSERT'),
  ('fixture_activity_executor', 'admin_session_handles', 'SELECT'),
  ('fixture_activity_executor', 'principals', 'SELECT'),
  ('fixture_activity_executor', 'admin_identity_links', 'SELECT'),
  ('fixture_activity_executor', 'admin_role_assignments', 'SELECT'),
  ('fixture_activity_executor', 'admin_scope_grants', 'SELECT'),
  ('fixture_activity_executor', 'admin_role_capabilities', 'SELECT'),
  ('fixture_envelope_issue_executor', 'admin_access_envelopes', 'INSERT'),
  ('fixture_lifecycle_revoke_executor', 'admin_access_envelopes', 'DELETE'),
  ('fixture_access_read_executor', 'admin_access_envelopes', 'SELECT'),
  ('fixture_access_cleanup_executor', 'admin_access_envelopes', 'DELETE'),
  ('fixture_read_quota_executor', 'read_quota_buckets', 'SELECT'),
  ('fixture_resource_worker', 'resource_probe', 'SELECT');
CREATE TEMP TABLE expected_column_acl (role_name text, table_name text, column_name text, privilege text, PRIMARY KEY(role_name,table_name,column_name,privilege));
INSERT INTO expected_column_acl VALUES
  ('fixture_auth_quota_executor', 'auth_quota_buckets', 'window_started_at', 'UPDATE'),
  ('fixture_auth_quota_executor', 'auth_quota_buckets', 'used', 'UPDATE'),
  ('fixture_rbac_read_executor', 'admin_identity_links', 'principal_id', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_identity_links', 'provider_user_id', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_identity_links', 'linked_at', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_identity_links', 'revoked_at', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_role_capabilities', 'role_name', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_role_capabilities', 'capability', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_role_capabilities', 'scope_kind', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_role_assignments', 'id', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_role_assignments', 'principal_id', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_role_assignments', 'role_name', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_role_assignments', 'granted_at', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_role_assignments', 'revoked_at', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_scope_grants', 'assignment_id', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_scope_grants', 'role_name', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_scope_grants', 'capability', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_scope_grants', 'scope_kind', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_scope_grants', 'scope_id', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_scope_grants', 'granted_at', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_scope_grants', 'revoked_at', 'SELECT'),
  ('fixture_rbac_read_executor', 'principals', 'id', 'SELECT'),
  ('fixture_rbac_read_executor', 'principals', 'state', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_session_handles', 'handle_digest', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_session_handles', 'principal_id', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_session_handles', 'provider_session_id', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_session_handles', 'issued_at', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_session_handles', 'last_seen_at', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_session_handles', 'expires_at', 'SELECT'),
  ('fixture_rbac_read_executor', 'admin_session_handles', 'revoked_at', 'SELECT'),
  ('fixture_lifecycle_issue_executor', 'admin_session_handles', 'lifecycle_id', 'SELECT'),
  ('fixture_lifecycle_issue_executor', 'admin_session_handles', 'expires_at', 'SELECT'),
  ('fixture_lifecycle_issue_executor', 'admin_session_handles', 'issued_at', 'SELECT'),
  ('fixture_lifecycle_issue_executor', 'admin_session_handles', 'handle_digest', 'INSERT'),
  ('fixture_lifecycle_issue_executor', 'admin_session_handles', 'principal_id', 'INSERT'),
  ('fixture_lifecycle_issue_executor', 'admin_session_handles', 'provider_session_id', 'INSERT'),
  ('fixture_lifecycle_issue_executor', 'admin_session_handles', 'issued_at', 'INSERT'),
  ('fixture_lifecycle_issue_executor', 'admin_session_handles', 'last_seen_at', 'INSERT'),
  ('fixture_lifecycle_issue_executor', 'admin_session_handles', 'expires_at', 'INSERT'),
  ('fixture_lifecycle_issue_executor', 'admin_session_handles', 'lifecycle_id', 'INSERT'),
  ('fixture_lifecycle_issue_executor', 'admin_session_handles', 'issue_transaction', 'INSERT'),
  ('fixture_lifecycle_revoke_executor', 'admin_session_handles', 'handle_digest', 'SELECT'),
  ('fixture_lifecycle_revoke_executor', 'admin_session_handles', 'lifecycle_id', 'SELECT'),
  ('fixture_lifecycle_revoke_executor', 'admin_session_handles', 'revoked_at', 'SELECT'),
  ('fixture_lifecycle_revoke_executor', 'admin_session_handles', 'revoked_at', 'UPDATE'),
  ('fixture_lifecycle_revoke_executor', 'pending_logins', 'handle_digest', 'SELECT'),
  ('fixture_activity_executor', 'admin_session_handles', 'last_seen_at', 'UPDATE'),
  ('fixture_logout_lookup_executor', 'admin_session_handles', 'handle_digest', 'SELECT'),
  ('fixture_logout_lookup_executor', 'admin_session_handles', 'lifecycle_id', 'SELECT'),
  ('fixture_logout_lookup_executor', 'admin_session_handles', 'revoked_at', 'SELECT'),
  ('fixture_logout_lookup_executor', 'pending_logins', 'handle_digest', 'SELECT'),
  ('fixture_logout_lookup_executor', 'pending_logins', 'expires_at_ms', 'SELECT'),
  ('fixture_envelope_issue_executor', 'admin_session_handles', 'lifecycle_id', 'SELECT'),
  ('fixture_envelope_issue_executor', 'admin_session_handles', 'expires_at', 'SELECT'),
  ('fixture_envelope_issue_executor', 'admin_session_handles', 'revoked_at', 'SELECT'),
  ('fixture_envelope_issue_executor', 'admin_session_handles', 'issue_transaction', 'SELECT'),
  ('fixture_envelope_issue_executor', 'admin_access_envelopes', 'lifecycle_id', 'SELECT'),
  ('fixture_envelope_issue_executor', 'admin_access_envelopes', 'expires_at', 'SELECT'),
  ('fixture_lifecycle_revoke_executor', 'admin_access_envelopes', 'lifecycle_id', 'SELECT'),
  ('fixture_access_read_executor', 'admin_session_handles', 'handle_digest', 'SELECT'),
  ('fixture_access_read_executor', 'admin_session_handles', 'lifecycle_id', 'SELECT'),
  ('fixture_access_read_executor', 'admin_session_handles', 'principal_id', 'SELECT'),
  ('fixture_access_read_executor', 'admin_session_handles', 'provider_session_id', 'SELECT'),
  ('fixture_access_read_executor', 'admin_session_handles', 'issued_at', 'SELECT'),
  ('fixture_access_read_executor', 'admin_session_handles', 'expires_at', 'SELECT'),
  ('fixture_access_read_executor', 'principals', 'id', 'SELECT'),
  ('fixture_access_read_executor', 'admin_identity_links', 'principal_id', 'SELECT'),
  ('fixture_access_read_executor', 'admin_identity_links', 'provider_user_id', 'SELECT'),
  ('fixture_access_cleanup_executor', 'admin_access_envelopes', 'lifecycle_id', 'SELECT'),
  ('fixture_access_cleanup_executor', 'admin_access_envelopes', 'expires_at', 'SELECT'),
  ('fixture_read_quota_executor', 'read_quota_buckets', 'window_started_at', 'UPDATE'),
  ('fixture_read_quota_executor', 'read_quota_buckets', 'used', 'UPDATE'),
  ('fixture_resource_worker', 'resource_probe', 'value', 'UPDATE');
DO $matrix$
DECLARE r record; t record; f record; a record; p text; wanted boolean;
  table_checks int:=0; column_checks int:=0; function_checks int:=0; ns oid;
BEGIN
 SELECT oid INTO STRICT ns FROM pg_namespace WHERE nspname='admin_fixture';
 IF (SELECT pg_get_userbyid(nspowner) FROM pg_namespace WHERE oid=ns) <> 'postgres'
 OR EXISTS(SELECT 1 FROM pg_namespace n CROSS JOIN LATERAL aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) x WHERE n.oid=ns AND x.grantee=0) THEN
  RAISE EXCEPTION 'Schema owner or PUBLIC grant changed';
 END IF;
 IF EXISTS((SELECT rolname::text FROM pg_roles WHERE left(rolname,8)='fixture_' EXCEPT SELECT name FROM expected_roles)
   UNION ALL (SELECT name FROM expected_roles EXCEPT SELECT rolname::text FROM pg_roles)) THEN
  RAISE EXCEPTION 'Fixture role inventory drift';
 END IF;
 IF EXISTS((SELECT relname::text FROM pg_class WHERE relnamespace=ns AND relkind IN ('r','p','v','m','f','S') EXCEPT SELECT name FROM expected_tables)
   UNION ALL (SELECT name FROM expected_tables EXCEPT SELECT relname::text FROM pg_class WHERE relnamespace=ns AND relkind='r')) THEN
  RAISE EXCEPTION 'Fixture relation inventory drift';
 END IF;
 IF (SELECT count(*) FROM pg_proc WHERE pronamespace=ns) <> (SELECT count(*) FROM expected_functions)
 OR EXISTS(SELECT 1 FROM expected_functions e WHERE to_regprocedure(e.signature) IS NULL) THEN
  RAISE EXCEPTION 'Fixture function inventory drift';
 END IF;
 IF EXISTS(SELECT 1 FROM pg_auth_members m JOIN pg_roles g ON g.oid=m.roleid OR g.oid=m.member JOIN expected_roles e ON e.name=g.rolname) THEN
  RAISE EXCEPTION 'Unexpected fixture role membership';
 END IF;
 FOR r IN SELECT g.*,e.schema_usage,e.isolated FROM expected_roles e JOIN pg_roles g ON g.rolname=e.name LOOP
  IF r.rolcanlogin OR r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls OR r.rolinherit=r.isolated THEN
   RAISE EXCEPTION 'Unsafe role flags: %',r.rolname;
  END IF;
  IF has_schema_privilege(r.oid,ns,'USAGE') IS DISTINCT FROM r.schema_usage
     OR has_schema_privilege(r.oid,ns,'CREATE')
     OR has_schema_privilege(r.oid,ns,'USAGE WITH GRANT OPTION') THEN
   RAISE EXCEPTION 'Schema privilege drift: %',r.rolname;
  END IF;
  -- The isolated owner/executor roles explicitly remove global default PUBLIC EXECUTE.
  IF (SELECT count(*) FROM pg_default_acl d WHERE d.defaclrole=r.oid) <> (CASE WHEN r.isolated THEN 1 ELSE 0 END) THEN
   RAISE EXCEPTION 'Default ACL inventory drift: %',r.rolname;
  END IF;
  IF r.isolated AND NOT EXISTS(SELECT 1 FROM pg_default_acl d WHERE d.defaclrole=r.oid AND d.defaclnamespace=0 AND d.defaclobjtype='f'
      AND NOT EXISTS(SELECT 1 FROM aclexplode(d.defaclacl) x WHERE x.grantee<>r.oid)) THEN
   RAISE EXCEPTION 'Default function ACL drift: %',r.rolname;
  END IF;
  FOR t IN SELECT c.oid,c.relname,c.relowner,c.relacl,c.relrowsecurity,c.relforcerowsecurity,e.owner_name,e.forced
       FROM expected_tables e JOIN pg_class c ON c.relnamespace=ns AND c.relname=e.name LOOP
   IF pg_get_userbyid(t.relowner)<>t.owner_name OR NOT t.relrowsecurity OR t.relforcerowsecurity IS DISTINCT FROM t.forced
      OR EXISTS(SELECT 1 FROM aclexplode(coalesce(t.relacl,acldefault('r',t.relowner))) x WHERE x.grantee=0)
      OR EXISTS(SELECT 1 FROM pg_attribute b CROSS JOIN LATERAL aclexplode(b.attacl) x WHERE b.attrelid=t.oid AND b.attnum>0 AND NOT b.attisdropped AND x.grantee=0) THEN
    RAISE EXCEPTION 'Table owner/RLS/PUBLIC drift: %',t.relname;
   END IF;
   FOREACH p IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN'] LOOP
    wanted:= r.oid=t.relowner OR EXISTS(SELECT 1 FROM expected_table_acl e WHERE e.role_name=r.rolname AND e.table_name=t.relname AND e.privilege=p);
    IF has_table_privilege(r.oid,t.oid,p) IS DISTINCT FROM wanted
       OR (r.oid<>t.relowner AND has_table_privilege(r.oid,t.oid,p||' WITH GRANT OPTION')) THEN
     RAISE EXCEPTION 'Table ACL drift: % % % expected %',r.rolname,t.relname,p,wanted;
    END IF;
    table_checks:=table_checks+1;
   END LOOP;
   FOR a IN SELECT attnum,attname FROM pg_attribute WHERE attrelid=t.oid AND attnum>0 AND NOT attisdropped LOOP
    FOREACH p IN ARRAY ARRAY['SELECT','INSERT','UPDATE','REFERENCES'] LOOP
     wanted:=r.oid=t.relowner OR EXISTS(SELECT 1 FROM expected_table_acl e WHERE e.role_name=r.rolname AND e.table_name=t.relname AND e.privilege=p)
       OR EXISTS(SELECT 1 FROM expected_column_acl e WHERE e.role_name=r.rolname AND e.table_name=t.relname AND e.column_name=a.attname AND e.privilege=p);
     IF has_column_privilege(r.oid,t.oid,a.attnum,p) IS DISTINCT FROM wanted
       OR (r.oid<>t.relowner AND has_column_privilege(r.oid,t.oid,a.attnum,p||' WITH GRANT OPTION')) THEN
      RAISE EXCEPTION 'Column ACL drift: % %.% % expected %',r.rolname,t.relname,a.attname,p,wanted;
     END IF;
     column_checks:=column_checks+1;
    END LOOP;
   END LOOP;
  END LOOP;
  FOR f IN SELECT g.oid,g.proowner,g.proacl,g.prosecdef,g.proconfig,e.* FROM expected_functions e JOIN pg_proc g ON g.oid=to_regprocedure(e.signature) LOOP
   IF pg_get_userbyid(f.proowner)<>f.owner_name OR f.prosecdef IS DISTINCT FROM f.definer
      OR f.proconfig IS DISTINCT FROM (CASE WHEN f.definer THEN ARRAY['search_path=pg_catalog, pg_temp'] ELSE ARRAY['search_path=pg_catalog, admin_fixture'] END)
      OR EXISTS(SELECT 1 FROM aclexplode(coalesce(f.proacl,acldefault('f',f.proowner))) x WHERE x.grantee=0) THEN
    RAISE EXCEPTION 'Function metadata/PUBLIC drift: %',f.signature;
   END IF;
   wanted:=r.oid=f.proowner OR coalesce(r.rolname::text=f.caller,false);
   IF has_function_privilege(r.oid,f.oid,'EXECUTE') IS DISTINCT FROM wanted
      OR (r.oid<>f.proowner AND has_function_privilege(r.oid,f.oid,'EXECUTE WITH GRANT OPTION')) THEN
    RAISE EXCEPTION 'Function ACL drift: % % expected %',r.rolname,f.signature,wanted;
   END IF;
   function_checks:=function_checks+1;
  END LOOP;
 END LOOP;
 -- Catch stale allowlist column entries even when an old grant was removed.
 IF EXISTS(SELECT 1 FROM expected_column_acl e WHERE NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_attribute catalog_attr ON catalog_attr.attrelid=c.oid AND catalog_attr.attnum>0 AND NOT catalog_attr.attisdropped WHERE c.relnamespace=ns AND c.relname=e.table_name AND catalog_attr.attname=e.column_name)) THEN
  RAISE EXCEPTION 'Stale column allowlist';
 END IF;
 RAISE NOTICE 'PASS final fixture matrix: % roles, % tables, % functions; % table, % column, % function privilege decisions', (SELECT count(*) FROM expected_roles),(SELECT count(*) FROM expected_tables),(SELECT count(*) FROM expected_functions),table_checks,column_checks,function_checks;
END
$matrix$;
ROLLBACK;
