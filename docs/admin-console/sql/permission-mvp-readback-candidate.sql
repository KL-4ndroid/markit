-- Read-only ACL catalog. Expected runtime memberships and Data API allowlist must be checked separately.
SELECT (SELECT enabled FROM stallight_admin_private.runtime_gate) AS enabled,
       EXISTS(SELECT FROM stallight_admin_private.admin_principals WHERE active) AS has_active_principal,
       EXISTS(SELECT FROM stallight_admin_private.admin_sessions WHERE revoked_at IS NULL AND expires_at>statement_timestamp()) AS has_current_session;

SELECT p.proname AS operation,pg_get_userbyid(p.proowner) AS definer,p.prosecdef AS security_definer,p.proconfig,
  has_function_privilege('anon',p.oid,'EXECUTE') AS anon_execute,
  has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_execute,
  has_function_privilege('service_role',p.oid,'EXECUTE') AS service_execute,
  has_function_privilege('stallight_admin_session_api',p.oid,'EXECUTE') AS session_execute,
  has_function_privilege('stallight_admin_quota_api',p.oid,'EXECUTE') AS quota_execute,
  has_function_privilege('stallight_admin_lookup_api',p.oid,'EXECUTE') AS lookup_execute,
  has_function_privilege('stallight_admin_pro_api',p.oid,'EXECUTE') AS pro_execute
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='stallight_admin_private'
ORDER BY operation;

SELECT r.rolname, r.rolcanlogin,r.rolsuper,r.rolbypassrls,r.rolcreaterole,r.rolcreatedb,
  has_schema_privilege(r.oid,'auth','USAGE') AS auth_usage,
  has_table_privilege(r.oid,'stallight_admin_private.admin_sessions','SELECT,INSERT,UPDATE,DELETE') AS session_table_access,
  has_table_privilege(r.oid,'stallight_admin_private.permission_grants','SELECT,INSERT,UPDATE,DELETE') AS grant_table_access,
  has_table_privilege(r.oid,'stallight_admin_private.platform_member_grants','SELECT,INSERT,UPDATE,DELETE') AS platform_grant_table_access,
  has_column_privilege(r.oid,'public.subscription_accounts','plan_code','SELECT,INSERT,UPDATE') AS product_plan_access
FROM pg_roles r
WHERE r.rolname IN ('stallight_admin_session_api','stallight_admin_quota_api','stallight_admin_lookup_api','stallight_admin_observer','stallight_admin_pro_api')
ORDER BY r.rolname;

SELECT n.nspname AS schema_name,c.relname AS table_name,t.tgname,t.tgenabled,
  t.tgfoid::regprocedure AS trigger_operation
FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND t.tgname IN ('stallight_admin_pro_deletion_fence',
  'sync_team_plan_staff_suspension','sync_team_override_staff_suspension')
ORDER BY t.tgname;

SELECT rolname,
  has_schema_privilege(oid,'stallight_admin_private','CREATE') AS executor_schema_create,
  pg_has_role('postgres',oid,'SET') AS installer_can_set_executor
FROM pg_roles
WHERE rolname IN ('stallight_admin_identity_executor','stallight_admin_lookup_executor','stallight_admin_pro_executor')
ORDER BY rolname;
