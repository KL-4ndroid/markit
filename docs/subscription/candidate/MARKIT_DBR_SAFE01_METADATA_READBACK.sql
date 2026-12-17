-- MARKIT DBR SAFE-01. Metadata-only readback, never a migration.
-- Execute only on independently verified target with read-only authorization.
-- No customer rows, raw JWTs, installation nonce or credential values.
-- Canonical schema hash from migrationCatalogSql() at cfe69221aad36bd3f998d11bd76330363d250f71.
BEGIN READ ONLY;
SET LOCAL statement_timeout='10s';
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=public,pg_catalog;
WITH targets AS (
 SELECT c.oid,c.relname,c.relowner,c.relacl,c.reloptions
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relkind='v'
 AND c.relname IN ('owner_accessible_events','owner_accessible_markets','staff_accessible_markets')
), typed_views AS (
 SELECT t.relname,t.relowner::regrole::text AS owner,t.relacl,t.reloptions,
 pg_relation_is_updatable(t.oid,true) AS updatable,md5(pg_get_viewdef(t.oid,true)) AS definition_md5,
 (SELECT jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attacl,a.attcollation::regcollation::text) ORDER BY a.attnum)
 FROM pg_attribute a WHERE a.attrelid=t.oid AND a.attnum>0 AND NOT a.attisdropped) AS columns FROM targets t
), deps AS (
 SELECT DISTINCT t.relname,pg_describe_object(d.refclassid,d.refobjid,0) AS dependency,d.refclassid::regclass::text AS kind
 FROM targets t JOIN pg_rewrite w ON w.ev_class=t.oid JOIN pg_depend d ON d.classid='pg_rewrite'::regclass AND d.objid=w.oid
 WHERE NOT(d.refclassid='pg_class'::regclass AND d.refobjid=t.oid)
), reverse_deps AS (
 SELECT DISTINCT t.relname,pg_describe_object(d.classid,d.objid,0) AS dependent,d.classid::regclass::text AS kind
 FROM targets t JOIN pg_depend d ON d.refclassid='pg_class'::regclass AND d.refobjid=t.oid
 WHERE NOT(d.classid='pg_rewrite'::regclass AND d.objid IN(SELECT oid FROM pg_rewrite WHERE ev_class=t.oid))
), routines AS (
 SELECT n.nspname,p.oid::regprocedure::text AS signature,md5(pg_get_functiondef(p.oid)) AS digest,
 p.prosecdef,p.provolatile,p.proparallel,p.proowner::regrole::text AS owner,p.proacl,
 ARRAY(SELECT x FROM unnest(p.proconfig) x WHERE x LIKE 'search_path=%' ORDER BY x) AS search_path
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE (n.nspname='public' AND p.proname IN('subscription_foundation_event','subscription_free_payload','subscription_read_paid','subscription_read_staff'))
 OR (n.nspname='deletion_engine_private' AND p.proname IN('visible_row','identity_allowed','access_catalog','assert_catalog','assert_table_catalog','assert_rpc','rpc_allowed'))
 OR (n.nspname='auth' AND p.proname='uid')
), column_acl AS (
 SELECT count(*) AS count,md5(coalesce(jsonb_agg(jsonb_build_array(n.nspname,c.relname,a.attname,a.attacl)
 ORDER BY n.nspname,c.relname,a.attnum),'[]'::jsonb)::text) AS digest
 FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL AND (n.nspname='public' OR n.nspname LIKE 'deletion_%')
)
SELECT jsonb_build_object('schema_approved',i.schema_hash,'schema_live',(SELECT md5(jsonb_build_object(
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
  )::text)),
 'access_approved',md5((SELECT contract FROM deletion_engine_private.approved_access)::text),
 'access_live',md5(deletion_engine_private.access_catalog()::text),
 'runtime',c.runtime_enabled,'requests',(SELECT count(*) FROM public.account_deletion_requests),'frozen',(SELECT count(*) FROM deletion_engine_private.frozen),
 'column_acl',(SELECT to_jsonb(a)||jsonb_build_object('matches_latest_receipt',a.digest=i.target_ack->'permissionMvp12'->>'columnAclMd5') FROM column_acl a),
 'views',(SELECT jsonb_agg(to_jsonb(v)||jsonb_build_object('column_md5',md5(v.columns::text)) ORDER BY relname) FROM typed_views v),
 'dependencies',(SELECT jsonb_agg(to_jsonb(d) ORDER BY relname,dependency) FROM deps d),
 'dependents',(SELECT jsonb_agg(to_jsonb(d) ORDER BY relname,dependent) FROM reverse_deps d),
 'routines',(SELECT jsonb_agg(to_jsonb(r) ORDER BY nspname,signature) FROM routines r),
 'receipt_versions',jsonb_build_object('registration097',i.target_ack->'registration097'->>'version','permissionMvp10',i.target_ack->'permissionMvp10'->>'version','permissionMvp11',i.target_ack->'permissionMvp11'->>'version','permissionMvp12',i.target_ack->'permissionMvp12'->>'version'))
 AS evidence FROM deletion_release_private.installation i CROSS JOIN deletion_release_private.controls c WHERE c.slot;
ROLLBACK;
