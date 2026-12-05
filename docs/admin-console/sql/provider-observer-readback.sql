SELECT
  pg_get_userbyid(p.proowner) AS function_owner,
  p.prosecdef AS security_definer,
  p.proconfig AS function_settings,
  has_schema_privilege('stallight_admin_observer', 'auth', 'USAGE') AS caller_auth_usage,
  has_table_privilege('stallight_admin_observer', 'stallight_admin_private.provider_observation_subject', 'SELECT') AS caller_subject_select,
  has_function_privilege('stallight_admin_observer', p.oid, 'EXECUTE') AS caller_execute,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
  has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_execute
FROM pg_proc p
WHERE p.oid = 'stallight_admin_private.observe_provider_session(uuid,uuid)'::regprocedure;
