-- Read-only on the existing 096 production project, before or after the Admin package.
BEGIN READ ONLY;
SET LOCAL search_path=public,pg_catalog;
SELECT i.project_ref='fgejncfsvvsayiequubm' AND i.version='096-account-deletion-candidate-v2'
       AND i.payload_sha='c449baff62f39e53b6851e8c1af4e4866ca79baa923b78092eae5c50686cc40e' AS deletion_receipt_matches,
  NOT c.runtime_enabled AS deletion_runtime_disabled,
  NOT EXISTS(SELECT FROM deletion_engine_private.frozen)
    AND NOT EXISTS(SELECT FROM public.account_deletion_requests WHERE status='processing')
    AND to_regclass('deletion_release_private.preview_grant') IS NULL AS deletion_idle,
  coalesce(i.target_ack->'registration097'->>'version'='097-account-deletion-registration-v1'
    AND i.target_ack->'registration097'->>'payloadSha'='4e267826eb84b971035142097da47e90073e376621138a4edec0a52b693d154a',false) AS registration_receipt_matches,
  i.schema_hash=(SELECT md5(jsonb_build_object(
   'relations',(SELECT jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,c.relowner::regrole::text,c.relacl,c.reloptions,c.relrowsecurity,c.relforcerowsecurity,
     CASE WHEN c.relkind IN('v','m')THEN pg_get_viewdef(c.oid,true)END,
     (SELECT jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid),a.attidentity,a.attgenerated)ORDER BY a.attnum)
       FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),
     (SELECT jsonb_agg(jsonb_build_array(x.conname,pg_get_constraintdef(x.oid,true),x.convalidated)ORDER BY x.conname)FROM pg_constraint x WHERE x.conrelid=c.oid),
     (SELECT jsonb_agg(pg_get_indexdef(x.indexrelid)ORDER BY x.indexrelid)FROM pg_index x WHERE x.indrelid=c.oid))ORDER BY n.nspname,c.relname)
     FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE (n.nspname='public' OR n.nspname LIKE 'deletion_%')AND c.relkind IN('r','p','v','m','f','S')),
   'routines',(SELECT jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),p.proowner::regrole::text,p.proacl)ORDER BY n.nspname,p.oid::regprocedure::text)
     FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE (n.nspname='public' OR n.nspname LIKE 'deletion_%')AND p.prokind IN('f','p')),
   'triggers',(SELECT jsonb_agg(jsonb_build_array(n.nspname,c.relname,t.tgname,pg_get_triggerdef(t.oid,true),t.tgenabled)ORDER BY n.nspname,c.relname,t.tgname)
     FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE NOT t.tgisinternal AND(n.nspname='public' OR n.nspname LIKE 'deletion_%')),
   'policies',(SELECT jsonb_agg(jsonb_build_array(n.nspname,c.relname,p.polname,p.polpermissive,p.polcmd,p.polroles,pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid))ORDER BY n.nspname,c.relname,p.polname)
     FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' OR n.nspname LIKE 'deletion_%'),
   'schemas',(SELECT jsonb_agg(jsonb_build_array(nspname,nspowner::regrole::text,nspacl)ORDER BY nspname)FROM pg_namespace WHERE nspname='public' OR nspname LIKE 'deletion_%')
  )::text)) AS catalog_matches,
  (SELECT contract=deletion_engine_private.access_catalog() FROM deletion_engine_private.approved_access)
    AS access_contract_matches,
  to_regnamespace('stallight_admin_private') IS NOT NULL AS admin_schema_exists,
  coalesce(i.target_ack->'permissionMvp10'->>'version'='permission-mvp-1.0-096-097-v1'
    AND i.target_ack->'permissionMvp10'->>'sourceSha256'='423335be179dac94cf3b60603c315a7bc83918b03c59118870148f0cfaaeeedf',false) AS admin_receipt_matches,
  coalesce(coalesce(i.target_ack->'permissionMvp12'->>'columnAclMd5',i.target_ack->'permissionMvp10'->>'columnAclMd5')=md5((SELECT coalesce(jsonb_agg(jsonb_build_array(n.nspname,c.relname,a.attname,a.attacl)
    ORDER BY n.nspname,c.relname,a.attnum),'[]'::jsonb)
  FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL
    AND (n.nspname='public' OR n.nspname LIKE 'deletion_%'))::text),false) AS admin_column_acls_match,
  has_schema_privilege('postgres','auth','USAGE') AND NOT row_security_active('auth.sessions'::regclass)
    AND NOT row_security_active('auth.mfa_factors'::regclass)
    AND has_column_privilege('postgres','auth.sessions','id','SELECT')
    AND has_column_privilege('postgres','auth.sessions','user_id','SELECT')
    AND has_column_privilege('postgres','auth.sessions','aal','SELECT')
    AND has_column_privilege('postgres','auth.sessions','factor_id','SELECT')
    AND has_column_privilege('postgres','auth.sessions','created_at','SELECT')
    AND has_column_privilege('postgres','auth.sessions','refreshed_at','SELECT')
    AND has_column_privilege('postgres','auth.sessions','not_after','SELECT')
    AND has_column_privilege('postgres','auth.mfa_factors','id','SELECT')
    AND has_column_privilege('postgres','auth.mfa_factors','user_id','SELECT')
    AND has_column_privilege('postgres','auth.mfa_factors','status','SELECT')
    AND has_column_privilege('postgres','auth.mfa_factors','factor_type','SELECT') AS observer_reads_available
FROM deletion_release_private.installation i CROSS JOIN deletion_release_private.controls c WHERE c.slot;
ROLLBACK;
