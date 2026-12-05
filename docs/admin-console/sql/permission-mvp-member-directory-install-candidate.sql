-- Permission MVP 1.2: bounded, platform-only member directory.
BEGIN;
SET LOCAL search_path=public,pg_catalog;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
SELECT pg_advisory_xact_lock(hashtextextended('feria:account-deletion:migration:096',0));
SELECT pg_advisory_xact_lock(78261204,1);
DO $preflight$
DECLARE i deletion_release_private.installation%ROWTYPE;
BEGIN
 IF current_user<>'postgres' OR session_user<>'postgres'
 OR current_setting('stallight.directory_project',true) IS DISTINCT FROM 'fgejncfsvvsayiequubm'
 OR NOT ((current_database()='deletion_engine_test' AND current_setting('stallight.directory_target',true) IS NOT DISTINCT FROM 'isolated')
   OR (current_database()='postgres' AND current_setting('stallight.directory_target',true) IS NOT DISTINCT FROM 'https://api.supabase.com/v1/projects/fgejncfsvvsayiequubm/database/query'))
 THEN RAISE EXCEPTION 'directory_target_unverified'; END IF;
 SELECT * INTO STRICT i FROM deletion_release_private.installation FOR UPDATE;
 IF i.project_ref IS DISTINCT FROM 'fgejncfsvvsayiequubm'
 OR i.version IS DISTINCT FROM '096-account-deletion-candidate-v2'
 OR i.target_ack->'registration097'->>'version' IS DISTINCT FROM '097-account-deletion-registration-v1'
 OR i.target_ack->'permissionMvp11'->>'version' IS DISTINCT FROM 'permission-mvp-1.1-096-097-v1'
 OR i.target_ack ? 'permissionMvp12'
 OR to_regprocedure('stallight_admin_private.list_admin_members(text,uuid,uuid,text,integer)') IS NOT NULL
 OR NOT EXISTS(SELECT FROM deletion_release_private.controls WHERE slot AND NOT runtime_enabled)
 OR EXISTS(SELECT FROM deletion_engine_private.frozen)
 OR EXISTS(SELECT FROM public.account_deletion_requests WHERE status='processing')
 OR to_regclass('deletion_release_private.preview_grant') IS NOT NULL
 THEN RAISE EXCEPTION 'directory_prerequisite_failed'; END IF;
 IF i.schema_hash IS DISTINCT FROM (SELECT md5(jsonb_build_object(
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
  )::text))
 OR i.target_ack->'permissionMvp11'->>'columnAclMd5' IS DISTINCT FROM md5((SELECT coalesce(jsonb_agg(jsonb_build_array(n.nspname,c.relname,a.attname,a.attacl)
    ORDER BY n.nspname,c.relname,a.attnum),'[]'::jsonb)
  FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL
    AND (n.nspname='public' OR n.nspname LIKE 'deletion_%'))::text)
 THEN RAISE EXCEPTION 'directory_baseline_drift'; END IF;
 PERFORM deletion_engine_private.assert_catalog();
 IF has_column_privilege('stallight_admin_lookup_executor','public.profiles','email','SELECT')
 OR has_column_privilege('stallight_admin_lookup_executor','public.profiles','display_name','SELECT')
 THEN RAISE EXCEPTION 'directory_acl_baseline_drift'; END IF;
END
$preflight$;
CREATE TEMP TABLE directory_baseline ON COMMIT DROP AS
 SELECT (SELECT md5(jsonb_build_object(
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
  )::text)) AS catalog_hash, deletion_engine_private.access_catalog() AS access_contract,
 (SELECT coalesce(jsonb_agg(jsonb_build_array(n.nspname,c.relname,a.attname,a.attacl)
    ORDER BY n.nspname,c.relname,a.attnum),'[]'::jsonb)
  FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL
    AND (n.nspname='public' OR n.nspname LIKE 'deletion_%')) AS column_acl;

GRANT stallight_admin_lookup_executor TO postgres WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA stallight_admin_private TO stallight_admin_lookup_executor;
GRANT SELECT(email,display_name) ON public.profiles TO stallight_admin_lookup_executor;
CREATE TABLE stallight_admin_private.member_directory_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 principal_id uuid NOT NULL REFERENCES stallight_admin_private.admin_principals(id),
 page_index integer NOT NULL CHECK(page_index BETWEEN 0 AND 100000),
 searched boolean NOT NULL,
 result_count integer NOT NULL CHECK(result_count BETWEEN 0 AND 25),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON stallight_admin_private.member_directory_audit FROM PUBLIC,anon,authenticated,service_role;
GRANT INSERT(principal_id,page_index,searched,result_count) ON stallight_admin_private.member_directory_audit TO stallight_admin_lookup_executor;

-- All parameters are bound. Only the existing platform capability can list
-- accounts. Exact-member grants cannot enumerate any identities.
CREATE FUNCTION stallight_admin_private.list_admin_members(p_digest text,p_subject uuid,p_session uuid,p_query text,p_page integer)
RETURNS TABLE(members jsonb,total bigint)
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $fn$
 WITH authorized AS MATERIALIZED (
   SELECT DISTINCT g.principal_id FROM stallight_admin_private.current_admin_grants(p_digest,p_subject,p_session) g
   WHERE g.owner_id IS NULL AND g.capability='member.manage_platform'
     AND p_query IS NOT NULL AND char_length(p_query)<=254 AND p_page BETWEEN 0 AND 100000
 ), matched AS MATERIALIZED (
   SELECT p.id,p.display_name,p.email
   FROM authorized a CROSS JOIN public.profiles p
   WHERE btrim(p_query)='' OR strpos(lower(coalesce(p.display_name,'')),lower(btrim(p_query)))>0
      OR strpos(lower(coalesce(p.email,'')),lower(btrim(p_query)))>0
      OR strpos(p.id::text,lower(btrim(p_query)))>0
 ), selected AS MATERIALIZED (
   SELECT m.* FROM matched m
   ORDER BY lower(coalesce(nullif(btrim(m.display_name),''),m.email,'')) COLLATE pg_catalog."C",m.id
   LIMIT 25 OFFSET (greatest(0,least(coalesce(p_page,0),100000))::bigint*25)
 ), audit AS (
   INSERT INTO stallight_admin_private.member_directory_audit(principal_id,page_index,searched,result_count)
   SELECT a.principal_id,p_page,btrim(p_query)<>'',(SELECT count(*)::integer FROM selected)
   FROM authorized a
 )
 SELECT coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.id,'display_name',s.display_name,'email',s.email)
   ORDER BY lower(coalesce(nullif(btrim(s.display_name),''),s.email,'')) COLLATE pg_catalog."C",s.id) FROM selected s),'[]'::jsonb),
   (SELECT count(*) FROM matched)
 FROM authorized;
$fn$;
ALTER FUNCTION stallight_admin_private.list_admin_members(text,uuid,uuid,text,integer) OWNER TO stallight_admin_lookup_executor;
REVOKE ALL ON FUNCTION stallight_admin_private.list_admin_members(text,uuid,uuid,text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION stallight_admin_private.list_admin_members(text,uuid,uuid,text,integer) TO stallight_admin_lookup_api;
REVOKE CREATE ON SCHEMA stallight_admin_private FROM stallight_admin_lookup_executor;
REVOKE stallight_admin_lookup_executor FROM postgres;

DO $reviewed_delta$
DECLARE b record;
BEGIN
 SELECT * INTO STRICT b FROM pg_temp.directory_baseline;
 BEGIN
   REVOKE SELECT(email,display_name) ON public.profiles FROM stallight_admin_lookup_executor;
   IF b.catalog_hash IS DISTINCT FROM (SELECT md5(jsonb_build_object(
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
  )::text))
   OR b.access_contract IS DISTINCT FROM deletion_engine_private.access_catalog()
   OR b.column_acl IS DISTINCT FROM (SELECT coalesce(jsonb_agg(jsonb_build_array(n.nspname,c.relname,a.attname,a.attacl)
    ORDER BY n.nspname,c.relname,a.attnum),'[]'::jsonb)
  FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL
    AND (n.nspname='public' OR n.nspname LIKE 'deletion_%'))
   THEN RAISE EXCEPTION 'directory_unreviewed_delta'; END IF;
   RAISE SQLSTATE 'P1210' USING MESSAGE='directory_delta_verified';
 EXCEPTION WHEN SQLSTATE 'P1210' THEN
   IF SQLERRM<>'directory_delta_verified' THEN RAISE; END IF;
 END;
 UPDATE deletion_engine_private.approved_access SET contract=deletion_engine_private.access_catalog() WHERE contract=b.access_contract;
 IF NOT FOUND THEN RAISE EXCEPTION 'directory_access_receipt_changed'; END IF;
 UPDATE deletion_release_private.installation SET schema_hash=(SELECT md5(jsonb_build_object(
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
 target_ack=target_ack||jsonb_build_object('permissionMvp12',jsonb_build_object(
 'version','permission-mvp-1.2-member-directory-v1','previousColumnAclMd5',md5(b.column_acl::text),'columnAclMd5',md5((SELECT coalesce(jsonb_agg(jsonb_build_array(n.nspname,c.relname,a.attname,a.attacl)
    ORDER BY n.nspname,c.relname,a.attnum),'[]'::jsonb)
  FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL
    AND (n.nspname='public' OR n.nspname LIKE 'deletion_%'))::text)))
 WHERE schema_hash=b.catalog_hash;
 IF NOT FOUND THEN RAISE EXCEPTION 'directory_catalog_receipt_changed'; END IF;
 PERFORM deletion_engine_private.assert_catalog();
END
$reviewed_delta$;
COMMIT;
